/**
 * Game setup (opened from Play on the main menu): the players (the host is always in; add
 * bots or more players on this device), a looping carousel of boards and the rules. It also
 * opens a room with a join code: friends who join take a free seat, or a bot's when the game is
 * full, and the game is played online; if nobody joins it is a game on this device. Players who join see the same screen with every
 * setting shown but locked (`guestSetup`).
 */
import {
  CPU_LEVELS,
  K,
  cpuLevelName,
  type CpuLevel,
  maxSeats,
  PLAYER_COLORS,
  seatColors,
  teamColors,
  teamTarget,
  validateBoard,
  type BoardDef,
  type CharId,
  type GameMode,
  type TeamMoney,
  type MatchOptions,
  type PlotSetting,
  type StockSystem,
  type RuleSet,
} from '@aa/engine';
import { boardThumb } from './thumb';
import { BUILT_IN, shownBoards, getBoard } from '../boardstore';
import { freeCharacter } from '../sprites';
import { PLAYER_NAMES, cleanName, loadProfile } from '../profile';
import { loadSave } from '../save';
import { titleScene } from './menu';
import type { GuestRoom } from '../net/guestroom';
import type { HostRoom, LocalSeat } from '../net/hostroom';
import { inviteURL, type LobbyInfo, type LobbySeat } from '../net/protocol';
import { digitPicker } from './digits';
import { barChip, popMenu, seatBar, type BarEmpty, type BarGroup, type BarSeat } from './seatbar';
import { editSeat } from './seatedit';
import { closeSoundPopover, soundButton } from './soundpanel';
import { sound } from '../audio';
import { clear, h } from './dom';

const NAMES = PLAYER_NAMES;
/** A friendly random name (for joining before a name has been typed). */
export function randomName(): string {
  return NAMES[Math.floor(Math.random() * NAMES.length)];
}

/** What each vacant plot amount is called on screen. */
export const PLOT_LABEL: Record<PlotSetting, string> = {
  none: 'None',
  few: 'A few',
  some: 'Some',
  lot: 'A lot',
  all: 'All',
};

const OPTS_KEY = 'adventure-avenue-options';

export { cleanName };

function readJSON<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

export interface SetupHandlers {
  /** `online`: friends joined, so the room stays open and the game is played online. */
  onStart(opts: MatchOptions, online: boolean): void;
  onBack(): void;
}

/** What game setup uses of the host's room (a HostRoom; the UI Lab passes a stand-in). */
export type SetupRoom = Pick<
  HostRoom,
  | 'code'
  | 'joined'
  | 'lobby'
  | 'configure'
  | 'setSettings'
  | 'setStarting'
  | 'setSeatTeam'
  | 'clearReady'
  | 'kick'
  | 'onChange'
  | 'seatConfigs'
  | 'leave'
>;

/** What the locked setup a joined player sees uses of their room. */
export type GuestSetupRoom = Pick<
  GuestRoom,
  'code' | 'seat' | 'lobby' | 'setLook' | 'setColor' | 'setTeam' | 'setName' | 'setReady' | 'leave'
>;

/** Seconds between everyone being ready and the game starting (to change their mind). */
const START_COUNTDOWN = 3;

/** Teams mode: what the seat bar remembers between redraws, so groups and slots stay put. */
export interface TeamMemory {
  /** The team color in each of the three groups (see `teamGroups`). */
  groups: (number | undefined)[];
  /** Each team's two slots: which seat key stands in which (see `teamSlots`). */
  slots: Map<number, (string | undefined)[]>;
  /** The slot a seat should go into the next time it shows (the + tapped, or a swap's place). */
  want: Map<string, number>;
}

export function teamMemory(): TeamMemory {
  return { groups: [], slots: new Map(), want: new Map() };
}

/**
 * Teams mode: which team color is in each of the seat bar's three groups. Teams keep the group
 * they had, even while empty, so a player who changes team visibly moves into the other group;
 * a new team takes the first group whose team has nobody. Groups with no color yet get a color no
 * other group has, so even an empty team shows its color. Updates `prev` in place and returns it.
 */
export function teamGroups(prev: (number | undefined)[], present: number[]): (number | undefined)[] {
  prev.length = 3;
  for (const c of present)
    if (!prev.includes(c)) {
      const g = [0, 1, 2].find((k) => prev[k] == null || !present.includes(prev[k]!));
      if (g != null) prev[g] = c;
    }
  for (let g = 0; g < 3; g++)
    if (prev[g] == null) prev[g] = PLAYER_COLORS.findIndex((_, c) => !prev.includes(c));
  return prev;
}

/**
 * Teams mode: which seat stands in each of a team's two slots. Players stay in their slot; a new
 * one goes into the slot they were added to (`want`) if it is free, else the free one; if the
 * first slot empties, the other player moves into it.
 */
export function teamSlots(mem: TeamMemory, color: number, keys: string[]): (string | undefined)[] {
  const slots = [0, 1].map((k) => {
    const key = mem.slots.get(color)?.[k];
    return key != null && keys.includes(key) ? key : undefined;
  });
  for (const key of keys) {
    if (slots.includes(key)) continue;
    const want = mem.want.get(key);
    const k = want != null && slots[want] == null ? want : slots.findIndex((x) => x == null);
    if (k >= 0) slots[k] = key;
  }
  for (const key of keys) mem.want.delete(key);
  if (slots[0] == null && slots[1] != null) slots.reverse();
  mem.slots.set(color, slots);
  return slots;
}

/**
 * Teams mode: the seat bar's three groups, one per team (its color even while empty; `filled`
 * once someone is on it), each player in their remembered slot and `empty` for a free slot.
 */
export function teamBar(
  rows: { key: string; seat: number; bar: BarSeat }[],
  teams: number[],
  mem: TeamMemory,
  empty: (team: number, slot: number) => BarEmpty,
): BarGroup[] {
  const order = teamGroups(mem.groups, [...new Set(rows.map((r) => teams[r.seat]))]);
  return order.map((color) => {
    const members = rows.filter((r) => teams[r.seat] === color);
    const slots = teamSlots(
      mem,
      color!,
      members.map((r) => r.key),
    );
    return {
      color: PLAYER_COLORS[color!],
      filled: members.length > 0,
      slots: slots.map((key, k) => members.find((r) => r.key === key)?.bar ?? empty(color!, k)),
    };
  });
}

/** Teams mode: which slot (0 or 1) of their team a seat stands in. */
export function slotOf(mem: TeamMemory, color: number, key: string): number {
  return Math.max(0, mem.slots.get(color)?.indexOf(key) ?? 0);
}

/**
 * Teams mode, while swapping: the line in the seat bar (in place of the status line) saying what
 * to tap, with Cancel.
 */
export function swapHint(name: string, cancel: () => void): HTMLElement {
  return h(
    'div',
    { class: 'su-swap-hint', role: 'status' },
    h('span', null, `Tap a slot to move ${name}`),
    h('button', { class: 'btn ghost sb-go', onclick: cancel }, 'Cancel'),
  );
}

/** A player on the host's device or a bot, in game setup. */
interface Spot {
  /** Lasting, so the seat keeps its place in the seat bar as others come and go. */
  id: number;
  name: string;
  look: CharId;
  /** Tapped Ready (bots always are). */
  ready: boolean;
  /** The color a player on this device has (index into PLAYER_COLORS); bots take what is left. */
  color?: number;
  /** Bots: how well they play. */
  level?: CpuLevel;
  /** Teams mode: the team color the seat asked for (see `teamColors`). */
  team?: number;
}

/**
 * A bot's difficulty chip, in the Ready chip's place: the level's name in its color. With
 * `onCycle` it is a button that moves to the next level (Easy, Normal, Hard, Master, then Easy
 * again); without, a plain badge (joined players see it).
 */
export function levelChip(level: CpuLevel, onCycle?: () => void): HTMLElement {
  const name = cpuLevelName(level);
  if (!onCycle) return h('span', { class: `seat-level lv-${level}`, title: `${name} bot` }, name);
  return h(
    'button',
    {
      class: `seat-level lv-${level}`,
      title: `${name} bot. Tap for a different difficulty.`,
      'aria-label': `Difficulty: ${name}. Tap to change.`,
      onclick: onCycle,
    },
    name,
  );
}

/** The level after `level` (Master goes back to Easy). */
export function nextLevel(level: CpuLevel): CpuLevel {
  return CPU_LEVELS[(CPU_LEVELS.indexOf(level) + 1) % CPU_LEVELS.length];
}

/**
 * A lobby's seats for the seat bar, without open seats (a CPU plays them unless a friend
 * joins). Each gets a key that stays the same between redraws (its name, unlike the character,
 * doesn't change); `mine` marks this device's own seats.
 */
export function lobbyRows(seats: LobbySeat[], mine: (x: LobbySeat, i: number) => boolean) {
  const used = new Map<string, number>();
  return seats.flatMap((x, i) => {
    if (x.kind === 'open') return [];
    // This device's own seat and the host keep their key when renamed; others go by name.
    let key = mine(x, i) ? 'me' : x.kind === 'host' ? 'host' : `${x.kind === 'cpu' ? 'b' : 'p'}:${x.name}`;
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    if (n) key += `#${n}`;
    return [{ x, i, key, mine: mine(x, i) }];
  });
}

