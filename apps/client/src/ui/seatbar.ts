/**
 * The seat bar: game setup's players, in a fixed-size bar along the bottom of the screen (like the
 * game's action bar). Each seat is a slot: a player stands in it with their name plate above
 * them, as on the board, with a pencil when this viewer can edit them (a bot's plate says "Bot"
 * and its difficulty sits under it; bots get a name when the game starts). Free seats are dashed slots with a plus. The Ready button sits at the right end, with
 * a short status line over it. In teams mode the slots come in groups of two, one per team, framed
 * in the team's color.
 */
import { cpuLevelName, type CharId, type CpuLevel } from '@aa/engine';
import { bodyURL } from '../sprites';
import { h } from './dom';

/** A player in a slot. */
export interface BarSeat {
  /** Lasting key (the slot pops in only when a new key appears). */
  key: string;
  look: CharId | null;
  /** The name on the plate (players). */
  name: string;
  /** Bots: the difficulty, shown under the character (the plate says "Bot"). */
  level?: CpuLevel;
  /** The plate's color (the player's color, or their team's). */
  color: string;
  /** Under the character: "You", "Local", "Joined"... (bots show their difficulty instead). */
  tag?: string;
  ready?: boolean;
  away?: boolean;
  /**
   * Tapping the plate or the character opens the edit pop-up, or a menu over the slot (`anchor`)
   * (null: not this viewer's to edit).
   */
  edit?: ((anchor: HTMLElement) => void) | null;
  /** Swap mode: this player is the one moving (gold), a target (tap to swap) or neither (dims). */
  swap?: 'moving' | 'target' | 'off';
  onTarget?: () => void;
}

/** A free seat: tapping the plus adds someone (null: this viewer can't add). */
export interface BarEmpty {
  empty: true;
  add?: ((anchor: HTMLElement) => void) | null;
  /** Swap mode: the moving player can go here. */
  target?: boolean;
  onTarget?: () => void;
}

export type BarSlot = BarSeat | BarEmpty;

/** Slots shown together: everyone (normal games), or one team (teams games, framed in `color`). */
export interface BarGroup {
  color?: string;
  /** Teams: someone is on this team (its background fills in; empty teams are just outlined). */
  filled?: boolean;
  slots: BarSlot[];
}

/** Keys of seats already shown, so only players who just arrived pop in. */
const shown = new Set<string>();
/** Team colors whose group was filled at the last draw, so a team's fill animates only once. */
let filledBefore = new Set<string>();

/** The pencil after an editable player's name (tap to edit). */
const PENCIL =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l.8-3.2L10.6 3a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2L6.2 12.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

/** The name plate: the player's name (bots: "Bot" until they get a name at the start). */
function plate(s: BarSeat, editable: boolean): HTMLElement {
  const pen = editable ? h('span', { class: 'sb-pen' }) : null;
  if (pen) pen.innerHTML = PENCIL;
  return h(
    'span',
    { class: 'sb-plate', style: `--pc:${s.color}` },
    h('span', { class: 'sb-name' }, s.level ? 'Bot' : s.name),
    pen,
  );
}

function seatSlot(s: BarSeat): HTMLElement {
  const fresh = !shown.has(s.key);
  shown.add(s.key);
  const act = s.swap === 'target' ? s.onTarget : s.edit;
  const label =
    s.swap === 'target'
      ? `Swap teams with ${s.level ? 'this bot' : s.name}`
      : s.edit
        ? `Edit ${s.level ? `${cpuLevelName(s.level)} bot` : s.name}`
        : s.level
          ? `${cpuLevelName(s.level)} bot`
          : s.name;
  const body = [
    plate(s, !!s.edit && s.swap !== 'target' && s.swap !== 'off'),
    h(
      'span',
      { class: 'sb-figure' },
      s.look ? h('img', { src: bodyURL(s.look, 4), alt: '' }) : null,
      s.ready ? h('span', { class: 'sb-ready', title: 'Ready', 'aria-label': 'Ready' }, '✓') : null,
    ),
    // Under the character: what they are ("You", "Local", "Joined"), or a bot's difficulty in its
    // level's color.
    s.level && !s.swap
      ? h('span', { class: `sb-tag lv lv-${s.level}` }, cpuLevelName(s.level))
      : h('span', { class: 'sb-tag' }, s.swap === 'target' ? 'Swap' : s.away ? 'Away' : (s.tag ?? '')),
  ];
  const cls = `sb-slot seat ${fresh ? 'arrive' : ''} ${s.away ? 'away' : ''} ${s.swap ? `swap-${s.swap}` : ''}`;
  return act
    ? h(
        'button',
        {
          class: `${cls} can`,
          'data-key': s.key,
          title: label,
          'aria-label': label,
          onclick: (e: Event) => act(e.currentTarget as HTMLElement),
        },
        ...body,
      )
    : h('div', { class: cls, 'data-key': s.key, title: label }, ...body);
}

