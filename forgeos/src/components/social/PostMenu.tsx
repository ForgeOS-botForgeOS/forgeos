import { useState } from 'react';
import { MoreHorizontal, Flag, Ban } from 'lucide-react';
import type { FeedPost } from '../../types';
import { useSocial } from '../../state/socialStore';
import { REPORT_LABEL, REPORT_REASONS, MAX_REPORT_DETAILS, blockUserRemote, isRemoteId, reportContent, type ReportReason } from '../../lib/moderation';
import { askConfirm } from '../../lib/dialog';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Sheet, Button } from '../ui';

// The ⋯ on someone else's post: report it, or block the person. Reports go to
// the developer (insert-only table, nobody else can read them); three
// different reporters hide a post automatically. Blocking is instant on this
// device and ends the friendship on the server.

export function PostMenu({ post }: { post: FeedPost }) {
  const t = useT();
  const block = useSocial((s) => s.block);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);

  async function doBlock() {
    setMenu(false);
    const ok = await askConfirm({
      title: t('Block {name}?', { name: post.authorName }),
      body: t('You stop seeing each other’s posts and activity, you are no longer friends, and they cannot add you again with your code. They are not told. You can unblock them in You → Blocked people.'),
      confirmLabel: t('Block'),
      tone: 'danger',
    });
    if (!ok) return;
    block(post.authorId, post.authorName);
    haptic('success');
    const r = await blockUserRemote(post.authorId);
    toast(r === 'failed' ? t('Blocked on this phone. The server could not be reached: it will not see the block until you try again.') : t('{name} is blocked', { name: post.authorName }), r === 'failed' ? 'error' : 'success');
  }

  return (
    <div className="relative">
      <button onClick={() => setMenu((v) => !v)} aria-label={t('Post options')} aria-expanded={menu} className="grid place-items-center w-9 h-9 -mr-2 text-muted"><MoreHorizontal size={17} /></button>
      {menu && (
        <div role="menu" className="absolute right-0 top-9 z-20 w-52 rounded-xl border border-line bg-surface shadow-xl p-1">
          <button role="menuitem" onClick={() => { setMenu(false); setReporting(true); }} className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-left hover:bg-surface-2"><Flag size={14} /> {t('Report post')}</button>
          <button role="menuitem" onClick={() => void doBlock()} className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-left text-danger hover:bg-surface-2"><Ban size={14} /> {t('Block {name}', { name: post.authorName })}</button>
        </div>
      )}
      <ReportSheet post={post} open={reporting} onClose={() => setReporting(false)} onBlock={() => { setReporting(false); void doBlock(); }} />
    </div>
  );
}

function ReportSheet({ post, open, onClose, onBlock }: { post: FeedPost; open: boolean; onClose: () => void; onBlock: () => void }) {
  const t = useT();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const canReport = isRemoteId(post.authorId);

  async function send() {
    if (!reason) return;
    setBusy(true);
    const r = await reportContent({ postId: post.id, userId: post.authorId, reason, details });
    setBusy(false);
    if (r === 'sent') { setSent(true); haptic('success'); return; }
    toast(r === 'offline' ? t('Reporting needs a connection and a signed-in account.') : t('The report could not be sent. Please try again.'), 'error');
  }
  const close = () => { setReason(null); setDetails(''); setSent(false); onClose(); };

  return (
    <Sheet open={open} onClose={close} title={t('Report post')}>
      {sent ? (
        <div className="space-y-3 text-center py-2">
          <p className="text-3xl" aria-hidden="true">🛡️</p>
          <p className="font-bold">{t('Thanks, the report was sent')}</p>
          <p className="text-sm text-muted">{t('Reports are private: the person is not told who reported them. A post reported by three different people is hidden at once, and every report is reviewed.')}</p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button variant="ghost" className="justify-center" onClick={close}>{t('Done')}</Button>
            <Button variant="danger" className="justify-center" onClick={onBlock}>{t('Block {name}', { name: post.authorName })}</Button>
          </div>
        </div>
      ) : !canReport ? (
        <p className="text-sm text-muted">{t('This post only exists on your phone, so there is nobody to report. You can delete it or block the person.')}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">{t('What is wrong with this post by {name}?', { name: post.authorName })}</p>
          <div role="radiogroup" aria-label={t('Reason')} className="space-y-1.5">
            {REPORT_REASONS.map((r) => (
              <button key={r} role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
                className={`w-full text-left rounded-xl px-4 py-2.5 text-sm ${reason === r ? 'bg-accent/15 ring-1 ring-accent font-semibold' : 'bg-surface-2'}`}>
                {t(REPORT_LABEL[r])}
              </button>
            ))}
          </div>
          <label className="block text-xs text-muted">
            {t('Anything we should know? (optional)')}
            <textarea rows={2} maxLength={MAX_REPORT_DETAILS} value={details} onChange={(e) => setDetails(e.target.value)} className="mt-1 w-full resize-none rounded-xl bg-surface-2 border border-line px-3 py-2 text-sm text-text" />
          </label>
          {reason === 'self_harm' && (
            <p className="text-xs rounded-xl bg-warn/10 text-warn px-3 py-2">{t('If someone is in danger right now, call 112. In Slovakia the free Linka detskej istoty is 116 111, day and night.')}</p>
          )}
          <Button className="w-full justify-center" disabled={!reason || busy} onClick={() => void send()}>{busy ? t('Sending…') : t('Send report')}</Button>
        </div>
      )}
    </Sheet>
  );
}
