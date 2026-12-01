/**
 * Keeps the game filling the screen around the on-screen keyboard. On iPhones and iPads, closing
 * the keyboard can leave the page scrolled or the screen's height stuck at its short,
 * keyboard-open size: everything squeezed into the top with a big empty band below. So whenever a
 * text box loses focus (or the visible area grows back), the page scrolls back to the top and
 * `#app` is sized to the full visible height again, a few times while Safari settles.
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

/** The keyboard is (probably) up: leave the page alone while the player types. */
function typing() {
  return isField(document.activeElement);
}

let timers: number[] = [];

/** Puts the page back to the top and full height, now and twice more as the keyboard slides away. */
function settle() {
  timers.forEach(clearTimeout);
  timers = [60, 350, 800].map((t) =>
    window.setTimeout(() => {
      if (typing()) return;
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = document.body.scrollTop = 0;
      const app = document.getElementById('app');
      if (!app) return;
      const full = Math.round(
        Math.max(
          window.innerHeight,
          window.visualViewport?.height ?? 0,
          document.documentElement.clientHeight,
        ),
      );
      // Sized explicitly only while it is stuck short; otherwise it follows the screen as usual.
      app.style.height = app.clientHeight < full - 2 ? `${full}px` : '';
    }, t),
  );
}

/** Starts watching for the keyboard closing (once, at start-up). */
export function keepViewportFull() {
  document.addEventListener('focusout', (e) => {
    if (isField(e.target)) settle();
  });
  window.visualViewport?.addEventListener('resize', () => {
    if (!typing()) settle();
  });
  // A turn of the device: drop any fixed height so the screen takes its new size.
  window.addEventListener('orientationchange', () => {
    const app = document.getElementById('app');
    if (app) app.style.height = '';
    settle();
  });
}
