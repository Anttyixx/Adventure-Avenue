/**
 * Teams mode: the dice tray in the action bar. At the start of a team's turn both teammates
 * roll; the dice pop away from over their heads and pop into the picker's action bar (and their
 * teammate's, to watch, when the picker is a CPU or a friend elsewhere). The picker taps the die
 * they want (the board lights up where each teammate could go: the squares of whoever is looking
 * pulse with gold rings under big bobbing "You" face pins, the other teammate's get a soft white
 * outline and small still face pins; each die is labelled with who takes it) and taps Go. Their teammate gets the other die:
 * both dice pop out of the bar and back in beside their holders' heads. The dice over the
 * players' heads are drawn by the board (`BoardView.teamDice`).
 */
import { PLAYER_COLORS, type DecisionRequest, type GameState } from '@aa/engine';
import { DIE_PIPS, dieFaceURL } from '../dice-art';
import type { BoardView } from '../board';
import type { Hud } from './hud';
import { h } from './dom';

/** A small copy of the board die for the player card and glance panel. */
export function miniDie(value: number, cls = ''): HTMLElement {
  return h('span', { class: 'mini-die-wrap' }, dieGraphic(value, `mini-die ${cls}`.trim(), false));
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

/** The board's painted die with a little shadow, sized for the Teams tray. */
export function rolledDie(value: number): HTMLElement {
  return dieGraphic(value, 'rolled-die', true);
}

function dieGraphic(value: number, cls: string, shadow: boolean): HTMLElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', shadow ? '-28 -28 60 62' : '-26 -26 52 52');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  if (shadow) {
    const rect = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x: -23, y: -21, width: 52, height: 52, rx: 10 }))
      rect.setAttribute(k, String(v));
    rect.setAttribute('fill', 'rgba(0,0,0,0.25)');
    svg.append(rect);
  }

  const fallback = document.createElementNS(NS, 'rect');
  for (const [k, v] of Object.entries({ x: -26, y: -26, width: 52, height: 52, rx: 10 }))
    fallback.setAttribute(k, String(v));
  fallback.setAttribute('fill', '#fff');
  fallback.setAttribute('stroke', '#101a33');
  fallback.setAttribute('stroke-width', '2');
  fallback.setAttribute('visibility', 'hidden');
  const image = document.createElementNS(NS, 'image');
  for (const [k, v] of Object.entries({ x: -26, y: -26, width: 52, height: 52, href: dieFaceURL }))
    image.setAttribute(k, String(v));
  image.addEventListener('error', () => fallback.removeAttribute('visibility'), { once: true });
  svg.append(fallback, image);

  const spots = DIE_PIPS[value];
  if (spots) {
    for (const [dx, dy] of spots) {
      const pip = document.createElementNS(NS, 'circle');
      pip.setAttribute('cx', String(dx * 13));
      pip.setAttribute('cy', String(dy * 13));
      pip.setAttribute('r', value === 1 ? '8' : '5.5');
      pip.setAttribute('fill', value === 1 ? '#e5484d' : '#101a33');
      svg.append(pip);
    }
  } else {
    const t = document.createElementNS(NS, 'text');
    for (const [k, v] of Object.entries({ x: 0, y: 9, 'text-anchor': 'middle', 'font-size': 26 }))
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
function diceTray(
  board: BoardView,
  G: GameState,
  req: TeamDiceReq,
  sel: number,
  viewer: number,
  pick?: (i: number) => void,
) {
  const picker = G.players[req.pid];
  const mate = G.players[req.mate];
  // The teammate looking ("You") gets the glowing squares and big pins; the other small ones.
  const me = viewer === mate.id ? mate : picker;
  const other = me === picker ? mate : picker;
  const buttons: HTMLButtonElement[] = [];
  const whos: HTMLElement[] = [];
  const preview = (i: number) => {
    const r = req.reach.find((x) => x.pick === i);
    if (!r) return;
    const mine = r.moves.find((m) => m.pid === me.id);
    const theirs = r.moves.find((m) => m.pid === other.id);
    board.setChoices(
      (mine?.dests ?? []).map((d) => d.node),
      PLAYER_COLORS[me.color],
      () => {},
      new Map((mine?.dests ?? []).map((d) => [d.node, d.path])),
      { ring: TEAM_PICK_RING },
    );
    const ids = (theirs?.dests ?? []).map((d) => d.node);
    board.secondGlow = { ids, color: PLAYER_COLORS[other.color] };
    board.teamPins = { mine: me.ch, theirs: other.ch, you: true, ring: TEAM_PICK_RING };
    // Frame both teammates and everywhere either could go.
    board.fitIds = [...board.fitIds, ...ids];
    board.frameIds = [picker.node, mate.node];
  };
  /** Who takes each die with the current pick: the picker the selected one, the teammate the other. */
  const label = (p: typeof picker) => (p === me ? 'You' : p.name);
  const mark = (i: number) => {
    sel = i;
    buttons.forEach((b, k) => {
      b.classList.toggle('on', k === i);
      b.setAttribute('aria-pressed', String(k === i));
      const taker = k === i ? picker : mate;
      whos[k].textContent = label(taker);
      whos[k].classList.toggle('you', taker === me);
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
        (whos[i] = h('span', { class: 'team-die-who', 'aria-hidden': 'true' })),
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
  const first = Math.max(
    0,
    req.dice.findIndex((d) => d.pid === picker.id),
  );
  const t = diceTray(board, G, req, first, picker.id, (i) => {
    if (t.sel === i) hud.resolvePrompt(i);
    else {
      t.select(i);
      onSelect?.(i);
    }
  });
  const text = h('div', { class: 'team-pick' }, t.tray);
  // The dice over the teammates' heads pop away; these copies pop into the bar (CSS).
  await board.popTeamDice();
  t.select(first);
  onSelect?.(first);
  // The question in the tab; the bar holds just the dice and Go.
  const ans = await hud.prompt<number | 'go'>(
    text,
    [{ label: 'Go', value: 'go', main: true }],
    picker.color,
    'move',
    'Pick the die you want to use',
  );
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
  const t = diceTray(board, G, req, first, mate.id);
  const text = h('div', { class: 'team-pick' }, t.tray);
  let open = true;
  void board.popTeamDice().then(() => {
    if (!open) return;
    t.select(t.sel);
    void hud.prompt<null>(text, [], mate.color, 'move', `${picker.name} is picking a die`);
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
