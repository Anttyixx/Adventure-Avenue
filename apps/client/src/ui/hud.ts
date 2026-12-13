import { StatusMessages } from './status-messages';
/**
 * Dark-glass overlays floating over the board: info chip, toolbar (zoom chip, Game log, Music, Menu),
 * action bar (the status line when no options are up), Game log button (expands into the log),
 * player cards, the info pop-up (game, stocks and players), menu pop-up, tooltip, modals
 * and banners. HotSeat (host.ts) drives it; `prompt()` is how most human decisions are asked.
 */
import {
  CARDS,
  cardText,
  PLAYER_COLORS,
  allies,
  K,
  SUITS,
  canPromote,
  cpuLevelName,
  cpuStyleName,
  dominated,
  shopsClosed,
  maxValue,
  teammate,
  netWorth,
  ranking,
  squareFee,
  stockPrice,
  type GameState,
  type Player,
  type Square,
} from '@aa/engine';
import { paintSquare, squareCenter, type BoardView, type PortalGate } from '../board';
import { closeSoundPopover, soundButton } from './soundpanel';
import {
  BUILDING_INFO,
  buildingLandingLabel,
  feeRaised,
  motelFee,
  shortName,
  squareInfo,
  squareName,
  mateLabel,
  teamChip,
  teamColorName,
} from '../names';
import { suitIconURL, wildIconURL } from '../icons';
import { bodyURL, portraitURL } from '../sprites';
import { nameText } from './marquee';
import { goalText } from './overview';
import { buttonLabel, clear, fmt, h } from './dom';
import { coinify } from '../coins';
import { POP_OUT } from './motion';
import { TIMING as T } from '../timing';
import { liveTurnKey, logView, namesInColor, turnKeys, type IconKind } from './log';
import { InfoPopup, type InfoPage } from './info';
import { miniDie } from './teamdice';
import { playerEffects, statusLines, statusSparkles } from './effects';
import { StatusChip } from './status-chip';

export interface PromptButton<T> {
  label: string;
  value: T;
  main?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  hover?: (on: boolean) => void;
  /** A picture above the label (e.g. a building), making it a picture button. */
  icon?: string;
  /** Shown on hover: what the option does. */
  title?: string;
  /** A red button (saying no to something costly). */
  danger?: boolean;
  /** A small line under a picture button's label (e.g. its price). */
  note?: string;
  /**
   * A second, smaller line under a plain button's label: what the choice costs or brings
   * ("Price 391G", "You gain +200G"). The price sits on the button, never in a box inside it.
   */
  sub?: string;
  /** The turn's big main button (Roll, Ready to roll): larger, with a die before its label. */
  big?: boolean;
  /** Called with the button once it is built (e.g. to enable it later without a new prompt). */
  ref?: (el: HTMLButtonElement) => void;
}

/** The die drawn on the big Roll button, in the button's dark text color. */
const ROLL_DIE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.5" fill="currentColor"/></svg>';

/** The main button always goes last, at the right end of the bar; the others keep their order. */
export function mainLast<T>(buttons: PromptButton<T>[]): PromptButton<T>[] {
  return [...buttons.filter((b) => !b.main), ...buttons.filter((b) => b.main)];
}

export interface HudCallbacks {
  onToggleFast(): void;
  /** Leave the game (already confirmed by the player). */
  onQuit(): void;
  onGuide(): void;
  /** The menu opened (true) or closed: returns whether the game is paused while it is open. */
  onPause?(open: boolean): boolean;
  /** The question to confirm quitting with, or null to quit without asking (game over). */
  quitQuestion?(): string | null;
  /** The people playing on this device, for the menu's Auto play switches (`on`: a bot plays for them). */
  autoPlayers?(): { pid: number; name: string; on: boolean }[];
  /** Turn Auto play on or off for one of them. */
  onToggleAuto?(pid: number): void;
}

/** The narrowest a centered action bar may get before it moves to the bottom left corner. */
const AB_CENTER_MIN = 520;

/** The zoom chip's tooltip for each zoom mode. */
const ZOOM_TITLES = {
  free: 'Free zoom: scroll, pinch or - / +. Tap to zoom back in.',
  auto: 'Auto zoom: the game is showing part of the board. You can still zoom; tap to reset.',
  locked: 'Locked zoom: the game is showing something. Your zoom comes back in a moment.',
};

/** A status line's text with names in their colors; a trailing "..." becomes three bouncing dots. */
function statusText(G: GameState | undefined, text: string): (string | HTMLElement)[] {
  const waiting = text.endsWith('...');
  const parts = namesInColor(G, waiting ? text.slice(0, -3) : text);
  if (waiting) parts.push(h('span', { class: 'ab-dots', 'aria-label': '...' }, h('i'), h('i'), h('i')));
  return parts;
}

/**
 * How long an emptied action bar waits for its next message (most come at once) before morphing
 * to a fresh "Rosa's turn..." line instead: it is never left empty and blank.
 */
const ASK_EMPTY_HOLD = 40;
/** How long the action bar takes to resize (morph) between two contents. */
const ASK_MORPH_MS = 520;

/** How long the action bar takes to grow into a full-screen pop-up, and to shrink back. */
/** The player asked for reduced motion. */
const STILL_MOTION = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const GROW_MS = 440;
const SHRINK_MS = 420;
/**
 * The bounce of a resize (the bar's own, and into the panel and back): it winds up the other way
 * by `wind` of the change as it starts (reached at `windAt` of the time), goes `over` past the end
 * (at `overAt`) and settles back, all scaled to how far it moves.
 */
const BOUNCE = { wind: 0.04, windAt: 0.13, over: 0.06, overAt: 0.7 };
type Box = { left: number; top: number; width: number; height: number };
/**
 * The keyframes of a bouncy resize from `a` to `b` (`BOUNCE`). `frame` turns a box into a
 * keyframe; `fit` may keep the in-between boxes in bounds.
 */
function bounceFrames(a: Box, b: Box, frame: (r: Box) => Keyframe, fit = (r: Box) => r): Keyframe[] {
  const at = (t: number) =>
    fit({
      left: a.left + (b.left - a.left) * t,
      top: a.top + (b.top - a.top) * t,
      width: Math.max(0, a.width + (b.width - a.width) * t),
      height: Math.max(0, a.height + (b.height - a.height) * t),
    });
  return [
    { ...frame(a), easing: 'cubic-bezier(0.4, 0, 0.6, 1)' },
    { ...frame(at(-BOUNCE.wind)), offset: BOUNCE.windAt, easing: 'cubic-bezier(0.25, 0.5, 0.3, 1)' },
    { ...frame(at(1 + BOUNCE.over)), offset: BOUNCE.overAt, easing: 'cubic-bezier(0.45, 0, 0.5, 1)' },
    frame(b),
  ];
}
/**
 * Screens where pop-ups (the stock market, the venture board, arcade games, a player's page) grow
 * out of the action bar to fill the screen instead of sitting above it: phones in landscape and
 * small tablets or windows, where a pop-up and the bar beside the player cards would be squeezed
 * (checked at 667x375 to 1024x640). Laptops and bigger tablets (1024x768, 1280x720 and up) keep
 * the pop-up and the bar apart.
 */
export function growScreen(W: number, H: number) {
  return growTest.any || H <= 540 || (W < 1100 && H < 700);
}
/** The UI Lab can grow the bar on any screen, to try it on a computer. */
export const growTest = { any: false };
/** How long new action bar text waits while the bar resizes (it is nearly full size by then). */
const ASK_WAVE_WAIT = 200;
/** Buttons wait until the bar has nearly finished resizing, then pop in. */
const ASK_BUTTONS_WAIT = 480;
/** Pieces the wave moves whole, never split into letters. */
const WAVE_UNIT = '.dot, .log-icon, .ab-dots, .gc, .fact, .btn, img, svg, .bp-card, .bp-det';
/** Text that waves in letter by letter. */
const WAVE_TEXT = '.tick-text, .rich-title, .prompt-text:not(.rich), .bp-title';
/** Wrappers the wave looks inside; anything else in the bar moves as one piece. */
const WAVE_OPEN =
  '.ask-content, .prompt-text, .ask-status, .rich-body, .facts, .btn-row, .bp, .bp-panel, .bp-cards, .bp-actions';
/** Never animated by the wave. */
const WAVE_SKIP = '.ask-leaving';

/**
 * The pieces of the action bar's content in reading order, for the wave: each letter of its text
 * (wrapped in `.wv`, inside a `.wv-word` that keeps words together) and each whole piece (icon,
 * coin, ticket, button: `.wv-unit`). Money is turned into coins first, so "340G" is not split
 * before it can become "340" and a coin.
 */
function waveUnits(root: HTMLElement, text = root.matches(WAVE_TEXT)): Element[] {
  coinify(root);
  const units: Element[] = [];
  const split = (node: Text) => {
    const frag = document.createDocumentFragment();
    for (const part of node.data.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        frag.append(part);
        continue;
      }
      const word = h('span', { class: 'wv-word' });
      for (const ch of part) {
        const s = h('span', { class: 'wv' }, ch);
        word.append(s);
        units.push(s);
      }
      frag.append(word);
    }
    node.replaceWith(frag);
  };
  const visit = (el: Element, text: boolean) => {
    for (const child of [...el.childNodes]) {
      if (child instanceof Text) {
        if (text && child.data.trim()) split(child);
        continue;
      }
      if (!(child instanceof Element) || child.matches(WAVE_SKIP)) continue;
      // Already split (prepared before the bar measured itself): reuse the pieces.
      if (child.classList.contains('wv') || child.classList.contains('wv-unit')) {
        units.push(child);
        continue;
      }
      if (child.matches(WAVE_UNIT)) {
        child.classList.add('wv-unit');
        units.push(child);
      } else if (text || child.matches(WAVE_TEXT)) visit(child, true);
      else if (child.matches(WAVE_OPEN)) visit(child, false);
      else {
        child.classList.add('wv-unit');
        units.push(child);
      }
    }
  };
  visit(root, text);
  return units;
}

/**
 * New content arrives as a quick bouncy wave: each letter and piece rises in with a small
 * overshoot, one just after another (the whole wave takes at most about 0.35s).
 */
function waveIn(root: HTMLElement, delay = 0, buttonsAt = 0, text?: boolean) {
  const units = waveUnits(root, text);
  if (!units.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const buttons = units.filter((u) => u.matches('.btn'));
  const rest = units.filter((u) => !u.matches('.btn'));
  const step = Math.min(12, 340 / Math.max(1, rest.length));
  // Each piece ends at its own opacity, so a disabled button or a sold-out card is dim from the
  // moment it appears (never bright for a moment, then dimmed).
  const own = (u: Element) => parseFloat(getComputedStyle(u).opacity) || 1;
  rest.forEach((u, i) =>
    u.animate(
      [
        { opacity: 0, transform: 'translateY(6px) scale(0.85)' },
        { opacity: own(u), transform: 'translateY(-2px) scale(1.04)', offset: 0.6 },
        { opacity: own(u), transform: 'none' },
      ],
      {
        duration: 300,
        delay: delay + i * step,
        easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)',
        fill: 'backwards',
      },
    ),
  );
  // Buttons pop in one after another: once the bar is done resizing, or right after the text
  // when it doesn't resize.
  const start = Math.max(buttonsAt, delay + Math.min(rest.length * step, 150));
  buttons.forEach((u, i) =>
    u.animate(
      [
        { opacity: 0, transform: 'translateY(8px) scale(0.6)' },
        { opacity: own(u), transform: 'translateY(-3px) scale(1.08)', offset: 0.6 },
        { opacity: own(u), transform: 'none' },
      ],
      { duration: 340, delay: start + i * 55, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)', fill: 'backwards' },
    ),
  );
}

/**
 * Wave new text into a part of the action bar that changes on its own (the building picker's
 * details): every letter in it rises in, as when the bar's content changes.
 */
export function waveText(el: HTMLElement) {
  waveIn(el, 0, 0, true);
}

/** Old content leaves as a fast wave (lifting and fading); returns when it is done (ms). */
function waveOut(layer: HTMLElement): number {
  const units = [...layer.querySelectorAll('.wv, .wv-unit')];
  const parts = units.length ? units : [...layer.children];
  const step = Math.min(6, 110 / Math.max(1, parts.length));
  parts.forEach((u, i) =>
    u.animate(
      // Buttons shrink away; letters and other pieces lift and fade.
      u.matches('.btn')
        ? [
            { opacity: 1, transform: 'none' },
            { opacity: 1, transform: 'scale(1.06)', offset: 0.3 },
            { opacity: 0, transform: 'scale(0.6)' },
          ]
        : [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translateY(-6px) scale(0.9)' },
          ],
      { duration: u.matches('.btn') ? 170 : 140, delay: i * step, easing: 'ease-in', fill: 'forwards' },
    ),
  );
  return 170 + parts.length * step + 40;
}

/** What a pop-up's Back button returns to, for the line beside it ("Back to card": the card). */
function peekThing(back: string): string {
  const what = back.replace(/^Back to /i, '').toLowerCase();
  const names: Record<string, string> = {
    card: 'The venture card',
    game: 'The game',
    info: 'The player page',
    stocks: 'The stock market',
    properties: 'The properties',
  };
  return names[what] ?? 'The pop-up';
}

/** A bar's pieces copied where they were, to wave out after the bar has changed (`leaveCopy`). */
type BarCopy = { el: HTMLElement; r: DOMRect }[];

/** Copy what the bar shows now, where it is on screen, so it can still wave out once replaced. */
function copyBar(bar: HTMLElement): BarCopy {
  if (!bar.classList.contains('show') || bar.hidden) return [];
  const out: BarCopy = [];
  for (const c of bar.children) {
    if (!(c instanceof HTMLElement) || c.classList.contains('ask-leaving')) continue;
    const r = c.getBoundingClientRect();
    if (r.width < 1) continue;
    out.push({ el: c.cloneNode(true) as HTMLElement, r });
  }
  return out;
}

/**
 * Wave the copied pieces out inside `bar`, pinned where they were (`box`: the bar's rect when they
 * were copied; they hang from its bottom left, like `Hud.leaveAsk`'s).
 */
