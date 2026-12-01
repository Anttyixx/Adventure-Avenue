/**
 * The seat bar: game setup's players, in a fixed-size bar along the bottom of the screen (like the
 * game's action bar). Each seat is a slot: a player stands in it with their name plate above
 * them, as on the board; tapping the name edits them (it underlines on hover). A bot's plate says
 * "Bot" and its difficulty sits under it; bots get a name when the game starts. In teams games
 * tapping a character moves players between teams. Free seats are dashed slots with a plus. The Ready button sits at the right end, with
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
   * Tapping the name opens the edit pop-up, or a menu over the slot (`anchor`) (null: not this
   * viewer's to edit). The name underlines on hover.
   */
  edit?: ((anchor: HTMLElement) => void) | null;
  /**
   * Tapping the character (teams games): the host picks this player to move; a joined player
   * moves to this player's team. Without it, the character opens the edit pop-up too.
   */
  pick?: (() => void) | null;
  /**
   * Moving a player (the host, teams games): this is the picked player (gold; tap to put them
   * down) or a target (tap to move or swap them here; `swapTag` says which).
   */
  swap?: 'moving' | 'target';
  swapTag?: string;
  onTarget?: () => void;
}

/** A free seat: tapping the plus adds someone (null: this viewer can't add). */
export interface BarEmpty {
  empty: true;
  add?: ((anchor: HTMLElement) => void) | null;
  /** The picked player can go here (the host moving a player). */
  target?: boolean;
  onTarget?: () => void;
  /** A joined player's free slot on another team: tapping it moves them there. */
  move?: (() => void) | null;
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

/** The name plate: the player's name (bots: "Bot" until they get a name at the start). */
function plate(s: BarSeat, act: ((anchor: HTMLElement) => void) | null | undefined, label: string) {
  const name = h('span', { class: 'sb-name' }, s.level ? 'Bot' : s.name);
  const style = `--pc:${s.color}`;
  return act
    ? h(
        'button',
        {
          class: 'sb-plate can',
          style,
          title: label,
          'aria-label': label,
          onclick: (e: Event) => {
            e.stopPropagation();
            act(e.currentTarget as HTMLElement);
          },
        },
        name,
      )
    : h('span', { class: 'sb-plate', style }, name);
}

function seatSlot(s: BarSeat): HTMLElement {
  const fresh = !shown.has(s.key);
  shown.add(s.key);
  const who = s.level ? `${cpuLevelName(s.level)} bot` : s.name;
  const cls = `sb-slot seat ${fresh ? 'arrive' : ''} ${s.away ? 'away' : ''} ${s.swap ? `swap-${s.swap}` : ''}`;
  const figure = h(
    'span',
    { class: 'sb-figure' },
    s.look ? h('img', { src: bodyURL(s.look, 4), alt: '' }) : null,
    s.ready ? h('span', { class: 'sb-ready', title: 'Ready', 'aria-label': 'Ready' }, '✓') : null,
  );
  // Under the character: what they are ("You", "Local", "Joined"), a bot's difficulty in its
  // level's color, or while moving a player what a tap does here.
  const tag = s.swap
    ? h('span', { class: 'sb-tag' }, s.swap === 'moving' ? 'Moving' : (s.swapTag ?? 'Swap'))
    : s.level
      ? h('span', { class: `sb-tag lv lv-${s.level}` }, cpuLevelName(s.level))
      : h('span', { class: 'sb-tag' }, s.away ? 'Away' : (s.tag ?? ''));
  // Moving a player: the whole slot is one target.
  if (s.swap && s.onTarget) {
    const label = s.swap === 'moving' ? `Put ${who} down` : `${s.swapTag ?? 'Swap'}: ${who}`;
    return h(
      'button',
      { class: `${cls} can`, 'data-key': s.key, title: label, 'aria-label': label, onclick: s.onTarget },
      plate(s, null, ''),
      h('span', { class: 'sb-body' }, figure, tag),
    );
  }
  const body = s.pick ?? s.edit;
  const bodyLabel = s.pick ? `Move ${who}` : `Edit ${who}`;
  return h(
    'div',
    { class: `${cls} ${s.edit || body ? 'can' : ''}`, 'data-key': s.key, title: s.edit ? '' : who },
    plate(s, s.edit, `Edit ${who}`),
    body
      ? h(
          'button',
          {
            class: 'sb-body',
            title: bodyLabel,
            'aria-label': bodyLabel,
            onclick: (e: Event) => body(e.currentTarget as HTMLElement),
          },
          figure,
          tag,
        )
      : h('span', { class: 'sb-body' }, figure, tag),
  );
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
  if (e.move)
    return h(
      'button',
      {
        class: 'sb-slot empty move can',
        title: 'Move to this team',
        'aria-label': 'Move to this team',
        onclick: e.move,
      },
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
 * A short message in a chip that pops in above the seat bar (e.g. "That team is full") and goes
 * away by itself.
 */
export function barChip(text: string) {
  document.querySelector('.sb-chip')?.remove();
  const bar = document.querySelector('.seat-bar');
  if (!bar) return;
  const chip = h('div', { class: 'sb-chip', role: 'alert' }, text);
  document.body.append(chip);
  const r = bar.getBoundingClientRect();
  chip.style.left = `${r.left + r.width / 2}px`;
  chip.style.bottom = `${innerHeight - r.top + 10}px`;
  setTimeout(() => chip.classList.add('out'), 2800);
  setTimeout(() => chip.remove(), 3100);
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
