/**
 * Teams mode: the dice tray in the action bar. At the start of a team's turn both teammates
 * roll; the dice pop away from over their heads and pop into the picker's action bar (and their
 * teammate's, to watch, when the picker is a CPU or a friend elsewhere). The picker taps the die
 * they want (the board lights up where each teammate could go: the picker's squares pulse with
 * gold rings, the teammate's with white ones) and taps Go. Their teammate gets the other die:
 * both dice pop out of the bar and back in beside their holders' heads. The dice over the
 * players' heads are drawn by the board (`BoardView.teamDice`).
 */
import { PLAYER_COLORS, type DecisionRequest, type GameState } from '@aa/engine';
import type { BoardView } from '../board';
import type { Hud } from './hud';
import { h } from './dom';

/** Pip spots on the board's die (-1, 0 or 1 across and down), for faces 1 to 6. */
const DIE_SPOTS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

/**
 * A small copy of the board's die as a vector image (white, navy outline, navy pips, a red 1):
 * the pips stay perfectly round at any size or zoom, unlike CSS boxes of a few pixels.
 */
export function miniDie(value: number, cls = ''): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('class', `mini-die ${cls}`.trim());
  const box = document.createElementNS(NS, 'rect');
  for (const [k, v] of Object.entries({ x: 1, y: 1, width: 18, height: 18, rx: 4.5 }))
    box.setAttribute(k, String(v));
  box.setAttribute('fill', '#fff');
  box.setAttribute('stroke', '#101a33');
  box.setAttribute('stroke-width', '1.6');
  svg.append(box);
  const spots = DIE_SPOTS[value];
  if (spots)
    for (const [dx, dy] of spots) {
      const pip = document.createElementNS(NS, 'circle');
      pip.setAttribute('cx', String(10 + dx * 4.6));
      pip.setAttribute('cy', String(10 + dy * 4.6));
      pip.setAttribute('r', value === 1 ? '2.7' : '1.85');
      pip.setAttribute('fill', value === 1 ? '#e5484d' : '#101a33');
      svg.append(pip);
    }
  else {
    const t = document.createElementNS(NS, 'text');
    for (const [k, v] of Object.entries({ x: 10, y: 14.5, 'text-anchor': 'middle', 'font-size': 12 }))
      t.setAttribute(k, String(v));
    t.setAttribute('fill', '#101a33');
    t.textContent = String(value);
    svg.append(t);
  }
  // A wrapper element, so it takes a title and classes like any other card part.
  return h('span', { class: 'mini-die-wrap' }, svg as unknown as HTMLElement);
}

type TeamDiceReq = Extract<DecisionRequest, { kind: 'teamDice' }>;

/**
 * The pulsing outline and rings of the picker's squares while choosing the team's dice: gold,
 * like a selected die (their pins and tint keep the player's color; the teammate's squares keep
 * the classic white rings).
 */
export const TEAM_PICK_RING = '#ffd166';

/** How long the tray's dice take to pop out of the action bar (style.css `.team-die.leave`). */
const TRAY_POP_OUT = 260;

/**
 * The die the players roll on the board (`BoardView.paintDie`), drawn as a vector image at any
 * size: white with a navy outline and a soft shadow below, navy pips, a big red 1.
 */
export function rolledDie(value: number): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  // The board's 52px die, with room for its shadow (3 right, 5 down).
  svg.setAttribute('viewBox', '-28 -28 60 62');
  svg.setAttribute('class', 'rolled-die');
  const rect = (x: number, fill: string, stroke?: boolean) => {
    const r = document.createElementNS(NS, 'rect');
    const dy = x ? 5 : 0;
    for (const [k, v] of Object.entries({ x: -26 + x, y: -26 + dy, width: 52, height: 52, rx: 10 }))
      r.setAttribute(k, String(v));
    r.setAttribute('fill', fill);
    if (stroke) {
      r.setAttribute('stroke', '#101a33');
      r.setAttribute('stroke-width', '3');
    }
    svg.append(r);
  };
  rect(3, 'rgba(0,0,0,0.25)');
  rect(0, '#fff', true);
  const spots = value === 7 ? [...DIE_SPOTS[6], [0, 0] as [number, number]] : DIE_SPOTS[value];
  if (spots)
    for (const [dx, dy] of spots) {
      const pip = document.createElementNS(NS, 'circle');
      pip.setAttribute('cx', String(dx * 13));
      pip.setAttribute('cy', String(dy * 13));
      pip.setAttribute('r', value === 1 ? '8' : '5.5');
      pip.setAttribute('fill', value === 1 ? '#e5484d' : '#101a33');
      svg.append(pip);
    }
  else {
    const t = document.createElementNS(NS, 'text');
    for (const [k, v] of Object.entries({ x: 0, y: 10, 'text-anchor': 'middle', 'font-size': 28 }))
      t.setAttribute(k, String(v));
    t.setAttribute('fill', '#101a33');
    t.textContent = String(value);
    svg.append(t);
  }
  return svg as unknown as HTMLElement;
}

/**
 * The two dice in the action bar, each on its own (no box), floating gently; the selected one
 * glows with a slow pulse. Hovering a die lights the board where it would take each teammate.
 * `pick`: what tapping a die does (the picker's tray); without it the tray is only watched.
 */