function leaveCopy(bar: HTMLElement, copy: BarCopy, box: DOMRect) {
  if (!copy.length) return;
  const layer = h('div', { class: 'ask-leaving from-left', 'aria-hidden': 'true', inert: '' });
  const style = getComputedStyle(bar);
  const ax = box.left + (parseFloat(style.borderLeftWidth) || 0);
  const ay = box.bottom - (parseFloat(style.borderBottomWidth) || 0);
  for (const { el, r } of copy) {
    Object.assign(el.style, {
      position: 'absolute',
      margin: '0',
      left: `${r.left - ax}px`,
      top: `${r.top - ay}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
    layer.append(el);
  }
  bar.append(layer);
  window.setTimeout(() => layer.remove(), waveOut(layer));
}

/** How open the action panel is (0 to 1) when its pop-up's pieces start popping in. */
const PART_IN_AT = 0.9;
/** Over how long (ms) the pieces start, one after another. */
const PART_IN_SPREAD = 240;
/** How long (ms) each piece takes to pop in. */
const PART_IN_MS = 560;

/**
 * When a `bounceFrames` resize lasting `ms` is `t` of the way there (0 to 1), in ms. (Its main
 * stretch eases out, so it gets far fast: roughly the inverse of that curve.)
 */
function bounceTime(t: number, ms: number) {
  const y = Math.min(1, Math.max(0, (t + BOUNCE.wind) / (1 + BOUNCE.wind + BOUNCE.over)));
  const x = 1 - Math.sqrt(1 - y);
  return (BOUNCE.windAt + (BOUNCE.overAt - BOUNCE.windAt) * x) * ms;
}

/**
 * How far (0 to 1) an edge going from `a` to `b` has to go to reach `at`; `still` when the edge
 * doesn't move.
 */
const edgeReach = (a: number, b: number, at: number, still: number) =>
  Math.abs(b - a) < 1 ? still : Math.min(1, Math.max(0, (at - a) / (b - a)));

/** Spread start times (sorted) at least `gap` ms apart, so pieces come one at a time. */
function spread(times: number[], gap: number): number[] {
  const order = times.map((t, i) => i).sort((a, b) => times[a] - times[b]);
  const out = [...times];
  let last = -Infinity;
  for (const i of order) last = out[i] = Math.max(out[i], last + gap);
  return out;
}

/**
 * The pop-up's pieces (`outUnits`: rows, cards, buttons) pop in one by one once the action panel,
 * growing from `from` to `to` over `ms` (after `delay`), is 90% open: in the order its edges
 * passed over them (bottom first), with a slow rise and a little overshoot, like the pieces of the
 * bar's content. Each is hidden until its turn.
 */
function popInParts(layer: HTMLElement, from: DOMRect, to: DOMRect, ms: number, delay: number) {
  const boxes: HTMLElement[] = [];
  const units = outUnits(layer, boxes);
  const start = delay + bounceTime(PART_IN_AT, ms);
  const times = spread(
    units.map((u) => {
      const r = u.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const t = Math.max(
        edgeReach(from.top, to.top, y, 0),
        edgeReach(from.right, to.right, x, 0),
        edgeReach(from.left, to.left, x, 0),
      );
      return start + t * PART_IN_SPREAD;
    }),
    Math.min(12, PART_IN_SPREAD / Math.max(1, units.length)),
  );
  // A box that was split into its pieces (the mini board's frame, say) pops in just before the
  // first of them, so it is not left standing empty.
  const shells = boxes.map((box) => {
    const inside = units.flatMap((u, i) => (box.contains(u) ? [times[i]] : []));
    return inside.length ? Math.max(start, Math.min(...inside) - 40) : start;
  });
  [...units, ...boxes].forEach((el, i) => {
    const at = i < units.length ? times[i] : shells[i - units.length];
    const timing = { duration: PART_IN_MS, delay: at, fill: 'backwards' as const };
    // The rise adds to any motion the piece has of its own; the fade replaces its opacity.
    el.animate(
      [
        { transform: 'translateY(10px) scale(0.92)' },
        { transform: 'translateY(-2px) scale(1.02)', offset: 0.6 },
        { transform: 'translateY(0) scale(1)' },
      ],
      { ...timing, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)', composite: 'add' },
    );
    el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], timing);
  });
}

/** Whether an element draws a box of its own: a background, a border or a shadow. */
function drawsBox(el: HTMLElement): boolean {
  const s = getComputedStyle(el);
  const seen = (c: string) => !/^rgba\(.*,\s*0\)$|^transparent$/.test(c);
  return (
    seen(s.backgroundColor) ||
    s.backgroundImage !== 'none' ||
    (parseFloat(s.borderTopWidth) > 0 && seen(s.borderTopColor)) ||
    s.boxShadow !== 'none'
  );
}

/**
 * The pieces of a closing pop-up's copy (`root`, the stand-in HUD) that leave one by one: rows,
 * cards, buttons and the like, about 30 of them. Pieces split up that draw a box of their own
 * (a background or a border) go in `boxes`, if given.
 */
function outUnits(root: HTMLElement, boxes?: HTMLElement[]): HTMLElement[] {
  const area = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width * r.height;
  };
  const shown = (el: Element) =>
    [...el.children].filter((k): k is HTMLElement => k instanceof HTMLElement && area(k) > 0);
  const whole = Math.max(1, area(root));
  const units = shown(root).map((el) => ({ el, a: area(el) }));
  // Split the biggest piece into its children, again and again, until there are enough pieces,
  // never splitting one smaller than a twentieth of the pop-up (a row, a card, a button).
  for (let n = 0; n < 60 && units.length < 30; n++) {
    let best = -1;
    units.forEach((u, k) => {
      if (u.a > whole / 20 && shown(u.el).length && (best < 0 || u.a > units[best].a)) best = k;
    });
    if (best < 0) break;
    const split = units[best].el;
    if (boxes && drawsBox(split)) boxes.push(split);
    const kids = shown(split).map((el) => ({ el, a: area(el) }));
    units.splice(best, 1, ...kids);
  }
  return units.map((u) => u.el);
}

/**
 * The closing pop-up's copy (`root`) leaves as the panel shrinks from `from` to `to` over `ms`:
 * each piece shrinks and fades just before the panel's top or right edge reaches it (top and
 * right first). Returns when the last one is gone (ms).
 */
function popOutParts(root: HTMLElement, from: DOMRect, to: DOMRect, ms: number): number {
  const units = outUnits(root);
  let last = 0;
  // How far through the shrink the first edge gets to each piece's middle (0 at once, 1 at the
  // end): it fades out just before.
  const times = spread(
    units.map((u) => {
      const r = u.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const t = Math.min(
        edgeReach(from.top, to.top, y, 1),
        edgeReach(from.right, to.right, x, 1),
        edgeReach(from.left, to.left, x, 1),
      );
      return Math.max(0, bounceTime(t, ms) - 130);
    }),
    10,
  );
  units.forEach((u, i) => {
    const at = times[i];
    const timing = { duration: 170, delay: at, easing: 'ease-in', fill: 'forwards' as const };
    u.animate([{ transform: 'none' }, { transform: 'translate(-6px, 8px) scale(0.82)' }], {
      ...timing,
      composite: 'add',
    });
    u.animate([{ opacity: 1 }, { opacity: 0 }], timing);
    last = Math.max(last, at + 170);
  });
  return Math.min(last, ms);
}

/** How long the game log takes to slide lines into their new places, and new lines to come in. */
const LOG_SLIDE_MS = 650;
/** A new entry coming into the log takes a little longer than other moves, so it reads well. */
const LOG_ENTRY_MS = LOG_SLIDE_MS + 250;
/** A new waiting line comes in quickly, so the log stays up to date. */
const LOG_WAIT_MS = 220;
/**
 * After an entry is logged where the waiting line stood: the waiting line first turns into the
 * entry in place; this long after, the line reaches down and the new waiting line comes in, over
 * `LOG_WAIT_IN`.
 */
const LOG_WAIT_AFTER = 420;
const LOG_WAIT_IN = 380;
/** The log's easing: an unhurried ease-out that settles softly, with no snap at the start. */
const LOG_EASE = 'cubic-bezier(0.33, 1, 0.68, 1)';
/** When several lines arrive together, each starts this much after the one before. */
const LOG_STAGGER_MS = 110;

/** What the log showed before a redraw: each turn (folded or not), line and round heading, and the waiting line. */
interface LogBefore {
  cards: Map<string, { folded: boolean }>;
  lines: Set<string>;
  rounds: Set<string>;
  wait: { key: string; text: string; h: number; x: number; y: number } | null;
  /** The turns that were in view (stack front or column), with their screen top and height. */
  view: Map<string, { top: number; h: number }>;
  /** The strips peeking out behind the column: screen top and depth. */
  strips: Map<string, { top: number; d: number }>;
  /** The stacked log was showing the column of turns (scrolled back). */
  browsing: boolean;
}

/**
 * Swap a log line's text over: the old text (a copy laid over the new one) fades and lifts away
 * while the new text uncovers left to right, `elapsed` ms in.
 */
function logSwapText(line: HTMLElement, oldText: string, elapsed: number, quick = false) {
  const entry = line.querySelector<HTMLElement>(':scope > .log-entry');
  const text = entry?.querySelector<HTMLElement>(':scope > .log-text');
  if (!entry || !text || elapsed >= LOG_ENTRY_MS) return;
  // The waiting line's own text changes quickly (it keeps the log current); an entry taking its
  // place swaps over at the entry's own, unhurried pace.
  const k = quick ? 0.5 : 1.25;
  const ghost = h('span', { class: 'log-ghost', 'aria-hidden': 'true' }, oldText);
  Object.assign(ghost.style, {
    left: `${text.offsetLeft}px`,
    top: `${text.offsetTop}px`,
    width: `${text.offsetWidth}px`,
  });
  entry.append(ghost);
  const out = ghost.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(-6px)' },
    ],
    { duration: 300 * k, easing: 'ease-in', fill: 'forwards' },
  );
  out.currentTime = elapsed;
  out.onfinish = () => ghost.remove();
  const inn = text.animate(
    [
      { clipPath: 'inset(-4px 100% -4px 0)', opacity: 0.3 },
      { clipPath: 'inset(-4px 0% -4px 0)', opacity: 1 },
    ],
    { duration: 480 * k, delay: 160 * k, easing: 'cubic-bezier(0.25, 0.6, 0.35, 1)', fill: 'backwards' },
  );
  inn.currentTime = elapsed;
}

/**
 * Grow or shrink a log element by animating its real height (so what comes after it moves
 * along), clipped while it moves, resumed `elapsed` ms in.
 */
function logGrow(el: HTMLElement, frames: Keyframe[], elapsed: number, duration = LOG_SLIDE_MS) {
  el.classList.add('log-moving');
  const a = el.animate(frames, { duration, easing: LOG_EASE, fill: 'backwards' });
  a.currentTime = elapsed;
  const done = () => el.classList.remove('log-moving');
  a.onfinish = done;
  a.oncancel = done;
}

export class Hud {
  root: HTMLElement;
  toolbar = h('div', { class: 'toolbar' });
  musicBtn = soundButton('btn small music-toggle', 'Music');
  /** Current zoom; tapping it zooms back in on the player. */
  zoomChip = h('button', { class: 'zoom-chip', title: 'Zoom: scroll, pinch or - / +. Tap to reset.' });
  /**
   * The View board chip: pops in left of the zoom chip while a pop-up (the stock market, the
   * venture board, an arcade game) is up. Tapping it hides the pop-up and shows the whole board;
   * tapping it again brings the pop-up back.
   */
  viewChip = h('button', { class: 'view-chip', hidden: true }, 'View board');
  /** Pop-ups offering the chip, newest last (the info pop-up can open over the stock market). */
  /** `back`: the Back chip's words on small screens, or null when the pop-up's bar has its own. */
  /** `chip`: false for a pop-up the player opened themselves (it just closes): it grows the action
   *  bar on small screens like the others, but offers no View board. `'toolbar'`: View board only
   *  on the toolbar, never on the grown panel's tab. */
  private peekTargets: {
    el: HTMLElement;
    onChange?: (peeking: boolean) => void;
    back: string | null;
    chip: boolean | 'toolbar';
  }[] = [];
  private get peekTarget() {
    return this.peekTargets.at(-1) ?? null;
  }
  /** True while the player has hidden a pop-up to look at the board. */
  peeking = false;
  /**
   * The action panel (small screens, `updateGrow`): while a pop-up that offers View board is up,
   * the action bar itself grows to fill the screen, holding the pop-up above its own controls.
   * `growWrap` is the navy wash behind it.
   */
  private growWrap = h('div', { class: 'ab-grow', 'aria-hidden': 'true' });
  /** View board while the bar is grown: a chip on the end of the bar's tab. */
  private growView = h(
    'button',
    { class: 'ab-view', title: 'Hide the pop-up and look at the board' },
    h('span', { class: 'ab-view-eye', 'aria-hidden': 'true' }),
    'View board',
  );
  /**
   * The action bar while looking at the board from a grown pop-up (small screens): a line on
   * what is going on, then Back (`syncPeekBar`). It stands in for the bar under it, like a
   * pop-up's own bar; the tab keeps the pop-up's heading.
   */
  private peekBar = h('div', { class: 'prompt-center glass show peek-bar', hidden: true });
  /** True while the action bar is grown into a full-screen pop-up. */
  grown = false;
  /** The Game log button in the toolbar, before Music and Menu; it opens the log panel. */
  logBtn = h(
    'button',
    {
      class: 'btn small log-toggle',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      'aria-label': 'Game log',
    },
    // Phones show the short label.
    h('span', { class: 'tb-long' }, 'Game log'),
    h('span', { class: 'tb-short' }, 'Log'),
  );
  /** The game log: a panel in the top right, under the toolbar and above the player cards. */
  logPanel = h('div', { class: 'log-panel glass', role: 'dialog', 'aria-label': 'Game log', hidden: true });
  private messages = new StatusMessages(() => this.showStatus());
  private get waiting() {
    return this.messages.waiting;
  }
  private shownStatus: { text: string; kind?: IconKind } | null = null;
  /** How many log lines the open log last showed, so new ones can fade in. */
  private logSeen = -1;
  private logHeadId: string | undefined;
  /**
   * When each recent log line first appeared (by its `data-line` key). The log redraws several
   * times per action; a line still coming in carries on from where it was instead of restarting
   * or snapping to its end.
   */
  private logBorn = new Map<string, number>();
  /** When each turn last folded or opened, so the change carries on across redraws. */
  private logFold = new Map<string, { t: number; folded: boolean }>();
  /** Earlier turns the reader opened by hand (by turn key); the rest stay folded. */
  private logOpenTurns = new Set<string>();
  /** The action bar morphing between sizes (status line, options). */
  private askAnim: Animation | null = null;
  /** Holds the new content at its final width while the surrounding bar resizes. */
  private askContent: HTMLElement | null = null;
  private resize: ResizeObserver;
  private askChanges: MutationObserver;
  /** Watches pop-ups opening and closing, to lock the rest of the screen (see `updateLock`). */
  private lockWatch: MutationObserver;
  private lockPointerEvents = new AbortController();
  /** Whether a pop-up is up and the screen behind it is locked. */
  locked = false;
  private askFrame = 0;
  /**
   * Window width at which something didn't fit a centered bar: the bar then sits bottom left for
   * as long as the window keeps that width, whatever it shows next (it never hops back to the
   * center because the next question happens to fit; only a new window size looks again).
   */
  private abLeftAt = 0;
  /** The current player's options, centered near the bottom of the board. */
  ask = h('div', { class: 'prompt-center glass' });
  /** The status chip: the action's icon on the status line, the question's tab when asking. */
  private chip!: StatusChip;
  cardsWrap = h('div', { class: 'cards-wrap' });
  cards = h('div', { class: 'cards' });
  /**
   * The row of chips below the player cards: Stocks (the stock market pop-up, Standard rules
   * only), Properties (the properties pop-up) and, against the right edge, the layout chip.
   */
  cardsBar = h('div', { class: 'cards-bar' });
  /** Opens the stock market pop-up. */
  stocksChip = h(
    'button',
    { class: 'cards-chip glass', 'aria-haspopup': 'dialog', title: 'The stock market' },
    'Stocks',
  );
  /** Opens the properties pop-up. */
  propsChip = h(
    'button',
    { class: 'cards-chip glass', 'aria-haspopup': 'dialog', title: 'Every property on the board' },
    'Properties',
  );
  /**
   * The layout chip: shows the player cards' layout now (List: every card; Stack: only the
   * active player's card in front, but a card that changes on someone else's turn rises out of
   * the stack for a moment). Tapping it switches to the other one.
   */
  modeChip = h('button', { class: 'cards-chip glass cards-mode-chip' });
  /** How the player cards are shown (remembered on this device). */
  cardsMode: CardsMode = loadCardsMode();
  /** Whether the player cards are set to fold into a stack (Stack or Smart). */
  get cardsCollapsed() {
    return this.cardsMode !== 'list';
  }
  /**
   * A stack opened into a list for a moment: by the mouse resting on it (until it leaves) or by a
   * tap (for `T.stackOpen`). While open, tapping a card opens that player's info.
   */
  private opened: 'hover' | 'tap' | null = null;
  private openTimer = 0;
  /** Whether the cards are folded into a stack right now. */
  get stacked() {
    return this.cardsCollapsed && !this.opened;
  }
  /** Smart mode: cards out of the stack for a moment, with the timer that puts each back. */
  private popped = new Map<number, number>();
  /** The player whose card is at the front of the stack. */
  private stackFront = -1;
  /** Older cancelled glides must not finish a newer layout change. */
  private cardGlide = 0;
  /**
   * The Info button, right of the info chip: it opens the info pop-up (the game, the stock market
   * and each player), with the page picked in the action bar.
   */
  infoBtn = h(
    'button',
    {
      class: 'info-btn glass',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      title: 'Game, stock and player info',
    },
    h('span', { class: 'info-i', 'aria-hidden': 'true' }, 'i'),
    'Info',
  );
  /** The info pop-up's page while it is open ('game', 'stocks', 'props' or a player's id), else null. */
  infoPage: InfoPage | null = null;
  private info: InfoPopup;
  /** The game log's contents (title, Close and the list), inside the log panel. */
  logBox = h('div', { class: 'sb-log' });
  logOpen = false;
  /**
   * The info chip, top left: the game's name, the board, the round, the goal and (online) the
   * room code button.
   */
  infoChip = h('div', { class: 'info-chip glass' });
  private chipGoal = h('span', { class: 'gc-tag' });
  roomBtn = h('button', { class: 'btn small ghost gc-room', hidden: true }, 'Room');
  tooltip = h('div', { class: 'tooltip glass' });
  /** The glance pop-up beside a player card, while pointing at (or after tapping) a character. */
  glance = h('div', { class: 'pc-glance glass', role: 'tooltip' });
  /** The player the glance pop-up is about (-1: hidden), and whether the last press was a touch. */
  glancePid = -1;
  private glanceCard: HTMLElement | null = null;
  private glanceTouch = false;
  modalLayer = h('div', { class: 'modal-layer' });
  bannerLayer = h('div', { class: 'banner-layer' });
  G!: GameState;
  activePid = -1;
  /** This device's player in an online game (their card goes at the bottom), or -1. */
  myPid = -1;
  /**
   * A player's net worth as the cards show it. The game sets this so a share price change only
   * counts once it has been announced (`HotSeat.shownWorth`); by default, the live net worth.
   */
  worthOf: (p: Player) => number = (p) => netWorth(this.G, p);
  /** Extra space covered on the left (e.g. the UI Lab panel). */
  leftInset = 0;
  /** What each card last showed (by card: see `cardKey`), and whose cash it was. */
  private shown = new Map<number, { nw: number; cash: number; pid: number; mates?: number[] }>();
  private ranks = new Map<number, number>();
  /** Money popups currently floating beside each card (to stack them). */
  private pops = new Map<number, number>();
  private cardEls = new Map<number, HTMLElement>();
  /** What each card last showed, to skip rebuilding cards that did not change. */
  /** Each card's goal bar, suits and rank when last drawn, so changes can animate. */
  private cardMemo = new Map<number, { pct: number; suits: boolean[]; rank?: number; pid: number }>();
  private cardSigs = new Map<number, string>();
  private promptResolve: ((v: any) => void) | null = null;
  private mainButton: HTMLButtonElement | null = null;
  fastBtn = h('button', { class: 'btn small' });

  constructor(
    parent: HTMLElement,
    public board: BoardView,
    cb: HudCallbacks,
  ) {
    this.root = h('div', { class: 'hud' });
    this.logPanel.append(this.logBox);
    // The stacked log browses its turns by scrolling over it (or swiping on it on a phone), and
    // goes back to the turn being played a moment after the pointer leaves it.
    this.logPanel.addEventListener('wheel', (e) => this.onLogWheel(e), { passive: false });
    this.logPanel.addEventListener('touchstart', (e) => (this.logTouchY = e.touches[0]?.clientY ?? null), {
      passive: true,
    });
    this.logPanel.addEventListener(
      'touchmove',
      (e) => {
        // Full size: the turn scrolls like any list.
        if (logStyle() !== 'stack' || this.logTouchY == null || this.logFull) return;
        const y = e.touches[0]?.clientY ?? this.logTouchY;
        e.preventDefault();
        if (Math.abs(y - this.logTouchY) < 36) return;
        // Swiping down pulls earlier turns in, up goes back toward now.
        this.stepLog(y > this.logTouchY ? 1 : -1);
        this.logTouchY = y;
      },
      { passive: false },
    );
    this.logPanel.addEventListener('pointerenter', () => clearTimeout(this.logLeave));
    this.logPanel.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(this.logLeave);
      this.logLeave = window.setTimeout(() => this.stepLog(-this.logBack), 700);
    });
    this.modeChip.onclick = () => this.setCardsMode(this.cardsMode === 'list' ? 'smart' : 'list');
    this.stocksChip.onclick = () => this.toggleInfo(this.infoPage === 'stocks' ? null : 'stocks');
    this.propsChip.onclick = () => this.toggleInfo(this.infoPage === 'props' ? null : 'props');
    this.cardsBar.append(this.stocksChip, this.propsChip, this.modeChip);
    this.cardsWrap.append(this.cards, this.cardsBar);
    // Clicking or tapping the stack (its front card or the strips behind) opens it into a list
    // for a moment; a mouse resting on it keeps it open until it leaves.
    this.cards.addEventListener('click', () => {
      if (!this.locked && this.stacked) this.openStack('tap');
    });
    this.cards.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') this.openStack('hover');
    });
    this.cards.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && this.opened === 'hover') this.closeStack();
    });
    // A dialog's backdrop catches pointer events before the cards. Observe the mouse at
    // the shared board/HUD parent instead, keeping the existing click lock and the modal's own controls intact.
    const over = (el: HTMLElement, e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const onPopup = (target: EventTarget | null) =>
      target instanceof Element &&
      target.closest('.modal, .prompt-center, .toolbar, .venture-board, .arcade-stage');
    parent.addEventListener(
      'pointermove',
      (e) => {
        if (!this.locked || e.pointerType !== 'mouse') return;
        if (over(this.cards, e) && !onPopup(e.target) && !this.tinted()) this.openStack('hover');
        else if (this.opened === 'hover') this.closeStack();
      },
      { capture: true, signal: this.lockPointerEvents.signal },
    );
    parent.addEventListener(
      'pointerleave',
      () => {
        if (this.locked && this.opened === 'hover') this.closeStack();
      },
      { signal: this.lockPointerEvents.signal },
    );
    for (const type of ['pointerdown', 'click', 'dblclick', 'keydown'] as const) {
      parent.addEventListener(
        type,
        (e) => {
          if (!this.locked || onPopup(e.target)) return;
          if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
          const atCards =
            (e.target instanceof Node && this.cardsWrap.contains(e.target)) ||
            (e instanceof MouseEvent && over(this.cardsWrap, e));
          if (!atCards) return;
          e.preventDefault();
          e.stopImmediatePropagation();
        },
        { capture: true, signal: this.lockPointerEvents.signal },
      );
    }
    this.setCardsMode(this.cardsMode);
    // The info chip: the game's name, the goal, the Room button online and the Info button.
    this.infoChip.append(
      h('span', { class: 'gc-title' }, 'Adventure Avenue'),
      this.chipGoal,
      this.roomBtn,
      this.infoBtn,
    );
    this.logBtn.onclick = () => this.toggleLog();
    this.chip = new StatusChip(this.ask, this.root);
    this.growView.onclick = () => this.setPeek(true);
    this.root.append(
      // First, so the pop-up layers (added later, at the same level) draw over its frame.
      this.growWrap,
      this.toolbar,
      h('div', { class: 'top-left' }, h('div', { class: 'top-row' }, this.infoChip)),
      this.ask,
      this.chip.el,
      this.peekBar,
      this.growView,
      this.cardsWrap,
      this.logPanel,
      this.tooltip,
      this.glance,
      this.modalLayer,
      this.bannerLayer,
    );
    parent.append(this.root);
    // A press anywhere but on a character puts the glance pop-up away (touch has no hover).
    parent.addEventListener(
      'pointerdown',
      (e) => {
        if (!(e.target instanceof Element && e.target.closest('.pc-side'))) this.hideGlance();
      },
      true,
    );
    this.info = new InfoPopup(this);
    this.infoBtn.onclick = () => this.toggleInfo(this.infoPage === 'game' ? null : 'game');
    // While a pop-up is up, only the action bar and the toolbar's View board, Game log, sound and
    // Menu buttons can be used: watch the pop-up layers coming and going.
    this.lockWatch = new MutationObserver(() => this.updateLock());
    this.lockWatch.observe(this.root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'class'],
    });

    this.cb = cb;
    this.fastBtn.onclick = cb.onToggleFast;
    this.zoomChip.onclick = () => {
      if (!this.locked) board.resetZoom();
    };
    board.onZoom = (pct, mode) => {
      // Only the text changes while zooming: update it in place (no new nodes for the observers).
      const text = this.zoomChip.firstChild;
      if (text instanceof Text) text.data = `${pct}%`;
      else this.zoomChip.textContent = `${pct}%`;
      // The border shows who controls the zoom: grey free, blue auto, red locked.
      this.zoomChip.dataset.mode = mode;
      this.zoomChip.title = ZOOM_TITLES[mode];
    };
    this.menuBtn.onclick = () => this.toggleMenu();
    this.viewChip.onclick = () => this.setPeek(!this.peeking);
    this.toolbar.append(this.viewChip, this.zoomChip, this.logBtn, this.musicBtn, this.menuBtn);
    this.buildMenu();
    window.addEventListener('keydown', this.onKey);
    board.onHover = (id, x, y) => this.showTooltip(id, x, y);
    board.onPortalHover = (gate, x, y) => this.showPortalTooltip(gate, x, y);
    this.resize = new ResizeObserver(() => {
      // A rotation or a resized window can cross the size where the bar grows.
      this.updateGrow();
      // A phone rotation or changed card width can change the space available to the bar.
      const from = this.askSize();
      this.morphAsk(from);
    });
    this.resize.observe(this.root);
    this.resize.observe(this.cardsWrap);
    // Names measured before the game's fonts arrive are measured again with them.
    void document.fonts?.ready.then(() => {
      if (this.G) this.fitCardWidth();
    });
    this.askChanges = new MutationObserver((records) => {
      // Prices, coin icons and form details can change after prompt() has returned.
      // Ignore our own shell/wrapper moves so they cannot trigger an animation loop.
      if (!this.askChanged(records) || this.askFrame || !this.ask.classList.contains('show')) return;
      this.askFrame = requestAnimationFrame(() => {
        this.askFrame = 0;
        this.morphAsk(this.askSize());
      });
    });
    this.askChanges.observe(this.ask, { childList: true, characterData: true, subtree: true });
  }

  /** Whether `records` change the bar's content (not just our own shell/wrapper moves). */
  private askChanged(records: MutationRecord[]) {
    return records.some(
      ({ target }) =>
        target !== this.ask && !(target instanceof Element && target.classList.contains('ask-content')),
    );
  }

  destroy() {
    closeSoundPopover(this.musicBtn);
    this.messages.destroy();
    this.resize.disconnect();
    this.chip.destroy();
    this.askChanges.disconnect();
    this.lockWatch.disconnect();
    this.lockPointerEvents.abort();
    cancelAnimationFrame(this.askFrame);
    clearTimeout(this.openTimer);
    this.stopAskMorph();
    window.removeEventListener('keydown', this.onKey);
    this.root.remove();
  }

  // ------------------------------------------------------------ game menu

  private cb: HudCallbacks;
  menuBtn = h(
    'button',
    {
      class: 'btn small menu-toggle',
      'aria-haspopup': 'true',
      'aria-expanded': 'false',
      'aria-label': 'Menu',
    },
    '☰',
    h('span', { class: 'tb-long' }, ' Menu'),
  );
  /** The menu's contents, shown in a pop-up in the middle of the screen. */
  menu = h('div', { class: 'game-menu', role: 'menu' });
  private menuModal: { close(): void } | null = null;
  /** The gold highlight that slides between the menu's rows. */
  private menuHl = h('span', { class: 'gm-hl', 'aria-hidden': 'true' });
  /** The menu's Auto play switches: one per person playing on this device. */
  private autoRows = h('div', { class: 'gm-auto' });
  /** Players a bot is playing for (Auto play): their cards say so. */
  autoPids = new Set<number>();

  /** Draw the Auto play switches as they stand now (each time the menu opens or one is tapped). */
  private drawAutoRows() {
    clear(this.autoRows);
    const players = this.cb.autoPlayers?.() ?? [];
    for (const a of players) {
      // One person here: "Auto play". Several: each by name.
      const label = players.length > 1 ? `Auto play (${a.name})` : 'Auto play';
      const row = gmRow(
        'auto',
        label,
        a.on ? 'A CPU is playing for you' : 'A CPU plays for you',
        () => {
          this.cb.onToggleAuto?.(a.pid);
          this.drawAutoRows();
        },
        a.on,
      );
      row.title = a.on
        ? 'A bot is playing for you. Tap to take over again.'
        : 'Let a bot play for you until you turn this off.';
      this.autoRows.append(row);
    }
  }
  /** The menu behind the Menu button: rules, settings and quit. */
  private buildMenu() {
    const close = (f: () => void) => () => {
      this.toggleMenu(false);
      f();
    };
    // Rows share one gold highlight that slides to the row under the pointer or keyboard focus.
    const rows = h(
      'div',
      { class: 'gm-rows' },
      this.menuHl,
      gmRow(
        'guide',
        'Guide',
        'Rules, squares and cards',
        close(() => this.cb.onGuide()),
      ),
      this.autoRows,
      this.fastBtn,
    );
    if (document.fullscreenEnabled)
      rows.append(gmRow('full', 'Full screen', 'Fill the whole screen', toggleFullscreen));
    rows.append(
      gmRow(
        'quit',
        'Quit game',
        'Saved at the start of each turn',
        () => this.confirmQuit(),
        false,
        'danger',
      ),
    );
    const slide = (e: Event) => {
      const row = (e.target as HTMLElement).closest?.('.gm-item') as HTMLElement | null;
      if (!row || !rows.contains(row)) return;
      this.menuHl.style.transform = `translateY(${row.offsetTop}px)`;
      this.menuHl.style.height = `${row.offsetHeight}px`;
      this.menuHl.classList.add('on');
    };
    rows.addEventListener('pointerover', slide);
    rows.addEventListener('focusin', slide);
    rows.addEventListener('pointerleave', () => {
      if (!rows.contains(document.activeElement)) this.menuHl.classList.remove('on');
    });
    rows.addEventListener('focusout', (e) => {
      if (!rows.contains(e.relatedTarget as Node)) this.menuHl.classList.remove('on');
    });
    this.menu.append(
      rows,
      h('button', { class: 'gm-resume', role: 'menuitem', onclick: close(() => {}) }, 'Resume'),
    );
  }

  /** The menu's own header: a pulsing pause mark, "Game paused" and whose turn it is, and ×. */
  private menuHead(paused: boolean) {
    const G = this.G;
    const p = G ? G.players[G.order[G.turn]] : undefined;
    const round = G
      ? G.roundCap
        ? `Round ${Math.min(G.round, G.roundCap)} / ${G.roundCap}`
        : `Round ${G.round}`
      : '';
    return h(
      'div',
      { class: 'gm-head' },
      paused ? h('span', { class: 'gm-pause', 'aria-hidden': 'true' }, h('i'), h('i')) : null,
      h(
        'div',
        { class: 'gm-title' },
        h('h2', null, paused ? 'Game paused' : 'Menu'),
        G
          ? h(
              'div',
              { class: 'gm-sub' },
              `${round} · `,
              p ? h('span', { class: 'gm-dot', style: `background:${PLAYER_COLORS[p.color]}` }) : null,
              p ? `${p.name}'s turn` : '',
            )
          : null,
      ),
      h(
        'button',
        { class: 'gm-close', 'aria-label': 'Close', onclick: () => this.toggleMenu(false) },
        svgIcon('M2 2l8 8M10 2l-8 8', 12),
      ),
    );
  }

  /**
   * Open or close the menu: a pop-up in the middle of the screen, over everything. A game on this
   * device pauses while it is open.
   */
  toggleMenu(open = !this.menuModal) {
    if (open === !!this.menuModal) return;
    this.menuBtn.setAttribute('aria-expanded', String(open));
    this.menuBtn.classList.toggle('on', open);
    // A game on this device pauses while the menu is open (online games keep going).
    const paused = (this.cb.onPause?.(open) ?? false) && open;
    if (open) {
      closeSoundPopover(this.musicBtn);
      this.drawAutoRows();
      this.menuHl.classList.remove('on');
      const m = this.modal('Menu', this.menu);
      m.el.classList.add('menu-modal');
      m.el.querySelector('.modal-head')!.replaceWith(this.menuHead(paused));
      m.el.parentElement!.classList.add('menu-wrap');
      // Tapping outside the box closes it.
      m.el.parentElement!.addEventListener('pointerdown', (e) => {
        if (e.target === m.el.parentElement) this.toggleMenu(false);
      });
      this.menuModal = m;
    } else {
      this.menuModal?.close();
      this.menuModal = null;
    }
  }

  /** Ask before quitting, in a dialog over the menu. */
  confirmQuit() {
    const question = this.cb.quitQuestion?.() ?? 'Quit to the main menu?';
    if (question === null) return this.cb.onQuit();
    const m = this.modal(
      'Quit game?',
      h(
        'div',
        { class: 'quit-confirm' },
        h('p', null, question),
        h(
          'div',
          { class: 'btn-row' },
          h(
            'button',
            {
              class: 'btn danger',
              onclick: () => {
                m.close();
                this.toggleMenu(false);
                this.cb.onQuit();
              },
            },
            'Quit',
          ),
          h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Keep playing'),
        ),
      ),
    );
    m.el.classList.add('quit-modal');
  }

  private onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (e.key === 'Escape' && this.menuModal && !this.modalLayer.querySelector('.quit-modal')) {
      this.toggleMenu(false);
      return;
    }
    if (e.key === 'Escape' && this.logOpen && !this.modalLayer.childElementCount && this.infoPage == null) {
      this.toggleLog(false);
      return;
    }
    if (e.key === 'Escape' && this.infoPage != null && !this.modalLayer.childElementCount) {
      this.toggleInfo(null);
      return;
    }
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if ((e.key === 'Enter' || e.key === ' ') && !this.modalLayer.childElementCount && this.mainButton) {
      e.preventDefault();
      this.mainButton.click();
    }
  };

  /** Guests in an online game: Fast CPU speed is the host's setting, so no switch. */
  hideFast() {
    this.fastBtn.remove();
  }

  setFastLabel(fast: boolean) {
    const row = gmRow('fast', 'Fast CPU', 'Speed up CPU turns', null, fast);
    this.fastBtn.className = row.className;
    this.fastBtn.setAttribute('role', 'menuitemcheckbox');
    this.fastBtn.setAttribute('aria-checked', String(fast));
    this.fastBtn.replaceChildren(...row.childNodes);
  }

  /** Scale the player cards down (CSS zoom) when they would run into the toolbar. */
  private fitCards(H: number, portraitStack: boolean) {
    const wrap = this.cardsWrap;
    wrap.style.zoom = '';
    if (portraitStack) return;
    const base = parseFloat(getComputedStyle(wrap).zoom) || 1;
    const r = wrap.getBoundingClientRect();
    const room = r.bottom - this.toolbar.getBoundingClientRect().bottom - 8;
    if (r.height > room && room > 0) wrap.style.zoom = String(Math.max(0.6, (base * room) / r.height));
  }

  /** Tell the board which parts of the screen the overlays cover. */
  updateInsets() {
    // The layout viewport (iPad Safari's innerWidth can lag behind it after a resize).
    const W = document.documentElement.clientWidth || window.innerWidth;
    const H = document.documentElement.clientHeight || window.innerHeight;
    const portraitStack = this.root.classList.contains('upright');
    // Where the action bar sits once shown (layout box, so the slide animation does not count).
    const a = this.ask;
    // While asking, the status chip is a tab standing on the bar's top edge: count it too.
    const tab = this.chip ? this.chip.headroom : 0;
    let ask = a.classList.contains('show') ? { top: a.offsetTop - tab, height: a.offsetHeight + tab } : null;
    // The panel shrinking back into the bar: count the bar (and its tab) where they land, so the
    // camera aims for the board's final view once it thaws, never an in-between one.
    const rest = this.barRest;
    if (!this.grown && rest && a.classList.contains('show')) {
      const hr = this.chip ? this.chip.restHeadroom : 0;
      ask = { top: rest.top - this.root.getBoundingClientRect().top - hr, height: rest.height + hr };
    }
    // The action panel fills the screen: what the pop-up must keep clear of is its bottom row of
    // controls (the panel's content), not the panel.
    // While its content is hidden (resizing) it keeps the room it had.
    let keepAsk = false;
    if (this.grown) {
      const bar = this.shownBar();
      // (While it resizes, its controls sit in a stand-in box: count theirs.)
      const tops = [...bar.children]
        .flatMap((c) =>
          c.classList.contains('panel-content')
            ? [...c.children].map((k) => ({ k, at: (c as HTMLElement).offsetTop }))
            : [{ k: c, at: 0 }],
        )
        .filter(
          (o): o is { k: HTMLElement; at: number } =>
            o.k instanceof HTMLElement && !o.k.classList.contains('ask-leaving') && o.k.offsetHeight > 0,
        )
        .map((o) => o.at + o.k.offsetTop);
      if (tops.length) ask = { top: bar.offsetTop + Math.min(...tops) - 10, height: 0 };
      else keepAsk = true;
    }
    // The player cards shrink to fit between the toolbar and the bottom of the screen (short
    // phone screens with many players), never overlapping the toolbar.
    this.fitCards(H, portraitStack);
    // The log panel sits between the toolbar and the player cards, as wide as the cards.
    const cards = this.cardsWrap.getBoundingClientRect();
    this.root.style.setProperty('--cards-w', `${cards.width}px`);
    this.root.style.setProperty('--dock-b', `${H - cards.top + 6}px`);
    const lineTop = cards.top;
    // Upright phones: the options sit above the cards.
    if (portraitStack) this.root.style.setProperty('--cards-h', `${H - lineTop + 6}px`);
    // (Where they rest: the toolbar and the info chip slide up out of the way while the panel is
    // grown, and the camera must not follow them as they slide.)
    const slid = (el: Element | null) => (el ? new DOMMatrix(getComputedStyle(el).transform).m42 : 0);
    const toolsRect = this.toolbar.getBoundingClientRect();
    const tools = { bottom: toolsRect.bottom - slid(this.toolbar) };
    const topLeftBottom =
      this.infoChip.getBoundingClientRect().bottom - slid(this.infoChip.closest('.top-left'));
    this.root.style.setProperty('--top-free', `${toolsRect.bottom + 6}px`);
    let right = 0;
    if (!portraitStack && cards.width) right = Math.min(W * 0.4, W - cards.left + 8);
    const top = Math.min(ask ? ask.top : Infinity, portraitStack ? lineTop : Infinity);
    const bottom = H - top + 4;
    // The room the action bar takes at the bottom, so pop-ups above it can use the rest.
    if (!keepAsk)
      this.root.style.setProperty('--ask-free', `${Math.max(0, Number.isFinite(bottom) ? bottom : 0)}px`);
    // Where the cards and a bottom-left bar reach, so the camera can also frame the board above
    // both, or between them (`BoardView.freeRects`).
    const abLeft = this.root.classList.contains('ab-left');
    this.board.insets = {
      top: Math.max(tools.bottom, topLeftBottom) + 6,
      right,
      bottom: Math.max(0, bottom),
      left: this.leftInset,
      cardsTop: cards.width ? cards.top : undefined,
      barRight:
        ask && abLeft
          ? rest && !this.grown
            ? rest.right - this.root.getBoundingClientRect().left
            : a.offsetLeft + a.offsetWidth
          : undefined,
    };
    // Center the options between the left edge (or lab panel) and the player cards.
    this.root.style.setProperty('--free-left', `${this.leftInset}px`);
    this.root.style.setProperty('--free-right', `${right}px`);
    // Narrow windows (phones in landscape): a bar centered on the window would have to stay
    // clear of the cards on both sides and get squeezed, so it sits bottom left instead and
    // uses all the room up to the cards. Decided by the window, never by what the bar shows.
    const centeredRoom = W - 2 * (Math.max(this.leftInset, right) + 14);
    // A width where a question once didn't fit centered (`abLeftAt`) keeps the bar bottom left.
    const narrow = centeredRoom < AB_CENTER_MIN || this.abLeftAt === W;
    this.root.classList.toggle('ab-left', !portraitStack && narrow);
    // The same smaller screens center the board between the left edge and the player cards.
    this.board.centerLeft = !portraitStack && narrow && right > 0;
  }

  // ------------------------------------------------------------ state rendering

  render(G: GameState) {
    this.G = G;
    clear(this.chipGoal);
    this.chipGoal.append(G.mode === 'teams' ? 'Team goal ' : 'Goal ', h('b', null, fmt(G.target)));
    // Easy rules have no stock market.
    this.stocksChip.hidden = G.rules !== 'standard';
    this.renderCards();
    if (this.logOpen) this.renderLog();
    if (this.infoPage != null) this.info.render();
  }

  renderCards() {
    const G = this.G;
    // Turn order, top to bottom. Online, the order is turned round so this device's player is
    // at the bottom, where they can always find their card; turns still go top to bottom.
    const ids = G.order.slice();
    const mine = ids.indexOf(this.myPid);
    if (mine >= 0) ids.push(...ids.splice(0, mine + 1));
    // Teams mode: one card per team (see cardKey).
    const keys = this.cardIds(ids);
    // Ranking by net worth (ties share a place); teams by the team's net worth.
    const ranked = this.cardIds(ranking(G).map((p) => p.id)).sort(
      (a, b) => this.cardWorth(b) - this.cardWorth(a),
    );
    this.ranks = new Map();
    ranked.forEach((key, i) => {
      const prev = ranked[i - 1];
      const same = prev != null && this.cardWorth(prev) === this.cardWorth(key);
      this.ranks.set(key, same ? this.ranks.get(prev)! : i + 1);
    });
    // Cards no longer needed (only when the game changes mode, as in the UI Lab).
    for (const [key, el] of this.cardEls)
      if (!keys.includes(key) && G.order.includes(key)) {
        el.remove();
        this.cardEls.delete(key);
        this.cardSigs.delete(key);
        this.teamSides.delete(key);
      }
    for (const key of keys) {
      let el = this.cardEls.get(key);
      if (!el) {
        // The player the card is about now (on a team card, the teammate it features).
        const pid = () => this.featured.get(key) ?? key;
        el = h('div', { class: 'pcard', role: 'button', tabindex: '0' });
        // Pointing at a card picks the player out on the board: their character grows and shows
        // which ways they can go.
        el.addEventListener('pointerenter', (e) => {
          if (!this.locked && e.pointerType === 'mouse') this.board.cardHoverPid = pid();
        });
        el.addEventListener('pointerleave', () => {
          if (this.board.cardHoverPid === pid()) this.board.cardHoverPid = -1;
        });
        // A folded stack opens into a list first (the click goes on to this.cards). Once open,
        // only the character opens that player's info: pointing at it shows the glance pop-up
        // (a tap shows the glance first, a second tap opens the info).
        const charPid = (t: EventTarget | null) => {
          const img = t instanceof Element ? t.closest<HTMLElement>('.pc-side .portrait') : null;
          return img?.dataset.pid != null ? Number(img.dataset.pid) : -1;
        };
        el.addEventListener('pointerdown', (e) => (this.glanceTouch = e.pointerType !== 'mouse'));
        el.addEventListener('pointerover', (e) => {
          const at = charPid(e.target);
          if (at >= 0 && e.pointerType === 'mouse') this.showGlance(at, el!);
        });
        el.addEventListener('pointerout', (e) => {
          if (e.pointerType !== 'mouse' || charPid(e.target) < 0) return;
          if (charPid(e.relatedTarget) < 0) this.hideGlance();
        });
        el.onclick = (e) => {
          const at = charPid(e.target);
          if (this.locked || this.stacked || at < 0) return;
          if (this.glanceTouch && this.glancePid !== at) return this.showGlance(at, el!);
          this.hideGlance();
          this.toggleInfo(this.infoPage === this.infoKey(at) ? null : at);
        };
        el.onkeydown = (e) => {
          if (this.locked) return;
          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            e.stopPropagation();
            if (this.stacked) this.openStack('tap');
            else this.toggleInfo(this.infoPage === this.infoKey(pid()) ? null : pid());
          }
        };
        this.cardEls.set(key, el);
        this.cards.append(el);
      }
      this.fillCard(el, key);
    }
    if (this.popPending) {
      this.popPending = false;
      this.glide(() => this.stackCards());
    } else this.stackCards();
    this.fitCardWidth();
  }

  /**
   * One width for every card: what the card with the most to show needs, between the minimum and
   * maximum set in CSS (`--cards-min`, `--cards-max`; `--cards-fit` is set here). Everything on a
   * card has a fixed size except the names, so this measures each top row (level, name, suits;
   * Partners: a row per teammate) and the money row at their natural width: the name's full
   * text, the rest as drawn, plus the row's gaps. A name too long for the maximum slides back and
   * forth in its room (marquee.ts). Sizes are layout pixels (`offsetWidth`: before the cards'
   * zoom and transforms), so stacked and zoomed cards measure the same.
   */
  private fitCardWidth() {
    const wrap = this.cardsWrap;
    let need = 0;
    for (const card of wrap.querySelectorAll<HTMLElement>('.pcard')) {
      const cw = card.offsetWidth;
      if (!cw) continue;
      for (const row of card.querySelectorAll<HTMLElement>('.pc-top, .pc-row.money')) {
        const kids = [...row.children] as HTMLElement[];
        if (!kids.length || !row.clientWidth) continue;
        // The gaps, and a little air between the left group and what sits at the right end.
        let sum = (parseFloat(getComputedStyle(row).columnGap) || 0) * (kids.length - 1) + 8;
        for (const k of kids) {
          const run = k.classList.contains('name-fit') ? k.querySelector<HTMLElement>('.name-run') : null;
          sum += run
            ? Math.max(run.offsetWidth + 1, parseFloat(getComputedStyle(k).minWidth) || 0)
            : k.offsetWidth;
        }
        need = Math.max(need, cw - row.clientWidth + sum);
      }
    }
    if (!need) return;
    const fit = `${Math.ceil(need + wrap.offsetWidth - (wrap.querySelector<HTMLElement>('.pcard')?.offsetWidth ?? 0))}px`;
    if (wrap.style.getPropertyValue('--cards-fit') !== fit) wrap.style.setProperty('--cards-fit', fit);
  }

  /**
   * Teams mode: the player cards are one per team, each known by the teammate with the lowest
   * id (stable, as teammates swap turn order every round); everyone else (and every player in a
   * normal game) has their own.
   */
  private cardKey(pid: number): number {
    const G = this.G;
    const p = G.players[pid];
    if (!p || G.mode !== 'teams' || p.team == null) return pid;
    return G.players.find((q) => q.team === p.team)?.id ?? pid;
  }
  /** The cards for players `ids`, in that order (a team's card where its first player is). */
  private cardIds(ids: number[]): number[] {
    return [...new Set(ids.map((id) => this.cardKey(id)))];
  }
  /** The players on card `key`, in turn order (two for a team card). */
  private cardMembers(key: number): number[] {
    // By id, not turn order: teammates swap who moves first every round, and a card keeps their
    // characters and names in the same places.
    return this.G.order.filter((id) => this.cardKey(id) === key).sort((a, b) => a - b);
  }
  /**
   * Team cards: the teammate who moves first in the team's turn (drawn big). Teammates swap leads
   * only as a new round starts, so it never changes in the middle of the team's turn.
   */
  private cardLead(members: number[]): number {
    const G = this.G;
    return G.order.find((id) => members.includes(id) && !G.players[id].bankrupt) ?? members[0];
  }
  /** The net worth a card shows and ranks by: a team card, both teammates' added up. */
  private cardWorth(key: number): number {
    const members = this.cardMembers(key);
    // Teammates sharing a wallet share one net worth; older saves add theirs up.
    if (this.G.sharedCash && members.length) return this.worthOf(this.G.players[members[0]]);
    return members.reduce((t, id) => t + this.worthOf(this.G.players[id]), 0);
  }
  /**
   * Team cards: the teammate each features (drawn big, with their name, level, suits and cash):
   * whoever on the team is taking their turn, else whoever did last.
   */
  private featured = new Map<number, number>();
  /** Team cards: the two characters, kept while the card's details are redrawn so they can grow and shrink smoothly. */
  private teamSides = new Map<number, { side: HTMLElement; imgs: Map<number, HTMLImageElement> }>();

  /** Fold the player cards into a stack (only the active player's card in front) or spread them out. */
  setCardsCollapsed(on: boolean) {
    this.setCardsMode(on ? 'smart' : 'list');
  }

  /** Show the player cards as a list or a stack, gliding every card from where it was. */
  setCardsMode(mode: CardsMode) {
    const on = mode !== 'list';
    const unfold = on !== this.stacked;
    const change = () => {
      // A stack opened for a moment, and cards lifted out of a stack, go back first.
      clearTimeout(this.openTimer);
      this.opened = null;
      for (const t of this.popped.values()) clearTimeout(t);
      this.popped.clear();
      this.cardsMode = mode;
      saveCardsMode(mode);
      this.cardsWrap.classList.toggle('collapsed', on);
      this.cardsWrap.dataset.mode = mode;
      const m = CARDS_MODES[mode];
      const ico = h('span', { class: 'cards-mode-ico', 'aria-hidden': 'true' });
      ico.innerHTML = m.icon;
      clear(this.modeChip);
      // Just the icon: its name is in the tooltip and for screen readers.
      this.modeChip.append(ico);
      this.modeChip.dataset.mode = mode;
      this.modeChip.title = m.title;
      this.modeChip.setAttribute('aria-label', m.title);
      if (this.G) this.stackCards(false);
    };
    if (unfold) this.glide(change);
    else change();
  }

  /**
   * Place each card in the stack by turn order: the active player in front, the next player
   * just behind, and the player who just went at the back. When the active player changes,
   * the old front card drops out and slides in at the back while the rest move up one.
   */
  private stackCards(cycle = true) {
    if (this.stacked) this.hideGlance();
    const ids = this.cardIds(this.G.order);
    const n = ids.length;
    const activeKey = this.cardKey(this.activePid);
    const front = ids.includes(activeKey)
      ? activeKey
      : ids.includes(this.stackFront)
        ? this.stackFront
        : ids[0];
    const prev = this.stackFront;
    this.stackFront = front;
    const on = this.stacked;
    // Stack: cards lifted out sit in a list above the stack, in turn order; the rest
    // stay in the stack, the active player's in front.
    const lifted = on ? ids.filter((id) => this.popped.has(id) && id !== front) : [];
    const stacked = ids.filter((id) => !lifted.includes(id));
    const sn = stacked.length;
    const sf = stacked.indexOf(front);
    // Room above the front card for the cards peeking out behind it.
    this.cards.style.setProperty('--stack-n', String(Math.min(sn - 1, STACK_SHOWN)));
    this.cards.style.setProperty('--pop-n', String(lifted.length));
    for (const id of ids) {
      const el = this.cardEls.get(id);
      if (!el) continue;
      const up = lifted.indexOf(id);
      el.classList.toggle('popped', up >= 0);
      el.style.setProperty('--row', String(up >= 0 ? up + 1 : lifted.length + 1));
      const d = up >= 0 ? 0 : (stacked.indexOf(id) - sf + sn) % sn;
      el.style.setProperty('--d', String(Math.min(d, STACK_SHOWN + 1)));
      el.style.zIndex = on && up < 0 ? String(n - d) : '';
      el.classList.toggle('behind', on && up < 0 && d > 0);
      el.classList.toggle('deep', on && up < 0 && d > STACK_SHOWN);
      // Cards behind the front one are only a glimpse: not clickable or reachable by Tab.
      el.inert = on && up < 0 && d > 0;
    }
    const old = this.cardEls.get(prev);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (cycle && on && old && prev !== front && !reduce && stacked.includes(prev)) {
      // The cycle: the old front card drops down out of the way (revealing the next player),
      // slips behind the stack, and rises into its place at the back.
      const d = Math.min((stacked.indexOf(prev) - sf + sn) % sn, STACK_SHOWN + 1);
      const back = stackTransform(d);
      const top = String(n + 1);
      for (const a of old.getAnimations()) a.cancel();
      old.animate(
        [
          { transform: 'none', zIndex: top, easing: 'cubic-bezier(0.5, 0, 0.75, 0)' },
          { transform: 'translateY(55%) scale(0.96)', zIndex: top, offset: 0.42 },
          {
            transform: 'translateY(55%) scale(0.96)',
            zIndex: '0',
            offset: 0.46,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          },
          { transform: back, zIndex: '0' },
        ],
        { duration: T.cardCycle },
      );
    }
  }

  /**
   * Open a folded stack into a list for a moment (the chosen layout stays): `hover` until the
   * mouse leaves, `tap` for `T.stackOpen`. A hover takes over a tap's timer.
   */
  openStack(how: 'hover' | 'tap') {
    if (!this.cardsCollapsed || (this.locked && how === 'tap')) return;
    clearTimeout(this.openTimer);
    if (how === 'tap' && this.opened !== 'hover')
      this.openTimer = window.setTimeout(() => this.closeStack(), T.stackOpen);
    const was = this.opened;
    if (how === 'hover' || !was) this.opened = how;
    if (was) return;
    this.glide(() => {
      this.cardsWrap.classList.remove('collapsed');
      this.stackCards(false);
    });
  }

  /**
   * A fresh match, once turn order is rolled: the player cards arrive one by one as a list, in
   * turn order; set to Stack, they then fold up into the stack. Resolves when they are in place.
   */
  async introCards() {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stack = this.cardsCollapsed;
    if (stack && !reduce) {
      // Opened like a tap on the stack, but with no timer: it folds below, once they are read.
      clearTimeout(this.openTimer);
      this.opened = 'tap';
      this.cardsWrap.classList.remove('collapsed');
      this.stackCards(false);
    }
    if (reduce) return;
    const els = [...this.cards.querySelectorAll<HTMLElement>('.pcard'), this.cardsBar];
    els.forEach((el, i) =>
      // Individual translate/scale, so the active card's own shift (its transform) stays put.
      el.animate(
        [
          { opacity: 0, translate: '48px 0', scale: '0.9' },
          { opacity: 1, translate: '-4px 0', scale: '1.02', offset: 0.7 },
          { opacity: 1, translate: '0 0', scale: '1' },
        ],
        {
          duration: T.orderCard,
          delay: i * T.orderCardStagger,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'backwards',
        },
      ),
    );
    await new Promise((r) => setTimeout(r, T.orderCard + (els.length - 1) * T.orderCardStagger));
    if (!stack) return;
    await new Promise((r) => setTimeout(r, T.orderCardsRead));
    if (this.opened === 'tap') this.closeStack();
  }

  /** Fold an opened stack back up. */
  private closeStack() {
    if (!this.opened) return;
    clearTimeout(this.openTimer);
    this.opened = null;
    if (!this.cardsCollapsed) return;
    this.glide(() => {
      this.cardsWrap.classList.add('collapsed');
      this.stackCards(false);
    });
  }

  /**
   * Stack: lift player `pid`'s card out of the stack into a list above it while it
   * updates, then put it back (`T.cardPop` after its last change). Every card glides from where
   * it was, as when folding.
   */
  private popCard(pid: number): boolean {
    const was = this.popped.get(pid);
    if (was) clearTimeout(was);
    const back = window.setTimeout(() => {
      this.popped.delete(pid);
      this.glide(() => this.stackCards(false));
    }, T.cardPop);
    this.popped.set(pid, back);
    // renderCards glides once for every card that rose out in this update.
    if (was == null) this.popPending = true;
    return was == null;
  }
  /** Set when a card rose out of the stack during this update (see renderCards). */
  private popPending = false;

  /**
   * Change the cards' layout with `change`, gliding every card from where it was to its new place:
   * the one motion for folding and unfolding (the layout buttons, opening a stack for a moment)
   * and for cards rising out of a stack. Front to back, one just after another.
   */
  private glide(change: () => void) {
    const generation = ++this.cardGlide;
    const els = [...this.cardEls.values()];
    const before = els.map((el) => el.getBoundingClientRect());
    for (const el of els) for (const a of el.getAnimations()) a.cancel();
    const wrap = this.cardsWrap;
    if (!this.G || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      wrap.classList.remove('stacking');
      change();
      return;
    }
    wrap.classList.add('stacking');
    change();
    this.updateInsets();
    const zoom = wrap.getBoundingClientRect().width / (wrap.offsetWidth || 1) || 1;
    let left = els.length;
    if (!left) {
      wrap.classList.remove('stacking');
      return;
    }
    const done = () => {
      if (generation === this.cardGlide && --left <= 0) wrap.classList.remove('stacking');
    };
    els.forEach((el, i) => {
      // A card the change set moving itself (the old front card dropping to the back when the
      // turn passes) keeps its own move: gliding it too would pull it out of line.
      // (The cards' own colour and fade transitions don't count.)
      if (el.getAnimations().some((x) => !(x instanceof CSSTransition))) return done();
      const a = before[i];
      const b = el.getBoundingClientRect();
      // Use the intended pose, never an in-flight CSS transition's sampled matrix: a stacked
      // card's depth, or the active card's slide out of a list (so it glides there instead of
      // snapping out once the glide ends).
      const end =
        this.stacked && el.classList.contains('behind')
          ? stackTransform(Number(el.style.getPropertyValue('--d')))
          : !this.stacked && el.classList.contains('active')
            ? ACTIVE_SHIFT
            : 'none';
      const final = end === 'none' ? '' : end;
      const dx = (a.left + a.width / 2 - (b.left + b.width / 2)) / zoom;
      const dy = (a.top - b.top) / zoom;
      const k = b.width ? a.width / b.width : 1;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(k - 1) < 0.01) return done();
      // Cards scale around their top middle (transform-origin 50% 0), matched above.
      el.animate([{ transform: `translate(${dx}px, ${dy}px) ${final} scale(${k})` }, { transform: end }], {
        duration: T.cardStack,
        delay: i * T.cardStackStagger,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        fill: 'backwards',
      }).finished.then(done, done);
    });
  }

  private fillCard(el: HTMLElement, key: number) {
    const G = this.G;
    // A team card features one teammate (see `featured`); its net worth is the team's.
    const members = this.cardMembers(key);
    const team = members.length > 1;
    let pid = members.includes(this.activePid) && !G.over ? this.activePid : (this.featured.get(key) ?? key);
    if (!members.includes(pid)) pid = members[0] ?? key;
    this.featured.set(key, pid);
    const p = G.players[pid];
    const nw = team ? this.cardWorth(key) : this.worthOf(p);
    // Another teammate featured since it was last drawn: their cash is new, not a change.
    const was = this.shown.get(key);
    const prev = was && was.pid === pid ? was : { nw: was?.nw ?? nw, cash: p.cash, pid };
    const color = PLAYER_COLORS[p.color];
    el.style.setProperty('--pc', color);
    el.classList.toggle('active', members.includes(this.activePid) && !G.over);
    el.classList.toggle('team-card', team);
    // Teams: the first mover is drawn big; the name of whoever is acting lights up.
    const lead = team ? this.cardLead(members) : pid;
    const acting = members.includes(this.activePid) && !G.over ? this.activePid : -1;
    if (team) this.teamSide(el, key, members, lead);
    el.classList.toggle('bankrupt', p.bankrupt);
    const tags: string[] = [];
    if (p.bankrupt) tags.push('Bankrupt');
    if (this.autoPids.has(p.id) && !p.bankrupt) tags.push('Auto play');
    // Teams: progress and "can win" go by the team's net worth (both teammates added up).
    const mate = teammate(G, p);
    const goal = mate && !team && !G.sharedCash ? nw + this.worthOf(mate) : nw;
    // Reached the target: net worth and portrait pulse and glow (they win at the bank).
    const canWin = !p.bankrupt && goal >= G.target && !G.over;
    el.classList.toggle('can-win', canWin);
    el.title = canWin
      ? `${team && mate ? `${p.name} & ${mate.name}` : p.name} can win! Get to the bank.`
      : '';
    const rank = this.ranks.get(key);
    // Partners (each teammate's own money and suits): a row per teammate, laid out like a normal
    // card's top row (level, name and cash on the left, suits on the right), the team's name at
    // the bottom left in the cash's place.
    const split = team && !!G.ownWallets && members.length > 1;
    // Only rebuild the card when something on it changed: rebuilding restarts its animations
    // (the hopping suits) and reloads its images, which makes the card twitch.
    const sig = JSON.stringify([
      p.name,
      p.ch,
      p.level,
      p.suits,
      p.wild,
      p.boon,
      p.bankrupt,
      rank,
      tags,
      nw,
      goal,
      p.cash,
      members,
      members.map((id) => G.players[id].name),
      lead,
      acting,
      members.map((id) => [G.players[id].boon, G.players[id].motelMoves ?? 0]),
      // Any effect that lights the sparkles (raised fees, closed shops...).
      statusLines(
        G,
        members.map((id) => G.players[id]),
      ),
      // Partners: every teammate's own row.
      split
        ? members.map((id) => [
            G.players[id].level,
            G.players[id].suits,
            G.players[id].wild,
            G.players[id].cash,
          ])
        : 0,
    ]);
    if (this.cardSigs.get(key) === sig) return;
    // Stack: when the cash or net worth of a card behind the front one changes (on someone
    // else's turn), it rises out of the stack for a moment so the change can be seen. A card that
    // only just rose starts its count-up and money chip once it has arrived.
    const moneyMoved = this.shown.has(key) && (prev.cash !== p.cash || prev.nw !== nw);
    // Never the active player's card (it is, or is about to be, in front; the stack's front only
    // moves to them once every card is filled in).
    const rising =
      moneyMoved &&
      this.cardsMode === 'smart' &&
      this.stacked &&
      key !== this.stackFront &&
      key !== this.cardKey(this.activePid)
        ? this.popCard(key)
        : false;
    this.cardSigs.set(key, sig);
    // A team card keeps its characters (they grow and shrink in place); the rest is redrawn.
    const keep = team ? this.teamSides.get(key)?.side : undefined;
    for (const c of [...el.children]) if (c !== keep) c.remove();
    const nwEl = h('span', { class: 'nw' }, plain(prev.nw));
    const cashEl = h('span', { class: 'cash' }, plain(prev.cash));
    // Partners: each teammate's cash counts up from what their row showed last.
    const mateWas = members.map((id, i) => was?.mates?.[i] ?? G.players[id].cash);
    const mateCash = members.map((id) => (id === p.id ? cashEl : h('span', { class: 'cash' })));
    if (split) mateCash.forEach((c, i) => (c.textContent = plain(mateWas[i])));
    const suitsOf = (q: Player) =>
      h(
        'span',
        {
          class: `suits ${canPromote(q) && !q.bankrupt ? 'ready' : ''}`,
          title: canPromote(q) ? 'All four suits: back to the bank to level up!' : null,
        },
        q.wild
          ? h(
              'span',
              { class: 'wild', title: `${q.wild} Suit Yourself card${q.wild > 1 ? 's' : ''}` },
              h('img', { src: wildIconURL(), alt: 'Wild' }),
              q.wild > 1 ? h('span', { class: 'wild-n' }, String(q.wild)) : null,
            )
          : null,
        ...SUITS.map((_, i) => h('img', { src: suitIconURL(i, q.suits[i]), alt: SUITS[i] })),
      );
    const mateRows = split
      ? members.map((id, i) => {
          const q = G.players[id];
          return h(
            'div',
            {
              class: `pc-row pc-top pc-mate ${acting < 0 ? '' : id === acting ? 'on' : 'off'}`,
              'data-pid': String(id),
            },
            h('span', { class: 'lvl', title: `Level ${q.level}` }, `Lv ${q.level}`),
            nameText(q.name, 'mate-name'),
            h(
              'span',
              { class: 'm-cash', title: `${q.name}'s cash` },
              h('span', { class: 'gc', 'aria-hidden': 'true' }),
              mateCash[i],
            ),
            suitsOf(q),
          );
        })
      : null;
    // A team card is named after its team ("Red Team"), with both teammates' names small under
    // it (always in the same order), the acting one brighter; a solo player keeps their name and a "Solo" chip.
    const extras = [
      ...(team && !split
        ? [
            h(
              'span',
              { class: 'pc-mates' },
              ...members.flatMap((id, i) => [
                i ? h('span', { class: 'amp' }, '&') : null,
                h('span', { class: id === acting ? 'on' : '' }, G.players[id].name),
              ]),
            ),
          ]
        : p.team != null && !team
          ? [teamChip(p.color, mateLabel(G, p))]
          : []),
      ...tags.map((t) => h('span', { class: 'tag' }, t)),
    ];
    const pct = Math.max(0, Math.min(100, (goal / G.target) * 100));
    // A kept team side stays where it is: putting it back in (even in the same place) would
    // cancel the characters' grow and shrink.
    el.append(
      ...(keep
        ? []
        : [
            h(
              'div',
              { class: 'pc-side' },
              h('img', { class: 'portrait body', src: bodyURL(p.ch), alt: '', 'data-pid': String(p.id) }),
            ),
          ]),
      h(
        'div',
        { class: 'pc-main' },
        ...(mateRows ?? []),
        mateRows
          ? null
          : h(
              'div',
              { class: 'pc-row pc-top' },
              h('span', { class: 'lvl', title: `Level ${p.level}` }, `Lv ${p.level}`),
              team
                ? nameText(teamColorName(p.color), 'pname team-name')
                : nameText(p.name, `pname ${p.name.length > 7 ? 'long' : ''}`),
              // Suits (and wild cards) at the top right; they drop below a very long name.
              h(
                'span',
                {
                  class: `suits ${canPromote(p) && !p.bankrupt ? 'ready' : ''}`,
                  title: canPromote(p) ? 'All four suits: back to the bank to level up!' : null,
                },
                p.wild
                  ? h(
                      'span',
                      { class: 'wild', title: `${p.wild} Suit Yourself card${p.wild > 1 ? 's' : ''}` },
                      h('img', { src: wildIconURL(), alt: 'Wild' }),
                      p.wild > 1 ? h('span', { class: 'wild-n' }, String(p.wild)) : null,
                    )
                  : null,
                ...SUITS.map((_, i) => h('img', { src: suitIconURL(i, p.suits[i]), alt: SUITS[i] })),
              ),
            ),
        extras.length ? h('div', { class: 'pc-row' }, ...extras) : null,
        // Progress toward the target net worth.
        h(
          'div',
          {
            class: 'bar-track',
            title: (mate ? 'Team: ' : '') + goalText(G.target, goal, p.bankrupt),
          },
          h('div', { class: 'bar-fill', style: `width:${pct}%` }),
        ),
        h(
          'div',
          { class: 'pc-row money' },
          // A coin in front of the cash, the player's place in front of their net worth (Partners:
          // the team's name in the cash's place; each teammate's cash is on their row).
          split
            ? nameText(teamColorName(p.color), 'pname team-name')
            : h(
                'span',
                { class: 'm-cash', title: team ? (G.sharedCash ? 'Team cash' : `${p.name}'s cash`) : 'Cash' },
                h('span', { class: 'gc', 'aria-hidden': 'true' }),
                cashEl,
              ),
          h(
            'span',
            { class: 'm-nw', title: team ? 'Team net worth' : 'Net worth' },
            rank && !p.bankrupt
              ? h('span', { class: `rank r${rank}`, title: `Rank ${rank}` }, ordinal(rank))
              : null,
            nwEl,
          ),
        ),
      ),
    );
    const side = el.querySelector<HTMLElement>('.pc-side');
    if (side) this.cardEffects(side, members);
    // A glance open on this card follows what changed.
    if (members.includes(this.glancePid)) this.showGlance(this.glancePid, el);
    const delta = p.cash - prev.cash;
    const known = this.shown.has(key);
    // What changed since the card was last drawn, for its little motions: the goal bar glides
    // from where it was (with a light sweep), newly collected suits pop, a changed rank bumps and
    // the cash flashes green or red as it counts.
    const memo = this.cardMemo.get(key);
    this.cardMemo.set(key, { pct, suits: [...p.suits], rank, pid });
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (memo && !still) {
      const fill = el.querySelector<HTMLElement>('.bar-fill');
      if (fill && Math.abs(memo.pct - pct) > 0.2) {
        fill.classList.add('moving');
        fill
          .animate([{ width: `${memo.pct}%` }, { width: `${pct}%` }], {
            duration: 700,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          })
          .finished.then(
            () => fill.classList.remove('moving'),
            () => {},
          );
      }
      const suitImgs = (el.querySelector(`.pc-mate[data-pid="${pid}"]`) ?? el).querySelectorAll<HTMLElement>(
        '.suits > img',
      );
      if (memo.pid === pid)
        p.suits.forEach((got, i) => got && !memo.suits[i] && suitImgs[i]?.classList.add('got'));
      if (memo.rank != null && rank != null && memo.rank !== rank)
        el.querySelector('.rank')?.classList.add('bump');
      if (split)
        members.forEach((id, i) => {
          const d = G.players[id].cash - mateWas[i];
          if (d && known) mateCash[i].classList.add(d > 0 ? 'flash-up' : 'flash-down');
        });
      else if (delta && known) cashEl.classList.add(delta > 0 ? 'flash-up' : 'flash-down');
    }
    const animate = () => {
      if (delta && known && el.isConnected) this.moneyPop(el, key, delta);
      countUp(nwEl, prev.nw, nw, plain);
      if (split) members.forEach((id, i) => countUp(mateCash[i], mateWas[i], G.players[id].cash, plain));
      else countUp(cashEl, prev.cash, p.cash, plain);
    };
    if (rising) setTimeout(animate, T.cardStack);
    else animate();
    this.shown.set(key, { nw, cash: p.cash, pid, mates: members.map((id) => G.players[id].cash) });
  }

  /**
   * A team card's characters, side by side in a fixed order (by id): the teammate moving first
   * in the team's turn (`pid`) big, the other small. They stay on the card between redraws, so
   * when the lead changes (a new round) one grows as the other shrinks (a CSS transition).
   */
  /**
   * Effects shown around the character on a player card: sparkles in the player's color rising
   * around it while a hidden status effect is on them (`statusSparkles`: Boon or Boom, raised
   * fees), and a mini die with the motel spaces saved for
   * the next roll at its bottom right. On a team card the sparkles go around both teammates (an
   * effect on either) and each saved roll gets a die.
   * Left alone when unchanged, so the sparkles don't restart whenever the card redraws.
   */
  private cardEffects(side: HTMLElement, members: number[]) {
    const G = this.G;
    const people = members.map((id) => G.players[id]);
    const lines = statusLines(G, people);
    const fx = side.querySelector<HTMLElement>(':scope > .pc-fx');
    if (!lines.length) fx?.remove();
    else if (!fx) side.append(statusSparkles(G, people)!);
    else {
      fx.title = lines.join('\n');
      fx.setAttribute('aria-label', lines.join('. '));
    }
    const saved = members
      .map((id) => G.players[id])
      .filter((q) => (q.motelMoves ?? 0) > 0 && !q.bankrupt)
      .map((q) => ({ name: q.name, n: q.motelMoves ?? 0 }));
    const look = saved.map((s) => s.n).join();
    const dice = side.querySelector<HTMLElement>(':scope > .pc-motel');
    if ((dice?.dataset.look ?? '') !== look) {
      dice?.remove();
      if (saved.length)
        side.append(
          h(
            'span',
            { class: 'pc-motel', 'data-look': look },
            // A mini copy of the die rolled on the board (pips, a red 1).
            ...saved.map((s) => {
              const die = miniDie(s.n);
              die.classList.add('pc-die');
              die.setAttribute('role', 'img');
              die.title = `${s.name}: ${s.n} motel space${s.n > 1 ? 's' : ''} added to the next roll`;
              die.setAttribute('aria-label', die.title);
              return die;
            }),
          ),
        );
    }
  }

  /**
   * The glance pop-up: a player's name, level (and a bot's difficulty and style) and the effects
   * on them right now (Boon or Boom, raised fees, closed shops, saved motel spaces, a full set of
   * suits...), with "Click to view more info". It sits beside their card, on the board side.
   */
  showGlance(pid: number, card: HTMLElement) {
    const G = this.G;
    const p = G?.players[pid];
    if (!p || this.locked || this.stacked) return;
    this.glancePid = pid;
    this.glanceCard = card;
    // A team card's glance is the team's: both teammates, each with their own effects.
    const members = G.mode === 'teams' ? this.cardMembers(this.cardKey(pid)) : [pid];
    const team = members.length > 1;
    const who = (q: Player) =>
      `Lv ${q.level} · ${q.cpu ? `${cpuLevelName(q.cpuLevel)} bot · ${cpuStyleName(q.style)}` : 'Player'}`;
    const face = (q: Player, cls = 'pg-face') => h('img', { class: cls, src: portraitURL(q.ch), alt: '' });
    const effects = (q: Player) => {
      const rows = this.glanceRows(q);
      return rows.length
        ? h('div', { class: 'pg-rows' }, ...rows)
        : h('div', { class: 'pg-none' }, 'No effects right now');
    };
    this.glance.style.setProperty('--pc', PLAYER_COLORS[p.color]);
    this.glance.classList.toggle('team', team);
    const more = this.glanceTouch
      ? team
        ? `Tap again to view ${p.name}'s info`
        : 'Tap again to view more info'
      : team
        ? 'Click a character to view more info'
        : 'Click to view more info';
    this.glance.replaceChildren(
      ...(team
        ? [
            h(
              'div',
              { class: 'pg-head' },
              h('span', { class: 'pg-faces' }, ...members.map((id) => face(G.players[id]))),
              h(
                'div',
                null,
                h('div', { class: 'pg-name' }, teamColorName(p.color)),
                h('div', { class: 'pg-who' }, members.map((id) => G.players[id].name).join(' & ')),
              ),
            ),
            ...members.map((id) => {
              const q = G.players[id];
              return h(
                'div',
                { class: `pg-mate ${id === pid ? 'on' : ''}` },
                h(
                  'div',
                  { class: 'pg-mate-head' },
                  face(q, 'pg-mini'),
                  h('b', null, q.name),
                  h('span', { class: 'pg-who' }, who(q)),
                ),
                effects(q),
              );
            }),
          ]
        : [
            h(
              'div',
              { class: 'pg-head' },
              face(p),
              h('div', null, h('div', { class: 'pg-name' }, p.name), h('div', { class: 'pg-who' }, who(p))),
            ),
            effects(p),
          ]),
      h('div', { class: 'pg-more' }, more),
    );
    coinify(this.glance);
    this.placeGlance();
    this.glance.classList.add('show');
  }

  /** The glance pop-up's line per effect on player `p` right now (none: an empty list). */
  private glanceRows(p: Player): HTMLElement[] {
    return playerEffects(this.G, p, { auto: this.autoPids.has(p.id) }).map((e) =>
      h(
        'div',
        { class: `pg-row ${e.tone}` },
        h('span', { class: 'pg-ico' }, e.icon()),
        h('span', null, e.line),
      ),
    );
  }

  /** Beside the card, on the board side (above it when the cards run along the bottom). */
  private placeGlance() {
    const card = this.glanceCard;
    if (!card || this.glancePid < 0) return;
    const c = card.getBoundingClientRect();
    const host = this.root.getBoundingClientRect();
    const g = this.glance.getBoundingClientRect();
    const H = host.height;
    let x = c.left - host.left - g.width - 10;
    let y = c.top - host.top + c.height / 2 - g.height / 2;
    if (x < 8) {
      x = Math.min(host.width - g.width - 8, Math.max(8, c.left - host.left));
      y = c.top - host.top - g.height - 10;
    }
    y = Math.max(8, Math.min(H - g.height - 8, y));
    this.glance.style.left = `${Math.round(x)}px`;
    this.glance.style.top = `${Math.round(y)}px`;
  }

  hideGlance() {
    if (this.glancePid < 0) return;
    this.glancePid = -1;
    this.glanceCard = null;
    this.glance.classList.remove('show');
  }

  private teamSide(el: HTMLElement, key: number, members: number[], pid: number) {
    let t = this.teamSides.get(key);
    const ids = [...(t?.imgs.keys() ?? [])];
    if (!t || ids.join() !== members.join() || !el.contains(t.side)) {
      t?.side.remove();
      const imgs = new Map(
        members.map((id) => [
          id,
          h('img', {
            class: 'portrait body',
            src: bodyURL(this.G.players[id].ch),
            alt: '',
          }) as HTMLImageElement,
        ]),
      );
      t = { side: h('div', { class: 'pc-side team' }, ...imgs.values()), imgs };
      this.teamSides.set(key, t);
      // Sized before it is shown, so a new card doesn't play the swap.
      for (const [id, img] of imgs) img.classList.toggle('small', id !== pid);
      el.prepend(t.side);
    }
    for (const [id, img] of t.imgs) {
      const q = this.G.players[id];
      const src = bodyURL(q.ch);
      if (img.getAttribute('src') !== src) img.src = src;
      img.classList.toggle('small', id !== pid);
      img.dataset.pid = String(id);
    }
  }

  // ------------------------------------------------------------ info pop-up

  /**
   * Open the info pop-up on a page ('game', 'stocks', 'props' or a player's id), switch it to that page,
   * or close it (null). While a player's page is up, everyone else's properties are greyed out on
   * the board.
   */
  /**
   * The info pop-up page for player `pid`: their own page, or in Teams their team's (one page per
   * team, known by its teammate with the lowest id, like the team's player card).
   */
  infoKey(pid: number): number {
    const G = this.G;
    const p = G?.players[pid];
    if (!p || G.mode !== 'teams') return pid;
    return G.players.find((q) => allies(G, q, p))?.id ?? pid;
  }

  toggleInfo(page: InfoPage | null) {
    if (!this.G) return;
    if (typeof page === 'number') page = this.infoKey(page);
    if (page === 'stocks' && this.G.rules !== 'standard') page = 'game';
    const was = this.infoPage;
    this.infoPage = page;
    // The button or chip that opened the pop-up stays lit while it is open.
    for (const [btn, at] of [
      [this.infoBtn, 'game'],
      [this.stocksChip, 'stocks'],
      [this.propsChip, 'props'],
    ] as const) {
      btn.classList.toggle('on', page === at);
      btn.setAttribute('aria-expanded', String(page === at));
    }
    this.board.focusOwner = typeof page === 'number' ? page : -1;
    if (page == null) {
      if (was != null) this.info.close();
      return;
    }
    if (was == null) this.info.open();
    else this.info.render(true);
  }

  /**
   * While a pop-up is on the screen (the info, stock market or properties pop-up, the stock
   * market or venture board during a choice, an arcade game or a dialog), the rest of the screen
   * is locked: only the action bar and the toolbar's View board, Game log, sound and Menu buttons
   * still work. The info chip, the zoom chip, the player cards (their taps) and the
   * chips under them, and the board (taps and hover) stand still until it closes. Looking at the
   * board with View board unlocks it for as long as the pop-up is away. The stack can still
   * unfold on mouse hover; this is presentation only, never a card or board interaction.
   */
  private updateLock() {
    const layers = this.root.querySelectorAll<HTMLElement>(
      ':scope > .info-layer, :scope > .stock-layer, :scope > .venture-layer, :scope > .arcade-layer',
    );
    const up =
      !this.peeking &&
      ([...layers].some((l) => !l.hidden && l.childElementCount > 0) ||
        this.modalLayer.querySelector('.modal-wrap:not(.closing)') != null);
    // Behind a blurred backdrop everything stands still, so the blur is worked out once and not
    // every frame: the board stops drawing and the HUD's animations under it pause (.hud.frozen).
    // The grown frame shrinking back (`updateGrow`) keeps the board still too: the camera's move
    // (e.g. out to the whole board for View board) waits until the frame is small, so the two
    // don't share the device's time and stutter.
    const frozen =
      (up &&
        (this.grown ||
          this.root.querySelector(':scope > :is(.over-cards, .wash-all):not([hidden])') != null)) ||
      this.closeFreeze;
    this.root.classList.toggle('frozen', frozen);
    this.board.frozen = frozen;
    if (up === this.locked) return;
    this.locked = up;
    this.root.classList.toggle('locked', up);
    this.board.locked = up;
    if (up) {
      if (this.opened === 'tap') this.closeStack();
      this.board.cardHoverPid = -1;
      this.tooltip.classList.remove('show');
      this.hideGlance();
    }
  }

  /**
   * Whether the screen behind a pop-up is darkened (a dialog's backdrop, or a pop-up's wash over
   * the cards): nothing behind it reacts then, not even to hover.
   */
  private tinted(): boolean {
    return (
      this.modalLayer.querySelector('.modal-wrap:not(.closing)') != null ||
      this.root.querySelector(':scope > :is(.over-cards, .wash-all):not([hidden])') != null
    );
  }

  /** A property clicked in the info pop-up: show it on the board (see `InfoPopup.showOnBoard`). */
  findOnBoard(id: number) {
    this.info.showOnBoard(id);
  }

  /** "+120G" / "-50G" floating out beside a player's card. */
  private moneyPop(card: HTMLElement, pid: number, delta: number) {
    const r = card.getBoundingClientRect();
    if (!r.width) return;
    const host = this.root.getBoundingClientRect();
    const n = this.pops.get(pid) ?? 0;
    this.pops.set(pid, n + 1);
    const pop = h(
      'div',
      {
        class: `money-pop ${delta > 0 ? 'up' : 'down'}`,
        style: `right:${host.right - r.left + 8}px;top:${r.top - host.top + r.height / 2 - 14 + (n % 3) * 18}px`,
      },
      `${delta > 0 ? '+' : '-'}${fmt(Math.abs(delta))}`,
    );
    this.root.append(pop);
    setTimeout(() => {
      pop.remove();
      this.pops.set(pid, Math.max(0, (this.pops.get(pid) ?? 1) - 1));
    }, 2200);
  }

  // ------------------------------------------------------------ status line and log

  /** Show the last thing that happened on the status line (it ends any wait). */
  tick(text: string, kind?: IconKind, holdMs = 0, overlay = false) {
    this.messages.push({ text, kind }, holdMs, overlay);
    if (this.logOpen) this.renderLog();
  }

  /** The action now happening; its boundary clears stale messages from the previous action. */
  action(key: string, text: string, kind?: IconKind) {
    this.messages.phase(key, { text, kind });
    if (this.logOpen) this.renderLog();
  }

  /** Refresh history even when a duplicate announcement is omitted from the action bar. */
  refreshLog() {
    if (this.logOpen) this.renderLog();
  }

  /** Online games: a button showing the room code, for anyone who needs to rejoin. */
  setRoom(code: string, link: string) {
    this.roomBtn.hidden = false;
    this.roomBtn.textContent = `Room ${code}`;
    this.roomBtn.onclick = () => {
      let copied = false;
      const copy = h('button', { class: 'btn' }, 'Copy invite link') as HTMLButtonElement;
      copy.onclick = async () => {
        try {
          if (navigator.share && 'ontouchstart' in window)
            await navigator.share({ title: 'Adventure Avenue', url: link });
          else await navigator.clipboard.writeText(link);
          copied = true;
          copy.textContent = copied ? 'Copied!' : copy.textContent;
        } catch {
          /* cancelled */
        }
      };
      const m = this.modal(
        'Room code',
        h(
          'div',
          { class: 'room-modal' },
          h('div', { class: 'room-code' }, h('small', null, 'Room code'), h('b', null, code)),
          h(
            'p',
            { class: 'hint' },
            'Anyone who drops out can rejoin: open the game, type this code in Join on the main menu and use the same name.',
          ),
          h(
            'div',
            { class: 'btn-row' },
            copy,
            h('button', { class: 'btn main', onclick: () => m.close() }, 'Close'),
          ),
        ),
      );
    };
  }

  /** Let observers read a completed action before replacing it with the pending choice. */
  private currentStatus() {
    return this.messages.current;
  }

  private showStatus() {
    if (this.promptResolve) return;
    const cur = this.currentStatus();
    if (
      !this.askHeld &&
      this.ask.classList.contains('status') &&
      this.shownStatus?.text === cur?.text &&
      this.shownStatus?.kind === cur?.kind
    )
      return;
    const from = this.askSize();
    const leaving = this.leaveAsk();
    this.fillStatus();
    waveUnits(this.ask);
    this.morphAsk(from);
    this.revealAskText();
    this.playLeave(leaving);
  }

  private fillStatus() {
    const a = this.ask;
    const cur = this.currentStatus();
    this.shownStatus = cur;
    clear(a);
    this.releaseAskSize();
    a.classList.remove('stacked', 'tab-only');
    a.classList.add('status');
    a.style.removeProperty('--pc');
    a.style.removeProperty('min-width');
    a.classList.toggle('show', !!cur);
    if (cur) {
      a.append(
        h(
          'div',
          { class: 'prompt-text ask-status' },
          // An empty slot the status chip sits on (it shows this kind's icon).
          h('span', { class: 'ab-slot' }),
          h('span', { class: 'tick-text' }, ...statusText(this.G, cur.text)),
        ),
      );
    }
    this.chip.status(cur?.kind, this.turnColor());
  }

  /** The color of the player whose turn it is (the status chip's color), if a game is on. */
  private turnColor(): string | null {
    const G = this.G;
    const p = G && !G.over ? G.players[G.order[G.turn]] : undefined;
    return p ? PLAYER_COLORS[p.color] : null;
  }

  /** Reveal the complete laid-out message without moving text or delaying its buttons. */
  private revealAskText() {
    // New content waves in letter by letter (and piece by piece: icon, ticket, buttons). While the
    // bar is resizing it waits until the bar is nearly its new size, so nothing shows before
    // there is room for it.
    const morphing = this.ask.classList.contains('morphing');
    waveIn(this.ask, morphing ? ASK_WAVE_WAIT : 0, morphing ? ASK_BUTTONS_WAIT : 0);
    // Splitting the text into letters is our own change: don't let the watcher re-morph for it.
    this.askChanges.takeRecords();
  }

  /**
   * Lift the bar's current content out before it is replaced, pinned where it is, so it can wave
   * out (`playLeave`) while the new content comes in. Nothing when the bar is hidden.
   */
  private leaveAsk(): HTMLElement | null {
    const a = this.ask;
    if (!a.classList.contains('show') || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const box = a.getBoundingClientRect();
    const style = getComputedStyle(a);
    // The bar grows from its bottom middle (or its bottom left when it sits bottom left), so the
    // lifted content is pinned to that point and stays put on screen while the bar resizes.
    const fromLeft = this.root.classList.contains('ab-left');
    const anchorX = fromLeft ? box.left + parseFloat(style.borderLeftWidth) : box.left + box.width / 2;
    const anchorY = box.bottom - parseFloat(style.borderBottomWidth);
    const layer = h('div', {
      class: `ask-leaving ${fromLeft ? 'from-left' : ''}`,
      'aria-hidden': 'true',
      inert: '',
    });
    const old = [...a.children].filter((c) => !c.classList.contains('ask-leaving')) as HTMLElement[];
    const places = old.map((c) => c.getBoundingClientRect());
    old.forEach((c, i) => {
      const r = places[i];
      Object.assign(c.style, {
        position: 'absolute',
        margin: '0',
        left: `${r.left - anchorX}px`,
        top: `${r.top - anchorY}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
      });
      layer.append(c);
    });
    return layer.childElementCount ? layer : null;
  }

  /** Put the lifted content back on top and wave it out quickly, then remove it. */
  private playLeave(layer: HTMLElement | null) {
    if (!layer || !this.ask.classList.contains('show')) return;
    this.ask.append(layer);
    this.askChanges.takeRecords();
    const done = waveOut(layer);
    window.setTimeout(() => layer.remove(), done);
  }

  /** The waiting line the game log last showed, so a new one types in. */

  /** Release the temporary layout before measuring or replacing the bar's content. */
  private stopAskMorph() {
    const anim = this.askAnim;
    this.askAnim = null;
    // Clear callbacks first: an old cancellation must never finish a newer animation.
    if (anim) {
      anim.onfinish = null;
      anim.oncancel = null;
      anim.cancel();
    }
    if (this.askContent) {
      const focused = this.ask.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)
        : null;
      this.askContent.replaceWith(...this.askContent.childNodes);
      this.askContent = null;
      focused?.focus({ preventScroll: true });
    }
    this.ask.classList.remove('morphing');
  }

  /** Capture the visible size before cancelling, including an interrupted resize. */
  private askSize() {
    const a = this.ask;
    const rect = a.getBoundingClientRect();
    const size = a.classList.contains('show') ? { w: rect.width, h: rect.height } : null;
    this.stopAskMorph();
    return size;
  }

  /** The question text squeezed into a sliver beside the buttons (cut off rather than wrapped). */
  private askTextSqueezed() {
    const t = this.ask.querySelector<HTMLElement>(':scope > .prompt-text');
    return !!t && t.clientWidth < 140 && t.scrollWidth > t.clientWidth + 2;
  }

  /**
   * Last resort, so nothing in the action bar is ever cut off: when its options still don't fit
   * beside the player cards (even bottom left), it spreads over them, with the board and the
   * cards blurred behind it (`.ab-over`). Rechecked whenever the bar changes, but never while it
   * is morphing (its size then is mid-way, not what it will be).
   */
  private fitAskOver() {
    const a = this.ask;
    if (a.classList.contains('morphing')) return;
    const was = this.root.classList.contains('ab-over');
    this.root.classList.remove('ab-over');
    // The action panel already fills the screen: never spread it over the cards.
    const need = !this.grown && a.classList.contains('show') && this.askOverflows();
    this.root.classList.toggle('ab-over', need);
    if (need || was) this.updateInsets();
  }

  /**
   * Whether anything in the action bar is cut off or has to scroll to be seen: a button, the
   * question or one of its chips reaching outside the bar, a button row that has to scroll, or
   * the question squeezed into a sliver. (The bar's own scroll size isn't used: button rows keep
   * a little spare room around them for shadows and the main button's nudge, which pokes past
   * the bar without hiding anything.)
   */
  private askOverflows(): boolean {
    const a = this.ask;
    if (this.askTextSqueezed()) return true;
    // Where an element sits in the bar's layout, ignoring transforms: the wave's bounce and the
    // main button's hop briefly grow or move pieces, and must never count as not fitting.
    const place = (el: HTMLElement) => {
      let x = 0;
      let y = 0;
      let n: HTMLElement | null = el;
      while (n && n !== a) {
        x += n.offsetLeft;
        y += n.offsetTop;
        n = n.offsetParent as HTMLElement | null;
      }
      return n === a ? { left: x, top: y, right: x + el.offsetWidth, bottom: y + el.offsetHeight } : null;
    };
    for (const el of a.querySelectorAll<HTMLElement>('button, .prompt-text, .facts, .m-card, .digits')) {
      // Content on its way out (waving away) doesn't count.
      if (el.closest('.ask-leaving') || !el.offsetWidth) continue;
      const r = place(el);
      if (!r) continue;
      if (r.left < -2 || r.right > a.clientWidth + 2 || r.top < -2 || r.bottom > a.clientHeight + 2)
        return true;
    }
    // A button row whose buttons reach past its own edge (by layout, not animation).
    return [...a.querySelectorAll<HTMLElement>('.btn-row, .tb-btns')].some((row) => {
      const edge = place(row);
      if (!edge) return false;
      return [...row.children].some((c) => {
        const r = place(c as HTMLElement);
        return !!r && r.right > edge.left + row.clientWidth + 2;
      });
    });
  }

  /**
   * Buttons beside the question when they fit, under it when they don't: try the side-by-side
   * layout first and switch to the stacked one (`.ab-col`) only if the buttons wrap onto a second
   * line, the question's title is cut short or the question is squeezed narrow. (If even that
   * doesn't fit, `fitAskOver` spreads the bar over the cards as the last resort.)
   */
  private chooseAskLayout() {
    const a = this.ask;
    a.classList.remove('ab-col');
    // The building picker: the question with Build / Skip side by side in the top right, the
    // building cards across the full width below. When a centered bar squeezes the cards so their
    // names are cut short, the bar moves bottom left for this window size (`abLeftAt`), like any
    // question that doesn't fit centered.
    const bp = a.querySelector<HTMLElement>('.bp');
    if (bp && !this.root.classList.contains('ab-left') && !this.root.classList.contains('upright')) {
      const names = [...bp.querySelectorAll<HTMLElement>('.bp-name')];
      if (names.some((n) => n.offsetWidth > 0 && n.scrollWidth > n.clientWidth + 1)) {
        this.abLeftAt = document.documentElement.clientWidth || window.innerWidth;
        this.updateInsets();
      }
    }
    if (!a.classList.contains('show') || a.classList.contains('status') || a.classList.contains('stacked'))
      return;
    const text = a.querySelector<HTMLElement>(':scope > .prompt-text');
    const row = a.querySelector<HTMLElement>(':scope > .btn-row');
    const btns = row ? ([...row.children] as HTMLElement[]) : [];
    if (!text || !btns.length) return;
    // A row laid out as a column on purpose (two stacked choices) isn't "wrapped".
    const wrapped =
      getComputedStyle(row!).flexDirection !== 'column' &&
      btns.some((b) => b.offsetTop > btns[0].offsetTop + btns[0].offsetHeight / 2);
    const title = text.querySelector<HTMLElement>('.rich-title');
    const cut = !!title && title.scrollWidth > title.clientWidth + 2;
    // Squeezed: a narrow question that has to wrap or is cut (a short one is just short).
    const cs = getComputedStyle(text);
    const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
    // (A few facts one per line, `.q-facts`, are meant to be several lines tall.)
    const squeezed =
      text.clientWidth < 150 &&
      (text.scrollWidth > text.clientWidth + 2 ||
        (!title && !text.querySelector('.q-facts') && text.offsetHeight > line * 1.6));
    if (wrapped || cut || squeezed) a.classList.add('ab-col');
  }

  /** Measure once, then resize the shell without repeatedly rewrapping its text. */
  private morphAsk(from: { w: number; h: number } | null) {
    const a = this.ask;
    // The bar is resizing into or out of the action panel: that resize settles it (`morphPanel`).
    if (this.panelAnim && a.classList.contains('panel-morph')) {
      this.askMissed = true;
      return;
    }
    this.chip.kick(ASK_MORPH_MS + 400);
    this.updateInsets();
    this.chooseAskLayout();
    // If a centered bar can't fit its options, it moves bottom left (for this window size, not
    // just this question) instead of letting buttons spill. Measured by layout (`askOverflows`),
    // never by the bar's own scroll size: the main button's hop and the old options waving out
    // poke past the bar for a moment, and must not push a bar that fits into the corner.
    if (
      a.classList.contains('show') &&
      !this.root.classList.contains('ab-left') &&
      !this.root.classList.contains('upright') &&
      this.askOverflows()
    ) {
      this.abLeftAt = document.documentElement.clientWidth || window.innerWidth;
      this.updateInsets();
    }
    this.fitAskOver();
    if (!from || !a.classList.contains('show') || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const rect = a.getBoundingClientRect();
    const to = { w: rect.width, h: rect.height };
    if (Math.abs(to.w - from.w) < 1 && Math.abs(to.h - from.h) < 1) return;
    this.chip.resizing(to.w, to.h);
    const style = getComputedStyle(a);
    const content = h('div', { class: 'ask-content' });
    const bl = parseFloat(style.borderLeftWidth);
    const pl = parseFloat(style.paddingLeft);
    // Keep the destination layout, including phone/stacked prompts, for the whole morph, pinned
    // exactly where it will sit when the bar is done resizing. The bar grows from its bottom
    // middle (bottom left when it sits bottom left), so the content is pinned to the bottom and
    // to that point, and never moves while the bar resizes around it.
    Object.assign(content.style, {
      position: 'absolute',
      bottom: style.paddingBottom,
      left: this.root.classList.contains('ab-left') ? `${pl}px` : `calc(50% + ${bl + pl - to.w / 2}px)`,
      width: `${to.w - bl - parseFloat(style.borderRightWidth) - pl - parseFloat(style.paddingRight)}px`,
      height: `${to.h - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)}px`,
      flexDirection: style.flexDirection,
      alignItems: style.alignItems,
      justifyContent: style.justifyContent,
      gap: style.gap,
    });
    const focused = a.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    content.append(...a.childNodes);
    a.append(content);
    focused?.focus({ preventScroll: true });
    this.askContent = content;
    a.classList.add('morphing');
    const anim = a.animate(
      bounceFrames(
        { left: 0, top: 0, width: from.w, height: from.h },
        { left: 0, top: 0, width: to.w, height: to.h },
        // No minimum while resizing (the tab's min-width would snap the bar wider at once).
        (r) => ({ width: `${r.width}px`, height: `${r.height}px`, minHeight: '0px', minWidth: '0px' }),
      ),
      { duration: ASK_MORPH_MS },
    );
    this.askAnim = anim;
    const end = () => {
      if (this.askAnim !== anim) return;
      this.stopAskMorph();
      this.updateInsets();
      this.fitAskOver();
    };
    anim.onfinish = end;
    anim.oncancel = end;
  }

  /** Open or close the game log panel (top right, under the toolbar); it pops in from its button. */
  toggleLog(open = !this.logOpen) {
    if (open === this.logOpen) return;
    this.logOpen = open;
    this.logPanel.hidden = !open;
    this.logBtn.classList.toggle('on', open);
    this.logBtn.setAttribute('aria-expanded', String(open));
    this.logSeen = -1;
    this.renderLog(true);
    if (open && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.logPanel.animate(
        [
          { opacity: 0, transform: 'translateY(-8px) scale(0.96)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
    }
    if (!open) this.logBtn.focus({ preventScroll: true });
  }

  private renderLog(first = false) {
    if (!this.logOpen || !this.G) {
      clear(this.logBox);
      return;
    }
    const old = this.logBox.querySelector<HTMLElement>('.log-list');
    // The front turn's cap (when its entries are capped to the room above the player cards), so
    // the redrawn turn keeps it instead of starting over.
    const oldBody = old?.querySelector<HTMLElement>('.turn-card.front .turn-body.clamped');
    const oldCap = oldBody
      ? { key: oldBody.closest<HTMLElement>('.turn-card')?.dataset.key, max: oldBody.style.maxHeight }
      : null;
    const oldH = old?.getBoundingClientRect().height ?? 0;
    // The turn being played is kept at the top of the panel, unless the reader scrolled away
    // from it (or is opening an earlier turn, below).
    const keep = old?.scrollTop ?? 0;
    // A new turn starting brings the log back to it.
    // The turn the log shows as current: the one handed to (`logTurn`, set when the turn is
    // actually passed on, so the last turn stays up until then), else the game's own.
    const liveKey = this.logTurn ?? liveTurnKey(this.G);
    const pinned = !old || Math.abs(keep - this.logPinTop) < 40 || liveKey !== this.logLiveKey;
    // Browsing back through the stacked log ends when a new turn starts; a turn being played
    // shown full size moves on to the new one.
    if (liveKey !== this.logLiveKey) {
      this.logBack = 0;
      if (this.logFull && this.logFull === this.logLiveKey) {
        this.logFull = liveKey;
        this.logFullScroll = null;
      }
    }
    this.logLiveKey = liveKey;
    const stacked = logStyle() === 'stack';
    // Stacked: the turn in front (the one being played, or an earlier one scrolled back to) is
    // open; the others are folded.
    const keys = turnKeys(this.G, liveKey);
    this.logBack = Math.max(0, Math.min(this.logBack, keys.length - 1));
    const frontKey = keys[keys.length - 1];
    // Scrolled back: a column from the turn scrolled to down to the one being played, the
    // earliest at the top, in a fixed area on the right; turns running past its bottom fade out.
    // Full size: just that turn (gone from the log: back to the stack).
    if (this.logFull && (!stacked || !keys.includes(this.logFull))) this.logFull = null;
    const full = this.logFull;
    // Where the full-size turn was scrolled to (kept unless it was at its newest entries).
    const oldFull = full ? old?.querySelector<HTMLElement>('.turn-card.front .turn-body') : null;
    if (oldFull)
      this.logFullScroll =
        oldFull.scrollTop + oldFull.clientHeight >= oldFull.scrollHeight - 8 ? null : oldFull.scrollTop;
    const browsing = stacked && !full && this.logBack > 0;
    const top = keys.length - 1 - this.logBack;
    const shown = full ? [full] : browsing ? keys.slice(top) : [frontKey];
    // What was there before the redraw, so what changed can grow, shrink or fade in smoothly
    // (not on the log's first draw, which just appears).
    const animate = !first && this.logSeen >= 0;
    const before: LogBefore = {
      cards: new Map(),
      lines: new Set(),
      rounds: new Set(),
      wait: null,
      view: new Map(),
      strips: new Map(),
      browsing: !!old?.parentElement?.parentElement?.classList.contains('browsing'),
    };
    if (old && animate) {
      for (const card of old.querySelectorAll<HTMLElement>('.turn-card')) {
        before.cards.set(card.dataset.key ?? '', { folded: card.classList.contains('folded') });
        // The turns in view (the stack's front, or the column), with where they were, and the
        // strips peeking out behind the column (their depth), so folding back can move them all.
        if (card.classList.contains('in-view') || card.classList.contains('front')) {
          const r = card.getBoundingClientRect();
          before.view.set(card.dataset.key ?? '', { top: r.top, h: r.height });
        } else if (card.classList.contains('behind') && !card.classList.contains('deep')) {
          const r = card.getBoundingClientRect();
          before.strips.set(card.dataset.key ?? '', {
            top: r.top,
            d: Number(card.style.getPropertyValue('--d')) || 1,
          });
        }
      }
      for (const line of old.querySelectorAll<HTMLElement>('[data-line]'))
        before.lines.add(line.dataset.line!);
      for (const r of old.querySelectorAll<HTMLElement>('.log-round')) before.rounds.add(r.dataset.key!);
      const w = old.querySelector<HTMLElement>('.turn-card.live .log-line.waiting');
      if (w)
        before.wait = {
          key: w.dataset.line!,
          text: w.querySelector('.log-text')?.textContent ?? '',
          h: w.getBoundingClientRect().height,
          x: w.querySelector(':scope > .log-entry')?.getBoundingClientRect().left ?? 0,
          y: w.querySelector(':scope > .log-entry')?.getBoundingClientRect().top ?? 0,
        };
    }
    clear(this.logBox);
    const G = this.G;
    // Lines added since the last render fade in (in place of the waiting line they answer).
    const previous = this.logHeadId ? G.log.findIndex((line) => line.id === this.logHeadId) : -1;
    const fresh =
      this.logSeen < 0
        ? 0
        : this.logHeadId
          ? previous < 0
            ? G.log.length
            : previous
          : Math.max(0, G.log.length - this.logSeen);
    this.logSeen = G.log.length;
    this.logHeadId = G.log[0]?.id;
    // The waiting line stands for the entry that will go there, so it stays until one does: a
    // status that clears for a moment between two waits does not take it away.
    // Once an entry has taken its place, the same text does not come back under it.
    let waiting: { text: string; kind?: IconKind; ending?: boolean; sub?: boolean } | undefined =
      this.waiting ?? undefined;
    const head = G.log[0]?.id;
    const held = this.logWaitHeld?.turn === liveKey ? this.logWaitHeld : null;
    // While the finished turn is still shown (before the handoff), what the game waits on is
    // already the next player's: kept for their turn, never filed under this one.
    if (liveKey !== liveTurnKey(G)) waiting = undefined;
    else if (waiting) {
      if (held && held.waiting.text === waiting.text && held.head !== head) waiting = undefined;
      else this.logWaitHeld = { turn: liveKey, head, waiting };
    } else if (held && held.head === head) waiting = held.waiting;
    else if (held) this.logWaitHeld = null;
    // A waiting line is only made for what the player is really being asked or doing, never
    // as a placeholder: so its place (main line or branch) always follows the real next entry,
    // and a line once made is always taken over by an entry.
    // Where the next entry will go, by the game's own rule: after a landing, everything up to the
    // next roll or landing is a follow-up on that landing's branch; rolls and landings are main
    // entries. So once the turn's latest main entry is a landing, the waiting line sits on its
    // branch, unless it waits on movement (a roll, a move, a ride), which makes a main entry.
    if (waiting && waiting.kind !== 'move') {
      // (The turn being played itself: a team's card holds both teammates' turns.)
      const root = G.log.find(
        (l) => l.round === G.round && l.turn === G.turn && (l.action === 'land' || l.action === 'roll'),
      );
      if (root?.action === 'land') waiting = { ...waiting, sub: true };
    }
    // Once the turn is over (the game has moved on and the log is only waiting for the handoff),
    // nothing is left to wait on: the waiting line shrinks away, then is gone.
    const turnOver = this.logTurn != null && this.logTurn !== liveTurnKey(G);
    if (!turnOver) this.logWaitEnd = null;
    else {
      if (!this.logWaitEnd && this.logWaitShown)
        this.logWaitEnd = { t: performance.now(), waiting: this.logWaitShown };
      const end = this.logWaitEnd;
      waiting =
        end && performance.now() - end.t < LOG_SLIDE_MS ? { ...end.waiting, ending: true } : undefined;
    }
    // The waiting line as drawn now, so the end of a turn knows whether one was showing.
    this.logWaitShown = waiting && !waiting.ending ? waiting : this.logWaitEnd ? this.logWaitShown : null;
    const list = logView(G, liveKey, {
      waiting,
      fresh,
      onTile: (id) => this.board.focusLogTile(id),
      onCard: (id) => this.showCard(id),
      onFull: stacked ? (key) => this.toggleLogFull(key) : undefined,
      fullKey: full,
      // The turns in view are open (and, in the column, ones leaving it, so they shrink away whole).
      open: stacked ? new Set([...shown, ...before.view.keys()]) : this.logOpenTurns,
      // Stacked, turns are browsed by scrolling, so their headers are not fold buttons.
      onToggle: stacked
        ? undefined
        : (key) => {
            if (!this.logOpenTurns.delete(key)) this.logOpenTurns.add(key);
            // Reading an earlier turn: leave the scroll where the reader put it.
            this.logPinTop = NaN;
            this.renderLog();
          },
    });
    // A compact log stays compact through the redraw (it is re-checked in `followLog`), so its
    // turns are measured where they really are.
    if (old?.classList.contains('log-tight')) list.classList.add('log-tight');
    // The list starts as tall as before, so restoring the scroll is not cut short (and folding
    // back into the stack shrinks the area smoothly instead of all at once).
    if (old?.style.height) list.style.height = old.style.height;
    else if (old && stacked && !browsing && this.logPanel.classList.contains('browsing'))
      list.style.height = `${oldH}px`;
    this.logBox.append(
      h(
        'div',
        { class: 'drawer-head' },
        h('h3', null, 'Game log'),
        h(
          'button',
          {
            class: 'btn small ghost',
            onclick: (e: MouseEvent) => {
              e.stopPropagation();
              this.toggleLog(false);
            },
          },
          'Close',
        ),
      ),
      list,
    );
    // Stacked log (the default): no panel; the turns stack like the player cards (see `stackLog`).
    this.logPanel.classList.toggle('chromeless', stacked);
    this.logPanel.classList.toggle('browsing', browsing);
    this.logPanel.classList.toggle('full', !!full);
    if (stacked) this.stackLog(list, shown);
    if (full) {
      // Full size: the turn fills the right side and scrolls; no cap, no following.
      list.style.height = '';
      const body = list.querySelector<HTMLElement>('.turn-card.front .turn-body');
      if (body) {
        const at = this.logFullScroll;
        requestAnimationFrame(() => {
          body.scrollTop = at ?? body.scrollHeight;
        });
        body.scrollTop = at ?? body.scrollHeight;
      }
      if (animate) this.animateLog(list, before, stacked);
      return;
    }
    if (oldCap) {
      const body = list.querySelector<HTMLElement>(`.turn-card.front[data-key="${oldCap.key}"] .turn-body`);
      if (body) {
        body.classList.add('clamped');
        body.style.maxHeight = oldCap.max;
        // Laid out at the old cap first, so a new cap set next eases from it (not jumps).
        void body.offsetHeight;
      }
    }
    // The live turn's glow and float keep their rhythm across redraws (a new box would restart
    // them, nudging it a few pixels each time).
    const phase = `-${Math.round(performance.now() % 2400)}ms`;
    for (const card of list.querySelectorAll<HTMLElement>('.turn-card.live'))
      card.style.animationDelay = `${phase}, ${phase}`;
    list.scrollTop = keep;
    if (animate) this.animateLog(list, before, stacked);
    // The column sizes itself as its turns grow and shrink; the stack follows its front turn.
    if (browsing) {
      list.style.height = '';
      this.markCutTurns(list);
    } else if (pinned || stacked) this.followLog(list, first || !animate, stacked);
  }

  /**
   * The turn ("round:turn") the log shows as current, set by the host when a turn is actually
   * handed to the next player (after a beat at the end of the last one). Null: the game's own.
   */
  logTurn: string | null = null;
  /** Where the log's scroll was last pinned (NaN: the reader scrolled it themselves). */
  private logPinTop = NaN;
  /** The turn the log last showed as current, to notice a new one starting. */
  private logLiveKey = '';
  private logFollow = 0;
  /** The last waiting line, kept until an entry takes its place (see `renderLog`). */
  private logWaitHeld: { turn: string; head?: string; waiting: { text: string; kind?: IconKind } } | null =
    null;
  /** Waiting lines that came in after an entry was logged where the last one stood. */
  private logWaitAfter = new Set<string>();
  /** The waiting line sliding to a new place: when, where from, and whether it keeps its room. */
  private logWaitMove = new Map<
    string,
    {
      t: number;
      from: { key: string; text: string; h: number; x: number; y: number };
      keep: boolean;
    }
  >();
  /** The waiting line the log last drew (null: none), for the end of a turn. */
  private logWaitShown: { text: string; kind?: IconKind; sub?: boolean } | null = null;
  /** The waiting line on its way out at the end of a turn: when it started, and what it said. */
  private logWaitEnd: { t: number; waiting: { text: string; kind?: IconKind } } | null = null;
  /** Lines whose text is changing (a waiting line's new text, or the entry replacing it). */
  private logSwap = new Map<string, { text: string; t: number; from: number }>();
  /** Turns coming into or leaving the column of turns in view, to carry on across redraws. */
  private logViewMove = new Map<
    string,
    { t: number; kind: 'out' | 'in' | 'depth' | 'gone'; dy: number; d0: number; h: number }
  >();
  /** How many turns back the stacked log is showing (0: the turn being played). */
  private logBack = 0;
  /**
   * The turn shown full size (its button: on a turn whose entries are cut off), pulled out of
   * the stack to fill the right side of the screen, scrolling; null: the stack.
   */
  private logFull: string | null = null;

  /** Show turn `key` full size, or (tapped on the full-size turn) go back to the stack. */
  private toggleLogFull(key: string) {
    const card = () => this.logBox.querySelector<HTMLElement>(`.turn-card[data-key="${CSS.escape(key)}"]`);
    const from = card()?.getBoundingClientRect();
    const opening = this.logFull !== key;
    this.logFull = opening ? key : null;
    // Opened at its newest entries.
    this.logFullScroll = null;
    this.renderLog(true);
    const el = card();
    if (!from || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = el.getBoundingClientRect();
    if (opening) {
      // The turn grows out of its place in the stack into the full-size card: the card is cut
      // down to where the turn was, then the cut opens out to its whole size.
      const inset = (t: number, r: number, b: number, l: number) =>
        `inset(${Math.max(0, t)}px ${Math.max(0, r)}px ${Math.max(0, b)}px ${Math.max(0, l)}px round 14px)`;
      el.animate(
        [
          {
            clipPath: inset(
              from.top - to.top,
              to.right - from.right,
              to.bottom - from.bottom,
              from.left - to.left,
            ),
          },
          { clipPath: inset(0, 0, 0, 0) },
        ],
        { duration: T.logFull, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
    } else {
      // Back to the stack: the turn slides from where the full-size card's top was into its
      // place, settling in.
      el.animate(
        [
          {
            transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(1.02)`,
            opacity: 0.6,
          },
          { transform: 'none', opacity: 1 },
        ],
        { duration: T.logFull * 0.8, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
    }
  }
  /** The full-size turn's scroll, kept across redraws (null: at its newest entries). */
  private logFullScroll: number | null = null;
  private logWheel = { sum: 0, at: 0, step: 0 };
  private logTouchY: number | null = null;
  private logLeave = 0;

  /**
   * The stacked log: like the player cards' stack, the turn in front is open and the turns
   * before it sit behind, each peeking out a little higher and narrower in its player's color
   * (the three before it; older ones are hidden). Scrolling over the log (or swiping on it, or
   * tapping the strips) brings earlier turns to the front one at a time; the newer turns drop
   * out of sight below, and come back as you scroll forward again. Each turn's place: `--d` 0 in
   * front, 1, 2, 3 behind (4+ hidden), negative for the newer turns out of sight.
   */
  private stackLog(list: HTMLElement, column: string[]) {
    // The turns in view, one under the other (just the turn being played when not scrolled
    // back); the turns before them stacked behind the top one, peeking out above it; newer
    // turns past the bottom out of sight.
    const cards = [...list.querySelectorAll<HTMLElement>('.turn-card')];
    const n = cards.length;
    const top = Math.max(
      0,
      cards.findIndex((c) => column.includes(c.dataset.key ?? '')),
    );
    list.style.setProperty('--stack-n', String(Math.min(top, STACK_SHOWN)));
    cards.forEach((card, i) => {
      const inView = column.includes(card.dataset.key ?? '');
      const d = i < top ? Math.min(top - i, STACK_SHOWN + 1) : 0;
      card.classList.toggle('in-view', inView);
      card.classList.toggle('front', i === top);
      card.classList.toggle('col-top', i === top);
      card.classList.toggle('behind', d > 0);
      card.classList.toggle('deep', d > STACK_SHOWN);
      card.classList.toggle('out-view', !inView && d === 0);
      card.style.setProperty('--d', String(d));
      card.style.zIndex = String(inView ? n + 1 : n - d);
      // Only the turns in view can be used: the strips are glimpses.
      card.inert = !inView;
    });
    // A tap on the strips peeking out above the top turn steps back one turn.
    list.addEventListener('click', (e) => {
      const front = cards[top];
      if (front && e.clientY < front.getBoundingClientRect().top) this.stepLog(1);
    });
  }

  /**
   * Scrolled back: the turns in the column that run into its faded bottom (over the player
   * cards) are cut off, so they get the full-size button too (`.cut`). Checked again once the
   * column has finished moving.
   */
  private markCutTurns(list: HTMLElement) {
    const mark = () => {
      if (!list.isConnected) return;
      const bottom = list.getBoundingClientRect().bottom - 28;
      for (const card of list.querySelectorAll<HTMLElement>('.turn-card.in-view'))
        card.classList.toggle('cut', card.getBoundingClientRect().bottom > bottom);
    };
    requestAnimationFrame(mark);
    setTimeout(mark, LOG_SLIDE_MS + 50);
  }

  /** Step the stacked log `by` turns back (positive) or forward (negative). */
  private stepLog(by: number) {
    const back = Math.max(0, this.logBack + by);
    if (back === this.logBack || !this.logOpen || logStyle() !== 'stack') return;
    this.logBack = back;
    this.renderLog();
  }

  /**
   * Scrolling over the stacked log browses its turns: up for earlier turns, down to come back.
   * Small trackpad scrolls add up to one step, and steps are paced so each move can be seen.
   */
  private onLogWheel(e: WheelEvent) {
    // Full size: the turn scrolls like any list.
    if (logStyle() !== 'stack' || this.logFull) return;
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    const w = this.logWheel;
    if (now - w.at > 300) w.sum = 0;
    w.at = now;
    w.sum += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    if (Math.abs(w.sum) < 40 || now - w.step < 220) return;
    this.stepLog(w.sum < 0 ? 1 : -1);
    w.sum = 0;
    w.step = now;
  }

  /**
   * Size the log to the turn being played and keep it at the top: the panel is as tall as that
   * turn (with its round heading, when it opens the round), so it grows down as entries arrive
   * and shrinks when a new, shorter turn starts; earlier turns sit above it, a scroll away. Once
   * the turn is taller than the room there is, the log shows its newest entries. Right away on
   * the first draw; otherwise easing there over the log's animation and following it as it grows.
   */
  private followLog(list: HTMLElement, now: boolean, stack = false) {
    cancelAnimationFrame(this.logFollow);
    const measure = () => {
      const cards = list.querySelectorAll<HTMLElement>('.turn-card');
      // Stacked, the turn in front (possibly an earlier one); otherwise the last turn.
      const live = (stack && list.querySelector<HTMLElement>('.turn-card.front')) || cards[cards.length - 1];
      if (!live) return null;
      const style = getComputedStyle(list);
      const pad = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
      // Stacked: the front turn plus the strips peeking out above it, never scrolled. It never
      // reaches over the player cards: when the turn is taller than the room above them, its
      // entries keep only the newest in view (the older ones fade out at the top), with its
      // header still showing, so the last few actions are always there.
      if (stack) {
        const cards = this.cardsWrap.getBoundingClientRect();
        const avail = cards.height
          ? Math.max(70, cards.top - list.getBoundingClientRect().top - 6)
          : Infinity;
        // Very little room (a phone with the cards listed): a compact turn (slim header, tight
        // lines, the strips tucked away), so the last few entries still fit.
        const tight = avail < 200;
        list.classList.toggle('log-tight', tight);
        const st = getComputedStyle(list);
        const room =
          (tight ? 0 : (parseFloat(st.getPropertyValue('--stack-n')) || 0) * 7) +
          (parseFloat(st.paddingTop) || 0) +
          (parseFloat(st.paddingBottom) || 0);
        const body = live.querySelector<HTMLElement>('.turn-body');
        if (body) {
          // Measured without letting go of the current cap (the body's full content height is
          // its scrollHeight either way), so a cap that changes eases (CSS) rather than jumping.
          const bodyFull = body.scrollHeight;
          const full = live.offsetHeight - body.offsetHeight + bodyFull;
          const over = full + room - avail;
          const clamp = over > 0 && bodyFull > 40;
          if (clamp) {
            if (!body.classList.contains('clamped')) {
              // Starts easing from its height now.
              body.style.maxHeight = `${body.offsetHeight}px`;
              void body.offsetHeight;
              body.classList.add('clamped');
            }
            body.style.maxHeight = `${Math.max(40, bodyFull - over)}px`;
            body.scrollTop = body.scrollHeight;
          } else if (body.classList.contains('clamped')) {
            body.classList.remove('clamped');
            body.style.maxHeight = '';
          }
        }
        return { top: 0, height: Math.max(live.offsetHeight, live.scrollHeight) + room };
      }
      const before = live.previousElementSibling as HTMLElement | null;
      const first = before?.classList.contains('log-round') ? before : live;
      // The list is the boxes' offset parent, so these are measured from the list's top.
      const top = first.offsetTop - (parseFloat(style.paddingTop) || 0);
      // `scrollHeight`: the turn's full height, even while its box is still growing in.
      const height = live.offsetTop - first.offsetTop + Math.max(live.offsetHeight, live.scrollHeight) + pad;
      return { top, height };
    };
    const place = (m: { top: number; height: number }) =>
      Math.max(0, m.top, m.top + m.height - list.clientHeight);
    if (now || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const m = measure();
      if (!m) return;
      list.style.height = `${m.height}px`;
      list.scrollTop = place(m);
      this.logPinTop = list.scrollTop;
      return;
    }
    const startTop = list.scrollTop;
    const startH = list.getBoundingClientRect().height;
    const t0 = performance.now();
    const stop = () => cancelAnimationFrame(this.logFollow);
    // The reader taking over (scrolling or touching) stops the following.
    list.addEventListener('wheel', stop, { once: true, passive: true });
    list.addEventListener('touchstart', stop, { once: true, passive: true });
    const step = () => {
      if (!list.isConnected) return;
      const m = measure();
      if (!m) return;
      const p = Math.min(1, (performance.now() - t0) / LOG_SLIDE_MS);
      const e = 1 - (1 - p) ** 3;
      // Growing follows the entries as they grow; only shrinking (a new, shorter turn) eases.
      list.style.height = `${m.height >= startH ? m.height : startH + (m.height - startH) * e}px`;
      list.scrollTop = startTop + (place(m) - startTop) * e;
      this.logPinTop = list.scrollTop;
      // Keep following while anything in the log is still growing or shrinking.
      if (p < 1 || (list.querySelector('.log-moving') && performance.now() - t0 < 4000))
        this.logFollow = requestAnimationFrame(step);
    };
    step();
  }

  /**
   * After a redraw of the log, what changed grows, shrinks or fades in smoothly, and because the
   * boxes really change height, everything below moves along with them (nothing jumps):
   * - a new turn's box (and a new round's heading) grows in from nothing;
   * - a turn that folds shrinks to its header, and one opened by hand grows back;
   * - the waiting line's text changing cross-fades in place;
   * - the entry that answers the waiting line takes its place: the dot pops in over the waiting
   *   dot, and the waiting text fades out as the entry's text uncovers;
   * - any other new entry grows into place, fades and rises in, its dot pops and its text
   *   uncovers; entries arriving together follow one another.
   * The log redraws several times per action, so anything still moving carries on from where it
   * was (`logBorn`, `logFold`, `logSwap`) instead of restarting or snapping.
   */
  private animateLog(list: HTMLElement, before: LogBefore, stack = false) {
    const now = performance.now();
    for (const [key, t] of this.logBorn) if (now - t > LOG_ENTRY_MS * 3) this.logBorn.delete(key);
    for (const [key, f] of this.logFold) if (now - f.t > LOG_SLIDE_MS * 3) this.logFold.delete(key);
    for (const [key, w] of this.logSwap) if (now - w.t > LOG_SLIDE_MS * 3) this.logSwap.delete(key);
    for (const [key, v] of this.logViewMove) if (now - v.t > LOG_SLIDE_MS * 3) this.logViewMove.delete(key);
    for (const [key, v] of this.logWaitMove) if (now - v.t > LOG_SLIDE_MS * 3) this.logWaitMove.delete(key);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Measure everything first, then animate: a growing box would change what comes after it.
    const jobs: (() => void)[] = [];
    const glides: (() => void)[] = [];
    let fresh = 0;
    for (const head of list.querySelectorAll<HTMLElement>('.log-round')) {
      const key = head.dataset.key!;
      const born = this.logBorn.get(key);
      if (before.rounds.has(key) && (born == null || now - born >= LOG_SLIDE_MS)) continue;
      const t = this.bornAt(key, now);
      const ht = head.getBoundingClientRect().height;
      const gap = parseFloat(getComputedStyle(head).marginBottom) || 0;
      jobs.push(() =>
        logGrow(
          head,
          [
            { height: '0px', marginBottom: '0px', opacity: 0 },
            { height: `${ht}px`, marginBottom: `${gap}px`, opacity: 1 },
          ],
          now - t,
        ),
      );
    }
    for (const card of list.querySelectorAll<HTMLElement>('.turn-card')) {
      const key = card.dataset.key ?? '';
      const was = before.cards.get(key);
      const folded = card.classList.contains('folded');
      const turnBorn = this.logBorn.get(`turn:${key}`);
      if (stack) {
        // The stacked log is always one layout: the turns in view in a column (just the front
        // turn when not scrolled back), the earlier ones stacked behind its top as strips. So
        // every change is a move from one place to another, never a change of layout:
        // - a turn coming out of the stack opens out from its strip into a whole turn;
        // - a turn going back shrinks from where it was into its exact strip, its entries fading;
        // - a strip changing depth glides to its new place and size;
        // - a turn staying in view glides from where it was (the one below a leaving turn moves
        //   up into its spot); a brand-new turn slides up into the front.
        // Each move is recorded (`logViewMove`) so redraws carry it on instead of restarting it.
        const inView = card.classList.contains('in-view');
        const behind = card.classList.contains('behind');
        const d = Number(card.style.getPropertyValue('--d')) || 0;
        const view = before.view.get(key);
        const strip = before.strips.get(key);
        const pc = () => getComputedStyle(card).getPropertyValue('--pc').trim() || '#ffd166';
        const shadow = (fill: string) =>
          `inset 0 0 0 2px ${pc()}, inset 0 0 0 400px ${fill}, 0 6px 18px rgba(0, 0, 0, 0.3)`;
        const stripFill = () => `color-mix(in srgb, ${pc()} 70%, #101a33)`;
        if (inView && !was) {
          // A brand-new turn slides up into the front.
          const born = this.bornAt(`turn:${key}`, now);
          if (now - born < LOG_SLIDE_MS)
            jobs.push(() => {
              const a = card.animate(
                [
                  { transform: 'translateY(18px) scale(0.97)', opacity: 0 },
                  { transform: 'none', opacity: 1 },
                ],
                { duration: LOG_SLIDE_MS, easing: LOG_EASE, fill: 'backwards' },
              );
              a.currentTime = now - born;
            });
          continue;
        }
        // Record a move the first time it shows.
        if (inView && !view && strip) {
          const top = card.getBoundingClientRect().top;
          this.logViewMove.set(key, { t: now, kind: 'out', dy: strip.top - top, d0: strip.d, h: 0 });
        } else if (behind && view) {
          const top = card.getBoundingClientRect().top;
          this.logViewMove.set(key, { t: now, kind: 'in', dy: view.top - top, d0: 0, h: view.h });
        } else if (behind && strip && strip.d !== d) {
          const top = card.getBoundingClientRect().top;
          this.logViewMove.set(key, { t: now, kind: 'depth', dy: strip.top - top, d0: strip.d, h: 0 });
        } else if (!inView && !behind && view) {
          this.logViewMove.set(key, { t: now, kind: 'gone', dy: 0, d0: 0, h: view.h });
        }
        const move = this.logViewMove.get(key);
        const elapsed = move ? now - move.t : LOG_SLIDE_MS;
        const live = elapsed < LOG_SLIDE_MS;
        const scale = (x: number) => `scale(${1 - x * 0.05})`;
        const fade = (x: number) => (x > STACK_SHOWN ? 0 : 1 - x * 0.12);
        if (live && move!.kind === 'out' && inView) {
          // Out of the stack: from its strip (its place, size and color) into a whole turn.
          const ht = card.getBoundingClientRect().height;
          const m = move!;
          jobs.push(() => {
            logGrow(
              card,
              [
                {
                  transform: `translateY(${m.dy}px) ${scale(m.d0)}`,
                  height: '40px',
                  opacity: fade(m.d0),
                  boxShadow: shadow(stripFill()),
                },
                {
                  transform: 'none',
                  height: `${ht}px`,
                  opacity: 1,
                  boxShadow: shadow('rgba(16, 26, 51, 0)'),
                },
              ],
              elapsed,
            );
            for (const child of card.children) {
              const c = (child as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: LOG_SLIDE_MS * 0.6,
                delay: LOG_SLIDE_MS * 0.35,
                easing: 'ease-out',
                fill: 'backwards',
              });
              c.currentTime = elapsed;
            }
          });
          continue;
        }
        if (live && move!.kind === 'in' && behind) {
          // Back into the stack: shrinks from where it was (its size there, its dark look) into
          // its strip, its entries fading away first.
          const m = move!;
          jobs.push(() => {
            const a = card.animate(
              [
                {
                  transform: `translateY(${m.dy}px)`,
                  height: `${m.h}px`,
                  opacity: 1,
                  boxShadow: shadow('#101a33'),
                },
                {
                  transform: scale(d),
                  height: '40px',
                  opacity: fade(d),
                  boxShadow: shadow('rgba(16, 26, 51, 0)'),
                },
              ],
              { duration: LOG_SLIDE_MS, easing: LOG_EASE, fill: 'backwards' },
            );
            a.currentTime = elapsed;
            for (const child of card.children) {
              const c = (child as HTMLElement).animate([{ opacity: 1 }, { opacity: 0 }], {
                duration: LOG_SLIDE_MS * 0.45,
                easing: 'ease-out',
                fill: 'backwards',
              });
              c.currentTime = elapsed;
            }
          });
          continue;
        }
        if (live && move!.kind === 'depth' && behind) {
          // A strip moving one place deeper (or nearer) in the stack.
          const m = move!;
          jobs.push(() => {
            const a = card.animate(
              [
                { transform: `translateY(${m.dy}px) ${scale(m.d0)}`, opacity: fade(m.d0) },
                { transform: scale(d), opacity: fade(d) },
              ],
              { duration: LOG_SLIDE_MS, easing: LOG_EASE, fill: 'backwards' },
            );
            a.currentTime = elapsed;
          });
          continue;
        }
        if (live && move!.kind === 'gone' && !inView && !behind) {
          // Leaving out of sight (not into the stack): shrinks away.
          const m = move!;
          const shut = { height: '0px', marginBottom: '0px', opacity: 0, visibility: 'visible' };
          const open = { height: `${m.h}px`, marginBottom: '10px', opacity: 1, visibility: 'visible' };
          jobs.push(() => logGrow(card, [open, shut], elapsed));
          continue;
        }
        if (!inView) continue;
        // Staying in view: glide from where it was on screen when its place changed (measured
        // after the growing and shrinking have started, so it counts the turns around it).
        if (view)
          glides.push(() => {
            const dy = view.top - card.getBoundingClientRect().top;
            if (Math.abs(dy) > 1)
              card.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
                duration: LOG_SLIDE_MS,
                easing: LOG_EASE,
              });
          });
        if (!was) continue;
      }
      if (!was || (turnBorn != null && now - turnBorn < LOG_SLIDE_MS)) {
        // A new turn: its box grows down from nothing.
        const born = this.bornAt(`turn:${key}`, now);
        const ht = card.getBoundingClientRect().height;
        const gap = parseFloat(getComputedStyle(card).marginBottom) || 0;
        jobs.push(() =>
          logGrow(
            card,
            [
              { height: '0px', marginBottom: '0px', opacity: 0 },
              { height: `${ht}px`, marginBottom: `${gap}px`, opacity: 1 },
            ],
            now - born,
          ),
        );
        continue;
      }
      const body = card.querySelector<HTMLElement>('.turn-body');
      if (body && was.folded !== folded) this.logFold.set(key, { t: now, folded });
      const fold = this.logFold.get(key);
      if (body && fold && fold.folded === folded && now - fold.t < LOG_SLIDE_MS) {
        // Folding shrinks the turn's entries away to its header; opening grows them back.
        const ht = body.scrollHeight;
        const open = { height: `${ht}px`, opacity: 1, visibility: 'visible' };
        const shut = { height: '0px', opacity: 0, visibility: 'visible' };
        jobs.push(() => logGrow(body, folded ? [open, shut] : [shut, open], now - fold.t));
      }
      if (folded) continue;
      const live = card.classList.contains('live');
      // The waiting line: still there with a new text (cross-fade), or answered by an entry.
      const answered = live && before.wait && !card.querySelector(`[data-line="${before.wait.key}"]`);
      if (live && before.wait && !answered) {
        const w = card.querySelector<HTMLElement>(`[data-line="${before.wait.key}"]`);
        const text = w?.querySelector('.log-text')?.textContent ?? '';
        if (w && text !== before.wait.text)
          this.logSwap.set(before.wait.key, { text: before.wait.text, t: now, from: before.wait.h });
      }
      // The waiting line moving to a new place (an entry was logged where it was, or it moved
      // between the main line and a branch): it slides there from where it was, dot and text
      // together, so it never jumps.
      const newWait = live ? card.querySelector<HTMLElement>('.log-line.waiting:not(.ending)') : null;
      const waitMoved = !!(before.wait && newWait && newWait.dataset.line !== before.wait.key);
      // An entry logged where the waiting line stood: the waiting line turns into that entry
      // in place (see the takeover below), the line then extends down from it, and only then does
      // the new waiting line come in at the end (`LOG_WAIT_AFTER`). A waiting line that moves
      // with nothing logged (between the main line and a branch) slides there instead.
      const entryLogged = waitMoved && this.logSwapOf(card, before);
      if (entryLogged && newWait) this.logWaitAfter.add(newWait.dataset.line!);
      if (waitMoved && newWait && !entryLogged && !this.logWaitMove.has(newWait.dataset.line!))
        this.logWaitMove.set(newWait.dataset.line!, { t: now, from: before.wait!, keep: true });
      let replacing = !!answered;
      for (const line of card.querySelectorAll<HTMLElement>('[data-line]')) {
        const lineKey = line.dataset.line!;
        const swap = this.logSwap.get(lineKey);
        const slide = this.logWaitMove.get(lineKey);
        if (slide && now - slide.t < LOG_SLIDE_MS) {
          // The waiting line sliding to its new place (see above): it grows into its room (or
          // keeps the one it had, when nothing took its old place), and its dot and text glide
          // from where they were, the text changing as it goes. Resumed across redraws.
          const elapsed = now - slide.t;
          const ht = line.getBoundingClientRect().height;
          const keepsRoom = slide.keep;
          jobs.push(() => {
            logGrow(
              line,
              [
                { height: `${keepsRoom ? slide.from.h : 0}px`, opacity: keepsRoom ? 1 : 0.6 },
                { height: `${ht}px`, opacity: 1 },
              ],
              elapsed,
              LOG_SLIDE_MS,
            );
            if (slide.from.text !== (line.querySelector('.log-text')?.textContent ?? ''))
              logSwapText(line, slide.from.text, elapsed, true);
          });
          glides.push(() => {
            const entry = line.querySelector<HTMLElement>(':scope > .log-entry');
            if (!entry) return;
            // From where the waiting entry is on screen right now (mid-slide included) to its
            // place, over the time left: each redraw carries on from exactly where it was, so
            // it never jumps, however often the log redraws.
            const from = before.wait ?? slide.from;
            const r = entry.getBoundingClientRect();
            const dx = from.x - r.left;
            const dy = from.y - r.top;
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
            entry.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
              duration: Math.max(60, LOG_SLIDE_MS - elapsed),
              easing: 'cubic-bezier(0.25, 0.7, 0.35, 1)',
            });
          });
          continue;
        }
        // A waiting line whose text changed in place: the old text fades as the new one uncovers,
        // and the line eases to its new height (never in one step).
        if (
          before.lines.has(lineKey) &&
          line.classList.contains('waiting') &&
          swap &&
          now - swap.t < LOG_SLIDE_MS
        ) {
          const ht = line.getBoundingClientRect().height;
          jobs.push(() => {
            if (Math.abs(ht - swap.from) > 1)
              logGrow(
                line,
                [{ height: `${swap.from}px` }, { height: `${ht}px` }],
                now - swap.t,
                LOG_SLIDE_MS,
              );
            logSwapText(line, swap.text, now - swap.t, true);
          });
          continue;
        }
        // An entry that was already there and has finished coming in has nothing to do here.
        const bornAt = this.logBorn.get(lineKey);
        if (before.lines.has(lineKey) && (bornAt == null || now - bornAt >= LOG_ENTRY_MS)) continue;
        // A follow-up arriving with its parent comes in as part of it.
        const parent = line.parentElement?.closest<HTMLElement>('[data-line]');
        const parentBorn = parent ? this.logBorn.get(parent.dataset.line!) : undefined;
        // (Not the waiting line: it always makes its own entrance, after the entry above it.)
        // (Nor the entry taking the waiting line's place: it takes over that room.)
        if (
          parent &&
          !line.classList.contains('waiting') &&
          !(replacing && before.lines.has(parent.dataset.line!)) &&
          (!before.lines.has(parent.dataset.line!) || (parentBorn != null && now - parentBorn < LOG_ENTRY_MS))
        )
          continue;
        const waitLine = line.classList.contains('waiting');
        if (!this.logBorn.has(lineKey)) {
          // The first new entry in place of the waiting line takes over its room; when the
          // waiting line moves on (sliding to its new place) the entry simply comes in there,
          // with no old text left behind. Others follow it.
          if (replacing && before.wait && !waitLine)
            this.logSwap.set(lineKey, { text: before.wait.text, t: now, from: before.wait.h });
          // The new waiting line after an entry was logged waits for that entry to take shape
          // and the line to reach down to it.
          const delay = waitLine
            ? entryLogged
              ? LOG_WAIT_AFTER
              : 0
            : replacing
              ? 0
              : LOG_STAGGER_MS * ++fresh;
          this.logBorn.set(lineKey, now + delay);
        }
        // Only a genuinely new entry takes the waiting line's place (one still finishing its own
        // entrance from an earlier redraw does not).
        if (!waitLine && !before.lines.has(lineKey)) replacing = false;
        const elapsed = now - this.logBorn.get(lineKey)!;
        if (elapsed >= (waitLine ? LOG_WAIT_IN : LOG_ENTRY_MS)) continue;
        const ht = line.getBoundingClientRect().height;
        const takeover = this.logSwap.get(lineKey);
        jobs.push(() => {
          const host = line.parentElement?.closest<HTMLElement>('[data-line]');
          const hostBorn = host ? this.logBorn.get(host.dataset.line!) : undefined;
          if (waitLine && hostBorn != null && now - hostBorn < LOG_ENTRY_MS) {
            // Inside an entry still growing in (a new landing and its follow-up): that entry's
            // growth makes its room, so it only fades in, its dot popping, once the entry has
            // taken shape.
            const e = line.querySelector<HTMLElement>(':scope > .log-entry');
            if (e) {
              const f = e.animate([{ opacity: 0 }, { opacity: 1 }], {
                duration: LOG_WAIT_IN,
                delay: LOG_WAIT_AFTER,
                easing: 'ease-out',
                fill: 'backwards',
              });
              f.currentTime = now - hostBorn;
            }
            this.popLogDot(line, now - hostBorn - LOG_WAIT_AFTER - LOG_WAIT_IN * 0.35);
            return;
          }
          if (waitLine && this.logWaitAfter.has(lineKey)) {
            // After an entry was logged: the line reaching down from that entry's dot (main line)
            // or its branch growing (follow-ups) brings the new waiting line in; its dot pops in
            // as the line arrives.
            const prev = line.previousElementSibling as HTMLElement | null;
            if (prev?.matches('.log-line') && elapsed < LOG_WAIT_IN) {
              const c = prev.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], {
                duration: LOG_WAIT_IN * 0.7,
                easing: LOG_EASE,
                fill: 'backwards',
                pseudoElement: '::before',
              });
              c.currentTime = elapsed;
            }
            logGrow(
              line,
              [
                { height: '0px', opacity: 0 },
                { height: `${ht}px`, opacity: 1 },
              ],
              elapsed,
              LOG_WAIT_IN,
            );
            this.popLogDot(line, elapsed - LOG_WAIT_IN * 0.35);
            return;
          }
          if (waitLine) {
            // A new waiting line with nothing to slide from: it comes in at once (barely a
            // fade), so the log always says what is happening now.
            logGrow(
              line,
              [
                { height: '0px', opacity: 0 },
                { height: `${ht}px`, opacity: 1 },
              ],
              elapsed,
              LOG_WAIT_MS,
            );
            return;
          }
          logGrow(
            line,
            [{ height: `${takeover ? Math.min(takeover.from, ht) : 0}px` }, { height: `${ht}px` }],
            elapsed,
            LOG_ENTRY_MS,
          );
          if (takeover && takeover.text) {
            // Replacing the waiting line where it stood: no rise; the dot pops in and the text
            // swaps over.
            this.popLogDot(line, elapsed);
            logSwapText(line, takeover.text, elapsed);
          } else this.enterLogLine(line, elapsed);
        });
      }
    }
    for (const job of jobs) job();
    for (const glide of glides) glide();
    // The turn is over: its waiting line shrinks away (and stays gone until the next redraw
    // drops it).
    const ending = list.querySelector<HTMLElement>('.log-line.waiting.ending');
    if (ending && this.logWaitEnd) {
      const ht = ending.getBoundingClientRect().height;
      ending.classList.add('log-moving');
      const a = ending.animate(
        [
          { height: `${ht}px`, opacity: 1 },
          { height: '0px', opacity: 0 },
        ],
        { duration: LOG_SLIDE_MS, easing: LOG_EASE, fill: 'both' },
      );
      a.currentTime = now - this.logWaitEnd.t;
    }
  }

  /**
   * Whether a new entry took the old waiting line's place in this turn (true), or the waiting line
   * only moved (false: it keeps its room as it slides).
   */
  private logSwapOf(card: HTMLElement, before: LogBefore): boolean {
    for (const line of card.querySelectorAll<HTMLElement>('[data-line]:not(.waiting)'))
      if (!before.lines.has(line.dataset.line!)) return true;
    return false;
  }

  /** When a log item first appeared (`logBorn`), recording it now if it is new. */
  private bornAt(key: string, now: number) {
    if (!this.logBorn.has(key)) this.logBorn.set(key, now);
    return this.logBorn.get(key)!;
  }

  /**
   * A log line's dot pops in: from nothing to well past full size, a little back, then settled,
   * with a ring of its color bursting out around it. `elapsed` ms in.
   */
  private popLogDot(line: HTMLElement, elapsed: number) {
    const icon = line.querySelector<HTMLElement>(':scope > .log-entry > .log-icon');
    if (!icon) return;
    if (line.classList.contains('waiting')) {
      // The waiting dot is a hollow ring drawn with a shadow: it pops by size only (a burst
      // would hide the ring while it plays).
      const w = icon.animate(
        [
          { transform: 'scale(0)', opacity: 0 },
          { transform: 'scale(1.5)', opacity: 1, offset: 0.45 },
          { transform: 'scale(0.9)', offset: 0.75 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 480, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'backwards' },
      );
      w.currentTime = elapsed;
      return;
    }
    const color = getComputedStyle(icon).backgroundColor || 'rgb(255, 255, 255)';
    const ring = (spread: number, alpha: number) =>
      `0 0 0 ${spread}px color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
    const a = icon.animate(
      [
        { transform: 'scale(0)', opacity: 0, boxShadow: ring(0, 0.7) },
        { transform: 'scale(1.75)', opacity: 1, boxShadow: ring(2, 0.6), offset: 0.38 },
        { transform: 'scale(0.82)', boxShadow: ring(6, 0.25), offset: 0.66 },
        { transform: 'scale(1.06)', boxShadow: ring(9, 0), offset: 0.84 },
        { transform: 'scale(1)', opacity: 1, boxShadow: ring(9, 0) },
      ],
      { duration: 640, delay: 90, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: 'backwards' },
    );
    a.currentTime = elapsed;
  }

  /**
   * A new log line's look as it comes in: it fades and rises a little, its dot pops and its text
   * uncovers left to right. `elapsed` (ms) resumes a line that started before the last redraw;
   * a negative one is a line waiting its turn (staggered), hidden until then.
   */
  private enterLogLine(line: HTMLElement, elapsed: number) {
    const at = (a: Animation) => (a.currentTime = elapsed);
    const entry = line.querySelector<HTMLElement>(':scope > .log-entry');
    if (entry)
      at(
        entry.animate(
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: LOG_ENTRY_MS, easing: LOG_EASE, fill: 'backwards' },
        ),
      );
    this.popLogDot(line, elapsed);
    const text = line.querySelector<HTMLElement>(':scope > .log-entry > .log-text');
    if (text)
      at(
        text.animate(
          [
            { clipPath: 'inset(-4px 100% -4px 0)', opacity: 0.3 },
            { clipPath: 'inset(-4px 0% -4px 0)', opacity: 1 },
          ],
          { duration: 700, delay: 180, easing: 'cubic-bezier(0.25, 0.6, 0.35, 1)', fill: 'backwards' },
        ),
      );
  }

  // ------------------------------------------------------------ tooltip

  showTooltip(id: number | null, x: number, y: number) {
    if (id == null || !this.G) {
      this.tooltip.classList.remove('show');
      return;
    }
    const G = this.G;
    const sq = G.nodes[id];
    clear(this.tooltip);
    const owner = sq.owner >= 0 ? G.players[sq.owner] : null;
    const dColor = sq.d >= 0 ? (G.districts[sq.d]?.color ?? '#ccc') : '#8a94a8';
    const property = sq.t === 'shop' || sq.t === 'plot';
    /**
     * The tooltip speaks to the player whose turn it is: their own building (their team's, in
     * Teams) reads differently.
     */
    const active = G.players[G.order[G.turn]];
    const activeOwns = owner != null && !!active && allies(G, active, owner);
    /** Teams: the owner's team (both teammates), named by its color. */
    const ownerTeam = owner && G.mode === 'teams' ? G.players.filter((q) => allies(G, q, owner)) : [];
    /** A detail line: muted label on the left, the amount on the right. */
    const row = (label: string, value: string) =>
      h('div', { class: 'tt-line' }, h('span', null, label), h('b', null, value));
    let hero: HTMLElement | null = null;
    const lines: HTMLElement[] = [];
    const extra: HTMLElement[] = [];
    if (property) {
      const shopLike = sq.t === 'shop' || sq.b === 'star3';
      if (owner) {
        // Owned: what landing here costs (or, at your own Tax Office, pays) is the headline.
        const fee =
          sq.b === 'tax' || sq.b === 'agency'
            ? buildingLandingLabel(G, sq)
            : sq.b === 'motel'
              ? motelFee(G, sq)
              : fmt(squareFee(G, sq));
        const label = sq.b === 'tax' && activeOwns ? 'Receive' : sq.b === 'agency' ? 'Effect' : 'Fee';
        hero = this.ttHero(
          shopsClosed(G, owner) ? `${label} · shops closed` : label,
          fee,
          shopsClosed(G, owner),
          feeRaised(G, sq),
        );
        if (sq.t === 'shop' || sq.b) lines.push(row('Value', fmt(sq.value)));
        if (shopLike) {
          lines.push(row('Max value', fmt(maxValue(G, sq))));
          lines.push(row('Buyout (5x)', fmt(sq.value * K.buyoutX)));
        }
      } else if (sq.t === 'shop') {
        // For sale: its price is its value, so one number says it.
        hero = this.ttHero('Price', fmt(sq.value));
      }
      if (G.rules === 'standard' && sq.d >= 0)
        lines.push(row('Stock', `${fmt(stockPrice(G, sq.d))} a share`));
      // Teams: a teammate stops here free (it is the team's).
      if (owner && activeOwns && ownerTeam.length > 1 && active.id !== owner.id)
        extra.push(
          h(
            'p',
            { class: 'tt-info' },
            G.ownWallets
              ? `Your team controls it: ${active.name} stops here free.`
              : `Your team's: ${active.name} stops here free.`,
          ),
        );
      // Explain the effect for the active player, matching the fee or payout headline.
      if (sq.b && BUILDING_INFO[sq.b])
        extra.push(
          h('p', { class: 'tt-info' }, activeOwns ? BUILDING_INFO[sq.b].owner : BUILDING_INFO[sq.b].rival),
        );
      if (sq.g >= 0) {
        // Who owns the rest of the district, as dots in the owners' colors.
        const grp = G.groups[sq.g];
        const label = G.rules === 'standard' ? (G.districts[sq.d]?.name ?? 'District') : 'Row';
        extra.push(
          h(
            'div',
            { class: 'tt-district' },
            h('span', null, label),
            h(
              'span',
              { class: 'tt-dots' },
              ...grp.map((gid) => {
                const o = G.nodes[gid].owner;
                return h('i', { style: o >= 0 ? `background:${PLAYER_COLORS[G.players[o].color]}` : '' });
              }),
            ),
            owner && dominated(G, owner.id, sq.g) ? h('em', null, 'Dominated') : null,
          ),
        );
      }
    } else {
      if (sq.t === 'change') lines.push(row('Offers now', SUITS[G.changeSuit]));
      extra.push(h('p', { class: 'tt-info' }, squareInfo(G, sq)));
    }
    this.tooltip.style.setProperty('--dc', dColor);
    this.tooltip.append(
      h(
        'div',
        { class: 'tt-head' },
        this.tilePicture(sq),
        h(
          'div',
          { class: 'tt-head-text' },
          h('div', { class: 'tt-title' }, shortName(G, sq)),
          property
            ? h(
                'div',
                {
                  class: `tt-owner ${owner ? '' : 'free'}`,
                  style: owner ? `--pc:${PLAYER_COLORS[owner.color]}` : '',
                },
                owner
                  ? ownerTeam.length > 1 && !G.ownWallets
                    ? [
                        ...ownerTeam.map((q) => h('img', { src: portraitURL(q.ch), alt: '', title: q.name })),
                        teamColorName(owner.color),
                      ]
                    : [h('img', { src: portraitURL(owner.ch), alt: '' }), owner.name]
                  : 'For sale',
              )
            : null,
          // Partners: a player owns the shop; their team controls it.
          property && owner && G.ownWallets && ownerTeam.length > 1
            ? h(
                'div',
                { class: 'tt-control', style: `--pc:${PLAYER_COLORS[owner.color]}` },
                `${teamColorName(owner.color)} controls it`,
              )
            : null,
        ),
      ),
      hero ?? '',
      lines.length ? h('div', { class: 'tt-lines' }, ...lines) : '',
      ...extra,
    );
    this.placeTooltip(x, y);
  }

  /** The tooltip's headline number (a fee or a price), big and gold. */
  private ttHero(label: string, value: string, off = false, raised = false) {
    return h(
      'div',
      { class: `tt-hero ${off ? 'off' : ''}` },
      h('span', null, label),
      // The owner's fees are raised until their next turn (Price Up square, Price hike card).
      raised ? h('em', { class: 'tt-up', title: "Raised until the owner's next turn" }, 'Increased') : null,
      h('b', null, value),
    );
  }

  /** A small picture of the tile as it looks on the board, for the tooltip's head. */
  private tilePicture(sq: Square): HTMLCanvasElement {
    const G = this.G!;
    const size = 56;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cv = h('canvas', { class: 'tt-pic', width: size * dpr, height: size * dpr }) as HTMLCanvasElement;
    const ctx = cv.getContext('2d')!;
    const c = squareCenter(sq, G.layout);
    const k = size / 112;
    ctx.setTransform(k * dpr, 0, 0, k * dpr, (size / 2 - c.x * k) * dpr, (size / 2 - (c.y + 3) * k) * dpr);
    paintSquare(ctx, G, sq);
    return cv;
  }

  /** A portal's pop-up: its kind, where it leads (or comes from), and that a tap shows it. */
  showPortalTooltip(gate: PortalGate, x: number, y: number) {
    if (!this.G) return;
    const G = this.G;
    const names = gate.to.map((id) => squareName(G, G.nodes[id]));
    const list =
      names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    const [title, text] =
      gate.way === 'in'
        ? [
            'Entrance portal',
            `Step in to come out next to ${list}. One way: there's no coming back through it.`,
          ]
        : gate.way === 'out'
          ? ['Exit portal', `Players from ${list} come out here. One way: you can't go in.`]
          : ['Portal', `Step through to come out next to ${list}, and back the same way.`];
    clear(this.tooltip);
    this.tooltip.style.setProperty('--dc', gate.color);
    this.tooltip.append(
      h('div', { class: 'tt-title' }, title),
      h('p', { class: 'tt-info' }, text),
      h('p', { class: 'tt-info tt-hint' }, 'Tap it to see where it leads.'),
    );
    this.placeTooltip(x, y);
  }

  /** Show the tooltip below and right of the pointer, flipped above or left near the edges. */
  private placeTooltip(x: number, y: number) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.tooltip.classList.add('show');
    const tw = this.tooltip.offsetWidth;
    const th = this.tooltip.offsetHeight;
    const left = x + 14 + tw > W - 8 ? x - 14 - tw : x + 14;
    const top = y + 14 + th > H - 8 ? y - 14 - th : y + 14;
    this.tooltip.style.left = `${Math.max(8, Math.min(W - 8 - tw, left))}px`;
    this.tooltip.style.top = `${Math.max(8, Math.min(H - 8 - th, top))}px`;
  }

  // ------------------------------------------------------------ action bar

  /**
   * Show the current player's options in the action bar: a row centered at the bottom of the
   * screen, as wide as its content, sliding in and out. It keeps one height, growing up to 75%
   * taller when the content needs it. `text` may be rich content (a title and a strip of facts).
   */
  /**
   * Ask the current player to choose. The question's heading goes in the status chip's tab (a
   * plain line, a `question()`'s or the building picker's title, or `tab` for bars that have no
   * heading of their own); the options and anything else stay in the bar. A plain line with no
   * options (an instruction such as "Tap a glowing square") reads like the status line instead:
   * the chip stays a round icon at its start. `kind` picks the icon, else it keeps the last one.
   */
  prompt<T>(
    text: string | Node,
    buttons: PromptButton<T>[],
    color?: number,
    kind?: IconKind,
    tab?: string,
  ): Promise<T> {
    this.cancelPrompt();
    this.messages.decision();
    // The bar morphs from whatever it showed (the status line or other options) to these.
    const from = this.askSize();
    const leaving = this.leaveAsk();
    clear(this.ask);
    this.releaseAskSize();
    this.ask.classList.remove('status');
    this.ask.classList.add('show');
    // Picture buttons need the width: the question goes on one line above them.
    this.ask.classList.toggle(
      'stacked',
      buttons.some((b) => b.icon),
    );
    this.ask.style.removeProperty('--pc');
    this.ask.style.removeProperty('min-width');
    if (color != null) this.ask.style.setProperty('--pc', PLAYER_COLORS[color]);
    const chipColor = color != null ? PLAYER_COLORS[color] : this.turnColor();
    const head = h('div', { class: 'prompt-text' });
    const titleEl =
      typeof text !== 'string' && text instanceof Element
        ? text.querySelector('.rich-title, .bp-title')
        : null;
    // Whether the heading leaves anything else in the bar (options, facts, cards...).
    const rest = buttons.length > 0 || (!!titleEl && titleEl.parentElement!.childElementCount > 1);
    let inTab = false;
    if (tab != null) {
      inTab = true;
      this.chip.ask(kind, tab, chipColor);
      head.append(text);
    } else if (rest && (typeof text === 'string' || titleEl)) {
      inTab = true;
      this.chip.ask(kind, typeof text === 'string' ? text : titleEl!.textContent!.trim(), chipColor);
      titleEl?.remove();
      if (typeof text !== 'string') head.append(text);
    } else if (typeof text === 'string' || titleEl) {
      // Only a line to read: the chip stays a round icon on the line's own slot.
      this.chip.status(kind, chipColor);
      head.classList.add('with-slot');
      head.append(h('span', { class: 'ab-slot' }), typeof text === 'string' ? h('span', null, text) : text);
    } else {
      // A custom bar without a heading: the tab shows just the icon.
      inTab = true;
      this.chip.ask(kind, null, chipColor);
      head.append(text);
    }
    if (typeof text !== 'string') head.classList.add('rich');
    const row = h('div', { class: 'btn-row' });
    if (head.childNodes.length) this.ask.append(head);
    this.ask.append(row);
    // With its question in the tab, the bar is at least as wide as the tab, and its options sit
    // side by side (never a narrow stack under a wide tab).
    this.ask.classList.toggle('tab-only', inTab && !head.childNodes.length);
    if (inTab) this.ask.style.minWidth = `${this.chip.tabWidth + 40}px`;
    this.mainButton = null;
    return new Promise<T>((resolve) => {
      this.promptResolve = resolve;
      for (const b of mainLast(buttons)) {
        const el = h(
          'button',
          {
            class: `btn ${b.main ? 'main ab-float' : ''} ${b.secondary ? 'ghost' : ''} ${b.icon ? 'pic' : ''} ${b.danger ? 'no' : ''} ${b.sub ? 'two' : ''} ${b.big ? 'big' : ''}`,
            disabled: !!b.disabled,
            title: b.title ?? null,
          },
          b.icon ? h('img', { src: b.icon, alt: '' }) : null,
          b.icon ? h('span', null, b.label) : buttonLabel(b.label, b.sub),
          b.icon && b.note ? h('small', { class: 'pic-note' }, b.note) : null,
        );
        if (b.big) el.insertAdjacentHTML('afterbegin', ROLL_DIE);
        el.onclick = () => {
          // A pop-up that leaves the game's own options showing (the stock market or properties
          // on a big screen) closes when one of them is picked: the game moves on.
          if (this.infoPage != null && this.root.classList.contains('info-plain')) this.toggleInfo(null);
          this.finishPrompt();
          resolve(b.value);
        };
        if (b.hover) {
          el.onmouseenter = () => b.hover!(true);
          el.onmouseleave = () => b.hover!(false);
          el.onfocus = () => b.hover!(true);
          el.onblur = () => b.hover!(false);
        }
        if (b.main) this.mainButton = el;
        b.ref?.(el as HTMLButtonElement);
        row.append(el);
      }
      // Coins and letters in place before the bar measures its new size: both change the text's
      // width a little, and the bar must resize to the final layout, not one that rewraps later.
      waveUnits(this.ask);
      this.morphAsk(from);
      this.revealAskText();
      this.playLeave(leaving);
    });
  }

  /** Resolve a pending prompt from outside (e.g. a click on the board). */
  resolvePrompt<T>(v: T) {
    const r = this.promptResolve;
    this.finishPrompt();
    r?.(v);
  }

  private finishPrompt() {
    this.promptResolve = null;
    this.mainButton = null;
    // The choice is complete. Never restore its old "deciding" message (or an older status) while
    // effects animate: the question waves out and the bar waits, empty, for the next message.
    this.messages.decision();
    this.clearAsk();
    if (this.logOpen) this.renderLog();
  }

  /** While the emptied bar waits for its next message (see `clearAsk`); hides it if none comes. */
  private askEmptyTimer = 0;
  /** True while the bar is emptied and held at its old size, waiting for the next message. */
  private askHeld = false;

  /**
   * Empty the action bar after a choice: its content waves out and the bar keeps its size, so the
   * next status line morphs straight from it (no old status in between). If nothing new comes
   * within a moment, it morphs to a fresh line saying whose turn it is, never sitting blank.
   */
  private clearAsk() {
    const a = this.ask;
    clearTimeout(this.askEmptyTimer);
    if (!a.classList.contains('show') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.showStatus();
      return;
    }
    const { w, h: ht } = this.askSize() ?? { w: 0, h: 0 };
    const leaving = this.leaveAsk();
    clear(a);
    this.shownStatus = null;
    a.classList.remove('stacked', 'tab-only');
    a.classList.add('status');
    a.style.removeProperty('--pc');
    a.style.removeProperty('min-width');
    Object.assign(a.style, { width: `${w}px`, height: `${ht}px` });
    // The question is answered: the tab drops back into the bar while it waits for a new line.
    this.chip.status(undefined, this.turnColor());
    this.playLeave(leaving);
    this.askChanges.takeRecords();
    this.askHeld = true;
    this.askEmptyTimer = window.setTimeout(() => {
      if (this.promptResolve || !this.askHeld) return;
      // Nothing new yet: say whose turn it is until the next real message replaces it.
      if (!this.currentStatus()) this.messages.filler(this.turnStatus());
      this.showStatus();
    }, ASK_EMPTY_HOLD);
  }

  /** A neutral status line for gaps: "Rosa's turn..." (or "One moment..." before a game). */
  private turnStatus(): { text: string; kind: IconKind } {
    const G = this.G;
    const p = G && !G.over ? G.players[G.order[G.turn]] : undefined;
    return { text: p ? `${p.name}'s turn...` : 'One moment...', kind: 'wait' };
  }

  /** Let the bar size itself again after `clearAsk` held it. */
  private releaseAskSize() {
    clearTimeout(this.askEmptyTimer);
    this.askHeld = false;
    this.ask.style.removeProperty('width');
    this.ask.style.removeProperty('height');
  }

  cancelPrompt() {
    this.messages.decision();
    this.promptResolve = null;
    this.mainButton = null;
  }

  /**
   * Low-priority activity fills quiet gaps after event reading time and an idle grace period.
   */
  /**
   * A pop-up's own action bar (`bar`) stands in for the game's: the status chip becomes its tab,
   * with the pop-up's heading, instead of showing what the game is doing. `null` gives it back.
   */
  coverBar(bar: HTMLElement | null, title?: string, kind?: IconKind, color?: string | null) {
    this.chip.cover(bar, title, kind, color);
  }

  status(text: string, kind?: IconKind, _immediate = false) {
    this.messages.fallback({ text, kind });
    // The log keeps this as its waiting line until an entry is logged, even though the choice's
    // own buttons take over the status line straight away (they clear the message).
    if (this.G)
      this.logWaitHeld = {
        turn: liveTurnKey(this.G),
        head: this.G.log[0]?.id,
        waiting: { text, kind },
      };
    if (this.logOpen) this.renderLog();
  }

  // ------------------------------------------------------------ modals and banners

  /**
   * Offer the View board chip while the pop-up `el` is on screen. `onChange` hears when the player
   * hides or brings it back. Returns the function to call when the pop-up closes. `chip` false:
   * no View board (the pop-up still grows the action bar on small screens); `'toolbar'`: only
   * the toolbar's, never on the grown panel's tab (the arcade games).
   */
  offerViewBoard(
    el: HTMLElement,
    onChange?: (peeking: boolean) => void,
    back: string | null = 'Back',
    chip: boolean | 'toolbar' = true,
  ): () => void {
    if (this.peeking) this.setPeek(false);
    const target = { el, onChange, back, chip };
    this.peekTargets.push(target);
    el.classList.remove('panel-gone');
    if (chip && this.viewChip.hidden) {
      this.viewChip.hidden = false;
      this.viewChip.classList.remove('pop-in');
      void this.viewChip.offsetWidth;
      this.viewChip.classList.add('pop-in');
    }
    // The pop-up draws its content (and its bar's) after offering View board: grow once it has,
    // from the bar as it is on screen now, so the panel measures and pops in the real thing.
    const was = this.shownBar();
    const from = was.getBoundingClientRect();
    const copy = copyBar(was);
    const token = ++this.growToken;
    queueMicrotask(() => {
      if (token === this.growToken) this.updateGrow(from, copy);
    });
    return () => {
      const i = this.peekTargets.indexOf(target);
      if (i < 0) return;
      // The pop-up is closing anyway: just put the camera and the chip back (no animations).
      if (this.peeking && i === this.peekTargets.length - 1) {
        this.peeking = false;
        this.board.overviewHold = false;
        this.viewChip.classList.remove('on');
        this.viewChip.textContent = 'View board';
      }
      this.peekTargets.splice(i, 1);
      if (!this.peekTargets.some((t) => t.chip)) this.viewChip.hidden = true;
      // The pop-up is going: copy it now (its owner may remove it at once) to pop its parts out of
      // the panel, and shrink once the owner has changed the bar (from the panel as it is now).
      if (this.grown && !this.peekTargets.length && !this.shrinkHold && !STILL_MOTION()) {
        const was = this.shownBar();
        const from = was.getBoundingClientRect();
        const copy = copyBar(was);
        this.pendingHold = this.ghostLayers([el]);
        const token = ++this.growToken;
        queueMicrotask(() => {
          if (token === this.growToken) this.updateGrow(from, copy);
          this.pendingHold = 0;
        });
      } else this.updateGrow();
      this.syncPeekBar();
    };
  }

  /** The grown panel offers View board on its tab (its pop-up's `chip`). */
  private grownChip = true;
  /** Bumped on each grow request, so a grow deferred by `offerViewBoard` stands down for a newer one. */
  private growToken = 0;

  /** This screen grows pop-ups out of the action bar (`growScreen`, and not upright). */
  get growsHere() {
    const W = document.documentElement.clientWidth || window.innerWidth;
    const H = document.documentElement.clientHeight || window.innerHeight;
    return growScreen(W, H) && !this.root.classList.contains('upright');
  }

  /** The bar on screen now: the Back bar, a pop-up's own stand-in bar, or the game's. */
  private shownBar(): HTMLElement {
    return (
      this.root.querySelector<HTMLElement>(
        ':scope > .prompt-center.peek-bar:not([hidden], :empty), :scope > .prompt-center.info-bar:not([hidden], :empty)',
      ) ?? this.ask
    );
  }

  /**
   * While looking at the board from a grown pop-up (small screens), the action bar says so and
   * holds Back (`peekBar`). A pop-up with its own Back in the bar (the stock market) gets none.
   */
  private syncPeekBar() {
    const t = this.peekTarget;
    const on = !!t && this.peeking && this.growsHere;
    // The toolbar's Back chip hides: Back is in the action bar instead.
    this.root.classList.toggle('peek-tab', on);
    const show = on && !!t?.back;
    const bar = this.peekBar;
    if (show && t?.back) {
      const back = t.back;
      const note = this.peekNote;
      bar.replaceChildren(
        h(
          'div',
          { class: 'pk-note' },
          h('b', null, note?.title ?? 'Looking at the board'),
          h('span', null, note?.line ?? `${peekThing(back)} is hidden while you look around.`),
        ),
        h('button', { class: 'btn main', onclick: () => this.setPeek(false) }, back),
      );
      bar.style.setProperty('--pc', getComputedStyle(this.shownBar()).getPropertyValue('--pc'));
    }
    bar.hidden = !show;
    this.root.classList.toggle('peek-bar-on', show);
    this.chip.overBar(show ? bar : null);
  }

  /** What the Back bar says while looking at the board, when the pop-up sent the player there
   *  to see something (a property found from the properties pop-up), instead of the usual words. */
  private peekNote: { title: string; line: string } | null = null;

  /**
   * Hide the offered pop-up to look at the whole board (an auto zoom), or bring it back. `note`:
   * what the Back bar says meanwhile (small screens), if not "Looking at the board".
   */
  setPeek(on: boolean, note: { title: string; line: string } | null = null) {
    const t = this.peekTarget;
    if (!t || on === this.peeking) return;
    this.peekNote = on ? note : null;
    const grows = this.growsHere;
    this.peeking = on;
    this.updateLock();
    if (grows) {
      // The bar gets its new content first (the Back bar, or the stock deal turning into
      // "Looking at the board"), which then waves in as the panel shrinks into the bar (or the bar
      // grows into the panel); what it showed before waves out.
      this.stopAskMorph();
      const was = this.shownBar();
      const from = was.getBoundingClientRect();
      const copy = copyBar(was);
      t.onChange?.(on);
      this.askChanges.takeRecords();
      this.syncPeekBar();
      // Coming back, the pop-up is put back first so its parts pop in with the panel.
      if (!on) this.popAnim(t.el, false);
      this.updateGrow(from, copy);
    } else {
      this.syncPeekBar();
      // The action bar (e.g. the stock deal turning into "Looking at the board") morphs between
      // its old and new size rather than jumping.
      this.morphChange(() => t.onChange?.(on));
    }
    this.board.overviewHold = on;
    if (grows && on) {
      // Its still copy pops out as the panel shrinks (`ghostLayers`).
      t.el.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      t.el.hidden = true;
    } else if (!grows) this.popAnim(t.el, on);
    this.morphViewChip(on);
  }

  /**
   * Grow the action bar into the action panel (a full-screen pop-up), or shrink it back. It grows
   * while a pop-up that offers View board is up (the stock market, the venture board, an arcade
   * game, a player's page) on a screen too small to show the pop-up and the bar apart
   * (`growScreen`), and not while the player is looking at the board.
   *
   * It morphs like the status line into the action bar (`morphAsk`): what the bar shows waves
   * out, the bar itself changes its width and height to fill the screen (or back to the bar's
   * size), and then its new content waves in and the pop-up's parts pop in one by one. The tab
   * rides the bar's top edge; the toolbar and the info chip slide up out of the way. `from` and
   * `copy`: where the bar was and what it showed, when its content has already changed.
   */
  updateGrow(from?: DOMRect | null, copy?: BarCopy) {
    const W = document.documentElement.clientWidth || window.innerWidth;
    const H = document.documentElement.clientHeight || window.innerHeight;
    const want =
      this.peekTargets.length > 0 &&
      !this.peeking &&
      growScreen(W, H) &&
      !this.root.classList.contains('upright');
    this.growToken++;
    // The panel is holding still while the pop-up's parts pop out: it settles after that.
    if (this.shrinkHold || want === this.grown) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.stopAskMorph();
    clearTimeout(this.growTimer);
    const was = this.shownBar();
    const start = from ?? was.getBoundingClientRect();
    const old = copy ?? (still ? [] : copyBar(was));
    const pc = getComputedStyle(was).getPropertyValue('--pc').trim();
    if (pc) this.growWrap.style.setProperty('--pc', pc);
    // Shrinking: the panel holds still while the pop-up's parts pop out (from a still copy laid
    // out as it was) and the bar's content waves out, then it shrinks.
    const hold = want || still ? 0 : this.pendingHold || this.ghostLayers();
    this.pendingHold = 0;
    const fromRadius = getComputedStyle(was).borderTopLeftRadius;
    if (!hold) return this.applyGrow(want, start, old, fromRadius);
    // (`hold`: the closing pop-up's copy is ready to leave as the panel shrinks over it.)
    const bar = this.shownBar();
    this.root
      .querySelectorAll(':scope > .prompt-center.panel-morph')
      .forEach((b) => b.classList.remove('panel-morph', 'panel-moving'));
    bar.classList.add('panel-morph');
    leaveCopy(bar, old, start);
    this.chip.grow(bar, this.grownChip ? this.growView : null);
    this.closeFreeze = true;
    // The tab keeps the panel's heading until the panel has shrunk back into the bar.
    this.chip.hold(true);
    this.updateLock();
    // The heavy part (the HUD leaving the panel's layout) runs a frame in, once the bar's content
    // has started waving out (on the compositor, so it can't stall it); then the panel shrinks
    // straight away, the pop-up's parts leaving as it closes over them (`morphPanel`).
    this.shrinkHold = requestAnimationFrame(() => {
      this.shrinkHold = window.setTimeout(() => {
        this.shrinkHold = 0;
        this.applyGrow(false, start, [], fromRadius);
        // Something asked for the panel again meanwhile: grow back.
        this.updateGrow();
      });
    });
  }

  /** The board stays still while the panel closes, until halfway through the shrink. */
  private closeFreeze = false;
  private thawTimer = 0;

  /** The panel's hold before shrinking (`updateGrow`), while it runs. */
  private shrinkHold = 0;
  /** A closing pop-up's parts are already popping out (`offerViewBoard`'s release): for so long. */
  private pendingHold = 0;

  /** Grow the bar into the panel or shrink it (`updateGrow`), from the rect `start`. */
  private applyGrow(want: boolean, start: DOMRect, old: BarCopy, fromRadius: string, delay = 0) {
    const wrap = this.growWrap;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    clearTimeout(this.thawTimer);
    if (want) {
      this.grown = true;
      this.closeFreeze = false;
      this.chip.hold(false);
      wrap.classList.remove('ungrowing');
      this.root.classList.add('grown', 'growing');
    } else {
      this.grown = false;
      this.closeFreeze = !still;
      if (!still) this.chip.hold(true);
      this.root.classList.remove('grown', 'growing');
      if (!still) wrap.classList.add('ungrowing');
    }
    this.chooseAskLayout();
    this.fitAskOver();
    this.updateInsets();
    this.updateLock();
    const bar = this.shownBar();
    // The tab rides the bar's top edge while it resizes (and View board joins it on the panel).
    // (Shrinking, it keeps what the panel had: its pop-up has already let go of it.)
    if (want) this.grownChip = this.peekTarget?.chip === true;
    this.chip.grow(bar, want && this.grownChip ? this.growView : null);
    const done = () => {
      if (want) {
        this.root.classList.remove('growing');
        return;
      }
      wrap.classList.remove('ungrowing');
      clearTimeout(this.thawTimer);
      this.closeFreeze = false;
      this.updateLock();
      if (this.grown) return;
      this.chip.grow(null, null);
      // The tab takes the game's heading as the bar's own content waves in.
      this.chip.hold(false);
    };
    if (still || !bar.classList.contains('show') || start.width < 2) return done();
    const ms = want ? GROW_MS : SHRINK_MS;
    this.morphPanel(bar, start, fromRadius, ms, old, done, delay);
    // The tab rides the panel's edge for the whole close, hold included.
    this.chip.kick(delay + ms + 200);
    // Shrinking, the board behind starts moving again halfway through.
    if (!want)
      this.thawTimer = window.setTimeout(
        () => {
          this.closeFreeze = false;
          this.updateLock();
        },
        delay + ms / 2,
      );
  }

  /**
   * Copy the pop-ups on the panel into a stand-in HUD (`.panel-ghost`, with the HUD's classes,
   * so the panel's layout still applies to them), while the real ones hide (`.panel-gone`) for
   * the shrink: the panel's layout is gone from them at once. The copy leaves as the panel
   * shrinks over it (`morphPanel`). Returns 1 if there was anything to copy.
   */
  private ghostLayers(
    layers = [
      ...this.root.querySelectorAll<HTMLElement>(
        ':scope > :is(.stock-layer, .venture-layer, .arcade-layer, .info-layer):not([hidden])',
      ),
    ],
  ): number {
    layers = layers.filter((l) => l.isConnected && !l.hidden);
    if (!layers.length) return 0;
    const ghost = h('div', { class: `${this.root.className} panel-ghost`, 'aria-hidden': 'true', inert: '' });
    ghost.style.cssText = this.root.style.cssText;
    for (const layer of layers) {
      const copy = layer.cloneNode(true) as HTMLElement;
      // Canvases copy blank: paint what they show.
      const from = layer.querySelectorAll('canvas');
      copy.querySelectorAll('canvas').forEach((c, i) => {
        const src = from[i];
        if (src && src.width && src.height) c.getContext('2d')?.drawImage(src, 0, 0);
      });
      ghost.append(copy);
      layer.classList.add('panel-gone');
    }
    this.root.append(ghost);
    // (Gone by then in any case: the panel may stay, with another pop-up taking over.)
    window.setTimeout(() => ghost.remove(), SHRINK_MS + 400);
    window.setTimeout(() => layers.forEach((l) => l.classList.remove('panel-gone')), SHRINK_MS + 300);
    return 1;
  }

  /** The action bar resizing into the panel or back (`updateGrow`), while it runs. */
  private panelAnim: Animation | null = null;

  /** The new content pinned in place while the panel resizes (`morphPanel`). */
  private panelContent: HTMLElement | null = null;

  /** Put the pinned content back into the bar's own layout. */
  private unpinPanel() {
    const content = this.panelContent;
    this.panelContent = null;
    if (!content?.parentElement) return;
    const bar = content.parentElement;
    const focused = bar.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    content.replaceWith(...content.childNodes);
    focused?.focus({ preventScroll: true });
    if (bar === this.ask) this.askChanges.takeRecords();
  }

  /**
   * Resize `bar` from the rect `from` (corners `fromRadius`) to where it now sits, exactly like the
   * bar's own resize between the status line and a question (`morphAsk`): `old` (what it showed)
   * waves out, the bar's new content is pinned where it will sit once the resize is done (so it
   * never rewraps) and waves in on the same timing as the bar's, while the bar resizes around it.
   * No blur or glow meanwhile (`.panel-morph`): redrawn over a box this big every frame, they
   * would stutter.
   */
  private morphPanel(
    bar: HTMLElement,
    from: DOMRect,
    fromRadius: string,
    ms: number,
    old: BarCopy,
    done: () => void,
    delay = 0,
  ) {
    const prev = this.panelAnim;
    this.panelAnim = null;
    if (prev) {
      prev.onfinish = null;
      prev.oncancel = null;
      prev.cancel();
    }
    this.unpinPanel();
    this.root
      .querySelectorAll(':scope > .prompt-center.panel-morph')
      .forEach((b) => b.classList.remove('panel-morph', 'panel-moving'));
    // Another resize of the bar (its own, or a pop-up's stand-in bar morph) ends now: the panel
    // takes over, and must measure where the bar really goes.
    if (bar === this.ask) this.stopAskMorph();
    // (Only the finite ones: the bar's looping glow can't be finished, and keeps going.)
    for (const a of bar.getAnimations())
      if (a.effect && a.effect.getComputedTiming().endTime !== Infinity) a.finish();
    const base = this.root.getBoundingClientRect();
    const to = bar.getBoundingClientRect();
    const style = getComputedStyle(bar);
    const toRadius = style.borderTopLeftRadius;
    const shrinking = to.width * to.height < from.width * from.height;
    const bx = (k: string) => parseFloat(style.getPropertyValue(k)) || 0;
    // The destination layout, pinned to the bar's bottom left (which barely moves: the bar and
    // the panel both sit at the bottom left).
    const content = h('div', { class: 'ask-content panel-content' });
    Object.assign(content.style, {
      position: 'absolute',
      left: `${bx('padding-left')}px`,
      bottom: `${bx('padding-bottom')}px`,
      width: `${to.width - bx('border-left-width') - bx('border-right-width') - bx('padding-left') - bx('padding-right')}px`,
      height: `${to.height - bx('border-top-width') - bx('border-bottom-width') - bx('padding-top') - bx('padding-bottom')}px`,
      flexDirection: style.flexDirection,
      flexWrap: style.flexWrap,
      alignItems: style.alignItems,
      justifyContent: style.justifyContent,
      gap: style.gap,
    });
    const focused = bar.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    content.append(
      ...[...bar.childNodes].filter((n) => !(n instanceof Element && n.classList.contains('ask-leaving'))),
    );
    bar.append(content);
    focused?.focus({ preventScroll: true });
    this.panelContent = content;
    this.barRest = shrinking && bar === this.ask ? to : null;
    // The pop-up's room above the controls comes from where they now sit, so its pieces are
    // measured in their real places.
    this.updateInsets();
    const place = (r: Box, radius: string) => ({
      left: `${r.left - base.left}px`,
      top: `${r.top - base.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      borderRadius: radius,
      // (The bar's other edges and limits are off while it morphs: `.panel-morph` in the CSS.
      // Only values that blend go in the keyframes, so every browser moves all four together.)
    });
    bar.classList.add('panel-morph');
    leaveCopy(bar, old, from);
    // The new content waves in as the bar's does: text once the bar is nearly its new size, the
    // buttons as it lands. Shrinking into the bar, it waits until the bar is its size.
    const k = ms / ASK_MORPH_MS;
    if (shrinking) waveIn(content, delay + ms * 0.85, delay + ms);
    else waveIn(content, delay + ASK_WAVE_WAIT * k, delay + ASK_BUTTONS_WAIT * k);
    if (bar === this.ask) this.askChanges.takeRecords();
    // A delay holds the panel at `from` (it is still emptying), then it resizes.
    // It bounces as it sets off and lands (`bounceFrames`), never past the screen's edges.
    const W = base.width;
    const H = base.height;
    const inside = (r: Box) => {
      const left = Math.max(0, r.left - base.left);
      const top = Math.max(0, r.top - base.top);
      return {
        left: left + base.left,
        top: top + base.top,
        width: Math.min(r.width - (left - (r.left - base.left)), W - left),
        height: Math.min(r.height - (top - (r.top - base.top)), H - top),
      };
    };
    const frames = bounceFrames(from, to, (r) => place(r, ''), inside).map((f, i) => ({
      ...f,
      borderRadius: i < 2 ? fromRadius : toRadius,
    }));
    // The same path as a clip, for the pop-up on the panel.
    const clipFrames = () =>
      bounceFrames(
        from,
        to,
        (r) => ({
          clipPath: `inset(${r.top - base.top}px ${W - (r.left - base.left) - r.width}px ${H - (r.top - base.top) - r.height}px ${r.left - base.left}px)`,
        }),
        inside,
      );
    bar.classList.add('panel-moving');
    const anim = bar.animate(frames, { duration: ms, delay, fill: 'backwards' });
    // Growing: the pop-up is cut to the panel as it opens, its pieces popping in as the panel's
    // edges pass over them.
    if (!shrinking)
      for (const layer of this.root.querySelectorAll<HTMLElement>(
        ':scope > :is(.stock-layer, .venture-layer, .arcade-layer, .info-layer):not([hidden])',
      )) {
        // The pop-up's own opening (its box rising and fading in) is the panel's job here: jump
        // it to its end, so the pieces sit where they belong and show as they pop in.
        for (const a of layer.getAnimations({ subtree: true }))
          if (a.effect && a.effect.getComputedTiming().endTime !== Infinity) a.finish();
        layer.animate(clipFrames(), { duration: ms, delay, fill: 'backwards' });
        popInParts(layer, from, to, ms, delay);
      }
    // Shrinking: the closing pop-up's still copy stays where it was, cut to the panel as it closes
    // over it, its parts leaving just before the panel's edge reaches them.
    if (shrinking)
      for (const ghost of this.root.querySelectorAll<HTMLElement>(':scope > .panel-ghost')) {
        ghost.animate(clipFrames(), { duration: ms, delay, fill: 'both' });
        window.setTimeout(() => ghost.remove(), delay + popOutParts(ghost, from, to, ms) + 40);
      }
    this.panelAnim = anim;
    const end = () => {
      if (this.panelAnim !== anim) return;
      this.panelAnim = null;
      this.barRest = null;
      // The bar's content changed meanwhile (a new status line): it waves in now.
      const replaced = !content.isConnected;
      const changed =
        bar === this.ask && (replaced || this.askMissed || this.askChanged(this.askChanges.takeRecords()));
      this.askMissed = false;
      this.unpinPanel();
      bar.classList.remove('panel-morph', 'panel-moving');
      if (replaced) waveIn(bar);
      // ...and may need another size: the bar eases there like any change of content. Nothing
      // changed: it is already its size (and the extra measuring would cost a frame).
      if (changed) this.morphAsk({ w: to.width, h: to.height });
      // (Done first: the tab lets go of the panel, so it counts above the bar again.)
      done();
      this.updateInsets();
    };
    anim.onfinish = end;
    anim.oncancel = end;
  }
  private growTimer = 0;
  /** Where the bar lands while the panel shrinks back into it (`morphPanel`; for `updateInsets`). */
  private barRest: DOMRect | null = null;
  /** The bar's content changed while the panel resized it (`morphAsk` waited). */
  private askMissed = false;

  /**
   * Hide a pop-up with the pop-ups' closing motion (sinking and fading out), or show it again
   * with their opening motion (rising and fading in).
   */
  private popAnim(layer: HTMLElement, hide: boolean) {
    const box = layer.firstElementChild as HTMLElement | null;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    layer.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    const away = { transform: 'translateY(14px) scale(0.97)', opacity: 0 };
    const here = { transform: 'none', opacity: 1 };
    if (!hide) {
      layer.hidden = false;
      if (box && !still) box.animate([away, here], { duration: 220, easing: 'ease-out' });
      return;
    }
    if (!box || still) {
      layer.hidden = true;
      return;
    }
    const anim = box.animate([here, away], { duration: 180, easing: 'ease-in', fill: 'forwards' });
    anim.onfinish = () => {
      if (!this.peeking) return;
      layer.hidden = true;
      anim.cancel();
    };
  }

  /** The View board chip morphs into Back (and back): its width eases while the words cross-fade. */
  private morphViewChip(on: boolean) {
    const chip = this.viewChip;
    const from = chip.getBoundingClientRect().width;
    chip.getAnimations().forEach((a) => a.cancel());
    chip.classList.toggle('on', on);
    const label = h('span', null, on ? 'Back' : 'View board');
    chip.replaceChildren(label);
    chip.title = on ? 'Bring the pop-up back' : 'Hide the pop-up and look at the board';
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = chip.getBoundingClientRect().width;
    chip.animate([{ width: `${from}px` }, { width: `${to}px` }], {
      duration: 260,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
    label.animate(
      [
        { opacity: 0, transform: 'scale(0.85)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 220,
        delay: 60,
        easing: 'ease-out',
        fill: 'backwards',
      },
    );
  }

  /** Make a change inside the action bar and morph the bar from its old size to the new one. */
  morphChange(change: () => void) {
    const from = this.askSize();
    change();
    this.morphAsk(from);
    // Our own change is handled: don't let the change watcher restart the morph.
    this.askChanges.takeRecords();
  }

  /** `wide`: 760px; 'xl': as wide as its content; 'full': nearly the whole screen (results). */
  modal(title: string, body: Node, opts: { wide?: boolean | 'xl' | 'full'; onClose?: () => void } = {}) {
    const box = h('div', {
      class: `modal glass ${opts.wide ? 'wide' : ''} ${opts.wide === 'xl' || opts.wide === 'full' ? opts.wide : ''}`,
    });
    const head = h('div', { class: 'modal-head' }, h('h2', null, title));
    if (opts.onClose)
      head.append(h('button', { class: 'btn small ghost', onclick: () => opts.onClose!() }, 'Close'));
    box.append(head, body);
    const wrap = h('div', { class: 'modal-wrap' }, box);
    // Dialogs opened from the menu (quit, rules) go over it.
    if (this.menuModal) wrap.classList.add('over-menu');
    this.modalLayer.append(wrap);
    // Closing plays the opening backwards, refined: a tiny lift, then it sinks and fades as the
    // backdrop clears. The screen unlocks straight away (the closing box no longer counts).
    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      wrap.classList.add('closing');
      this.updateLock();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || !wrap.isConnected) return wrap.remove();
      box.getAnimations().forEach((a) => a.cancel());
      box.animate(POP_OUT, { duration: 220, easing: 'ease-in', fill: 'forwards' });
      wrap.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 220,
        easing: 'ease-in',
        fill: 'forwards',
      }).onfinish = () => wrap.remove();
    };
    return { el: box, body, close };
  }

  /**
   * A venture card's details, opened from its line in the game log: its number, title and what
   * it does, on a purple card like the venture board's.
   */
  showCard(id: string) {
    const card = CARDS[id];
    if (!card) return;
    const m = this.modal(
      'Venture card',
      h(
        'div',
        { class: 'vc-pop' },
        h('span', { class: 'vc-num' }, String(card.number)),
        h(
          'div',
          { class: 'vc-body' },
          h('b', { class: 'vc-title' }, card.title),
          h('p', null, cardText(this.G, card)),
        ),
      ),
      { onClose: () => m.close() },
    );
    m.el.classList.add('vc-modal');
  }

  /** A blocking "pass the device" screen for hot-seat play. */
  passDevice(p: Player): Promise<void> {
    return new Promise((resolve) => {
      const btn = h('button', { class: 'btn main' }, `I'm ${p.name}`);
      const m = this.modal(
        'Pass the device',
        h(
          'div',
          { class: 'pass' },
          h('img', { class: 'portrait big', src: portraitURL(p.ch, 8), alt: '' }),
          h(
            'p',
            null,
            `Pass the device to `,
            h('b', { style: `color:${PLAYER_COLORS[p.color]}` }, p.name),
            '.',
          ),
          btn,
        ),
      );
      btn.onclick = () => {
        m.close();
        resolve();
      };
      btn.focus();
    });
  }

  /**
   * A banner across the top of the board for a moment. With `ch` (a character) it is a turn
   * banner: that character stands inside its left end and hops up into place.
   */
  banner(text: string, color?: string, ms = 1400, ch?: unknown, replace = false) {
    // `replace`: a turn banner still up fades out first, rather than stacking under it. `ch`: a
    // character, or a team's two.
    if (replace)
      for (const old of this.bannerLayer.querySelectorAll<HTMLElement>('.banner.turn:not(.out)')) {
        old.classList.add('out');
        setTimeout(() => this.dropBanner(old), 500);
      }
    const el = h(
      'div',
      { class: `banner ${ch != null ? 'turn' : ''}`, style: color ? `--bc:${color}` : '' },
      // One character, or a team's two side by side.
      ...(ch == null ? [] : Array.isArray(ch) ? ch : [ch]).map((c) =>
        h('img', { class: 'banner-char', src: bodyURL(c), alt: '' }),
      ),
      h('span', null, text),
    );
    this.bannerLayer.append(el);
    setTimeout(() => el.classList.add('out'), ms);
    setTimeout(() => this.dropBanner(el), ms + 500);
  }

  /**
   * Take a faded banner out of the column. The banners still showing (the player's turn chip
   * under the round chip, say) glide up into the space it leaves instead of jumping there.
   */
  private dropBanner(el: HTMLElement) {
    const rest = [...this.bannerLayer.children].filter((x) => x !== el) as HTMLElement[];
    const before = rest.map((x) => x.getBoundingClientRect().top);
    el.remove();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    rest.forEach((x, i) => {
      const dy = before[i] - x.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5)
        x.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], {
          duration: T.bannerShift,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        });
    });
  }
}

