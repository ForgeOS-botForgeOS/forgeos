import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { TouchEvent } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { ScreenSkeleton } from './Skeleton';
import { useSettings } from '../state/settingsStore';
import { tabOrder } from '../lib/apprentice';
import { tabSwipeAllowed } from '../lib/swipeGuard';
import { commitsTab, followOffset, neighbour, tabIntent, travelDirection, type TabIntent } from '../lib/tabMotion';
import { haptic } from '../lib/haptics';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
/** How long to keep trying to return to a scroll spot while a screen loads. */
const RESTORE_TRIES = 30;
const KEEP_POSITIONS = 60;

interface Swipe { x: number; y: number; t: number; intent: TabIntent; dx: number }

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('ui-a11y');

/**
 * The scrolling page between the status bar and the tab bar. It owns the three
 * things every screen shares: the swipe between tabs (the page follows the
 * finger), the direction a new screen arrives from, and the scroll position,
 * which starts at the top on a new screen and is put back when you go back.
 */
export function AppMain() {
  const navigate = useNavigate();
  const location = useLocation();
  const navType = useNavigationType();
  const apprentice = useSettings((s) => s.apprentice);
  const tabs = useMemo(() => tabOrder(apprentice), [apprentice]);
  const main = useRef<HTMLElement>(null);
  const swipe = useRef<Swipe | null>(null);
  const positions = useRef(new Map<string, number>());
  // Plain hash links all share one history key, so the path is part of it.
  const spot = `${location.key}|${location.pathname}`;
  const previous = useRef({ path: location.pathname, spot });

  useLayoutEffect(() => {
    const el = main.current;
    const from = previous.current;
    if (!el) return;
    previous.current = { path: location.pathname, spot };
    // Only a search or a hash changed: the same screen, so leave it alone.
    if (from.path === location.pathname) return;

    const dir = travelDirection(tabs, from.path, location.pathname, navType === 'POP');
    // Read by the Tempo section wipes in index.css.
    document.documentElement.style.setProperty('--nav-dir', String(dir));
    el.style.transform = '';
    el.style.opacity = '';
    if (!calm()) {
      el.animate(
        [{ transform: `translateX(${dir * 28}px)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }],
        { duration: 240, easing: EASE_OUT },
      );
    }

    const wanted = navType === 'POP' ? positions.current.get(spot) ?? 0 : 0;
    el.scrollTop = wanted;
    if (wanted === 0) return;
    // The screen may still be loading and too short to scroll that far yet.
    let tries = 0;
    let raf = requestAnimationFrame(function again() {
      if (Math.abs(el.scrollTop - wanted) < 2 || ++tries > RESTORE_TRIES) return;
      el.scrollTop = wanted;
      raf = requestAnimationFrame(again);
    });
    return () => cancelAnimationFrame(raf);
  }, [location.pathname, spot, navType, tabs]);

  // Remember where this screen was scrolled to.
  useEffect(() => {
    const el = main.current;
    if (!el) return;
    const note = () => {
      if (previous.current.spot !== spot) return;
      const map = positions.current;
      map.delete(spot);
      map.set(spot, el.scrollTop);
      if (map.size > KEEP_POSITIONS) map.delete(map.keys().next().value as string);
    };
    el.addEventListener('scroll', note, { passive: true });
    return () => el.removeEventListener('scroll', note);
  }, [spot]);

  function springBack() {
    const el = main.current;
    swipe.current = null;
    if (!el || !el.style.transform) return;
    const from = el.style.transform;
    el.style.transform = '';
    el.style.opacity = '';
    el.animate([{ transform: from }, { transform: 'none' }], { duration: 260, easing: EASE_OUT });
  }

  function onTouchStart(e: TouchEvent<HTMLElement>) {
    if (e.touches.length !== 1) { springBack(); return; }
    // Inputs, sliders, sideways-scrolling rows and anything in a sheet or
    // dialog keep their own swipe (lib/swipeGuard: React bubbles touches out of
    // portals, which is how the workout's Favourites row switched tabs).
    const ok = tabs.includes(location.pathname)
      && tabSwipeAllowed(e.target as HTMLElement, e.currentTarget, (n) => getComputedStyle(n as unknown as Element).overflowX);
    swipe.current = ok ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp, intent: 'pending', dx: 0 } : null;
  }

  function onTouchMove(e: TouchEvent<HTMLElement>) {
    const s = swipe.current;
    const el = main.current;
    if (!s || !el) return;
    const dx = e.touches[0].clientX - s.x;
    if (s.intent === 'pending') {
      s.intent = tabIntent(dx, e.touches[0].clientY - s.y);
      if (s.intent === 'scroll') { swipe.current = null; return; }
      if (s.intent === 'pending') return;
    }
    s.dx = dx;
    if (calm()) return;
    const next = neighbour(tabs, location.pathname, dx);
    el.style.transform = `translateX(${followOffset(dx, next != null)}px)`;
    el.style.opacity = next ? String(Math.max(0.45, 1 - Math.abs(dx) / 420)) : '';
  }

  function onTouchEnd(e: TouchEvent<HTMLElement>) {
    const s = swipe.current;
    if (!s || s.intent !== 'swipe') { swipe.current = null; return; }
    const next = commitsTab(s.dx, e.timeStamp - s.t) ? neighbour(tabs, location.pathname, s.dx) : null;
    if (!next) { springBack(); return; }
    swipe.current = null;
    haptic('tap');
    navigate(next);
  }

  return (
    <main
      ref={main}
      className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain no-scrollbar"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={springBack}
    >
      <ErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<ScreenSkeleton />}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </main>
  );
}