function emptySlot(e: BarEmpty): HTMLElement {
  if (e.target)
    return h(
      'button',
      {
        class: 'sb-slot empty swap-target can',
        title: 'Move here',
        'aria-label': 'Move here',
        onclick: e.onTarget,
      },
      h('span', { class: 'sb-plus' }, '+'),
      h('span', { class: 'sb-tag' }, 'Move here'),
    );
  if (!e.add) return h('div', { class: 'sb-slot empty open', title: 'Open seat' });
  const add = e.add;
  const b: HTMLElement = h(
    'button',
    {
      class: 'sb-slot empty can',
      title: 'Add a player or a bot',
      'aria-label': 'Add a player or a bot',
      onclick: () => add(b),
    },
    h('span', { class: 'sb-plus' }, '+'),
  );
  return b;
}

/**
 * The bar: the slot groups, then the Ready button (null: none, e.g. a reopened game) with the
 * status line over it. `hint` replaces both (swap mode: what to tap, with Cancel).
 */
export function seatBar(
  groups: BarGroup[],
  ready: HTMLElement | null,
  status: Node,
  hint?: Node | null,
): HTMLElement {
  const filled = new Set(groups.filter((g) => g.filled && g.color).map((g) => g.color!));
  const bar = build(groups, ready, status, hint);
  filledBefore = filled;
  return bar;
}

function build(groups: BarGroup[], ready: HTMLElement | null, status: Node, hint?: Node | null) {
  return h(
    'div',
    { class: `seat-bar glass ${groups.length > 1 ? 'teams' : ''}`, role: 'group', 'aria-label': 'Players' },
    h(
      'div',
      { class: 'sb-slots' },
      ...groups.map((g) =>
        h(
          'div',
          {
            class: `sb-group ${g.color ? 'team' : ''} ${g.filled ? 'filled' : ''} ${
              g.filled && g.color && !filledBefore.has(g.color) ? 'fill-in' : ''
            }`,
            ...(g.color ? { style: `--tc:${g.color}` } : {}),
          },
          ...g.slots.map((s) => ('empty' in s ? emptySlot(s) : seatSlot(s))),
        ),
      ),
    ),
    // While swapping, the note and its Cancel take the status line's and Ready's place.
    h('div', { class: 'sb-side' }, ...(hint ? [hint] : [h('div', { class: 'sb-status' }, status), ready])),
  );
}

/**
 * A small menu over an element (the plus of a free slot): a button per item. It closes when an
 * item is picked or on any tap elsewhere.
 */
export function popMenu(anchor: HTMLElement, items: { label: string; act: () => void }[]) {
  document.querySelector('.sb-menu')?.remove();
  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', away, true);
    document.removeEventListener('keydown', onKey);
  };
  const away = (e: Event) => {
    if (!menu.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
  const menu = h(
    'div',
    { class: 'sb-menu glass', role: 'menu' },
    ...items.map((it) =>
      h(
        'button',
        {
          class: 'btn small',
          role: 'menuitem',
          onclick: () => {
            close();
            it.act();
          },
        },
        it.label,
      ),
    ),
  );
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(innerWidth - m.width - 8, r.left + r.width / 2 - m.width / 2))}px`;
  menu.style.top = `${Math.max(8, r.top - m.height - 8)}px`;
  // After this tap, so the tap that opened it doesn't close it.
  setTimeout(() => document.addEventListener('pointerdown', away, true));
  document.addEventListener('keydown', onKey);
  (menu.querySelector('button') as HTMLElement | null)?.focus();
}