/** The rules part of the settings. */
interface RuleSettings {
  /** Normal or teams (up to three teams of one or two). */
  mode: GameMode;
  rules: RuleSet;
  target: number;
  roundCap: number;
  plots: PlotSetting;
  stocks: StockSystem;
  /** Teams: deal the players into the teams at random as the game starts. */
  randomTeams?: boolean;
  /** Movement rolls use the weighted die (6 and 7 a little rarer). */
  weightedDie?: boolean;
  /** Teams: teammates share one wallet, shops and stock (default) or keep their own. */
  teamMoney?: TeamMoney;
}

/** A target in 1,000G steps from 1,000G to 90,000G. */
const cleanTarget = (v: number) =>
  Math.min(K.targetMax, Math.max(K.targetStep, Math.round(v / K.targetStep) * K.targetStep)) ||
  K.defaultTarget;

/**
 * A row of choices sharing the width. Without `set` it only shows the current one (a joined
 * player's view). `off` greys out choices that can't be picked right now.
 */
function seg<T>(
  label: string,
  values: T[],
  cur: T,
  text: (v: T) => string,
  set?: (v: T) => void,
  off?: (v: T) => boolean,
) {
  return h(
    'div',
    { class: `seg ${set ? '' : 'ro'}`, role: 'group', 'aria-label': label },
    ...values.map((v) =>
      h(
        'button',
        {
          class: `seg-btn ${v === cur ? 'on' : ''}`,
          'aria-pressed': String(v === cur),
          disabled: !set || !!off?.(v),
          onclick: () => set?.(v),
        },
        text(v),
      ),
    ),
  );
}

/**
 * One choice shown as its value between two arrows that cycle through `values` (looping). Without
 * `set` only the value shows (a joined player's view).
 */
function cycler<T>(label: string, values: T[], cur: T, text: (v: T) => string, set?: (v: T) => void) {
  const i = Math.max(0, values.indexOf(cur));
  const step = (d: number) => set?.(values[(i + d + values.length) % values.length]);
  return h(
    'div',
    { class: `su-cycle ${set ? '' : 'ro'}` },
    set
      ? h(
          'button',
          { class: 'su-cycle-btn', 'aria-label': `Previous: ${label}`, onclick: () => step(-1) },
          '‹',
        )
      : null,
    h('output', { class: 'su-cycle-value', 'aria-live': 'polite' }, text(cur)),
    set
      ? h('button', { class: 'su-cycle-btn', 'aria-label': `Next: ${label}`, onclick: () => step(1) }, '›')
      : null,
  );
}

/**
 * One setting's card: its name, a short line on what it does (`about`, then what the current
 * choice means in `now`) and its control. Each setting is its own card, one per row.
 */
function setting(key: string, title: string, about: string, now: string, control: HTMLElement) {
  return h(
    'div',
    { class: `su-set su-set-${key}`, role: 'group', 'aria-label': title },
    h(
      'div',
      { class: 'su-set-text' },
      h('h4', { class: 'su-set-title' }, title),
      h(
        'p',
        { class: 'su-set-about' },
        about,
        now ? ' ' : '',
        now ? h('span', { class: 'su-set-now' }, now) : null,
      ),
    ),
    h('div', { class: 'su-set-ctl' }, control),
  );
}

/**
 * A slim scroll line beside `list` (a box that scrolls up and down), drawn like the board
 * carousel's position line: a faint track with a gold bar showing which part of the list is in
 * view. Drag the bar or tap the track to scroll; the line hides when everything fits.
 */
function scrollLine(list: HTMLElement): HTMLElement {
  const bar = h('div', { class: 'su-sline-bar' });
  const line = h('div', { class: 'su-sline off', 'aria-hidden': 'true' }, bar);
  /** The bar's height and the room it moves in (CSS px of the line). */
  const sizes = () => {
    const track = line.clientHeight;
    const barH = Math.max(18, (track * list.clientHeight) / Math.max(1, list.scrollHeight));
    return { track, barH, range: Math.max(1, list.scrollHeight - list.clientHeight) };
  };
  const paint = () => {
    const over = list.scrollHeight > list.clientHeight + 1;
    line.classList.toggle('off', !over);
    if (!over) return;
    const { track, barH, range } = sizes();
    bar.style.height = `${barH}px`;
    bar.style.top = `${((track - barH) * list.scrollTop) / range}px`;
  };
  list.addEventListener('scroll', paint, { passive: true });
  const watch = new ResizeObserver(paint);
  watch.observe(list);
  for (const child of Array.from(list.children)) watch.observe(child);
  // Dragging the bar moves the list as far as the bar goes.
  bar.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    bar.setPointerCapture(e.pointerId);
    line.classList.add('drag');
    const y0 = e.clientY;
    const top0 = list.scrollTop;
    const { track, barH, range } = sizes();
    // The line is zoomed with the panels: client pixels per CSS pixel.
    const k = line.getBoundingClientRect().height / Math.max(1, track);
    const move = (ev: PointerEvent) => {
      list.scrollTop = top0 + ((ev.clientY - y0) / k) * (range / Math.max(1, track - barH));
    };
    const up = () => {
      line.classList.remove('drag');
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  });
  // Tapping the track brings that part of the list into view.
  line.addEventListener('click', (e) => {
    if (e.target === bar) return;
    const r = line.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height)));
    list.scrollTo({ top: f * (list.scrollHeight - list.clientHeight), behavior: 'smooth' });
  });
  // The wheel over the line scrolls the list too.
  line.addEventListener('wheel', (e) => (list.scrollTop += e.deltaY), { passive: true });
  requestAnimationFrame(paint);
  return line;
}

/**
 * The rules panel: one card per setting, one per row (teams games start with how teams are made),
 * then rule set, the goal (arrows on each digit, in 1,000G steps), stocks and vacant plots
 * (arrows cycle through the amounts). The cards scroll inside the panel beside a slim scroll line
 * when they don't fit. Without `edit` everything is shown but locked.
 */
export function rulesPanel(st: RuleSettings, edit?: (patch: Partial<RuleSettings>) => void): HTMLElement {
  const target = digitPicker({
    max: K.targetMax,
    min: K.targetStep,
    unit: K.targetStep,
    value: st.target,
    suffix: 'G',
    minButton: false,
    maxButton: false,
    readOnly: !edit,
    onChange: (v) => edit?.({ target: cleanTarget(v) }),
  });
  const standard = st.rules === 'standard';
  const teams = st.mode === 'teams';
  const list = h(
    'div',
    { class: 'su-rules' },
    // Teams games say how teams are made (the mode itself was picked before setup opened).
    teams
      ? setting(
          'mode',
          'Teams',
          'Teammates move together and win together.',
          // How to arrange teams only for the host setting up.
          st.randomTeams
            ? 'Players are shuffled into the teams as the game starts.'
            : edit
              ? 'Up to 3 teams of 1 or 2: tap + in a team to add to it.'
              : 'Teams of 1 or 2, as the host sets them.',
          seg(
            'Teams',
            [false, true],
            !!st.randomTeams,
            (v) => (v ? 'Random' : 'As set'),
            edit && ((v) => edit({ randomTeams: v })),
          ),
        )
      : null,
    teams
      ? setting(
          'money',
          'Team Style',
          'How teammates play together.',
          st.teamMoney === 'own'
            ? 'Partners: each keeps their own money, shops, stock and suits. Shops in a district count for the team.'
            : 'United: the team shares everything: money (3,000G to start), shops, stock and suits.',
          seg(
            'Team Style',
            ['shared', 'own'] as TeamMoney[],
            st.teamMoney ?? 'shared',
            (v) => (v === 'own' ? 'Partners' : 'United'),
            edit && ((v) => edit({ teamMoney: v })),
          ),
        )
      : null,
    setting(
      'rules',
      'Rule Set',
      'How much there is to the game.',
      standard
        ? 'Districts, vacant plots and the stock market.'
        : 'Rows of connected shops, no plots or stocks.',
      seg(
        'Rule Set',
        ['standard', 'easy'] as RuleSet[],
        st.rules,
        (v) => (v === 'standard' ? 'Standard' : 'Easy'),
        edit && ((v) => edit({ rules: v })),
      ),
    ),
    setting(
      'goal',
      teams ? 'Team Goal' : 'Winning Goal',
      teams ? 'The net worth to reach together,' : 'The net worth to reach,',
      'then get back to the bank to win.',
      target.el,
    ),
    setting(
      'die',
      'Weighted Die',
      'How the die you move with rolls.',
      st.weightedDie
        ? '6 and 7 come up a little less often (7 the least), 1 to 5 a little more.'
        : 'Every number from 1 to 7 is just as likely.',
      seg(
        'Weighted Die',
        [false, true],
        !!st.weightedDie,
        (v) => (v ? 'On' : 'Off'),
        edit && ((v) => edit({ weightedDie: v })),
      ),
    ),
    standard
      ? setting(
          'stocks',
          'Stocks',
          'How share prices move.',
          st.stocks === 'dynamic'
            ? `Buying lifts prices; selling ${K.sellOff}+ shakes a district.`
            : 'Trading 10+ shares at once moves the price 10%.',
          seg(
            'Stocks',
            ['dynamic', 'classic'] as StockSystem[],
            st.stocks,
            (v) => (v === 'dynamic' ? 'Dynamic' : 'Classic'),
            edit && ((v) => edit({ stocks: v })),
          ),
        )
      : null,
    standard
      ? setting(
          'plots',
          'Vacant Plots',
          'Empty properties the buyer picks a building for.',
          st.plots === 'all'
            ? 'Every property starts as a plot.'
            : st.plots === 'none'
              ? 'No property starts as a plot.'
              : K.plotsPerDistrict[st.plots] === 1
                ? '1 of the 4 properties in each district starts as a plot.'
                : `${K.plotsPerDistrict[st.plots]} of the 4 properties in each district start as plots.`,
          cycler(
            'Vacant Plots',
            ['none', 'few', 'some', 'lot', 'all'] as PlotSetting[],
            st.plots,
            (v) => PLOT_LABEL[v],
            edit && ((v) => edit({ plots: v })),
          ),
        )
      : null,
  );
  return h(
    'section',
    { class: 'setup-panel glass rules-panel' },
    h('h3', null, 'Game Settings'),
    h('div', { class: 'su-rules-box' }, list, scrollLine(list)),
  );
}

