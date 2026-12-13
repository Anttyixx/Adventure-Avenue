/**
 * Soft edges on scrolling areas: every part of a pop-up or the action panel that scrolls fades
 * out at its top and bottom, so what scrolls in and out of view does so gently instead of being
 * cut off in a hard line. Each fade shows only while there is more to see on that side (none at
 * the top until you scroll down, none at the bottom once you reach the end), and grows in over
 * the first few pixels of scrolling.
 *
 * `installScrollFades()` runs once at start-up and finds the scrolling areas by `SCROLLERS`
 * (plus anything with the `scroll-fade` class), so a new pop-up's scroll area only has to use
 * one of those classes. A box with a background of its own is never faded (its frame would fade
 * too): such a pop-up scrolls an inner part instead. A scroll area that isn't listed still gets its fades as soon as it is
 * scrolled (and dev builds warn about it, so it can be added to the list).
 */
import { IS_DEV_BUILD } from '../build';

/** How far the fade reaches into the scroll area at most (px). */
const FADE = 24;

/** The scrolling parts of pop-ups and the action panel. New ones: add `scroll-fade`, or list them here. */
const SCROLLERS = [
  '.scroll-fade',
  '.info-scroll',
  '.pv-body',
  '.pv-props',
  '.guide-page',
  '.pick-list',
  '.results',
  '.res-panels',
  '.wn-list',
  '.tx-props',
  '.coll-scroll',
  '.char-grid',
  '.su-rules',
  '.log-list',
  '.turn-body',
  '.arcade-stage',
].join(', ');

/** Where a scroll area that isn't listed is still given fades (pop-ups, panels and bars). */
const POPUPS = '.modal, .prompt-center, [role="dialog"], .log-panel, .snd-pop, .info-pop';

const tracked = new Set<HTMLElement>();
/** Boxes left alone (see `boxed`), so they are only checked once. */
const skipped = new WeakSet<HTMLElement>();
const sizes = new ResizeObserver((entries) => entries.forEach((e) => update(e.target as HTMLElement)));

/** Does the element scroll up and down (and have more than fits)? */
function scrolls(el: HTMLElement): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const y = getComputedStyle(el).overflowY;
  return y === 'auto' || y === 'scroll';
}

/** Set the element's fades from where it is scrolled to. */
function update(el: HTMLElement) {
  if (!el.isConnected) {
    tracked.delete(el);
    sizes.unobserve(el);
    return;
  }
  if (!scrolls(el)) {
    el.classList.remove('sfade');
    return;
  }
  const below = el.scrollHeight - el.clientHeight - el.scrollTop;
  el.style.setProperty('--fade-t', `${Math.max(0, Math.min(FADE, el.scrollTop))}px`);
  el.style.setProperty('--fade-b', `${Math.max(0, Math.min(FADE, below))}px`);
  el.classList.add('sfade');
}

/** Fading a box that draws its own background would fade its frame too: those are left alone. */
function boxed(el: HTMLElement) {
  const s = getComputedStyle(el);
  return s.backgroundImage !== 'none' || !/^rgba\(.*,\s*0\)$|^transparent$/.test(s.backgroundColor);
}

function track(el: HTMLElement) {
  if (tracked.has(el)) return update(el);
  if (skipped.has(el)) return;
  if (boxed(el)) {
    skipped.add(el);
    // Scroll something inside the box instead (as the character picker scrolls its grid).
    if (IS_DEV_BUILD && scrolls(el))
      console.warn('scroll-fade: a pop-up box scrolls itself; scroll an inner part', el);
    return;
  }
  tracked.add(el);
  sizes.observe(el);
  update(el);
}

let pending = 0;
/** After the page changes (at most every 150ms, so busy moments don't cost a layout each frame). */
function scan() {
  pending = 0;
  document.querySelectorAll<HTMLElement>(SCROLLERS).forEach(track);
  // Content that grew or shrank inside a scroll area doesn't resize it: check them all again.
  tracked.forEach(update);
}

/** Start fading the edges of every scrolling area in pop-ups and the action panel. */
export function installScrollFades() {
  new MutationObserver(() => {
    if (!pending) pending = window.setTimeout(scan, 150);
  }).observe(document.body, { childList: true, subtree: true });
  // Scroll events don't bubble, but they can be caught on the way down.
  document.addEventListener(
    'scroll',
    (e) => {
      const el = e.target;
      if (!(el instanceof HTMLElement)) return;
      if (tracked.has(el)) return update(el);
      if (!el.closest(POPUPS)) return;
      if (IS_DEV_BUILD)
        console.warn('scroll-fade: a pop-up scroll area without fades; give it the scroll-fade class', el);
      track(el);
    },
    { capture: true, passive: true },
  );
  scan();
}
