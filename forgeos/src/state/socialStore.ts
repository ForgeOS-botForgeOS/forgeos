import { create } from 'zustand';
import type { BlockedUser } from '../lib/moderation';
import { persist } from 'zustand/middleware';
import type { Duel, DuelMetric, FeedComment, FeedPost, Friend, FriendRequest, MarketplaceRoutine, WeekPlan } from '../types';
import { purgeDemoSocial } from '../lib/socialSeed';
import { publishPostRemote, reactRemote, fetchFeed, fetchFriendsRemote, addFriendByCodeRemote, removeFriendRemote } from '../lib/repositories';
import { isBackendLive } from '../lib/supabase';
import { friendFromInvite, type InvitePayload } from '../lib/invite';
import { useUser } from './userStore';

const uid = () => Math.random().toString(36).slice(2, 10);
const me = () => useUser.getState().profile;
const myName = () => me()?.name ?? 'You';
const mySeed = () => (me()?.name ?? 'You').slice(0, 2).toUpperCase();

export interface PublishOpts {
  summary?: FeedPost['workoutSummary'];
  flex?: FeedPost['flex'];
  imageUrl?: string;
}

interface SocialState {
  feed: FeedPost[];
  friends: Friend[];
  requests: FriendRequest[];
  duels: Duel[];
  ownedRoutineIds: string[];
  publishedRoutines: MarketplaceRoutine[];
  /** People you blocked: their posts are hidden and the friendship is gone (lib/moderation). */
  blocked: BlockedUser[];
  block: (id: string, name: string) => void;
  unblock: (id: string) => void;
  // feed
  react: (postId: string, emoji: string) => void;
  publishPost: (body: string, opts?: PublishOpts) => void;
  addComment: (postId: string, body: string) => void;
  deletePost: (id: string) => void;
  /** Pull friends' recent posts from the backend. Resolves to how many were new, or null when there is no backend to ask. */
  refreshFeed: () => Promise<number | null>;
  // friends + requests
  /** Add a real person by their friend code. Needs the backend; resolves to the friend, or null when the code matches nobody. */
  addFriendByCode: (code: string) => Promise<Friend | null>;
  acceptRequest: (id: string) => void;
  declineRequest: (id: string) => void;
  addFriendByInvite: (p: InvitePayload) => 'added' | 'duplicate' | 'self';
  removeFriend: (id: string) => void;
  // Pull the real friend graph from the backend (no-op without one).
  syncFriends: () => Promise<void>;
  cheerFriend: (id: string) => void;
  // duels — progress advances from real workouts (lib/duelSync.ts), not manually
  startDuel: (opponentName: string, opponentAvatar: string, metric: DuelMetric, target: number, days: number) => void;
  upsertDuel: (duel: Duel) => void;
  clearDuel: (id: string) => void;
  // all-time win/loss per rival (duels + races), keyed by rival name
  rivalry: Record<string, { wins: number; losses: number }>;
  recordRivalry: (rivalName: string, outcome: 'win' | 'loss') => void;
  // marketplace
  buyRoutine: (id: string) => void;
  publishRoutine: (r: { title: string; priceCoins: number; focus: string; plan: WeekPlan; author: string; authorRank: string }) => void;
}

