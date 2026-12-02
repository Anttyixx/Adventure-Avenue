/**
 * Moving between the menu screens (main menu, game setup, board collection): the old screen's
 * buttons and panels shrink away one after another, then the new screen's pop up in turn. The
 * town scene behind them stays where it is, so only the controls move.
 */
import { TIMING as T } from '../timing';

/** The parts of each screen that leave and arrive (not the scene behind them). */
const PARTS = [
  '.menu-top > *',
  '.menu-logo',
  '.menu-tag',
  '.menu-buttons > *',
  '.menu-rejoin',
  '.su-top > :not(.su-top-gap)',
  '.su-main > *',
  '.su-side > *',
  '.seat-bar',
  '.coll-grid > *',
].join(', ');

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The screen's parts on show, top to bottom then left to right (the order they move in). */
function partsOf(screen: Element): HTMLElement[] {
  return [...screen.querySelectorAll<HTMLElement>(PARTS)]
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
    })
    .slice(0, 24);
}

/** Only the first few wait their turn, so a screen with many parts still arrives quickly. */
const delayOf = (i: number, step: number) => Math.min(i, 8) * step;

/**
 * The screen showing now (in `app`) shrinks its parts away; resolves once they are gone. Taps
 * on it are ignored while it leaves.
 */
export function leaveScreen(app: HTMLElement): Promise<void> {
  const screen = app.firstElementChild as HTMLElement | null;
  if (!screen || reduced()) return Promise.resolve();
  screen.inert = true;
  const parts = partsOf(screen);
  if (!parts.length) return Promise.resolve();
  const runs = parts.map((el, i) =>
    el
      .animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(6px) scale(0.85)' },
        ],
        {
          duration: T.screenOut,
          delay: delayOf(i, T.screenStagger / 2),
          easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
          fill: 'forwards',
        },
      )
      .finished.catch(() => {}),
  );
  return Promise.all(runs).then(() => {});
}

/** The screen just opened in `app` pops its parts up one after another. */
export function enterScreen(app: HTMLElement) {
  const screen = app.lastElementChild as HTMLElement | null;
  if (!screen || reduced()) return;
  // After layout, so the parts are measured where they will sit.
  requestAnimationFrame(() =>
    partsOf(screen).forEach((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: 'translateY(10px) scale(0.85)' },
          { opacity: 1, transform: 'translateY(-2px) scale(1.03)', offset: 0.7 },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: T.screenIn,
          delay: delayOf(i, T.screenStagger),
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'backwards',
        },
      ),
    ),
  );
}

let busy = false;

/**
 * Leave the screen showing, then run `next` (which closes it and opens the next screen), then
 * pop the new screen in. A second tap while one is under way does nothing.
 */
export function swapScreen(app: HTMLElement, next: () => void) {
  if (busy) return;
  busy = true;
  void leaveScreen(app).then(() => {
    busy = false;
    next();
    enterScreen(app);
  });
}
