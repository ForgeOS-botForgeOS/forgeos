import { useEffect } from 'react';

/**
 * Keeps the screen on while `on` is true (Screen Wake Lock API). The system
 * drops the lock whenever the app goes to the background, so it is asked for
 * again on return. Where it is unsupported or refused, the phone just locks as
 * usual: nothing depends on it.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (ended) void got.release();
        else lock = got;
      } catch {
        /* battery saver or no permission: the screen locks as usual */
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}
