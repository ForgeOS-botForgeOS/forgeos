import { isBackendLive, supabase } from './supabase';
import { cleanText } from './sanitize';
import type { FeedPost } from '../types';

// Report and block, for the social feed (Google Play's user-generated-content
// policy and the EU Digital Services Act both require both). The rules that
// matter live in the database (supabase/migrations/2026-12-13-…): a report is
// insert-only and rate-limited, three different reporters hide a post, and a
// block ends the friendship in both directions and stops a friend code from
// re-connecting. This file is the thin client side plus the pure helpers.

export const REPORT_REASONS = ['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'false_info', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** English labels; the UI passes them through t(). */
export const REPORT_LABEL: Record<ReportReason, string> = {
  spam: 'Spam or advertising',
  harassment: 'Bullying or harassment',
  hate: 'Hate or discrimination',
  sexual: 'Sexual content',
  violence: 'Violence or threats',
  self_harm: 'Self-harm or dangerous dieting',
  false_info: 'Dangerous false information',
  other: 'Something else',
};

export const MAX_REPORT_DETAILS = 500;

export function isReportReason(v: unknown): v is ReportReason {
  return typeof v === 'string' && (REPORT_REASONS as readonly string[]).includes(v);
}

export interface BlockedUser { id: string; name: string; at: string }

/** The feed without anyone you blocked (your own posts always stay). */
export function visibleFeed(feed: readonly FeedPost[], blocked: readonly BlockedUser[]): FeedPost[] {
  if (blocked.length === 0) return [...feed];
  const ids = new Set(blocked.map((b) => b.id));
  return feed.filter((p) => p.mine || !ids.has(p.authorId));
}

export type ModerationResult = 'sent' | 'offline' | 'failed';

/** UUIDs only: local/demo posts have short ids and live nowhere to report. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isRemoteId = (id: string | undefined): id is string => !!id && UUID.test(id);

export async function reportContent(r: { postId?: string; userId: string; reason: ReportReason; details?: string }): Promise<ModerationResult> {
  if (!isReportReason(r.reason) || !isRemoteId(r.userId)) return 'failed';
  if (!isBackendLive || !supabase) return 'offline';
  const { data } = await supabase.auth.getUser();
  if (!data.user) return 'offline';
  const details = cleanText(r.details ?? '', { max: MAX_REPORT_DETAILS, multiline: true }).trim();
  const { error } = await supabase.from('content_reports').insert({
    reporter: data.user.id,
    post_id: isRemoteId(r.postId) ? r.postId : null,
    reported_user: r.userId,
    reason: r.reason,
    details: details || null,
  });
  return error ? 'failed' : 'sent';
}

export async function blockUserRemote(userId: string): Promise<ModerationResult> {
  if (!isRemoteId(userId)) return 'failed';
  if (!isBackendLive || !supabase) return 'offline';
  const { error } = await supabase.rpc('block_user', { target: userId });
  return error ? 'failed' : 'sent';
}

export async function unblockUserRemote(userId: string): Promise<ModerationResult> {
  if (!isRemoteId(userId)) return 'failed';
  if (!isBackendLive || !supabase) return 'offline';
  const { data } = await supabase.auth.getUser();
  if (!data.user) return 'offline';
  const { error } = await supabase.from('user_blocks').delete().eq('blocker', data.user.id).eq('blocked', userId);
  return error ? 'failed' : 'sent';
}