/**
 * A board that can't be changed here (a joined or continued game): built like the carousel with
 * only its middle board, so it takes the same size and shrinks to fit on phones (`fitThumb`).
 */
function lockedStage(card: HTMLElement): HTMLElement {
  return h(
    'div',
    { class: 'mapcar-wrap' },
    h(
      'div',
      { class: 'mapcar locked' },
      h('div', { class: 'mapcar-track' }, h('div', { class: 'mapcar-slide on' }, card)),
    ),
  );
}

/** The chosen board: its picture, name and size. */
export function boardStage(board: BoardDef, mine: boolean): HTMLElement {
  return lockedStage(mapSlide(board, mine));
}

/**
 * The Board panel's picture when the saved game's board isn't on this device any more (a custom
 * board since deleted): a blank picture frame with the board's name under it.
 */
export function missingBoard(name: string): HTMLElement {
  return lockedStage(
    h(
      'div',
      { class: 'mapcar-card' },
      h('div', { class: 'car-thumb su-nothumb' }, 'No picture of this board'),
      h('div', { class: 'mapcar-name' }, h('b', null, name)),
    ),
  );
}

/** Board pictures already drawn, so the carousel doesn't redraw five boards on every change. */
const thumbs = new Map<string, HTMLCanvasElement>();

/** A copy of the board's picture (drawn once per board version). */
function thumbOf(board: BoardDef): HTMLCanvasElement {
  const key = `${board.id}|${board.name}|${JSON.stringify(board.squares).length}`;
  let src = thumbs.get(key);
  if (!src) {
    src = boardThumb(board, 440, 230);
    thumbs.set(key, src);
  }
  const copy = src.cloneNode() as HTMLCanvasElement;
  copy.getContext('2d')?.drawImage(src, 0, 0);
  return copy;
}

/** One board in the map carousel: its picture with its name under it. */
function mapSlide(board: BoardDef, mine: boolean): HTMLElement {
  return h(
    'div',
    { class: 'mapcar-card' },
    h('div', { class: 'car-thumb' }, thumbOf(board)),
    h(
      'div',
      { class: 'mapcar-name' },
      h('b', null, board.name),
      mine ? h('span', { class: 'car-tag mine' }, 'My board') : null,
      // In the name row (not a line of its own), so the card stays the same height.
      validateBoard(board).errors.length
        ? h(
            'span',
            { class: 'car-tag bad', title: 'Has problems: fix it in the board editor to play.' },
            'Needs fixing',
          )
        : null,
    ),
  );
}

/** How far a move slides the carousel: one board picture and the gap (set in CSS, `--map-step`). */
const MAP_STEP = 'var(--map-step)';
const MAP_MS = 380;
const MAP_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** One board picture in the map carousel (its name shows once, under the carousel). */
function mapThumb(board: BoardDef): HTMLElement {
  return h('div', { class: 'car-thumb' }, thumbOf(board));
}

/**
 * The map carousel: a column with the chosen board in the middle and its neighbours peeking out
 * above and below it (it loops), the chosen board's name under it, and beside it a line whose
 * colored bar shows how far into the list it is (a bar, not dots, so any number of boards fits).
 * Tap a board above or below, swipe up or down, scroll the mouse wheel, use the arrow keys or
 * tap the line to move. `from` is the board shown before (its index), so the move slides into
 * place.
 */
function mapCarousel(
  list: { board: BoardDef; mine: boolean }[],
  index: number,
  from: number,
  go: (i: number) => void,
): HTMLElement {
  const n = list.length;
  const wrapAt = (k: number) => ((k % n) + n) % n;
  const reach = n > 1 ? 2 : 0;
  const track = h('div', { class: 'mapcar-track' });
  for (let d = -reach; d <= reach; d++) {
    const k = wrapAt(index + d);
    track.append(
      h(
        'div',
        {
          class: `mapcar-slide ${d === 0 ? 'on' : d < 0 ? 'before' : 'after'}`,
          'aria-hidden': d === 0 ? null : 'true',
          title: d === 0 ? null : list[k].board.name,
          onclick: d === 0 ? null : () => go(wrapAt(index + d)),
        },
        mapThumb(list[k].board),
      ),
    );
  }
  const view = h('div', { class: 'mapcar vertical', role: 'group', 'aria-label': 'Boards' }, track);
  // Swipe up or down on touch screens (and drag with a mouse).
  let downY: number | null = null;
  view.addEventListener('pointerdown', (e) => (downY = e.clientY));
  view.addEventListener('pointerup', (e) => {
    if (downY != null && Math.abs(e.clientY - downY) > 30) go(wrapAt(index + (e.clientY < downY ? 1 : -1)));
    downY = null;
  });
  // The mouse wheel (or a trackpad) steps one board per scroll gesture.
  view.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) < 4 || performance.now() - lastWheel < 320) return;
      lastWheel = performance.now();
      go(wrapAt(index + (e.deltaY > 0 ? 1 : -1)));
    },
    { passive: false },
  );
  // The position line, down the side: the bar is one board's share of it (at least 18px).
  const barH = `max(${100 / n}%, 18px)`;
  const top = (i: number) => `calc(${n > 1 ? i / (n - 1) : 0} * (100% - ${barH}))`;
  const bar = h('div', { class: 'mapcar-pos', style: `height: ${barH}; top: ${top(index)}` });
  const line = h(
    'div',
    {
      class: 'mapcar-line vertical',
      role: 'slider',
      tabindex: '0',
      'aria-label': 'Board',
      'aria-orientation': 'vertical',
      'aria-valuemin': '1',
      'aria-valuemax': String(n),
      'aria-valuenow': String(index + 1),
      'aria-valuetext': `${list[index].board.name}, ${index + 1} of ${n}`,
      onclick: (e: MouseEvent) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const i = Math.round(((e.clientY - r.top) / (r.height || 1)) * (n - 1));
        go(Math.max(0, Math.min(n - 1, i)));
      },
    },
    bar,
  );
  const { board, mine } = list[index];
  const name = h(
    'div',
    { class: 'mapcar-name' },
    h('b', null, board.name),
    mine ? h('span', { class: 'car-tag mine' }, 'My board') : null,
    validateBoard(board).errors.length
      ? h(
          'span',
          { class: 'car-tag bad', title: 'Has problems: fix it in the board editor to play.' },
          'Needs fixing',
        )
      : null,
  );
  if (from >= 0 && from !== index && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // The shortest way round the loop: one step back from the first board is the last one.
    let step = index - from;
    if (step > n / 2) step -= n;
    if (step < -n / 2) step += n;
    const k = Math.max(-reach, Math.min(reach, step));
    const opts = { duration: MAP_MS, easing: MAP_EASE };
    track.animate([{ transform: `translateY(calc(${k} * ${MAP_STEP}))` }, { transform: 'none' }], opts);
    const slides = [...track.children] as HTMLElement[];
    // The board coming to the middle grows, the one leaving shrinks back.
    slides[reach]?.animate([{ transform: 'scale(0.8)', opacity: 0.45 }, {}], opts);
    slides[reach - k]?.animate([{ transform: 'none', opacity: 1 }, {}], opts);
    bar.animate([{ top: top(from) }, { top: top(index) }], opts);
    name.animate([{ opacity: 0, transform: `translateY(${k > 0 ? 6 : -6}px)` }, {}], opts);
  }
  return h(
    'div',
    { class: 'mapcar-wrap vertical' },
    h('div', { class: 'mapcar-stage' }, view, n > 1 ? line : null),
    name,
  );
}
/** When the mouse wheel last moved the carousel (one board per scroll gesture). */
let lastWheel = 0;

/**
 * The screen around the panels: the title scene; a top bar (Back, the title, the join code chip,
 * Sound) that stays put; the Board and Game Settings panels in the middle; and the seat bar along
 * the bottom.
 */
