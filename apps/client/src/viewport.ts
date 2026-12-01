/**
 * Keeps the game filling the screen around the on-screen keyboard. On iPhones and iPads, closing
 * the keyboard can leave the screen's height stuck at its short, keyboard-open size: everything
 * squeezed into the top with a big empty band below. While stuck, Safari also reports the short
 * height as the screen's size, so this remembers the full height (per screen width, so turning
 * the device or split view gets its own) whenever no keyboard is up, and when the keyboard goes
 * away and the screen is still far shorter than that, sizes `#app` to the remembered height.
 */

/** A text box that brings up the keyboard. */
function isField(el: EventTarget | null): boolean {
  return (
    el instanceof HTMLElement &&
    (el.tagName === 'TEXTAREA' ||
      el.isContentEditable ||
      (el.tagName === 'INPUT' &&
        !/^(button|checkbox|radio|range|color|file|submit|reset|image)$/.test((el as HTMLInputElement).type)))
  );
}

/** A text box has focus (the keyboard may be up; on iPads it can also be hidden while it does). */
function typing() {
  return isField(document.activeElement);
}

/** Shorter than the remembered height by more than this: a keyboard's gap, not a toolbar's. */
const GAP = 120;

/** The full height for each screen width, measured while no keyboard was up. */
const full = new Map<number, number>();
/** The visible height at the last check, to notice the keyboard sliding away while typing. */
let last = 0;
let timers: number[] = [];

function measure() {
  const vv = window.visualViewport;
  return Math.round(Math.max(window.innerHeight, vv ? vv.height * vv.scale : 0));
}

/** Compares the screen with its remembered full height and fixes `#app` if it is stuck short. */
function check() {
  const app = document.getElementById('app');
  if (!app) return;
  const w = window.innerWidth;
  const h = measure();
  const best = full.get(w) ?? 0;
  // The visible area grew a lot while a text box kept focus: the keyboard was hidden (iPad).
  const hidden = typing() && last > 0 && h > last + GAP;
  last = h;
  if (h >= best - GAP && (!typing() || h >= best)) {
    // Not stuck (or a small real change, like Safari's toolbar): remember it and follow the screen.
    if (!typing() || h > best) full.set(w, h);
    app.style.height = '';
  } else if (!typing() || hidden) {
    // The keyboard is gone but the screen stayed short.
    app.style.height = `${best}px`;
  } else {
    // Typing with the keyboard up: let the game fit above it.
    app.style.height = '';
  }
  if (!typing()) {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = document.body.scrollTop = 0;
  }
}

/** Checks now and a few more times while the keyboard slides away and Safari settles. */
function settle() {
  timers.forEach(clearTimeout);
  check();
  timers = [80, 350, 800, 1500].map((t) => window.setTimeout(check, t));
}

/** Starts watching for the keyboard opening and closing (once, at start-up). */
export function keepViewportFull() {
  full.set(window.innerWidth, measure());
  last = measure();
  document.addEventListener('focusout', (e) => isField(e.target) && settle());
  document.addEventListener('focusin', (e) => isField(e.target) && settle());
  window.visualViewport?.addEventListener('resize', settle);
  window.addEventListener('resize', settle);
  window.addEventListener('orientationchange', settle);
}
