import { useEffect, useState } from 'react';
import { ShieldCheck, LogIn } from 'lucide-react';
import { Card, Button } from '../components/ui';
import { DeleteAccountPanel } from '../components/DeleteAccount';
import { cloudAccount, rememberReturnTo } from '../lib/accountDeletion';
import { isBackendLive, signInWithEmail, signInWithOAuth } from '../lib/supabase';
import { useT } from '../lib/i18n';
import { toast } from '../lib/toast';

// The web page Google Play asks for: delete a ForgeOS account without the app.
// Public (outside onboarding). Sign in here with the same login, then the same
// one-step deletion as in the app. Linked from public/delete-account.html.

export default function DeleteAccountPage() {
  const t = useT();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // On the website a guest session is the throwaway one the site opened for
  // this visit, not the account someone came here to delete: ask for a sign-in.
  useEffect(() => {
    let alive = true;
    void cloudAccount().then((a) => { if (alive) setSignedIn(!!a && !a.guest); });
    return () => { alive = false; };
  }, []);

  async function emailSignIn() {
    setBusy(true);
    const r = await signInWithEmail(email.trim(), password);
    setBusy(false);
    if ('error' in r && r.error) { toast(t('Sign-in failed: check the email and password.'), 'error'); return; }
    setSignedIn(true);
  }
  async function googleSignIn() {
    // Google returns to the site root; this brings the user back to this page.
    rememberReturnTo('#/delete-account');
    const r = await signInWithOAuth('google');
    if ('error' in r && r.error) toast(t('Google sign-in is not available right now.'), 'error');
  }

  return (
    <div className="px-4 pt-10 pb-12 space-y-4 max-w-md mx-auto">
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-[0.25em] text-muted">ForgeOS</p>
        <h1 className="text-2xl font-black">{t('Delete your account')}</h1>
        <p className="text-sm text-muted">{t('Deletes your ForgeOS account and every piece of data stored for it, straight away. You can do the same in the app: You → Delete my account and data.')}</p>
      </div>

      {done ? (
        <Card className="text-center space-y-2 py-6">
          <ShieldCheck size={30} className="mx-auto text-success" />
          <p className="font-bold">{t('Your account and data are deleted.')}</p>
          <p className="text-xs text-muted">{t('If ForgeOS is still installed on a phone, uninstall it or use Delete my account there to clear that phone too.')}</p>
        </Card>
      ) : signedIn === false && isBackendLive ? (
        <Card className="space-y-3">
          <p className="text-sm font-semibold flex items-center gap-2"><LogIn size={15} /> {t('First, sign in with the account to delete')}</p>
          <Button variant="ghost" className="w-full justify-center" onClick={() => void googleSignIn()}>{t('Continue with Google')}</Button>
          <div className="text-center text-[11px] text-muted">{t('or with email')}</div>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('Email')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('Password')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
          <Button className="w-full justify-center" disabled={busy || !email.includes('@') || password.length < 6} onClick={() => void emailSignIn()}>{t('Sign in')}</Button>
          <p className="text-[11px] text-muted">{t('Used ForgeOS only as a guest, without signing in? Then the account lives on your phone: open the app and use You → Delete my account and data.')}</p>
        </Card>
      ) : signedIn === null ? (
        <p className="text-sm text-muted">{t('Checking…')}</p>
      ) : (
        <Card><DeleteAccountPanel onDone={() => setDone(true)} /></Card>
      )}

      <p className="text-center text-[11px] text-muted">
        <a href={`${import.meta.env.BASE_URL}privacy.html`} className="underline">{t('Privacy')}</a>
        {' · '}
        <a href={`${import.meta.env.BASE_URL}delete-account.html`} className="underline">{t('What gets deleted, and how long anything is kept')}</a>
      </p>
    </div>
  );
}