export function setupFrame() {
  sound.music('setup');
  const scene = titleScene(false);
  const top = h('header', { class: 'su-top' });
  const wrap = h('div', { class: 'su-main' });
  /** Game setup's seat bar along the bottom (`seatBar`); empty on screens without one. */
  const bar = h('div', { class: 'su-bar' });
  const scroll = h('div', { class: 'su-scroll' }, wrap);
  /** Which panel shows when only one fits (kept between redraws). */
  let tab: 'board' | 'rules' = 'board';
  /** How far the settings' list is scrolled (kept between redraws). */
  let rulesScroll = 0;
  /**
   * Put the Board and Game Settings panels in the middle. Where only one fits, two chips above it
   * (under the title) pick which; see `fit` for when.
   */
  const panels = (board: HTMLElement, rules: HTMLElement) => {
    const chip = (t: 'board' | 'rules', label: string) =>
      h('button', { class: 'su-tab', role: 'tab', onclick: () => ((tab = t), paint(), fit()) }, label);
    const chips = { board: chip('board', 'Board'), rules: chip('rules', 'Game Settings') };
    const paint = () => {
      for (const t of ['board', 'rules'] as const) {
        chips[t].classList.toggle('on', tab === t);
        chips[t].setAttribute('aria-selected', String(tab === t));
      }
      board.classList.toggle('shown', tab === 'board');
      rules.classList.toggle('shown', tab === 'rules');
    };
    clear(wrap);
    wrap.append(h('div', { class: 'su-tabs', role: 'tablist' }, chips.board, chips.rules), board, rules);
    paint();
    fit();
    // Settings redraw on every change: the new list opens where the old one was scrolled to.
    const list = rules.querySelector<HTMLElement>('.su-rules');
    if (list) {
      list.scrollTop = rulesScroll;
      list.addEventListener('scroll', () => (rulesScroll = list.scrollTop), { passive: true });
    }
  };
  const el = h(
    'div',
    { class: 'setup su' },
    scene.el,
    // The top bar across the top (Back and the title in the left corner, Sound in the right),
    // the panels under it and the seat bar along the bottom.
    top,
    h('div', { class: 'su-body' }, scroll),
    bar,
  );
  /**
   * Fit the screen to the window. One scale (`--s`, at least 1, at most 2) grows the top bar,
   * the panels and the seat bar together on bigger windows: 1 at 1366 x 768 sideways or
   * 820 x 1180 upright (phones keep their own compact sizes at 1). Then the panels get one of three
   * layouts (a class on the screen), whichever fits, so nothing ever needs scrolling:
   * - `layout-side`: sideways windows: both panels side by side (with `layout-fill`, filling the
   *   room's height: up to SIDE_MAX_H on big windows, all of it on phones, whose settings then
   *   scroll inside their panel).
   * - `layout-stack`: upright windows where Board fits on top of Game Settings.
   * - `layout-tabs`: otherwise one panel at a time, picked with the chips under the title, filling
   *   the room from the chips to the bottom of the screen.
   * Then the board pictures grow into the room the board panel has (`fitMap`).
   * Upright windows span the panels across the room and scale them down
   * if that room is narrower than they need. Sizes are set in pixels (not percentages), so zoom
   * works the same in every browser.
   */
  const fit = () => {
    // Fitting resizes the panels for a moment: keep where the settings' list was scrolled to.
    const list = wrap.querySelector<HTMLElement>('.su-rules');
    const scrolled = list?.scrollTop ?? 0;
    fitNow();
    if (list) list.scrollTop = scrolled;
  };
  const fitNow = () => {
    if (!el.isConnected) return;
    const W = innerWidth;
    const H = innerHeight;
    const upright = H > W;
    const sc = Math.min(2, Math.max(1, upright ? Math.min(W / 820, H / 1180) : Math.min(W / 1366, H / 768)));
    el.style.setProperty('--s', String(sc));
    top.style.zoom = String(sc);
    bar.style.zoom = String(sc);
    // The room for the panels (under the top bar, above the seat bar), on screen.
    wrap.style.zoom = wrap.style.width = wrap.style.height = '';
    // Measured with small board pictures, so the board panel never decides the height (the
    // pictures then grow into the room the layout leaves them: `fitMap`).
    el.style.setProperty('--thumb-h', '48px');
    const roomW = scroll.clientWidth;
    const roomH = scroll.clientHeight;
    const layout = (mode: 'side' | 'stack' | 'tabs', fill = false) => {
      for (const m of ['side', 'stack', 'tabs']) el.classList.toggle(`layout-${m}`, m === mode);
      el.classList.toggle('layout-fill', fill);
    };
    /** Try a layout at zoom `z` and width `w` (CSS px); true if its height fits the room. */
    const tryLayout = (mode: 'side' | 'stack', z: number, w: number) => {
      layout(mode);
      wrap.style.zoom = '';
      wrap.style.width = `${w}px`;
      // Measured without zoom (browsers report zoomed sizes differently), then scaled.
      const fits = wrap.offsetHeight * z <= roomH + 1;
      wrap.style.zoom = String(z);
      return fits;
    };
    /**
     * Fill the room at zoom `z`: one panel at a time (`tabs`) or both side by side, at most `w`
     * wide and `hMax` tall (CSS px; centered in the room when smaller).
     */
    const filled = (mode: 'side' | 'tabs', z: number, w = roomW / z, hMax = Infinity) => {
      layout(mode, mode === 'side');
      wrap.style.zoom = String(z);
      wrap.style.width = `${w}px`;
      wrap.style.height = `${Math.min(roomH / z, hMax)}px`;
    };
    /**
     * Grow the board pictures into the room the board panel has (the column's height less a strip
     * of each neighbour above and below, and no wider than the column), or with `capped` (the
     * panels stacked, so the panel has no set height) up to the usual size. Measured with a known
     * picture height first, so the sum works whatever units the zoomed panel reports in.
     */
    const fitMap = (capped = false) => {
      const stage = wrap.querySelector<HTMLElement>('.board-panel .mapcar-stage');
      const view = stage?.querySelector<HTMLElement>('.mapcar.vertical');
      const thumb = view?.querySelector<HTMLElement>('.mapcar-slide.on .car-thumb');
      if (!stage || !view || !thumb || !stage.offsetParent) {
        // No carousel (a joined or continued game's one board): the usual picture size.
        el.style.removeProperty('--thumb-h');
        return;
      }
      const pad = parseFloat(getComputedStyle(thumb).paddingTop) || 0;
      const TRY = 100;
      el.style.setProperty('--thumb-h', `${TRY}px`);
      const unit = thumb.offsetHeight / (TRY + 2 * pad);
      if (!(unit > 0)) return;
      const peek = parseFloat(getComputedStyle(view).getPropertyValue('--map-peek')) || 34;
      const wide = (view.clientWidth / unit - 2 * pad) / 1.6;
      const tall = capped ? Math.min(250, innerHeight * 0.3) : stage.clientHeight / unit - 2 * peek - 2 * pad;
      el.style.setProperty('--thumb-h', `${Math.round(Math.max(48, Math.min(wide, tall, 300)))}px`);
    };
    if (!upright) {
      const w = roomW / sc;
      if (w >= SIDE_WIDTH && tryLayout('side', sc, Math.min(SIDE_MAX, w))) {
        // Side by side with room to spare: the panels grow to fill the height (up to
        // SIDE_MAX_H), so the board column shows big pictures.
        filled('side', sc, Math.min(SIDE_MAX, w), Math.max(wrap.offsetHeight, SIDE_MAX_H));
        return fitMap();
      }
      // Phones and small windows: both panels side by side all the same, filling the room (the
      // settings scroll inside their panel if they must).
      filled(w >= PHONE_SIDE_WIDTH ? 'side' : 'tabs', sc);
      fitMap();
      return;
    }
    // Upright: as wide as the room, scaled down when the room is narrower than the panels need.
    const z = Math.min(sc, roomW / UPRIGHT_WIDTH);
    if (tryLayout('stack', z, roomW / z)) fitMap(true);
    else {
      filled('tabs', z);
      fitMap();
    }
  };
  const resize = new ResizeObserver(fit);
  resize.observe(el);
  // Web fonts change the panels' heights once they load.
  void document.fonts?.ready.then(fit);
  return {
    el,
    top,
    wrap,
    bar,
    panels,
    close: () => {
      resize.disconnect();
      closeSoundPopover();
      scene.stop();
      el.remove();
    },
  };
}

/** How wide (CSS px) the panels need to be in an upright window before they are scaled down. */
const UPRIGHT_WIDTH = 540;
/** The room (CSS px, before scaling) both panels need side by side, with the settings' two columns. */
const SIDE_WIDTH = 950;
/** The widest the two panels side by side get (CSS px, before scaling). */
const SIDE_MAX = 1120;
/** The tallest the two panels side by side get (CSS px, before scaling) when there is room. */
const SIDE_MAX_H = 560;
/** The narrowest room (CSS px) where the panels still go side by side, filling it (phones). */
const PHONE_SIDE_WIDTH = 560;

/**
 * The top bar: Back and the title in the top left corner with the join code chip (if any) beside
 * the title, and Sound (as on the main menu) in the top right corner. `status` (who we wait for,
 * the countdown) is only for screen readers.
 */
export function setupHead(
  top: HTMLElement,
  onBack: () => void,
  title: string,
  code: Node | null,
  status: Node | null = null,
) {
  clear(top);
  top.append(
    h('button', { class: 'btn su-back', onclick: onBack }, '‹ Back'),
    h('h2', null, title),
    code ?? '',
    h('span', { class: 'su-top-gap' }),
    soundButton('btn menu-sound', 'Sound'),
    // The status (who we wait for, the countdown) is read out by screen readers only: the Ready
    // chips show it on screen.
    status ? h('div', { class: 'sr-only' }, status) : '',
  );
}

/**
 * Game setup. `openRoom` gets a room with a join code (null when there is no connection, which
 * still allows a game on this device); without it there is no join code at all.
 */