function diceTray(board: BoardView, G: GameState, req: TeamDiceReq, sel: number, pick?: (i: number) => void) {
  const picker = G.players[req.pid];
  const mate = G.players[req.mate];
  const buttons: HTMLButtonElement[] = [];
  const preview = (i: number) => {
    const r = req.reach.find((x) => x.pick === i);
    if (!r) return;
    const mine = r.moves.find((m) => m.pid === picker.id);
    const theirs = r.moves.find((m) => m.pid === mate.id);
    board.setChoices(
      (mine?.dests ?? []).map((d) => d.node),
      PLAYER_COLORS[picker.color],
      () => {},
      new Map((mine?.dests ?? []).map((d) => [d.node, d.path])),
      { ring: TEAM_PICK_RING },
    );
    const other = (theirs?.dests ?? []).map((d) => d.node);
    board.secondGlow = { ids: other, color: PLAYER_COLORS[mate.color] };
    // Frame both teammates and everywhere either could go.
    board.fitIds = [...board.fitIds, ...other];
    board.frameIds = [picker.node, mate.node];
  };
  const mark = (i: number) => {
    sel = i;
    buttons.forEach((b, k) => {
      b.classList.toggle('on', k === i);
      b.setAttribute('aria-pressed', String(k === i));
    });
  };
  const tray = h(
    'div',
    {
      class: `team-tray ${pick ? '' : 'watch'}`,
      role: 'group',
      'aria-label': pick ? 'Pick your die' : 'The dice',
    },
    ...req.dice.map((d, i) => {
      const b = h(
        'button',
        {
          class: 'team-die',
          style: `--i:${i}`,
          'aria-label': `${G.players[d.pid].name}'s roll: ${d.value}`,
          onclick: () => pick?.(i),
          onmouseenter: () => preview(i),
          onmouseleave: () => preview(sel),
          onfocus: () => preview(i),
          onblur: () => preview(sel),
        },
        h('span', { class: 'team-die-float' }, rolledDie(d.value)),
      ) as HTMLButtonElement;
      buttons.push(b);
      return b;
    }),
  );
  mark(sel);
  return {
    tray,
    buttons,
    preview,
    /** Select die `i` (shown with the glow) and light the board for it. */
    select(i: number) {
      mark(i);
      preview(i);
    },
    get sel() {
      return sel;
    },
  };
}

/** The dice pop out of the bar (the board pops them in beside their holders: host.ts). */
async function popOut(buttons: HTMLElement[]) {
  for (const b of buttons) b.classList.add('leave');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    await new Promise((r) => setTimeout(r, TRAY_POP_OUT));
}

/**
 * The picker's choice. Starts on the die they rolled themselves; tapping a die selects it (and
 * tapping the selected one again, or Go, confirms). Hovering a die previews it too. `onSelect`
 * hears every change of selection (online, so their teammate sees it).
 */
export async function chooseTeamDie(
  hud: Hud,
  board: BoardView,
  G: GameState,
  req: TeamDiceReq,
  onSelect?: (i: number) => void,
): Promise<number> {
  const picker = G.players[req.pid];
  const mate = G.players[req.mate];
  const first = Math.max(
    0,
    req.dice.findIndex((d) => d.pid === picker.id),
  );
  const t = diceTray(board, G, req, first, (i) => {
    if (t.sel === i) hud.resolvePrompt(i);
    else {
      t.select(i);
      onSelect?.(i);
    }
  });
  const text = h(
    'div',
    { class: 'team-pick' },
    h('div', { class: 'team-pick-q' }, `${picker.name}, pick your die. ${mate.name} gets the other.`),
    t.tray,
  );
  // The dice over the teammates' heads pop away; these copies pop into the bar (CSS).
  await board.popTeamDice();
  t.select(first);
  onSelect?.(first);
  const ans = await hud.prompt<number | 'go'>(text, [{ label: 'Go', value: 'go', main: true }], picker.color);
  board.clearChoices();
  board.frameIds = null;
  await popOut(t.buttons);
  return ans === 'go' ? t.sel : ans;
}

/**
 * The teammate's view while the other teammate (a CPU, or a friend online) picks the team's die:
 * the same dice in their action bar, the picker's current choice glowing. They can hover either
 * die to see where it takes each of them, but only the picker chooses. `done` closes it once the
 * pick is made.
 */
export function watchTeamDice(hud: Hud, board: BoardView, G: GameState, req: TeamDiceReq) {
  const picker = G.players[req.pid];
  const mate = G.players[req.mate];
  const first = Math.max(
    0,
    req.dice.findIndex((d) => d.pid === picker.id),
  );
  const t = diceTray(board, G, req, first);
  const text = h(
    'div',
    { class: 'team-pick' },
    h(
      'div',
      { class: 'team-pick-q' },
      `${picker.name} is picking a die. ${mate.name}, point at one to see your moves.`,
    ),
    t.tray,
  );
  let open = true;
  void board.popTeamDice().then(() => {
    if (!open) return;
    t.select(t.sel);
    void hud.prompt<null>(text, [], mate.color);
  });
  return {
    /** The picker selected die `i`. */
    setSel(i: number) {
      if (open && (i === 0 || i === 1)) t.select(i);
    },
    async done() {
      if (!open) return;
      open = false;
      if (text.isConnected) {
        hud.resolvePrompt(null);
        await popOut(t.buttons);
      }
      board.clearChoices();
      board.frameIds = null;
    },
  };
}