export const useSocial = create<SocialState>()(
  persist(
    (set, get) => ({
      feed: [],
      blocked: [],
      // Local first (the post disappears at once, offline too); the server side
      // (block_user) ends the friendship in both directions.
      block: (id, name) => {
        if (get().blocked.some((b) => b.id === id)) return;
        set({
          blocked: [{ id, name, at: new Date().toISOString() }, ...get().blocked],
          feed: get().feed.filter((p) => p.mine || p.authorId !== id),
          friends: get().friends.filter((f) => f.id !== id),
        });
      },
      unblock: (id) => set({ blocked: get().blocked.filter((b) => b.id !== id) }),
      friends: [],
      requests: [],
      duels: [],
      ownedRoutineIds: [],
      publishedRoutines: [],

      // ---- Feed ----
      react: (postId, emoji) => {
        set({
          feed: get().feed.map((p) => {
            if (p.id !== postId) return p;
            const reactions = { ...p.reactions };
            if (p.myReaction) reactions[p.myReaction] = Math.max(0, (reactions[p.myReaction] ?? 1) - 1);
            if (p.myReaction === emoji) return { ...p, reactions, myReaction: undefined };
            reactions[emoji] = (reactions[emoji] ?? 0) + 1;
            return { ...p, reactions, myReaction: emoji };
          }),
        });
        const id = me()?.id;
        if (id) void reactRemote(postId, id, emoji);
      },

      publishPost: (body, opts = {}) => {
        const post: FeedPost = {
          id: uid(),
          authorId: me()?.id ?? 'me',
          authorName: myName(),
          avatarSeed: mySeed(),
          body,
          workoutSummary: opts.summary,
          flex: opts.flex,
          imageUrl: opts.imageUrl,
          createdAt: new Date().toISOString(),
          reactions: {},
          comments: [],
          mine: true,
        };
        set({ feed: [post, ...get().feed] });
        const id = me()?.id;
        if (id) void publishPostRemote(id, myName(), body, opts.summary);
      },

      addComment: (postId, body) => {
        const clean = body.trim();
        if (!clean) return;
        const comment: FeedComment = { id: uid(), authorName: myName(), avatarSeed: mySeed(), body: clean, createdAt: new Date().toISOString() };
        set({ feed: get().feed.map((p) => (p.id === postId ? { ...p, comments: [...(p.comments ?? []), comment] } : p)) });
      },

      deletePost: (id) => set({ feed: get().feed.filter((p) => p.id !== id) }),

      // Friends' posts normally stream in live (lib/liveFeed.ts); this fills in
      // whatever was posted while the app was closed.
      refreshFeed: async () => {
        const remote = await fetchFeed();
        if (!remote) return null;
        const myId = me()?.id;
        const have = new Set(get().feed.map((p) => p.id));
        // Own posts are already here under a local id; the remote copy would double them.
        const fresh = remote.filter((p) => !have.has(p.id) && p.authorId !== myId);
        if (fresh.length === 0) return 0;
        const feed = [...fresh, ...get().feed].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
        set({ feed });
        return fresh.length;
      },

      // ---- Friends & requests ----
      addFriendByCode: async (code) => {
        const friend = await addFriendByCodeRemote(code.trim().toUpperCase());
        if (!friend) return null;
        if (!get().friends.some((f) => f.id === friend.id)) set({ friends: [friend, ...get().friends] });
        return friend;
      },

      acceptRequest: (id) => {
        const r = get().requests.find((x) => x.id === id);
        if (!r) return;
        const friend: Friend = {
          id: uid(), name: r.name, rank: r.rank, xp: r.xp, online: false,
          avatarSeed: r.avatarSeed, streak: 0, lastActiveISO: new Date().toISOString(),
        };
        set({ requests: get().requests.filter((x) => x.id !== id), friends: [friend, ...get().friends] });
      },

      declineRequest: (id) => set({ requests: get().requests.filter((x) => x.id !== id) }),

      // Add a friend from a real invite link. Uses the inviter's actual profile
      // snapshot (no random stats), dedups by friend code or name, and clears
      // any pending request to/from the same person.
      addFriendByInvite: (p) => {
        const myCode = me()?.friendCode;
        if (myCode && p.code === myCode) return 'self';
        const friends = get().friends;
        if (friends.some((f) => (f.friendCode && f.friendCode === p.code) || f.name.toLowerCase() === p.name.toLowerCase())) return 'duplicate';
        set({
          friends: [friendFromInvite(p), ...friends],
          requests: get().requests.filter((r) => r.name.toLowerCase() !== p.name.toLowerCase()),
        });
        // With a live backend, create the real mutual friendship and reconcile
        // the list with the server (real id + real activity).
        if (isBackendLive) void addFriendByCodeRemote(p.code).then((real) => { if (real) void get().syncFriends(); });
        return 'added';
      },

      removeFriend: (id) => {
        if (isBackendLive) void removeFriendRemote(id);
        set({ friends: get().friends.filter((f) => f.id !== id) });
      },

      syncFriends: async () => {
        if (!isBackendLive) return;
        const friends = await fetchFriendsRemote();
        if (friends) set({ friends });
      },

      cheerFriend: (id) => set({ friends: get().friends.map((f) => (f.id === id ? { ...f, cheeredAt: new Date().toISOString() } : f)) }),

      // ---- Duels (async challenges) ----
      startDuel: (opponentName, opponentAvatar, metric, target, days) => {
        const duel: Duel = {
          id: uid(), opponentName, opponentAvatar, metric, target, myProgress: 0,
          theirProgress: 0, createdAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + days * 86400000).toISOString(), status: 'active',
        };
        set({ duels: [duel, ...get().duels] });
      },

      upsertDuel: (duel) => {
        const exists = get().duels.some((d) => d.id === duel.id);
        set({ duels: exists ? get().duels.map((d) => (d.id === duel.id ? duel : d)) : [duel, ...get().duels] });
      },

      clearDuel: (id) => set({ duels: get().duels.filter((d) => d.id !== id) }),

      rivalry: {},
      recordRivalry: (rivalName, outcome) => {
        const current = get().rivalry[rivalName] ?? { wins: 0, losses: 0 };
        const next = outcome === 'win'
          ? { ...current, wins: current.wins + 1 }
          : { ...current, losses: current.losses + 1 };
        set({ rivalry: { ...get().rivalry, [rivalName]: next } });
      },

      // ---- Marketplace ----
      buyRoutine: (id) => {
        if (get().ownedRoutineIds.includes(id)) return;
        set({ ownedRoutineIds: [...get().ownedRoutineIds, id] });
      },

      publishRoutine: (r) => {
        const routine: MarketplaceRoutine = {
          id: uid(), title: r.title, author: r.author, authorRank: r.authorRank, priceCoins: r.priceCoins,
          weeks: 4, daysPerWeek: r.plan.days.filter((d) => !d.rest).length, focus: r.focus, rating: 5, byMe: true, owned: true, plan: r.plan,
        };
        set({ publishedRoutines: [routine, ...get().publishedRoutines], ownedRoutineIds: [...get().ownedRoutineIds, routine.id] });
      },
    }),
    {
      name: 'forge-social',
      version: 1,
      // v0 → v1: the invented demo friends, requests and posts are removed.
      migrate: (persisted, version) => (version < 1 ? purgeDemoSocial(persisted as SocialState) : (persisted as SocialState)),
    },
  ),
);
