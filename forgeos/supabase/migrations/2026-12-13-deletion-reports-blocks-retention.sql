-- ForgeOS, 2026-12-13: account deletion, report + block on the feed, and how
-- long posts, feedback and reports are kept (Google Play account-deletion
-- policy, Google Play UGC policy, EU Digital Services Act notice-and-action,
-- GDPR storage limitation). Every statement is idempotent.

-- ---- 1. Delete my account ---------------------------------------------------
-- Every user table cascades from auth.users (checked live 2026-12-13), except
-- marketplace_routines.author_id (ON DELETE SET NULL): those would stay behind
-- without an author, so they are deleted explicitly first.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not signed in'; end if;
  delete from public.marketplace_routines where author_id = me;
  delete from auth.users where id = me;
end; $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---- 2. Block a user --------------------------------------------------------
create table if not exists public.user_blocks (
  blocker uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.user_blocks enable row level security;
drop policy if exists "blocks own read" on public.user_blocks;
create policy "blocks own read" on public.user_blocks for select using (auth.uid() = blocker);
drop policy if exists "blocks own delete" on public.user_blocks;
create policy "blocks own delete" on public.user_blocks for delete using (auth.uid() = blocker);
-- Rows are only created by block_user(), which also ends the friendship.
revoke insert, update on public.user_blocks from anon, authenticated;
grant select, delete on public.user_blocks to authenticated;

create or replace function public.block_user(target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or target is null or target = me then return; end if;
  insert into public.user_blocks (blocker, blocked) values (me, target) on conflict do nothing;
  -- Both directions: a block must cut the blocked person's read access too.
  delete from public.friendships
   where (user_id = me and friend_id = target) or (user_id = target and friend_id = me);
end; $$;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

-- A friend code cannot re-connect two people while either has blocked the other.
create or replace function public.add_friend_by_code(code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  select id into fid from profiles where upper(friend_code) = upper(code) limit 1;
  if fid is null or fid = auth.uid() then return null; end if;
  if exists (
    select 1 from user_blocks
     where (blocker = fid and blocked = auth.uid()) or (blocker = auth.uid() and blocked = fid)
  ) then return null; end if;
  insert into friendships (user_id, friend_id, status) values (auth.uid(), fid, 'accepted')
    on conflict (user_id, friend_id) do update set status = 'accepted';
  insert into friendships (user_id, friend_id, status) values (fid, auth.uid(), 'accepted')
    on conflict (user_id, friend_id) do update set status = 'accepted';
  return fid;
end; $$;

-- ---- 3. Report a post or a person -------------------------------------------
alter table public.feed_posts add column if not exists hidden boolean not null default false;
-- The app never edits a post (insert + delete only), so authors lose UPDATE:
-- a post hidden by reports cannot be un-hidden by its author.
revoke update on public.feed_posts from anon, authenticated;

drop policy if exists "feed read" on public.feed_posts;
create policy "feed read" on public.feed_posts for select using (
  auth.uid() = author_id
  or (
    not hidden
    and exists (
      select 1 from public.friendships f
       where f.user_id = auth.uid() and f.friend_id = feed_posts.author_id and f.status = 'accepted'
    )
  )
);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid default auth.uid() references auth.users(id) on delete set null,
  post_id uuid references public.feed_posts(id) on delete set null,
  reported_user uuid references auth.users(id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'false_info', 'other')),
  details text check (details is null or char_length(details) <= 500),
  created_at timestamptz not null default now()
);
alter table public.content_reports enable row level security;
-- Insert-only, like feedback: nobody reads reports through the API.
drop policy if exists "report insert" on public.content_reports;
create policy "report insert" on public.content_reports for insert with check (
  auth.uid() = reporter
  and reported_user is not null
  and reported_user <> auth.uid()
  -- a post can only be reported by someone who can see it (runs under caller RLS)
  and (post_id is null or exists (select 1 from public.feed_posts p where p.id = post_id))
);
revoke all on public.content_reports from anon, authenticated;
grant insert on public.content_reports to authenticated;

-- Rate limit + fill the author from the post + hide a post after 3 different
-- reporters. SECURITY DEFINER so it can count rows the caller cannot read.
create or replace function public.on_content_report() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from content_reports where reporter = new.reporter and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too many reports, try again later';
  end if;
  if new.post_id is not null then
    select author_id into new.reported_user from feed_posts where id = new.post_id;
  end if;
  return new;
end; $$;
drop trigger if exists content_report_before on public.content_reports;
create trigger content_report_before before insert on public.content_reports
  for each row execute function public.on_content_report();

create or replace function public.hide_reported_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.post_id is not null and (
    select count(distinct reporter) from content_reports where post_id = new.post_id
  ) >= 3 then
    update feed_posts set hidden = true where id = new.post_id;
  end if;
  return null;
end; $$;
drop trigger if exists content_report_after on public.content_reports;
create trigger content_report_after after insert on public.content_reports
  for each row execute function public.hide_reported_post();

-- ---- 4. How long things are kept ---------------------------------------------
-- Feed posts 12 months, feedback 12 months, reports 6 months. Everything else
-- is kept while the account exists and goes with it (section 1).
create or replace function public.purge_expired() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from feed_posts where created_at < now() - interval '12 months';
  delete from feedback where created_at < now() - interval '12 months';
  delete from content_reports where created_at < now() - interval '6 months';
end; $$;
revoke all on function public.purge_expired() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'forgeos-purge-expired';
select cron.schedule('forgeos-purge-expired', '17 3 * * *', 'select public.purge_expired()');

-- Rollback:
--   select cron.unschedule('forgeos-purge-expired');
--   drop function public.purge_expired(), public.delete_my_account(), public.block_user(uuid);
--   drop trigger content_report_after on public.content_reports; drop trigger content_report_before on public.content_reports;
--   drop table public.content_reports, public.user_blocks;
--   grant update on public.feed_posts to authenticated; alter table public.feed_posts drop column hidden;
--   (restore the previous add_friend_by_code and "feed read" from 2026-09-03-security-hardening.sql)
