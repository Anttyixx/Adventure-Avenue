/**
 * Teams mode: the dice tray in the action bar. At the start of a team's turn both teammates
 * roll; the dice pop away from over their heads and pop into the picker's action bar. The picker
 * taps the die they want (the board lights up where each teammate could go: the picker's squares
 * pulse with gold rings, the teammate's with white ones) and taps Go. Their teammate gets the other die: both dice pop out
 * of the bar and back in beside their holders' heads. The dice over the players' heads are drawn
 * by the board (`BoardView.teamDice`).
 */
import { PLAYER_COLORS, type DecisionRequest, type GameState } from '@aa/engine';
import type { BoardView } from '../board';
import type { Hud } from './hud';
import { h } from './dom';

/** Which of the nine spots of a 3 x 3 grid hold a pip, for faces 1 to 7. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
  7: [0, 2, 3, 4, 5, 6, 8],
};

/** A die face as an element: a white rounded square with pips (a 1 is red, as on the board). */
export function dieFace(value: number): HTMLElement {
  const spots = PIPS[value];
  if (!spots) return h('span', { class: 'die-face num', 'aria-hidden': 'true' }, String(value));
  return h(
    'span',
    { class: `die-face ${value === 1 ? 'one' : ''}`, 'aria-hidden': 'true' },
    ...Array.from({ length: 9 }, (_, i) => h('i', { class: spots.includes(i) ? 'pip' : '' })),
  );
}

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
 * The picker's choice. Starts on the die they rolled themselves; tapping a die selects it (and
 * tapping the selected one again, or Go, confirms). Hovering a die previews it too.
 */
export async function chooseTeamDie(
  hud: Hud,
  board: BoardView,
  G: GameState,
  req: TeamDiceReq,
): Promise<number> {
  const picker = G.players[req.pid];
  const mate = G.players[req.mate];
  let sel = Math.max(
    0,
    req.dice.findIndex((d) => d.pid === picker.id),
  );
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
    buttons.forEach((b, k) => {
      b.classList.toggle('on', k === i);
      b.setAttribute('aria-pressed', String(k === i));
      const who = b.querySelector('.td-who');
      if (who) who.textContent = k === i ? 'Yours' : `${mate.name}'s`;
    });
  };
  const tray = h(
    'div',
    { class: 'team-tray', role: 'group', 'aria-label': 'Pick your die' },
    ...req.dice.map((d, i) => {
      const roller = G.players[d.pid];
      const b = h(
        'button',
        {
          class: 'team-die',
          style: `--pc:${PLAYER_COLORS[roller.color]}; --i:${i}`,
          'aria-label': `${roller.name}'s roll: ${d.value}`,
          title: `${roller.name} rolled ${d.value}`,
          onclick: () => {
            if (sel === i) hud.resolvePrompt(i);
            else {
              sel = i;
              preview(i);
            }
          },
          onmouseenter: () => preview(i),
          onmouseleave: () => preview(sel),
        },
        dieFace(d.value),
        h('span', { class: 'td-roller' }, roller.name),
        h('span', { class: 'td-who' }, ''),
      ) as HTMLButtonElement;
      buttons.push(b);
      return b;
    }),
  );
  const text = h(
    'div',
    { class: 'team-pick' },
    h('div', { class: 'team-pick-q' }, `${picker.name}, pick your die. ${mate.name} gets the other.`),
    tray,
  );
  // The dice over the teammates' heads pop away; these copies pop into the bar (CSS).
  await board.popTeamDice();
  preview(sel);
  const ans = await hud.prompt<number | 'go'>(text, [{ label: 'Go', value: 'go', main: true }], picker.color);
  board.clearChoices();
  board.frameIds = null;
  // Both dice pop out of the bar; the board pops them in beside their holders (host.ts).
  for (const b of buttons) b.classList.add('leave');
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    await new Promise((r) => setTimeout(r, TRAY_POP_OUT));
  return ans === 'go' ? sel : ans;
}