/** A number with thousands separators and no coin (the cards put the coin or rank in front). */
const plain = (n: number) => Math.round(n).toLocaleString('en-US');

function countUp(el: HTMLElement, from: number, to: number, f = fmt) {
  if (from === to) {
    el.textContent = f(to);
    return;
  }
  el.classList.add(to > from ? 'up' : 'down');
  const t0 = performance.now();
  const dur = 600;
  const tick = () => {
    const k = Math.min(1, (performance.now() - t0) / dur);
    el.textContent = f(from + (to - from) * k);
    if (k < 1) requestAnimationFrame(tick);
    else el.classList.remove('up', 'down');
  };
  requestAnimationFrame(tick);
}

/** The game menu's row pictures (24x24 stroke paths), one per row kind. */
const GM_ICONS: Record<string, string> = {
  guide: 'M4 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H4zM20 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z',
  auto: 'M8 8h8a3 3 0 0 1 3 3v5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-5a3 3 0 0 1 3-3zM12 8V5M9.5 13v.5M14.5 13v.5',
  fast: 'M13 3L5 13h6l-1 8 8-10h-6z',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  quit: 'M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9',
};

/**
 * One game-menu row: a colored icon tile, a Lilita name with a short muted line under it, and
 * (for switches, when `on` is given) a switch on the right.
 */
