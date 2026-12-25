/**
 * The dev menu's speed readout: frames a second, the slowest frame of the last two seconds, and how
 * the board is being drawn. A small label at the top of the screen that stays on (on this device)
 * until it is turned off again, so a real phone can be measured while playing.
 */
import { h } from './dom';

const KEY = 'aa-speed-meter';
const DRAWING_KEY = 'aa-board-drawing';

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* storage is blocked: the choice lasts until the page closes */
  }
};

let stop: (() => void) | null = null;

export const speedMeterOn = () => stop != null;

export function toggleSpeedMeter() {
  if (stop) stop();
  else start();
  write(KEY, stop ? '1' : null);
}

/** Show the readout again if it was left on. */
export function restoreSpeedMeter() {
  if (read(KEY) && !stop) start();
}

/** Whether the board is made to draw without the graphics card, to compare the two. */
export const plainDrawing = () => read(DRAWING_KEY) === 'canvas';
export const setPlainDrawing = (on: boolean) => write(DRAWING_KEY, on ? 'canvas' : null);

function start() {
  const label = h('div', { class: 'speed-meter' }, '…');
  document.body.append(label);
  let frames: number[] = [];
  let last = performance.now();
  let raf = 0;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    frames.push(now - last);
    last = now;
  };
  raf = requestAnimationFrame(tick);
  const timer = window.setInterval(() => {
    // Off screen, the browser draws nothing: no reading.
    if (document.hidden || !frames.length) return void (frames = []);
    const total = frames.reduce((a, b) => a + b, 0);
    const slow = Math.round(Math.max(...frames));
    const board = (window as { __aaGame?: { board: { gl: unknown; dpr: number } } }).__aaGame?.board;
    label.textContent = [
      `${Math.round((1000 * frames.length) / total)} fps`,
      `slowest ${slow} ms`,
      board ? `${board.gl ? 'WebGL' : 'Canvas'} ${board.dpr}x` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    frames = [];
  }, 2000);
  stop = () => {
    cancelAnimationFrame(raf);
    clearInterval(timer);
    label.remove();
    stop = null;
  };
}
