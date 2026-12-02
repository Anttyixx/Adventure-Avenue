/** Presentation-only timing and poses for a fresh game's bank entrance. */
import { K, type GameState } from '@aa/engine';
import { TIMING as T } from './timing';

export function openingPlayerPose(elapsed: number, index: number) {
  const local = elapsed - index * T.openingStagger;
  const progress = Math.max(0, Math.min(1, local / T.openingJump));
  return {
    visible: local >= 0,
    progress,
    travel: 1 - (1 - progress) ** 3,
    hop: Math.sin(progress * Math.PI) * 42,
    scale: Math.min(1, 0.25 + progress * 1.6),
  };
}

/** Cancellation also releases waits when a game is closed or replaced during its entrance. */
export function openingDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

/** Fade the real setup surface away over the new board, preserving its canvas artwork. */
export function fadeSetupScreen(app: HTMLElement, screen: HTMLElement | null) {
  if (!screen) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return screen.remove();
  screen.inert = true;
  screen.setAttribute('aria-hidden', 'true');
  screen.classList.add('setup-departing');
  app.append(screen);
  void screen
    .animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'scale(1.025)' },
      ],
      {
        duration: T.openingBoard,
        easing: 'ease-in-out',
        fill: 'forwards',
      },
    )
    .finished.catch(() => {})
    .finally(() => screen.remove());
}

/** Resolves when the iris starts opening on the new game (at once when there is none). */
let curtain: Promise<void> = Promise.resolve();
export function curtainOpen(): Promise<void> {
  return curtain;
}
/** Whether the iris is bringing in the game now (so the board needs no fade of its own). */
export let curtainUsed = false;

/**
 * Setup to game: the screen goes black from the edges in, closing to a circle in the middle
 * over the setup screen; then the circle opens again on the new game's board. The setup screen
 * stays on top (moved out of `app`) until the screen is black.
 */
export function irisToGame(screen: HTMLElement | null) {
  if (!screen) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    curtainUsed = false;
    return screen.remove();
  }
  screen.inert = true;
  screen.setAttribute('aria-hidden', 'true');
  screen.classList.add('setup-departing');
  document.body.append(screen);
  const hole = document.createElement('div');
  hole.className = 'iris-hole';
  const iris = document.createElement('div');
  iris.className = 'iris';
  iris.append(hole);
  document.body.append(iris);
  curtainUsed = true;
  // The hole's size, drawn each frame (its black surround is a fixed shadow, so it can't scale).
  const full = () => Math.hypot(innerWidth, innerHeight) + 40;
  const run = (from: number, to: number, ms: number, ease: (k: number) => number) =>
    new Promise<void>((resolve) => {
      const t0 = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        const d = full() * (from + (to - from) * ease(k));
        hole.style.width = hole.style.height = `${d}px`;
        if (k < 1) requestAnimationFrame(tick);
        else resolve();
      };
      tick();
    });
  let open!: () => void;
  curtain = new Promise<void>((r) => (open = r));
  void (async () => {
    await run(1, 0, T.irisClose, (k) => k * k * k);
    screen.remove();
    await new Promise((r) => setTimeout(r, T.irisHold));
    open();
    await run(0, 1, T.irisOpen, (k) => 1 - (1 - k) ** 3);
    iris.remove();
    curtain = Promise.resolve();
    curtainUsed = false;
  })();
}

/**
 * The dice shown in the roll for turn order, first player first: one different number each,
 * highest first, so the numbers explain the order the game already set. Picked from the game's
 * random state as it starts, only read (drawing from `G.rng` would change the game), so every
 * device online shows the same.
 */
export function orderRolls(G: GameState): { pid: number; value: number }[] {
  const order = (G.order.length ? G.order : G.players.map((p) => p.id)).filter(
    (id) => !G.players[id].bankrupt,
  );
  let x = G.rng >>> 0 || 1;
  const next = () => {
    // xorshift: a small repeatable shuffle.
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
  const faces = Array.from({ length: K.dieSides }, (_, i) => i + 1);
  for (let i = faces.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [faces[i], faces[j]] = [faces[j], faces[i]];
  }
  const values = faces.slice(0, order.length).sort((a, b) => b - a);
  return order.map((pid, i) => ({ pid, value: values[i] ?? 1 }));
}