function gmRow(
  kind: string,
  label: string,
  sub: string,
  onclick: (() => void) | null,
  on?: boolean,
  cls = '',
): HTMLButtonElement {
  const toggle = on !== undefined && kind !== 'quit';
  return h(
    'button',
    {
      class: `gm-item gm-${kind} ${toggle ? 'gm-toggle' : ''} ${on ? 'on' : ''} ${cls}`,
      role: toggle ? 'menuitemcheckbox' : 'menuitem',
      ...(toggle ? { 'aria-checked': String(on) } : {}),
      ...(onclick ? { onclick } : {}),
    },
    h('span', { class: 'gm-ico', 'aria-hidden': 'true' }, svgIcon(GM_ICONS[kind], 24)),
    h('span', { class: 'gm-text' }, h('b', null, label), h('small', null, sub)),
    toggle ? h('span', { class: 'gm-switch', 'aria-hidden': 'true' }) : null,
  ) as HTMLButtonElement;
}

/** A small stroked SVG from one path, drawn in the current text color. */
function svgIcon(d: string, box: number) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${box} ${box}`);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', box > 12 ? '2.2' : '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function ordinal(n: number) {
  const s =
    n % 100 >= 11 && n % 100 <= 13
      ? 'th'
      : (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th');
  return `${n}${s}`;
}

/** The active card's slide out of a list (matches the CSS for `.pcard.active`). */
const ACTIVE_SHIFT = 'translateX(-12px)';

/** How many cards peek out behind the front card when the player cards are collapsed. */
const STACK_SHOWN = 3;

/** A collapsed card's place `d` cards behind the front (matches the CSS for `.pcard.behind`). */
/** Where the game log's look is kept: 'stack' (the default) or 'panel' (the UI Lab switches). */
export const LOG_STYLE_KEY = 'aa-log-style';
/** The game log's look: turns stacked like the player cards, or in a panel. */
export function logStyle(): 'stack' | 'panel' {
  try {
    return localStorage.getItem(LOG_STYLE_KEY) === 'panel' ? 'panel' : 'stack';
  } catch {
    return 'stack';
  }
}

function stackTransform(d: number): string {
  return d ? `translateY(${-d * 7}px) scale(${1 - d * 0.05})` : 'none';
}
/** How the player cards are shown: a list or a stack. */
export type CardsMode = 'list' | 'smart';

/** The layout chip's tooltip and icon (16 x 16) for each layout. */
const CARDS_MODES: Record<CardsMode, { title: string; icon: string }> = {
  list: {
    title: 'List: every player card is shown. Tap for Stack.',
    icon: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2" width="11" height="3" rx="1"/><rect x="2.5" y="6.5" width="11" height="3" rx="1"/><rect x="2.5" y="11" width="11" height="3" rx="1"/></svg>',
  },
  smart: {
    title: "Stack: the active player's card in front; cards that change pop out for a moment. Tap for List.",
    icon: '<svg viewBox="0 0 16 16"><path d="M4 2.5h8M3 5h10"/><rect x="2" y="7.5" width="12" height="6" rx="1.5"/></svg>',
  },
};
const MODE_KEY = 'adventure-avenue-cards-mode';
/** The older on/off setting (a stack when '1'), read once so the choice carries over. */
const COLLAPSE_KEY = 'adventure-avenue-cards-collapsed';
function loadCardsMode(): CardsMode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (m === 'list' || m === 'smart') return m;
    // Preserve the old saved Stack preference alongside the current internal smart value.
    if (m === 'stack') return 'smart';
    return localStorage.getItem(COLLAPSE_KEY) === '1' ? 'smart' : 'list';
  } catch {
    return 'list';
  }
}
function saveCardsMode(mode: CardsMode) {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Storage blocked: the choice lasts until the page closes.
  }
}
