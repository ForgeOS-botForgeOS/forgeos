import { isBackendLive, signOutEverywhere, supabase } from './supabase';

// "Delete my account" — in the app (You tab) and on the website
// (#/delete-account, linked from public/delete-account.html), as Google Play
// requires. One database call removes the account and everything stored for
// it (public.delete_my_account: every user table cascades from auth.users);
// then everything ForgeOS kept on this device is wiped too.

/** The confirmation word the user must type: a deliberate act, not a slip. */
export const CONFIRM_WORD = 'DELETE';

export function confirmMatches(typed: string): boolean {
  return typed.trim().toUpperCase() === CONFIRM_WORD;
}

/** Every key ForgeOS writes to this device's storage (all start with "forge-"). */
export function forgeKeys(keys: readonly string[]): string[] {
  return keys.filter((k) => k.startsWith('forge-') || k.startsWith('forge:'));
}

export type DeleteResult = { cloud: 'deleted' | 'none' | 'failed'; localKeys: number };

/** Is there a signed-in (or guest) cloud account on this device right now? */
export async function cloudAccount(): Promise<{ id: string; email?: string; guest: boolean } | null> {
  if (!isBackendLive || !supabase) return null;
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { id: data.user.id, email: data.user.email ?? undefined, guest: !!data.user.is_anonymous };
}

function wipeDevice(): number {
  let n = 0;
  for (const store of [localStorage, sessionStorage]) {
    try {
      const keys = forgeKeys(Array.from({ length: store.length }, (_, i) => store.key(i) ?? ''));
      keys.forEach((k) => store.removeItem(k));
      n += keys.length;
    } catch { /* storage blocked: nothing to wipe */ }
  }
  return n;
}

/**
 * Deletes the cloud account (if there is one) and then everything on the
 * device. If the cloud step fails, nothing local is touched, so the user can
 * simply try again instead of ending up with an orphaned cloud account.
 */
export async function deleteEverything(): Promise<DeleteResult> {
  const account = await cloudAccount();
  if (account && supabase) {
    const { error } = await supabase.rpc('delete_my_account');
    if (error) return { cloud: 'failed', localKeys: 0 };
  }
  await signOutEverywhere();
  const localKeys = wipeDevice();
  return { cloud: account ? 'deleted' : 'none', localKeys };
}

// Google sign-in on the website returns to the site root. The delete-account
// page remembers itself first, and the app jumps back to it on return. Only
// that one page is allowed, so this can never become an open redirect.
const RETURN_KEY = 'forge-return-to';
const RETURN_OK = new Set(['#/delete-account']);

export function rememberReturnTo(hash: string): void {
  if (!RETURN_OK.has(hash)) return;
  try { sessionStorage.setItem(RETURN_KEY, hash); } catch { /* fine */ }
}

export function takeReturnTo(): string | null {
  try {
    const v = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return v && RETURN_OK.has(v) ? v : null;
  } catch {
    return null;
  }
}