export function setupScreen(
  root: HTMLElement,
  handlers: SetupHandlers,
  openRoom?: () => Promise<SetupRoom | null>,
  mode: GameMode = 'normal',
) {
  // The board and settings are remembered from the last game; the players are not.
  const saved = readJSON(OPTS_KEY, {
    target: K.defaultTarget as number,
    teamTarget: undefined as number | undefined,
    randomTeams: false,
    weightedDie: false,
    teamMoney: 'shared' as TeamMoney,
    roundCap: 0,
    plots: 'few' as PlotSetting,
    stocks: 'dynamic' as StockSystem,
    rules: 'standard' as RuleSet,
    boardId: 'town',
    botLevel: 'normal' as CpuLevel,
  });
  /** New bots start at the level last picked for a bot. */
  let botLevel: CpuLevel = CPU_LEVELS.includes(saved.botLevel) ? saved.botLevel : 'normal';
  /**
   * Seats are players on this device (the host first), then friends who joined, then bots.
   * Setup starts with only the host: bots and other players are added by hand (or join with the
   * code). Each keeps its name and character when others come and go.
   */
  const people: Spot[] = [];
  /** Bots, oldest first (a friend joining a full game takes the newest one's seat). */
  const bots: Spot[] = [];
  let nextSpot = 0;
  const st: RuleSettings = {
    // Teams games keep their own goal (the team's), suggested from the normal one at first.
    target: cleanTarget(mode === 'teams' ? (saved.teamTarget ?? teamTarget(saved.target)) : saved.target),
    ...(mode === 'teams' && saved.randomTeams ? { randomTeams: true } : {}),
    ...(saved.weightedDie ? { weightedDie: true } : {}),
    ...(mode === 'teams' && saved.teamMoney === 'own' ? { teamMoney: 'own' as const } : {}),
    // The round limit option was removed: games have none (older saved options may have one).
    roundCap: 0,
    plots: saved.plots ?? 'few',
    stocks: saved.stocks ?? 'dynamic',
    rules: saved.rules,
    // Picked after Play on the main menu, before this screen opened.
    mode,
  };
  // The last board played, if it is still in the collection; else the collection's first.
  let boardId: string = shownBoards().some((b) => b.board.id === saved.boardId)
    ? saved.boardId
    : shownBoards()[0].board.id;
  /** The board shown before the last carousel move (its index), so only that redraw slides. */
  let mapFrom = -1;
  /** The board and settings the Ready taps were for: changing them asks everyone again. */
  let readyFor = '';
  /** Seconds left before the game starts once everyone is ready (0: not counting down). */
  let countdown = 0;
  let countTimer = 0;
  /** Who we are waiting for, or the countdown (read out by screen readers). */
  const statusEl = h('span', { class: 'su-status', role: 'status', 'aria-live': 'polite' });
  // The host sits down as their player card (set on the main menu).
  const card = loadProfile();

  // The room for the join code: opening, open, or unavailable.
  let room: SetupRoom | null = null;
  let roomState: 'none' | 'opening' | 'open' | 'failed' = openRoom ? 'opening' : 'none';
  let closed = false;
  /** Set while this screen updates the room, so the room's change event doesn't redraw it. */
  let syncing = false;
  let sentSeats = '';
  let sentSettings = '';
  let offRoom: (() => void) | null = null;
  let copied = false;

  const joined = () => room?.joined ?? 0;
  /** Seats of joined players, in seat order (they come right after the people on this device). */
  const lobbySeatsNow = () => room?.lobby().seats ?? [];
  const remotes = () => lobbySeatsNow().filter((x) => x.kind === 'remote');
  /**
   * A new seat on this device: a friendly name and a character nobody has yet. Names are set
   * before game setup (the host's is on the main menu's player card); other players on this
   * device and bots get a suggested one.
   */
  const newSpot = (): Spot => {
    const names = new Set([...people, ...bots, ...remotes()].map((x) => x.name));
    const pool = NAMES.filter((n) => !names.has(n));
    const list = pool.length ? pool : NAMES;
    const looks = [...people, ...bots].map((x) => x.look);
    for (const r of remotes()) if (r.look) looks.push(r.look);
    return {
      id: nextSpot++,
      name: list[Math.floor(Math.random() * list.length)],
      look: freeCharacter(looks),
      ready: false,
    };
  };
  /** Every seat's color, in seat order (this device's players, then joined friends, then bots). */
  const colorsNow = (): number[] =>
    room
      ? lobbySeatsNow().map((s, i) => s.color ?? i)
      : seatColors([...people.map((x) => x.color), ...bots.map((x) => x.color)]);
  /** A new player on this device keeps the first color no other player has. */
  const newPerson = (): Spot => {
    const used = colorsNow().filter((_, i) => i < people.length + joined());
    return { ...newSpot(), color: PLAYER_COLORS.findIndex((_, k) => !used.includes(k)) };
  };
  {
    const host = newPerson();
    people.push({ ...host, name: cleanName(card.name) || host.name, look: card.look || host.look });
  }
  /** The seat number of a player on this device or a bot. */
  const seatOf = (x: Spot) => {
    const i = people.indexOf(x);
    return i >= 0 ? i : people.length + joined() + bots.indexOf(x);
  };
  /** A seat's color (index into PLAYER_COLORS). */
  const colorOf = (x: Spot) => colorsNow()[seatOf(x)] ?? seatOf(x);
  /** Characters held by people (this device's players and joined friends), except `but`'s. */
  const peopleLooks = (but: Spot | null) => {
    const out = new Map<CharId, string>();
    for (const x of people) if (x !== but) out.set(x.look, x.name);
    for (const r of remotes()) if (r.look) out.set(r.look, r.name);
    return out;
  };
  /** Bots give up a character a person picked (people never share: the picker greys them out). */
  const freeBots = () => {
    for (const b of bots) {
      const taken = [...peopleLooks(null).keys(), ...bots.filter((x) => x !== b).map((x) => x.look)];
      if (taken.includes(b.look)) b.look = freeCharacter(taken);
    }
  };

  /** Tell the room about the seats and settings (only what changed). */
  const sync = () => {
    if (!room) return;
    syncing = true;
    const locals: LocalSeat[] = people.map((x) => ({
      name: x.name,
      look: x.look,
      ready: x.ready,
      want: x.color,
      team: x.team,
    }));
    const botSeats: LocalSeat[] = bots.map((x) => ({
      name: x.name,
      look: x.look,
      level: x.level ?? botLevel,
      team: x.team,
      want: x.color,
    }));
    const seatKey = JSON.stringify([locals, botSeats]);
    if (seatKey !== sentSeats) {
      sentSeats = seatKey;
      room.configure(locals, botSeats);
    }
    const board = getBoard(boardId) ?? BUILT_IN[0];
    const settingsKey = JSON.stringify([board.id, st]);
    if (settingsKey !== sentSettings) {
      sentSettings = settingsKey;
      room.setSettings({ boardName: board.name, board, ...st });
    }
    syncing = false;
  };

  const connect = () => {
    if (!openRoom) return;
    roomState = 'opening';
    void openRoom().then((r) => {
      if (closed) {
        r?.leave();
        return;
      }
      room = r;
      roomState = r ? 'open' : 'failed';
      sentSeats = sentSettings = '';
      offRoom =
        r?.onChange(() => {
          if (syncing) return;
          pullTeams();
          draw();
        }) ?? null;
      draw();
    });
  };

  const frame = setupFrame();
  const { wrap } = frame;
  root.append(frame.el);

  const playable = (b: BoardDef) => validateBoard(b).errors.length === 0;
  /** Every board in carousel order: the collection without the boards the player hid. */
  const boards = () => [...shownBoards()];
  const move = (step: number) => {
    const list = boards();
    const i = Math.max(
      0,
      list.findIndex((b) => b.board.id === boardId),
    );
    pickBoard(list, i, (i + step + list.length) % list.length);
  };
  /** Show board `to` of `list` (board `from` was shown): the carousel slides over to it. */
  const pickBoard = (list: { board: BoardDef }[], from: number, to: number) => {
    if (from === to) return;
    boardId = list[to].board.id;
    mapFrom = from;
    draw();
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if (e.key === 'Escape' && swapFrom) {
      swapFrom = null;
      draw();
    }
    // The carousel runs up and down (left and right still work too).
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') move(-1);
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') move(1);
  };
  document.addEventListener('keydown', onKey);

  /** Board choice: a looping carousel of the built-in and saved boards. */
  const boardPanel = () => {
    const list = boards();
    const index = Math.max(
      0,
      list.findIndex((b) => b.board.id === boardId),
    );
    return h(
      'section',
      { class: 'setup-panel glass board-panel' },
      h('h3', null, 'Board'),
      mapCarousel(list, index, mapFrom, (to) => pickBoard(list, index, to)),
    );
  };

  const share = async () => {
    if (!room) return;
    const url = inviteURL(room.code);
    const text = `Join my Adventure Avenue game! Code: ${room.code}`;
    try {
      if (navigator.share && 'ontouchstart' in window)
        await navigator.share({ title: 'Adventure Avenue', text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        copied = true;
        draw();
      }
    } catch {
      /* cancelled */
    }
  };

  /**
   * The join code as a chip in the top bar (it never scrolls away): tap it to share or copy the
   * invite. While opening it says so; with no connection it offers to try again.
   */
  const codeChip = () => {
    if (roomState === 'none') return null;
    if (roomState === 'opening')
      return h('span', { class: 'su-code pending' }, h('span', { class: 'spinner' }), 'Getting a code...');
    if (roomState === 'failed' || !room)
      return h(
        'button',
        {
          class: 'su-code failed',
          title: 'No join code (no connection?). You can still play on this device.',
          onclick: () => (connect(), draw()),
        },
        'Offline · Try again',
      );
    return h(
      'button',
      {
        class: 'su-code',
        title:
          "Friends join with this code: they take a free seat, or a bot's if the game is full. Tap to share the invite.",
        onclick: share,
      },
      h('small', null, 'Code'),
      h('b', null, room.code),
      h(
        'span',
        { class: 'su-code-act' },
        copied ? 'Copied!' : 'ontouchstart' in window ? 'Share' : 'Copy link',
      ),
    );
  };

  /** Everyone in the game. */
  const total = () => people.length + joined() + bots.length;
  const teamsOn = () => st.mode === 'teams';
  /**
   * Teams mode: every seat's team color, in seat order (the room settles them online, from what
   * each seat asked for; see `teamColors`).
   */
  const teamsNow = (): number[] =>
    room
      ? lobbySeatsNow().map((x, i) => x.team ?? i)
      : teamColors(
          [...people, ...bots].map((x) => x.team),
          colorsNow(),
        );
  /**
   * The room changed by itself (a joined player moved, maybe trading teams with a seat here):
   * take the room's teams for this device's seats, so the next update doesn't undo it.
   */
  const pullTeams = () => {
    if (!room || !teamsOn()) return;
    const seats = lobbySeatsNow();
    for (const x of [...people, ...bots]) {
      const t = seats[seatOf(x)]?.team;
      if (t != null) x.team = t;
    }
  };
  /** Remember the settled teams on this device's seats, so they stay put as others come and go. */
  const settleTeams = () => {
    if (!teamsOn()) return;
    const teams = teamsNow();
    for (const x of [...people, ...bots]) x.team = teams[seatOf(x)] ?? x.team;
  };
  /** A seat's team color in teams mode, else undefined. */
  const teamOfSeat = (i: number) => (teamsOn() ? teamsNow()[i] : undefined);
  /** Teams mode: the seat's card shows its team's color. */
  const cardColor = (i: number, own: number) => PLAYER_COLORS[teamOfSeat(i) ?? own];
  /** Teams mode: the player the host picked up to move (their seat key). */
  let swapFrom: string | null = null;
  /** Teams mode: the seat bar's groups and slots, kept between redraws (see `teamBar`). */
  const teamMem = teamMemory();
  /**
   * Set seats' team colors together ([seat, color] pairs): this device's seats first, then joined
   * players (each of those updates the room, which redraws with everything already in place).
   */
  const setTeams = (moves: [number, number][]) => {
    const local = (i: number) => [...people, ...bots].find((x) => seatOf(x) === i);
    for (const [i, c] of moves) {
      const x = local(i);
      if (x) x.team = c;
    }
    for (const [i, c] of moves) if (!local(i)) room?.setSeatTeam(i, c);
  };

  /** Characters held by everyone else (people and bots), for a bot's edit pop-up. */
  const othersLooks = (but: Spot) => {
    const out = peopleLooks(but);
    for (const b of bots) if (b !== but) out.set(b.look, 'a bot');
    return out;
  };
  /** Colors other seats have (with who), for the edit pop-up's color row. */
  const othersColors = (but: Spot) => {
    const colors = colorsNow();
    const taken = new Map<number, string>();
    // People never share a color; bots give theirs up to a person who picks it.
    const others = bots.includes(but) ? [...people, ...bots] : people;
    others.forEach((q) => q !== but && taken.set(colorOf(q), people.includes(q) ? q.name : 'a bot'));
    lobbySeatsNow().forEach((r, i) => r.kind === 'remote' && taken.set(colors[i] ?? i, r.name));
    return taken;
  };
  /** Teams mode: pick this player up to move them to another team or slot (tap again: put down). */
  const pickUp = (key: string) => {
    swapFrom = swapFrom === key ? null : key;
    draw();
  };

  /**
   * The edit pop-up for a player on this device or a bot (tapping their plate): name or
   * difficulty, color (normal games) and character; and Remove.
   */
  const editSpot = (x: Spot) => {
    const bot = bots.includes(x);
    editSeat({
      title: bot ? 'Edit bot' : x === people[0] ? 'Your player' : 'Edit player',
      look: x.look,
      taken: bot ? othersLooks(x) : peopleLooks(x),
      onLook: (id) => {
        x.look = id;
        freeBots();
        draw();
      },
      color: teamOfSeat(seatOf(x)) ?? colorOf(x),
      colors: teamsOn()
        ? undefined
        : {
            taken: othersColors(x),
            pick: (c) => {
              x.color = c;
              draw();
            },
          },
      name: bot
        ? undefined
        : {
            value: x.name,
            set: (v) => {
              if (v && v !== x.name) {
                x.name = v;
                draw();
              }
            },
          },
      level: bot
        ? {
            value: x.level ?? botLevel,
            set: (lv) => {
              x.level = botLevel = lv;
              writeJSON(OPTS_KEY, { ...readJSON(OPTS_KEY, {}), botLevel });
              draw();
            },
          }
        : undefined,
      actions: [
        ...(x === people[0]
          ? []
          : [
              {
                label: bot ? 'Remove bot' : 'Remove player',
                danger: true,
                act: () => {
                  if (bot) bots.splice(bots.indexOf(x), 1);
                  else people.splice(people.indexOf(x), 1);
                  draw();
                },
              },
            ]),
      ],
    });
  };

  /**
   * Tapping a free slot's plus: add a bot or a player on this device (in teams mode, to `team`,
   * into that slot).
   */
  const addAt = (anchor: HTMLElement, team?: number, slot?: number) => {
    const join = (x: Spot) => {
      if (team != null) x.team = team;
      if (slot != null) teamMem.want.set(`s${x.id}`, slot);
      return x;
    };
    popMenu(anchor, [
      {
        label: 'Add a bot',
        sub: 'A computer player',
        icon: 'bot',
        act: () => {
          bots.push(join({ ...newSpot(), level: botLevel }));
          draw();
        },
      },
      {
        label: 'Add a player',
        sub: 'Plays on this device',
        icon: 'person',
        act: () => {
          people.push(join(newPerson()));
          draw();
        },
      },
      // Teams: a player on this device on another team can move straight here.
      ...(team == null
        ? []
        : people
            .filter((x) => teamOfSeat(seatOf(x)) !== team)
            .map((x) => ({
              label: `Move ${x === people[0] ? 'me' : x.name} here`,
              sub: 'Switch to this team',
              icon: 'move' as const,
              act: () => {
                if (slot != null) teamMem.want.set(`s${x.id}`, slot);
                setTeams([[seatOf(x), team]]);
                draw();
              },
            }))),
    ]);
  };

  /**
   * The seat bar along the bottom: a slot per seat (players, bots, friends who joined, then free
   * slots with a plus), in teams mode in a group of two per team; the Ready button at the right
   * end for everyone on this device, with the status line over it.
   */
  const playersBar = () => {
    const teams = teamsOn() ? teamsNow() : null;
    type Row = { key: string; seat: number; bar: BarSeat };
    const rows: Row[] = [
      ...people.map((x, k) => ({
        key: `s${x.id}`,
        seat: seatOf(x),
        bar: {
          key: `s${x.id}`,
          look: x.look,
          name: x.name,
          color: cardColor(seatOf(x), colorOf(x)),
          tag: k === 0 ? 'You' : 'Local',
          ready: x.ready,
          edit: () => editSpot(x),
          pick: teams ? () => pickUp(`s${x.id}`) : null,
        } as BarSeat,
      })),
      ...lobbySeatsNow()
        .map((x, i) => ({ x, i }))
        .filter(({ x }) => x.kind === 'remote')
        .map(({ x, i }) => ({
          key: `r:${x.name}`,
          seat: i,
          bar: {
            key: `r:${x.name}`,
            look: x.look ?? null,
            name: x.name,
            color: cardColor(i, x.color ?? i),
            tag: 'Joined',
            away: !x.online,
            ready: !!x.ready,
            // The host can remove a friend who joined (they change the rest themselves), and move
            // them by their character.
            edit: (anchor: HTMLElement) =>
              popMenu(anchor, [
                {
                  label: `Remove ${x.name}`,
                  sub: 'They leave the game',
                  icon: 'remove',
                  danger: true,
                  act: () => room?.kick(i),
                },
              ]),
            pick: teams ? () => pickUp(`r:${x.name}`) : null,
          } as BarSeat,
        })),
      ...bots.map((x) => ({
        key: `s${x.id}`,
        seat: seatOf(x),
        bar: {
          key: `s${x.id}`,
          look: x.look,
          name: x.name,
          level: x.level ?? botLevel,
          color: cardColor(seatOf(x), colorOf(x)),
          edit: () => editSpot(x),
          pick: teams ? () => pickUp(`s${x.id}`) : null,
        } as BarSeat,
      })),
    ].sort((a, b) => a.seat - b.seat);
    if (swapFrom && !rows.some((r) => r.key === swapFrom)) swapFrom = null;
    const mover = swapFrom ? rows.find((r) => r.key === swapFrom) : undefined;
    const finish = () => {
      swapFrom = null;
      draw();
    };
    const seatTeam = (r: Row) => teams?.[r.seat];
    const members = (c?: number) => rows.filter((q) => seatTeam(q) === c);
    /** The picked player's slot and another one in their team trade places. */
    const reorder = (c: number) => {
      teamMem.slots.get(c)?.reverse();
      finish();
    };
    // Moving a player: they are gold (tap to put them down); every other player is a target: a
    // teammate trades slots, a player on a full team trades teams, else the picked one joins them.
    if (mover && teams)
      for (const r of rows) {
        r.bar.swap = r === mover ? 'moving' : 'target';
        if (r === mover) {
          r.bar.onTarget = finish;
          continue;
        }
        const c = teams[r.seat];
        const mine = teams[mover.seat];
        if (c === mine) {
          r.bar.swapTag = 'Swap';
          r.bar.onTarget = () => reorder(c);
        } else if (members(c).length >= 2) {
          r.bar.swapTag = 'Swap';
          r.bar.onTarget = () => {
            // The two trade places: each takes the other's slot.
            teamMem.want.set(mover.key, slotOf(teamMem, c, r.key));
            teamMem.want.set(r.key, slotOf(teamMem, mine, mover.key));
            setTeams([
              [mover.seat, c],
              [r.seat, mine],
            ]);
            finish();
          };
        } else {
          r.bar.swapTag = 'Join';
          r.bar.onTarget = () => {
            teamMem.want.set(mover.key, 1 - slotOf(teamMem, c, r.key));
            setTeams([[mover.seat, c]]);
            finish();
          };
        }
      }
    const empty = (team?: number, slot?: number): BarEmpty =>
      mover
        ? {
            empty: true,
            // A free slot on another team (their own team's would put them back where they are).
            target: team !== seatTeam(mover),
            onTarget: () => {
              if (slot != null) teamMem.want.set(mover.key, slot);
              setTeams([[mover.seat, team!]]);
              finish();
            },
          }
        : { empty: true, add: (anchor) => addAt(anchor, team, slot) };
    let groups: BarGroup[];
    if (teams) {
      groups = teamBar(rows, teams, teamMem, empty);
    } else {
      const free = Math.max(0, maxSeats(st.mode) - rows.length);
      groups = [{ slots: [...rows.map((r) => r.bar), ...Array.from({ length: free }, () => empty())] }];
    }
    const allReady = people.every((x) => x.ready);
    const ready = h(
      'button',
      {
        class: `btn sb-go ${allReady ? 'on' : 'main'}`,
        'aria-pressed': String(allReady),
        title: allReady
          ? 'Tap if you are not ready after all'
          : `Tap when you are ready to play${loadSave() ? '. Starting replaces your saved game.' : ''}`,
        onclick: () => {
          for (const x of people) x.ready = !allReady;
          draw();
        },
      },
      allReady ? '✓ Ready' : 'Ready',
    );
    // Teams: the host's Random Teams button, in the status line's place.
    const shuffle = teams
      ? h(
          'button',
          {
            class: 'btn sb-shuffle',
            disabled: rows.length < 2,
            title: 'Deal everyone into new teams (the team sizes stay). Everyone taps Ready again.',
            onclick: () => shuffleTeams(rows),
          },
          'Random Teams',
        )
      : null;
    return seatBar(
      groups,
      ready,
      statusEl,
      mover ? swapHint(mover.bar.level ? 'the bot' : mover.bar.name, finish) : null,
      shuffle,
    );
  };
  /**
   * Teams: deal the players into the teams at random, keeping each team's size, so the teams come
   * out different where they can. Everyone must tap Ready again.
   */
  const shuffleTeams = (rows: { key: string; seat: number }[]) => {
    const teams = teamsNow();
    const colors = rows.map((r) => teams[r.seat]);
    /** Who is with whom (colors aside), to tell a new deal from the old one. */
    const together = (cs: number[]) =>
      [...new Set(cs)]
        .map((c) =>
          rows
            .filter((_, i) => cs[i] === c)
            .map((r) => r.key)
            .sort()
            .join('+'),
        )
        .sort()
        .join('|');
    const before = together(colors);
    let next = colors;
    for (let tries = 0; tries < 30; tries++) {
      const deal = [...colors];
      for (let i = deal.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deal[i], deal[j]] = [deal[j], deal[i]];
      }
      // A deal with the same teammates is only taken if no other can be found (solo teams).
      if (deal.some((c, i) => c !== colors[i])) next = deal;
      if (together(deal) !== before) break;
    }
    swapFrom = null;
    for (const x of people) x.ready = false;
    setTeams(rows.map((r, i) => [r.seat, next[i]] as [number, number]));
    room?.clearReady();
    draw();
    dealIn();
  };
  /** The deal running (a newer shuffle stops the older one's sounds). */
  let dealGen = 0;
  /**
   * After a shuffle: the players drop into their new teams one by one, left to right, each team's
   * frame glowing in its color as a player lands (none with reduced motion).
   */
  const dealIn = () => {
    const gen = ++dealGen;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const slots = [...frame.bar.querySelectorAll<HTMLElement>('.sb-slot.seat')];
    slots.forEach((slot, i) => {
      const delay = 80 + i * 170;
      slot.animate(
        [
          { opacity: 0, transform: 'translateY(-28px) scale(0.5)' },
          { opacity: 1, transform: 'translateY(4px) scale(1.08)', offset: 0.65 },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 440, delay, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
      );
      const group = slot.closest<HTMLElement>('.sb-group');
      const color = group ? getComputedStyle(group).getPropertyValue('--tc').trim() : '';
      if (group && color)
        group.animate(
          [
            { boxShadow: `0 0 0 0 ${color}00` },
            { boxShadow: `0 0 16px 3px ${color}` },
            { boxShadow: `0 0 0 0 ${color}00` },
          ],
          { duration: 520, delay: delay + 260 },
        );
      window.setTimeout(() => gen === dealGen && slot.isConnected && sound.play('join'), delay + 260);
    });
  };

  const leaveRoom = () => {
    closed = true;
    offRoom?.();
    room?.leave();
    room = null;
  };

  const draw = () => {
    clear(wrap);
    // Someone joined a full game: they took a bot's seat (checked again once the room has the
    // latest seats).
    const fit = () => {
      bots.splice(Math.max(0, maxSeats(st.mode) - people.length - joined()));
      freeBots();
    };
    // A different board or settings: everyone says Ready again (the room asks joined players).
    const key = JSON.stringify([boardId, st]);
    if (readyFor && key !== readyFor) for (const x of people) x.ready = false;
    readyFor = key;
    fit();
    sync();
    settleTeams();
    fit();
    sync();
    const online = joined() > 0;
    setupHead(
      frame.top,
      () => {
        if (online && !window.confirm('Close the game? Friends who joined will be sent back.')) return;
        leaveRoom();
        handlers.onBack();
      },
      teamsOn() ? 'New Teams Game' : 'New Game',
      codeChip(),
      // The status line is in the seat bar, over the Ready button.
      null,
    );
    frame.panels(
      boardPanel(),
      rulesPanel(st, (patch) => {
        Object.assign(st, patch);
        draw();
      }),
    );
    // The players: the seat bar along the bottom (always the same size).
    clear(frame.bar);
    frame.bar.append(playersBar());
    checkReady();
    mapFrom = -1;
  };

  /** Start the game with the seats as they are now. */
  const startGame = () => {
    stopCountdown();
    // Bots show their difficulty in setup; they get a name nobody has as the game starts.
    const names = new Set([...people, ...remotes()].map((x) => x.name));
    for (const b of bots) {
      const pool = NAMES.filter((n) => !names.has(n));
      b.name = pool.length ? pool[Math.floor(Math.random() * pool.length)] : b.name;
      names.add(b.name);
    }
    sync();
    // Teams games remember their goal (the team's) apart from the normal one.
    const kept = readJSON(OPTS_KEY, {} as { target?: number });
    writeJSON(
      OPTS_KEY,
      st.mode === 'teams'
        ? { ...kept, boardId, ...st, target: kept.target ?? K.defaultTarget, teamTarget: st.target, botLevel }
        : { ...kept, boardId, ...st, botLevel },
    );
    const board = getBoard(boardId) ?? BUILT_IN[0];
    const base = { ...st, board };
    /** Teams mode: each seat's team color (seat order). */
    const withTeams = (seats: MatchOptions['seats']) => {
      const teams = teamsOn() ? teamsNow() : null;
      return teams ? seats.map((x, i) => ({ ...x, team: teams[i] })) : seats;
    };
    if (room && joined() > 0) {
      const seats = room.seatConfigs((i) => {
        const b = bots[i - people.length - joined()] ?? newSpot();
        return { name: b.name, ch: b.look };
      });
      offRoom?.();
      closed = true;
      handlers.onStart({ ...base, seats: withTeams(seats) }, true);
      return;
    }
    const seats = [
      ...people.map((x) => ({ name: x.name, cpu: false, ch: x.look, color: colorOf(x) })),
      ...bots.map((x) => ({
        name: x.name,
        cpu: true,
        ch: x.look,
        color: colorOf(x),
        level: x.level ?? botLevel,
      })),
    ];
    leaveRoom();
    handlers.onStart({ ...base, seats: withTeams(seats) }, false);
  };

  const stopCountdown = () => {
    clearInterval(countTimer);
    countTimer = 0;
    countdown = 0;
    if (room) {
      syncing = true;
      room.setStarting(false);
      syncing = false;
    }
  };

  /**
   * Start once every person is ready (bots always are). With only one person it starts right
   * away; with more, a short countdown gives anyone a moment to change their mind.
   */
  const checkReady = () => {
    const board = getBoard(boardId) ?? BUILT_IN[0];
    const remoteSeats = remotes();
    const everyone = [
      ...people.map((x) => ({ name: x.name, ready: x.ready })),
      ...remoteSeats.map((x) => ({ name: x.name, ready: !!x.ready && x.online })),
    ];
    const waiting = everyone.filter((x) => !x.ready);
    const blocked = !playable(board)
      ? 'Fix this board in the board editor to play.'
      : total() < 2
        ? 'Add a bot, a local player or a friend to play'
        : teamsOn() && new Set(teamsNow()).size < 2
          ? "Teams needs at least 2 teams: tap a player's character, then a slot in another team"
          : '';
    statusEl.classList.toggle('go', !waiting.length && !blocked);
    // Too few players is just the next step (add someone), not an error.
    statusEl.classList.toggle('bad', !playable(board));
    if (blocked || waiting.length) {
      if (countTimer) stopCountdown();
      statusEl.textContent =
        blocked ||
        (waiting.length === everyone.length
          ? everyone.length > 1
            ? 'Everyone taps Ready to start'
            : 'Tap Ready to start'
          : `Waiting for ${waiting.map((x) => x.name).join(', ')}`);
      return;
    }
    if (everyone.length === 1) {
      statusEl.textContent = 'Starting...';
      // Let the button show its tick before the screen changes.
      if (!countTimer) countTimer = window.setTimeout(startGame, 250);
      return;
    }
    if (countdown) return;
    countdown = START_COUNTDOWN;
    statusEl.textContent = `Everyone's ready! Starting in ${countdown}...`;
    if (room) {
      syncing = true;
      room.setStarting(true);
      syncing = false;
    }
    countTimer = window.setInterval(() => {
      countdown--;
      if (countdown <= 0) startGame();
      else statusEl.textContent = `Everyone's ready! Starting in ${countdown}...`;
    }, 1000);
  };
  connect();
  draw();
  return () => {
    clearInterval(countTimer);
    if (!closed) leaveRoom();
    document.removeEventListener('keydown', onKey);
    frame.close();
  };
}

export interface GuestSetupHandlers {
  onBack(): void;
}

/**
 * What a player who joined sees until the host starts: the host's setup with every setting
 * shown but locked. They can change only their character (their name was set before joining)
 * and say they are ready. Call `update` when the lobby changes.
 */
export function guestSetup(root: HTMLElement, room: GuestSetupRoom, handlers: GuestSetupHandlers) {
  const frame = setupFrame();
  root.append(frame.el);
  /** Teams mode: the seat bar's groups and slots, kept between redraws (see `teamBar`). */
  const teamMem = teamMemory();
  /**
   * The edit pop-up for this player (tapping their own plate): name, color (normal games) and
   * character, each sent to the host (which refuses taken ones).
   */
  const editMe = (lobby: LobbyInfo, i: number) => {
    const me = lobby.seats[i];
    // Characters and colors other people have; bots give theirs up.
    const taken = new Map<CharId, string>();
    const colors = new Map<number, string>();
    lobby.seats.forEach((s, j) => {
      if (j === i || s.kind === 'open' || s.kind === 'cpu') return;
      if (s.look) taken.set(s.look, s.name);
      colors.set(s.color ?? j, s.name);
    });
    editSeat({
      title: 'Your player',
      look: me.look ?? '',
      taken,
      onLook: (id) => room.setLook(id),
      color: (lobby.mode === 'teams' ? me.team : me.color) ?? i,
      // Older hosts don't send colors, so they can't take a color change; in teams games the
      // team sets it.
      colors:
        me.color == null || lobby.mode === 'teams'
          ? undefined
          : { taken: colors, pick: (c) => room.setColor(c) },
      name: {
        value: me.name,
        set: (v) => {
          if (v && v !== me.name) room.setName(v);
        },
      },
    });
  };

  const draw = () => {
    const lobby = room.lobby;
    clear(frame.wrap);
    const board = lobby ? (lobby.board ?? BUILT_IN.find((b) => b.name === lobby.boardName)) : undefined;
    const me = lobby?.seats[room.seat];
    const status = !lobby
      ? 'Connected. Waiting for the lobby...'
      : lobby.resuming
        ? 'Reconnected. Waiting for the host to resume...'
        : lobby.starting
          ? "Everyone's ready! Starting..."
          : me?.ready
            ? 'Waiting for everyone else...'
            : 'Tap Ready when you are set';
    setupHead(
      frame.top,
      () => {
        room.leave();
        handlers.onBack();
      },
      lobby?.resuming ? 'Continue Game' : lobby?.mode === 'teams' ? 'Joined Teams Game' : 'Joined Game',
      h(
        'span',
        { class: 'su-code', title: 'The code of the game you joined' },
        h('small', null, 'Code'),
        h('b', null, room.code),
      ),
      // The status line is in the seat bar, over the Ready button.
      null,
    );
    const statusEl = h('span', { class: 'su-status', role: 'status' }, status);
    frame.panels(
      h(
        'section',
        { class: 'setup-panel glass board-panel' },
        h(
          'div',
          { class: 'panel-head' },
          h('h3', null, 'Board'),
          h(
            'span',
            { class: 'hint' },
            lobby?.resuming
              ? 'Your saved game. The host will resume when ready.'
              : 'The host picks the board and the rules.',
          ),
        ),
        board
          ? boardStage(board, false)
          : lobby
            ? missingBoard(lobby.boardName)
            : h('p', { class: 'hint' }, 'Loading...'),
      ),
      lobby
        ? rulesPanel({
            mode: lobby.mode ?? 'normal',
            rules: lobby.rules,
            target: lobby.target,
            roundCap: lobby.roundCap,
            plots: lobby.plots ?? 'few',
            stocks: lobby.stocks ?? 'dynamic',
            randomTeams: lobby.randomTeams,
            weightedDie: lobby.weightedDie,
            teamMoney: lobby.teamMoney,
          })
        : h('section', { class: 'setup-panel glass rules-panel' }, h('h3', null, 'Game Settings')),
    );
    // The players: the seat bar along the bottom, as the host sees it but read-only (this player
    // edits only themselves, and moves themselves between teams).
    clear(frame.bar);
    if (lobby) frame.bar.append(guestBar(lobby, statusEl));
  };
  /** This player's view of the seat bar (see `seatBar`). */
  const guestBar = (lobby: LobbyInfo, status: Node) => {
    const teams = lobby.mode === 'teams' ? lobby.seats.map((q, k) => q.team ?? k) : null;
    const rows = lobbyRows(lobby.seats, (_, i) => i === room.seat).map(({ x, i, key }) => {
      const mine = i === room.seat;
      const bot = x.kind === 'cpu';
      return {
        key,
        seat: i,
        bar: {
          key,
          look: x.look ?? null,
          name: x.name,
          level: bot ? (x.level ?? 'normal') : undefined,
          color: PLAYER_COLORS[(teams ? teams[i] : x.color) ?? i],
          tag: mine ? 'You' : x.kind === 'host' ? 'Host' : bot ? '' : 'Joined',
          ready: !bot && !!x.ready,
          away: !x.online,
          edit: mine && !lobby.resuming ? () => editMe(lobby, i) : null,
        } as BarSeat,
      };
    });
    // Teams: this player moves by tapping a free slot on another team, or a player on a team
    // with room; a full team says so (only the host can swap players between full teams).
    const me = rows.find((r) => r.seat === room.seat);
    const myTeam = teams && me ? teams[me.seat] : undefined;
    const moveTo = (team: number, slot: number) => {
      teamMem.want.set(me!.key, slot);
      room.setTeam(team);
    };
    if (teams && me && !lobby.resuming)
      for (const r of rows) {
        const c = teams[r.seat];
        if (c === myTeam) continue;
        r.bar.pick = () => {
          if (rows.filter((q) => teams[q.seat] === c).length >= 2)
            barChip('That team is full. Only the host can move you to a full team.');
          else moveTo(c, 1 - slotOf(teamMem, c, r.key));
        };
      }
    const empty = (team?: number, slot?: number): BarEmpty =>
      teams && me && !lobby.resuming && team != null && team !== myTeam
        ? { empty: true, move: () => moveTo(team, slot ?? 0) }
        : { empty: true };
    let groups: BarGroup[];
    if (teams) {
      groups = teamBar(rows, teams, teamMem, empty);
      // A continued game can't gain a team: only its own teams show.
      if (lobby.resuming) groups = groups.filter((g) => g.filled);
    } else {
      const free = Math.max(0, maxSeats(lobby.mode) - rows.length);
      groups = [{ slots: [...rows.map((r) => r.bar), ...Array.from({ length: free }, () => empty())] }];
    }
    const mine = lobby.seats[room.seat];
    const ready = lobby.resuming
      ? null
      : h(
          'button',
          {
            class: `btn sb-go ${mine?.ready ? 'on' : 'main'}`,
            'aria-pressed': String(!!mine?.ready),
            title: mine?.ready ? 'Tap if you are not ready after all' : 'Tap when you are ready to play',
            onclick: () => room.setReady(!mine?.ready),
          },
          mine?.ready ? '✓ Ready' : 'Ready',
        );
    return seatBar(groups, ready, status);
  };
  draw();
  return {
    update: draw,
    close: () => frame.close(),
  };
}
