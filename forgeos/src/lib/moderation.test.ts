import { describe, expect, it } from 'vitest';
import { REPORT_LABEL, REPORT_REASONS, isRemoteId, isReportReason, visibleFeed } from './moderation';
import { confirmMatches, forgeKeys } from './accountDeletion';
import type { FeedPost } from '../types';

const post = (id: string, authorId: string, mine = false): FeedPost => ({
  id, authorId, authorName: 'x', avatarSeed: 'X', body: 'hi', createdAt: '2026-12-13T10:00:00Z', reactions: {}, mine,
});
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

describe('report and block', () => {
  it('only accepts the reasons the database accepts, each with a label', () => {
    expect(REPORT_REASONS).toEqual(['spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm', 'false_info', 'other']);
    for (const r of REPORT_REASONS) expect(REPORT_LABEL[r].length).toBeGreaterThan(3);
    expect(isReportReason('spam')).toBe(true);
    expect(isReportReason('SPAM')).toBe(false);
    expect(isReportReason(undefined)).toBe(false);
  });

  it('hides blocked people from the feed but never your own posts', () => {
    const feed = [post('a', U1), post('b', U2), post('c', U1, true)];
    const out = visibleFeed(feed, [{ id: U1, name: 'X', at: '' }]);
    expect(out.map((p) => p.id)).toEqual(['b', 'c']);
    expect(visibleFeed(feed, [])).toHaveLength(3);
  });

  it('only sends real database ids', () => {
    expect(isRemoteId(U1)).toBe(true);
    expect(isRemoteId('k3j2h1')).toBe(false);
    expect(isRemoteId(undefined)).toBe(false);
  });
});

describe('account deletion', () => {
  it('needs the word DELETE, case and spaces ignored', () => {
    expect(confirmMatches(' delete ')).toBe(true);
    expect(confirmMatches('DELETE')).toBe(true);
    expect(confirmMatches('delet')).toBe(false);
    expect(confirmMatches('')).toBe(false);
  });

  it('wipes only ForgeOS keys from the device', () => {
    expect(forgeKeys(['forge-user', 'forge-nutrition', 'sb-xyz-auth-token', 'other-app', 'forge:x'])).toEqual(['forge-user', 'forge-nutrition', 'forge:x']);
  });
});
