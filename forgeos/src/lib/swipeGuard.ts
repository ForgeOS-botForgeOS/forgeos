// Should a horizontal swipe that started on `target` switch tabs?
//
// The tab swipe listens on AppShell's <main>. React bubbles touch events
// through portals, so a swipe inside a Sheet (the exercise picker during a
// workout, the meal review…) reached it even though the sheet is drawn outside
// <main> — sliding the Favourites row moved you to the next tab. Swipes on any
// row that scrolls sideways, and on anything inside a dialog, belong to that
// element, never to the tab bar.

/** The bits of an Element this needs: small, so it can be tested without a DOM. */
export interface SwipeNode {
  parentElement: SwipeNode | null;
  matches(selector: string): boolean;
  scrollWidth: number;
  clientWidth: number;
}

const OWN_GESTURE = 'input, textarea, select, [role="slider"], [data-noswipe], [role="dialog"], [aria-modal="true"]';

/**
 * @param target  where the touch started
 * @param root    the element that owns the tab swipe (AppShell's <main>)
 * @param overflowX  computed overflow-x of a node ('auto' | 'scroll' | 'visible' | 'hidden'…)
 */
export function tabSwipeAllowed(target: SwipeNode | null, root: SwipeNode, overflowX: (n: SwipeNode) => string): boolean {
  let insideRoot = false;
  for (let n = target; n; n = n.parentElement) {
    if (n === root) { insideRoot = true; break; }
    if (n.matches(OWN_GESTURE)) return false;
    const ox = overflowX(n);
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 1) return false;
  }
  // Not a DOM descendant of <main>: a portal (sheet, story, dialog) on top of it.
  return insideRoot;
}
