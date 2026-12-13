import { useEffect, useState } from 'react';
import { Trash2, Loader2 } from 'lucide-react';
import { CONFIRM_WORD, cloudAccount, confirmMatches, deleteEverything } from '../lib/accountDeletion';
import { useT } from '../lib/i18n';
import { haptic } from '../lib/haptics';
import { toast } from '../lib/toast';
import { Button } from './ui';

// What "Delete my account" removes, said plainly, then one deliberate step:
// type DELETE. Used in the You tab and on the public #/delete-account page.

export function DeleteAccountPanel({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [account, setAccount] = useState<{ email?: string; guest: boolean } | null | undefined>(undefined);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void cloudAccount().then((a) => { if (alive) setAccount(a); });
    return () => { alive = false; };
  }, []);

  async function run() {
    if (!confirmMatches(typed)) return;
    setBusy(true);
    const r = await deleteEverything();
    setBusy(false);
    if (r.cloud === 'failed') {
      toast(t('Your account could not be deleted right now. Nothing was removed: check your connection and try again.'), 'error');
      haptic('warning');
      return;
    }
    haptic('success');
    onDone();
  }

  return (
    <div className="space-y-3">
      <p className="text-sm">
        {account === undefined
          ? t('Checking for a cloud account…')
          : account
            ? account.guest
              ? t('This phone has a guest cloud account. It will be deleted together with everything on this phone.')
              : t('Signed in as {email}. That account will be deleted together with everything on this phone.', { email: account.email ?? '' })
            : t('There is no cloud account on this phone, so this deletes everything ForgeOS stored on this phone.')}
      </p>
      <ul className="text-xs text-muted space-y-1 list-disc pl-5">
        <li>{t('Your profile, workouts, sets, PRs, weigh-ins, food diary, plans, recipes and settings.')}</li>
        <li>{t('Your posts, reactions, friendships, duels, leaderboard place, feedback and cloud backup.')}</li>
        <li>{t('Routines you published in the marketplace.')}</li>
        <li>{t('It happens at once and cannot be undone. Export a backup first (You → Backup) if you want to keep a copy.')}</li>
      </ul>
      <p className="text-[11px] text-muted">{t('Reports you sent about other people are kept for up to 6 months without your name, so they can still be acted on.')}</p>
      <label className="block text-xs text-muted">
        {t('Type {word} to confirm', { word: CONFIRM_WORD })}
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" className="mt-1 w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm font-mono tracking-widest text-text" />
      </label>
      <Button variant="danger" className="w-full justify-center" disabled={!confirmMatches(typed) || busy || account === undefined} onClick={() => void run()}>
        <span className="flex items-center gap-2">{busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} {t('Delete my account and data')}</span>
      </Button>
    </div>
  );
}
