/**
 * Game log grouped by turn: one card per turn (newest last, like a chat) with that turn's
 * actions in the order they happened. Lines that affect other players show those players as chips.
 */
import { CARDS, PLAYER_COLORS, type GameState, type LogKind, type LogLine } from '@aa/engine';
import { bodyURL, portraitURL } from '../sprites';
import { h } from './dom';
import { teamColorName } from '../names';

/**
 * Log kinds plus `wait` (three dots for a player making up their mind) and `crown` (only for the
 * status line when someone wins).
 */
export type IconKind = LogKind | 'wait' | 'crown';

const ICON_PATHS: Record<IconKind, string> = {
  wait: '<circle cx="6.5" cy="12" r="1.9" fill="#fff" stroke="none"/><circle cx="12" cy="12" r="1.9" fill="#fff" stroke="none"/><circle cx="17.5" cy="12" r="1.9" fill="#fff" stroke="none"/>',
  move: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.4" fill="#fff"/><circle cx="15" cy="15" r="1.4" fill="#fff"/><circle cx="12" cy="12" r="1.4" fill="#fff"/>',
  money: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.2a3.2 3.2 0 1 0 0 5.6V12h-2.2"/>',
  property: '<path d="M4 11.5 12 4.5l8 7"/><path d="M6.5 10v9.5h11V10"/><path d="M10.5 19.5v-5h3v5"/>',
  card: '<rect x="5.5" y="3.5" width="13" height="17" rx="2.5"/><path d="M10 9.5a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.7"/><circle cx="12" cy="16" r=".6" fill="#fff"/>',
  suit: '<path d="M12 4.2l2.5 5.2 5.7.8-4.1 4 1 5.6L12 17.1l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>',
  stock: '<path d="M4 16.5l5.5-5.5 3.5 3.5L20 7.5"/><path d="M15 7.5h5v5"/>',
  arcade:
    '<rect x="4" y="13" width="16" height="6" rx="2"/><path d="M12 13V7"/><circle cx="12" cy="6" r="2.2"/>',
  effect: '<path d="M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9z"/>',
  alert: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5"/><circle cx="12" cy="17" r=".6" fill="#fff"/>',
  crown: '<path d="M4.5 18 3.5 8l4.5 4L12 6l4 6 4.5-4-1 10z"/><path d="M5 20.5h14"/>',
};

const ICON_BG: Record<IconKind, string> = {
  wait: '#6b7590',
  move: '#4c6ef5',
  money: '#e0a100',
  property: '#2f9e44',
  card: '#7b4bd6',
  suit: '#e5484d',
  stock: '#0c8599',
  arcade: '#d6409f',
  effect: '#5b6478',
  alert: '#e8590c',
  crown: '#d4a017',
};

