/**
 * Keeps the game at the full screen height while the on-screen keyboard comes and goes: the
 * keyboard slides up over the game instead of squeezing it. On iPhones and iPads the browser
 * shrinks the page while the keyboard is up and can leave it stuck at that short size once the
 * keyboard closes (everything squeezed into the top, a big empty band below), and for a while it
 * even reports the short height as the screen's size. So `#app` is never sized by the browser's
 * "fill the screen" (`inset: 0`) but always given a height in pixels: the full height measured
 * while no text box was being typed in (remembered per screen width, so turning the device or
 * split view gets its own). Around typing, a shorter screen is ignored; only a screen that
 * changes size well away from any typing (a real window resize) is followed.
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

/** How long after a text box gains or loses focus a shorter screen still counts as the keyboard. */
const KEYBOARD_SETTLE_MS = 2500;

/** The full height for each screen width, measured while no keyboard was up. */
const full = new Map<number, number>();
/** When a text box last gained or lost focus. */
let fieldAt = 0;
let timers: number[] = [];

function measure() {
  const vv = window.visualViewport;
  return Math.round(Math.max(window.innerHeight, vv ? vv.height * vv.scale : 0));
}

/**
 * Sizes `#app` to the full height (never the keyboard-shortened one). `resized`: the window
 * itself reported a new size; only then, well away from typing, may the game get shorter (Safari
 * can keep reporting the stuck short height long after the keyboard closed).
 */
function check(resized = false) {
  const app = document.getElementById('app');
  if (!app) return;
  const w = window.innerWidth;
  const h = measure();
  const best = full.get(w) ?? 0;
  const nearTyping = typing() || performance.now() - fieldAt < KEYBOARD_SETTLE_MS;
  // A real resize away from typing is the truth (it can shrink the game too); otherwise the
  // height can only grow (the keyboard shrinks the screen, or leaves it stuck short).
  const height = resized && !nearTyping ? h : Math.max(best, h);
  full.set(w, height);
  app.style.height = `${height}px`;
  app.style.bottom = 'auto';
  if (!typing()) {
    // The browser may have slid the page up to show the text box: put it back.
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = document.body.scrollTop = 0;
  }
}

/** Checks now and a few more times while the keyboard slides away and Safari settles. */
function settle(resized = false) {
  timers.forEach(clearTimeout);
  check(resized);
  timers = [80, 350, 800, 1500].map((t) => window.setTimeout(() => check(), t));
}

/** A text box gained or lost focus: the keyboard is coming or going. */
function onField(e: Event) {
  if (!isField(e.target)) return;
  fieldAt = performance.now();
  settle();
}

/** Starts watching for the keyboard opening and closing (once, at start-up). */
export function keepViewportFull() {
  full.set(window.innerWidth, measure());
  check(true);
  document.addEventListener('focusin', onField);
  document.addEventListener('focusout', onField);
  window.visualViewport?.addEventListener('resize', () => settle(true));
  window.addEventListener('resize', () => settle(true));
  window.addEventListener('orientationchange', () => settle(true));
}

let probe: HTMLElement | null = null;

/**
 * How far the screen reaches below the game (px): on iPads and iPhones the browser can report a
 * window height that stops above the curved bottom edge (the home bar), and tints the strip
 * below with the page's edge color. The board draws on into it so the game reaches the bottom.
 * Measured against the large viewport (`100lvh`) and the bottom safe area.
 */
export function screenBelow(app: HTMLElement): number {
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;' +
      'padding-bottom:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
    document.body.append(probe);
  }
  const big = probe.offsetHeight - parseFloat(getComputedStyle(probe).paddingBottom || '0');
  const safe = parseFloat(getComputedStyle(probe).paddingBottom || '0');
  const bottom = app.getBoundingClientRect().bottom;
  return Math.max(0, Math.round(Math.max(big - bottom, 0) + safe));
}