/** `painted`: the glossy white sprites in `status-icons-v24/`; `previous`: the line icons above. */
export const ICON_SET: string = 'painted';
// 72px copies of the 256px source art: sharp on every screen at the 15-20px they show at.
const ICON_ART = import.meta.glob<string>('../assets/status-icons-v24/small/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const iconArt = (k: IconKind) => ICON_ART[`../assets/status-icons-v24/small/${k}.png`];

export function kindIcon(kind: IconKind | undefined) {
  const k = kind ?? 'effect';
  const el = h('span', { class: `log-icon k-${k}`, style: `background:${ICON_BG[k]}`, title: k });
  const art = ICON_SET === 'painted' ? iconArt(k) : undefined;
  if (art) el.append(h('img', { src: art, alt: '', draggable: 'false' }));
  else
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[k]}</svg>`;
  return el;
}

/** Split text so each player's name is drawn in their color. */
export function namesInColor(G: GameState | undefined, text: string): (string | HTMLElement)[] {
  const players = (G?.players ?? []).filter((p) => p.name);
  if (!players.length) return [text];
  // Longest names first, so a name inside another name never wins.
  const names = [...players].sort((a, b) => b.name.length - a.name.length);
  const pattern = new RegExp(
    `(${names.map((p) => p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`,
  );
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => {
      const p = players.find((q) => q.name === part);
      return p ? h('b', { class: 'pname', style: `color:${PLAYER_COLORS[p.color]}` }, part) : part;
    });
}

/**
 * The key of the log card turn `turn` of round `round` goes in ("round:turn"). In Teams,
 * teammates take their turns back to back and share one card: the second teammate's turn goes in
 * the first one's card (with a line where the turn passes between them).
 */
export function turnKey(G: GameState, round: number, turn: number): string {
  if (G.mode === 'teams' && turn > 0) {
    const a = G.players[G.order[turn - 1]];
    const b = G.players[G.order[turn]];
    if (a && b && a.team != null && a.team === b.team) return `${round}:${turn - 1}`;
  }
  return `${round}:${turn}`;
}

/** The card of the turn being played (see `turnKey`). */
export function liveTurnKey(G: GameState): string {
  return turnKey(G, G.round, G.turn);
}

interface TurnGroup {
  key: string;
  round?: number;
  pid: number;
  lines: LogLine[];
}

/** Group lines (newest first) into turns; lines keep chronological order inside a turn. */
export function groupLog(G: GameState): TurnGroup[] {
  const groups: TurnGroup[] = [];
  for (const line of G.log) {
    const key = line.round != null && line.turn != null ? turnKey(G, line.round, line.turn) : 'earlier';
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      // A team's card is headed by the teammate who started it.
      const first = key === 'earlier' ? undefined : Number(key.split(':')[1]);
      const pid = first != null ? (G.order[first] ?? -1) : -1;
      g = { key, round: line.round, pid, lines: [] };
      groups.push(g);
    }
    g.lines.unshift(line);
  }
  return groups;
}

/** Every turn's key in the log's order (oldest first, the turn in progress last). */
export function turnKeys(G: GameState, currentKey: string): string[] {
  const keys = groupLog(G).map((g) => g.key);
  if (!G.over && keys[0] !== currentKey) keys.unshift(currentKey);
  return keys.reverse();
}

/** Arrows out to the corners (full size), or in from them (back to the stack). */
function fullIcon(shrink: boolean): HTMLElement {
  const d = shrink ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
  const el = h('span', { class: 'turn-full-ico', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return el;
}

export interface LogNode {
  line: LogLine;
  children: LogNode[];
}

/** Nest only under earlier entries, so legacy or truncated history stays readable and acyclic. */
export function nestLog(lines: LogLine[]): LogNode[] {
  const roots: LogNode[] = [];
  const known = new Map<string, LogNode>();
  for (const line of lines) {
    const node: LogNode = { line, children: [] };
    const parent = line.parent ? known.get(line.parent) : undefined;
    (parent ? parent.children : roots).push(node);
    if (line.id) known.set(line.id, node);
  }
  return roots;
}

/**
 * The log, oldest turn first and the turn being played last (the HUD scrolls so that turn sits
 * at the top of the panel, with new entries growing it downward); every earlier turn is folded
 * to its header (tap one to open it: `open` lists the
 * turns opened by hand, `onToggle` is told when a header is tapped). `waiting` adds a line to the
 * current turn saying who the game is waiting on; the newest `fresh` lines fade in.
 */
export function logView(
  G: GameState,
  currentKey: string,
  opts: {
    /**
     * `ending`: the turn is over, so the line is on its way out. `sub`: what it waits on will be a
     * follow-up of the turn's landing, so it sits on that landing's branch.
     */
    waiting?: { text: string; kind?: IconKind; ending?: boolean; sub?: boolean };
    fresh?: number;
    onTile?: (id: number) => void;
    /** A venture card line was selected: show that card. */
    onCard?: (id: string) => void;
    /** Earlier turns opened by hand (by key); every other earlier turn is folded. */
    open?: Set<string>;
    /** An earlier turn's header was tapped. */
    onToggle?: (key: string) => void;
    /**
     * The stacked log's full-size button (on a turn whose entries are cut off, or the turn shown
     * full size): tapped on turn `key`.
     */
    onFull?: (key: string) => void;
    /** The turn shown full size, if any. */
    fullKey?: string | null;
  } = {},
): HTMLElement {
  const groups = groupLog(G);
  // The turn in progress always gets a card, even before anything has happened in it.
  if (!G.over && groups[0]?.key !== currentKey) {
    groups.unshift({
      key: currentKey,
      round: G.round,
      pid: G.order[Number(currentKey.split(':')[1] ?? G.turn)] ?? G.order[G.turn],
      lines: [],
    });
  }
  groups.reverse();
  const list = h('div', { class: 'log-list' });
  if (!groups.length) list.append(h('p', { class: 'hint' }, 'Nothing has happened yet.'));
  let lastRound: number | undefined;
  for (const g of groups) {
    // A heading before the first turn of every round.
    if (g.round != null && g.round !== lastRound)
      list.append(
        h('div', { class: 'log-round', 'data-key': `round:${g.round}` }, h('span', null, `Round ${g.round}`)),
      );
    if (g.round != null) lastRound = g.round;
    const p = g.pid >= 0 ? G.players[g.pid] : null;
    const color = p ? PLAYER_COLORS[p.color] : '#8a94a8';
    const live = g.key === currentKey && !G.over;
    // Earlier turns fold to their header; after the game ends the last turn stays open.
    const folded = !live && !(G.over && g === groups[groups.length - 1]) && !opts.open?.has(g.key);
    const waiting = live ? opts.waiting : undefined;
    const fresh = live ? (opts.fresh ?? 0) : 0;
    // The player's whole character (no frame) on the left, their name in their color, the round
    // on the right. The live turn is marked by its box glowing and floating, not a tag.
    // A team's card: both teammates' characters and the team's name.
    const first = Number(g.key.split(':')[1]);
    const mate = p && g.round != null ? G.players[G.order[first + 1]] : undefined;
    const team = !!mate && turnKey(G, g.round!, first + 1) === g.key ? mate : undefined;
    const head = h(
      'div',
      { class: `turn-head ${team ? 'team' : ''}` },
      p ? h('img', { class: 'turn-char', src: bodyURL(p.ch), alt: '' }) : null,
      team ? h('img', { class: 'turn-char mate', src: bodyURL(team.ch), alt: '' }) : null,
      h(
        'b',
        { style: `color:color-mix(in srgb, ${color} 55%, #fff)` },
        p ? (team ? teamColorName(p.color) : p.name) : 'Earlier',
      ),
      // Full size: shown (by CSS) when the turn's entries are cut off, and on the full-size turn,
      // where it goes back to the stack.
      opts.onFull
        ? h(
            'button',
            {
              type: 'button',
              class: 'turn-full',
              title: opts.fullKey === g.key ? 'Back to the stack' : 'Show the whole turn',
              'aria-label': opts.fullKey === g.key ? 'Back to the stack' : 'Show the whole turn',
              onclick: (e: MouseEvent) => {
                e.stopPropagation();
                opts.onFull?.(g.key);
              },
            },
            fullIcon(opts.fullKey === g.key),
          )
        : null,
      g.round != null
        ? h(
            'span',
            { class: 'turn-round' },
            // The turn's number in the whole game: every earlier round's turns, then this one's
            // place in its round (the key is "round:turn", counted from 0). A team's two turns
            // are one card, so they count once.
            `Turn ${(() => {
              const cards = G.order
                .map((_, t) => t)
                .filter((t) => turnKey(G, g.round!, t) === `${g.round}:${t}`);
              return (g.round - 1) * cards.length + cards.filter((t) => t < first).length + 1;
            })()}`,
          )
        : null,
    );
    const freshLines = new Set(fresh ? g.lines.slice(-fresh) : []);
    // A stable key per line (its saved id, or its place in the turn for older saves), so the HUD
    // can find the same line after a redraw and slide it smoothly into its new place.
    const lineKey = (l: LogLine) => l.id ?? `${g.key}#${g.lines.indexOf(l)}`;
    const renderLine = ({ line: l, children }: LogNode, extra?: HTMLElement | null): HTMLElement => {
      const others = new Set(l.involves ?? []);
      if (l.color != null && l.color >= 0 && l.color !== g.pid) others.add(l.color);
      others.delete(g.pid);
      const sq = l.sq;
      // A card line opens the card; other lines with a tile show the tile.
      const card = l.card && CARDS[l.card] && opts.onCard ? l.card : undefined;
      const clickable = !!card || (sq != null && !!G.nodes[sq] && !!opts.onTile);
      const entry = h(
        clickable ? 'button' : 'div',
        {
          class: `log-entry ${clickable ? 'log-link' : ''} ${card ? 'log-card' : ''}`,
          ...(card
            ? { type: 'button', title: 'Show this card', onclick: () => opts.onCard?.(card) }
            : clickable
              ? { type: 'button', title: 'Show this tile on the board', onclick: () => opts.onTile?.(sq!) }
              : {}),
        },
        kindIcon(l.action === 'land' ? 'property' : l.kind),
        h('span', { class: 'log-text' }, ...namesInColor(G, l.text)),
        others.size
          ? h(
              'span',
              { class: 'log-others' },
              ...[...others]
                .filter((id) => !!G.players[id])
                .map((id) => {
                  const q = G.players[id];
                  return h(
                    'span',
                    { class: 'who', style: `--pc:${PLAYER_COLORS[q.color]}`, title: q.name },
                    h('img', { src: portraitURL(q.ch), alt: '' }),
                    q.name,
                  );
                }),
            )
          : null,
      );
      return h(
        'li',
        { class: `log-line ${freshLines.has(l) ? 'log-new' : ''}`, 'data-line': lineKey(l) },
        entry,
        children.length || extra
          ? h('ul', { class: 'log-children' }, ...children.map((c) => renderLine(c)), extra ?? null)
          : null,
      );
    };
    // The waiting line: on the landing's branch when what it waits on will be a follow-up of
    // that landing (and the landing is the turn's latest main entry), else on the main line.
    const roots = nestLog(g.lines);
    const last = roots[roots.length - 1];
    // Teams: where the turn passes to the second teammate, a line says so (at the end while
    // their turn has only just started).
    const passAt = team ? roots.findIndex((n) => n.line.turn === first + 1) : -1;
    const passing = team && (passAt >= 0 || (live && G.round === g.round && G.turn === first + 1));
    const passLine = passing
      ? h(
          'li',
          { class: 'log-line log-pass', 'data-line': `${g.key}#pass` },
          h(
            'div',
            { class: 'log-entry' },
            kindIcon('move'),
            h('span', { class: 'log-text' }, ...namesInColor(G, `The turn passes to ${team!.name}.`)),
          ),
        )
      : null;
    const nest = !!waiting?.sub && last?.line.action === 'land';
    const waitLine = waiting
      ? h(
          'li',
          // Keyed by how many entries came before it (and its branch): a new text in the same
          // place keeps its key (it just changes); the waiting line after a new entry is new.
          {
            class: `log-line waiting ${waiting.ending ? 'ending' : ''}`,
            'data-line': `${g.key}#wait${g.lines.length}${nest ? 's' : ''}`,
          },
          // The same icon and text columns as every other entry.
          h(
            'div',
            { class: 'log-entry' },
            kindIcon(waiting.kind),
            h('span', { class: 'log-text' }, waiting.text),
          ),
        )
      : null;
    const body = h(
      'ul',
      { class: 'turn-lines' },
      // "Getting ready" only for a past turn with nothing in it: the turn being played starts with
      // just its header, and its first waiting line grows in (a line once made is never removed).
      g.lines.length || waiting || live
        ? null
        : h(
            'li',
            { class: 'log-line hint' },
            h('div', { class: 'log-entry' }, h('span'), 'Getting ready...'),
          ),
      ...roots.flatMap((node, i) => [
        i === passAt ? passLine : null,
        renderLine(node, nest && node === last ? waitLine : null),
      ]),
      passing && passAt < 0 ? passLine : null,
      nest ? null : waitLine,
    );
    // An earlier turn's header is a button that folds or opens it, with how much happened and
    // a chevron; the turn's entries sit in a body the HUD can grow and shrink smoothly.
    let top: HTMLElement = head;
    if (!live && opts.onToggle) {
      const count = g.lines.length;
      head.append(
        // The word drops on a narrow log, leaving the number (the title still says it).
        h(
          'span',
          { class: 'turn-count', title: `${count} ${count === 1 ? 'event' : 'events'}` },
          String(count),
          h('span', { class: 'turn-count-word' }, count === 1 ? ' event' : ' events'),
        ),
        h('span', { class: 'turn-chevron', 'aria-hidden': 'true' }),
      );
      top = h(
        'button',
        {
          type: 'button',
          class: 'turn-toggle',
          'aria-expanded': String(!folded),
          title: folded ? 'Show this turn' : 'Fold this turn',
          onclick: () => opts.onToggle?.(g.key),
        },
        head,
      );
    }
    list.append(
      h(
        'section',
        // `data-key` lets the HUD find the same turn after a redraw, to animate it.
        {
          class: `turn-card ${live ? 'live' : ''} ${folded ? 'folded' : ''}`,
          style: `--pc:${color}`,
          'data-key': g.key,
        },
        top,
        h('div', { class: 'turn-body' }, body),
      ),
    );
  }
  return list;
}
