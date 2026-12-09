import {
  PLAYER_COLORS,
  allies,
  dominated,
  goalWorth,
  teamMode,
  ownedSquares,
  propertyValue,
  stat,
  stockValue,
  type GameState,
  type Player,
} from '@aa/engine';
import { bodyURL, portraitURL } from '../sprites';
import { fmt, h } from './dom';
import { teamColorName } from '../names';
import type { Hud } from './hud';
import { marketView } from './market';
import { NET_WORTH_PARTS, netWorthRing } from './overview';

/**
 * One place in the results: a player, or in Teams a whole team (the podium, the ribbons, the
 * stats table's columns and the chart's lines all go by side).
 */
interface Side {
  /** The player standing for the side: its color, net worth ring and key (lowest id). */
  lead: Player;
  /** Everyone on the side, by id (one player outside Teams). */
  members: Player[];
  /** The player's name, or the team's ("Red Team"). */
  name: string;
  /** Teammates' names under a team's ("Rosa & Milo"); empty for a single player. */
  sub: string;
  /** Out of the game: bankrupt (in Teams, a bankrupt player's team loses). */
  out: boolean;
}

/** One row of the stats table: how to read it, and which end of it is best (none: no winner). */
interface StatRow {
  label: string;
  /** A part of the net worth ring: a dot in its color before the label. */
  part?: 'cash' | 'props' | 'stock';
  value: (s: Side) => number;
  /** How the number shows (money unless a plain count). */
  money?: boolean;
  best?: 'high' | 'low';
  /** Only with stocks (Standard rules). */
  stocks?: boolean;
  /** Left out when every side has 0 (nobody bought out a shop, no dividends...). */
  optional?: boolean;
}

const PLACES = ['1st', '2nd', '3rd', '4th', '5th'];

/**
 * The end of a game, laid out to use a big screen:
 * - at the top, a podium with the top three (gold, silver and bronze medals) and, under it, a
 *   participation ribbon for everyone else; in Teams these are teams, teammates side by side;
 * - under that, panels that scroll: net worth by round, the stats table (players as columns, like
 *   the stock market's table, starting with each player's net worth ring) and the stock market.
 *   On a wide screen the chart runs across the top with the table and the stock market side by
 *   side under it; on a narrow one they stack, chart first.
 */
export function showResults(
  hud: Hud,
  G: GameState,
  onNew: () => void,
  /**
   * `onRematch`: a gold Play again button (same players, board and settings); without it, `note`
   * says who can start one (a guest online waits for the host).
   */
  rematch: { onRematch?: () => void; note?: string } = {},
) {
  const winner = G.players[G.winner];
  const sides = resultSides(G);
  // Finishing order: the winner('s team) first, then by net worth, then those out of the game.
  const won = sides.find((sd) => sd.members.includes(winner));
  const worth = (sd: Side) => goalWorth(G, sd.lead);
  const order = [
    ...(won && !won.out ? [won] : []),
    ...sides.filter((sd) => sd !== won && !sd.out).sort((a, b) => worth(b) - worth(a)),
    ...sides.filter((sd) => sd.out && sd !== won),
    ...(won?.out ? [won] : []),
  ];
  const team = teamMode(G);
  const standard = G.rules === 'standard';
  // Teams sharing a wallet hold the same cash and shares on both teammates: count them once.
  const shared = !!G.sharedCash;
  const sum = (sd: Side, f: (p: Player) => number) => sd.members.reduce((t, p) => t + f(p), 0);
  const max = (sd: Side, f: (p: Player) => number) => Math.max(...sd.members.map(f));
  const once = (sd: Side, f: (p: Player) => number) => (shared ? f(sd.lead) : sum(sd, f));
  /** The side's net worth in a round of `G.hist` (one per player). */
  const worthAt = (sd: Side, row: number[]) =>
    shared ? (row[sd.lead.id] ?? 0) : sd.members.reduce((t, p) => t + (row[p.id] ?? 0), 0);
  const peak = (sd: Side) => Math.max(worth(sd), ...G.hist.map((row) => worthAt(sd, row)));
  const districts = (sd: Side) =>
    G.groups.filter((_, g) => sd.members.some((p) => dominated(G, p.id, g))).length;
  const sections: [string, StatRow[]][] = [
    [
      'Wealth',
      [
        { label: 'Net worth', value: worth, money: true, best: 'high' },
        { label: 'Highest net worth', value: peak, money: true, best: 'high' },
        { label: 'Cash', value: (sd) => once(sd, (p) => p.cash), money: true, best: 'high', part: 'cash' },
        {
          label: 'Property',
          value: (sd) => sum(sd, (p) => propertyValue(G, p)),
          money: true,
          best: 'high',
          part: 'props',
        },
        {
          label: 'Stocks',
          value: (sd) => once(sd, (p) => stockValue(G, p)),
          money: true,
          best: 'high',
          stocks: true,
          part: 'stock',
        },
      ],
    ],
    [
      'Income',
      [
        {
          label: 'Fees collected',
          value: (sd) => sum(sd, (p) => p.stats.feesEarned),
          money: true,
          best: 'high',
        },
        {
          label: 'Biggest fee',
          value: (sd) => max(sd, (p) => stat(p, 'biggestFee')),
          money: true,
          best: 'high',
          optional: true,
        },
        { label: 'Salary', value: (sd) => sum(sd, (p) => p.stats.salary), money: true, best: 'high' },
        {
          label: 'Dividends',
          value: (sd) => sum(sd, (p) => p.stats.dividends),
          money: true,
          best: 'high',
          stocks: true,
          optional: true,
        },
        {
          label: 'Commission',
          value: (sd) => sum(sd, (p) => p.stats.commission),
          money: true,
          best: 'high',
          optional: true,
        },
        {
          label: 'Stock sales',
          value: (sd) => sum(sd, (p) => stat(p, 'stockSold')),
          money: true,
          stocks: true,
          optional: true,
        },
      ],
    ],
    [
      'Spending',
      [
        { label: 'Fees paid', value: (sd) => sum(sd, (p) => p.stats.feesPaid), money: true, best: 'low' },
        {
          label: 'Invested in shops',
          value: (sd) => sum(sd, (p) => stat(p, 'invested')),
          money: true,
          optional: true,
        },
        {
          label: 'Stock bought',
          value: (sd) => sum(sd, (p) => stat(p, 'stockBought')),
          money: true,
          stocks: true,
          optional: true,
        },
      ],
    ],
    [
      'On the board',
      [
        { label: 'Level', value: (sd) => max(sd, (p) => p.level), best: 'high' },
        {
          label: 'Properties owned',
          value: (sd) => sum(sd, (p) => ownedSquares(G, p.id).filter((q) => q.owner === p.id).length),
          best: 'high',
        },
        { label: 'Districts dominated', value: districts, best: 'high', optional: true },
        { label: 'Shops bought', value: (sd) => sum(sd, (p) => stat(p, 'shopsBought')) },
        { label: 'Buyouts', value: (sd) => sum(sd, (p) => stat(p, 'buyouts')), optional: true },
        { label: 'Venture cards', value: (sd) => sum(sd, (p) => stat(p, 'ventures')) },
        { label: 'Squares walked', value: (sd) => sum(sd, (p) => stat(p, 'steps')) },
      ],
    ],
  ];

  const chart = h('canvas', { class: 'chart' }) as HTMLCanvasElement;
  const chartBox = h('div', { class: 'chart-box' }, chart);
  const top = order.filter((sd) => !sd.out).slice(0, 3);
  const others = order.filter((sd) => !top.includes(sd));
  const body = h(
    'div',
    { class: 'results' },
    h(
      'div',
      { class: 'res-hero' },
      h(
        'div',
        { class: 'res-title', style: `--pc:${PLAYER_COLORS[winner.color]}` },
        h('div', { class: 'res-win-name' }, team && won ? `${won.name} wins!` : `${winner.name} wins!`),
        h('div', { class: 'res-win-why' }, `${G.endReason}.`),
      ),
      team && won && won.members.length > 1
        ? h('div', { class: 'res-win-mates' }, `${won.sub} are the champions!`)
        : null,
      podium(G, top, worth),
      others.length
        ? h('div', { class: 'res-ribbons' }, ...others.map((sd) => ribbonChip(sd, order.indexOf(sd), worth)))
        : null,
    ),
    h(
      'div',
      { class: `res-panels ${standard ? '' : 'no-stocks'}` },
      h(
        'section',
        { class: 'res-panel res-worth' },
        h('h3', null, 'Net worth by round'),
        chartBox,
        h(
          'div',
          { class: 'res-legend' },
          ...sides.map((sd) =>
            h('span', null, h('i', { style: `background:${PLAYER_COLORS[sd.lead.color]}` }), sd.name),
          ),
          h('span', null, h('i', { class: 'target' }), 'Goal'),
        ),
      ),
      h(
        'section',
        { class: 'res-panel res-stats' },
        h('h3', null, 'Stats'),
        statsTable(G, order, sections, standard),
      ),
      standard
        ? h('section', { class: 'res-panel res-stocks' }, h('h3', null, 'Stock market'), marketView(G, null))
        : null,
    ),
    h(
      'div',
      { class: 'btn-row res-foot' },
      rematch.note ? h('span', { class: 'res-note' }, rematch.note) : null,
      h(
        'button',
        { class: `btn ${rematch.onRematch ? 'ghost' : 'main'}`, onclick: () => onNew() },
        'Back to start',
      ),
      rematch.onRematch
        ? h(
            'button',
            {
              class: 'btn main',
              title: 'A new game with the same players, board and settings',
              onclick: (e: Event) => {
                (e.currentTarget as HTMLButtonElement).disabled = true;
                rematch.onRematch!();
              },
            },
            'Play again',
          )
        : null,
    ),
  );
  const m = hud.modal('Results', body, { wide: 'full' });
  m.el.classList.add('results-modal');
  // The chart fills its panel, so draw it again when the panel changes width.
  let drawnW = 0;
  const redraw = () => {
    const w = Math.round(chartBox.clientWidth);
    if (!w || w === drawnW || !chart.isConnected) return;
    drawnW = w;
    drawChart(chart, G, w, sides, worthAt, won);
  };
  new ResizeObserver(redraw).observe(chartBox);
  requestAnimationFrame(redraw);
}

/** A medal for the top three: a gold, silver or bronze disc with its number, hung on a ribbon. */
function medal(place: number): HTMLElement {
  const el = h('span', { class: `res-medal m${place}`, title: `${PLACES[place - 1]} place` });
  el.innerHTML = `<svg viewBox="0 0 40 54" aria-hidden="true">
    <path d="M9 0h9l6 20h-9z" class="strap a"/><path d="M31 0h-9l-6 20h9z" class="strap b"/>
    <circle cx="20" cy="35" r="17" class="disc"/><circle cx="20" cy="35" r="12.5" class="ring"/>
    <text x="20" y="41.5" text-anchor="middle">${place}</text></svg>`;
  return el;
}

/** A participation ribbon: a rosette with two tails, for everyone off the podium. */
function ribbon(): HTMLElement {
  const el = h('span', { class: 'res-ribbon-ico', title: 'Thanks for playing!' });
  const petals = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `<circle cx="${(20 + Math.cos(a) * 12).toFixed(1)}" cy="${(17 + Math.sin(a) * 12).toFixed(1)}" r="5" />`;
  }).join('');
  el.innerHTML = `<svg viewBox="0 0 40 52" aria-hidden="true">
    <path d="M12 24l-6 26 7-5 5 6 5-24z" class="tail"/><path d="M28 24l6 26-7-5-5 6-5-24z" class="tail"/>
    <g class="petals">${petals}</g><circle cx="20" cy="17" r="11" class="core"/>
    <path d="M20 10.5l2 4.2 4.6.6-3.3 3.2.8 4.6-4.1-2.2-4.1 2.2.8-4.6-3.3-3.2 4.6-.6z" class="star"/></svg>`;
  return el;
}

/**
 * The sides of the results: one per player, or in Teams one per team (by its lowest id, like the
 * team's player card).
 */
function resultSides(G: GameState): Side[] {
  const team = teamMode(G);
  const out: Side[] = [];
  for (const p of G.players) {
    if (out.some((sd) => sd.members.includes(p))) continue;
    const members = team ? G.players.filter((q) => allies(G, q, p)) : [p];
    const many = members.length > 1;
    out.push({
      lead: p,
      members,
      name: team && p.team != null ? teamColorName(p.color) : p.name,
      sub: many ? members.map((q) => q.name).join(' & ') : '',
      out: members.some((q) => q.bankrupt),
    });
  }
  return out;
}

/** A side's characters standing together: one, or a team's two side by side. */
function bodies(sd: Side): HTMLElement[] {
  return sd.members.map((p) => h('img', { class: 'res-body', src: bodyURL(p.ch), alt: '' }));
}

/** A side's faces in a row (a team's two overlapping). */
function faces(sd: Side, cls = 'portrait'): HTMLElement[] {
  return sd.members.map((p) => h('img', { class: cls, src: portraitURL(p.ch), alt: '' }));
}

/**
 * The podium: 2nd, 1st and 3rd left to right, each player (or team, its teammates side by side)
 * standing on their step with their medal, name and net worth. The steps rise one after
 * another, 3rd first.
 */
function podium(G: GameState, top: Side[], worth: (sd: Side) => number): HTMLElement {
  const spots = [top[1], top[0], top[2]];
  return h(
    'div',
    { class: `res-podium ${teamMode(G) ? 'teams' : ''}` },
    ...spots.map((sd) => {
      if (!sd) return h('div', { class: 'res-spot empty' });
      const place = top.indexOf(sd) + 1;
      return h(
        'div',
        { class: `res-spot p${place}`, style: `--pc:${PLAYER_COLORS[sd.lead.color]}` },
        h('div', { class: `res-stand ${sd.members.length > 1 ? 'team' : ''}` }, ...bodies(sd), medal(place)),
        h('b', { class: 'res-name' }, sd.name),
        sd.sub ? h('span', { class: 'res-mates' }, sd.sub) : null,
        h('span', { class: 'res-amt' }, fmt(worth(sd))),
        h('div', { class: 'res-step' }, h('span', null, String(place))),
      );
    }),
  );
}

/** Everyone off the podium: a chip with a participation ribbon, place, portrait, name and net worth. */
function ribbonChip(sd: Side, place: number, worth: (sd: Side) => number): HTMLElement {
  return h(
    'div',
    {
      class: `res-ribbon ${sd.out ? 'out' : ''} ${sd.members.length > 1 ? 'team' : ''}`,
      style: `--pc:${PLAYER_COLORS[sd.lead.color]}`,
      title: sd.sub || null,
    },
    ribbon(),
    h('span', { class: 'res-ribbon-place' }, sd.out ? 'Out' : PLACES[place]),
    ...faces(sd),
    h('b', null, sd.name),
    h('span', { class: 'res-ribbon-amt' }, sd.out ? 'Bankrupt' : fmt(worth(sd))),
  );
}

/**
 * Every stat with the players as columns, drawn like the stock market's table: each player's
 * column is a strip of their color under a tab with their portrait, the stat names sit on the
 * left in shaded cells, and the best number in a row is a gold cell with a star.
 */
function statsTable(
  G: GameState,
  order: Side[],
  sections: [string, StatRow[]][],
  standard: boolean,
): HTMLElement {
  const groups: HTMLElement[] = [];
  for (const [title, list] of sections) {
    const shown = list.filter(
      (r) => (standard || !r.stocks) && !(r.optional && order.every((sd) => r.value(sd) === 0)),
    );
    if (!shown.length) continue;
    // The section's name in the label column; each player's color strip carries on beside it.
    const rows: HTMLElement[] = [
      h(
        'tr',
        { class: 'res-group' },
        h('th', { scope: 'rowgroup' }, title),
        ...order.map((sd) => h('td', { class: 'rs-cell', style: `--pc:${PLAYER_COLORS[sd.lead.color]}` })),
      ),
    ];
    // Wealth starts with each player's net worth ring: what their net worth is made of.
    if (title === 'Wealth')
      rows.push(
        h(
          'tr',
          { class: 'rs-ring-row' },
          h('th', { scope: 'row', class: 'rs-label' }, 'Made of'),
          ...order.map((sd) =>
            h(
              'td',
              {
                class: `rs-cell rs-ring ${sd.out ? 'out' : ''}`,
                style: `--pc:${PLAYER_COLORS[sd.lead.color]}`,
              },
              // A team's ring is its shared net worth (the lead's page shows the team's).
              sd.out ? '–' : netWorthRing(G, sd.lead).donut,
            ),
          ),
        ),
      );
    for (const r of shown) {
      const values = order.map((sd) => (sd.out && r.best ? NaN : r.value(sd)));
      const live = values.filter((v) => !Number.isNaN(v));
      const top = r.best === 'high' ? Math.max(...live) : r.best === 'low' ? Math.min(...live) : NaN;
      // Mark the best only when it stands out (not when everyone is level).
      const marked = r.best && live.some((v) => v !== top);
      rows.push(
        h(
          'tr',
          null,
          h(
            'th',
            { scope: 'row', class: 'rs-label' },
            r.part
              ? h('i', {
                  class: 'rs-dot',
                  style: `background:${NET_WORTH_PARTS.find((x) => x.key === r.part)!.color}`,
                })
              : null,
            r.label,
          ),
          ...order.map((sd, i) => {
            const v = values[i];
            const best = marked && v === top;
            return h(
              'td',
              {
                class: `rs-cell ${best ? 'best' : ''} ${sd.out ? 'out' : ''}`,
                style: `--pc:${PLAYER_COLORS[sd.lead.color]}`,
                title: best ? `Best: ${r.label.toLowerCase()}` : null,
              },
              Number.isNaN(v) ? '–' : r.money ? fmt(v) : String(v),
            );
          }),
        ),
      );
    }
    groups.push(h('tbody', null, ...rows));
  }
  return h(
    'div',
    { class: 'res-table-wrap' },
    h(
      'table',
      { class: 'res-grid' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { class: 'rs-corner' }),
          ...order.map((sd, i) =>
            h(
              'th',
              {
                class: `rs-ph ${sd.out ? 'out' : ''} ${sd.members.length > 1 ? 'team' : ''}`,
                style: `--pc:${PLAYER_COLORS[sd.lead.color]}`,
                title: sd.sub || sd.name,
              },
              h('span', { class: 'rs-faces' }, ...faces(sd, '')),
              h('span', { class: 'rs-pname' }, sd.name),
              sd.sub ? h('span', { class: 'rs-mates' }, sd.sub) : null,
              h('small', null, sd.out ? 'Out' : PLACES[i]),
            ),
          ),
        ),
      ),
      ...groups,
    ),
  );
}

function drawChart(
  cv: HTMLCanvasElement,
  G: GameState,
  width: number,
  sides: Side[],
  worthAt: (sd: Side, row: number[]) => number,
  won?: Side,
) {
  const W = Math.max(240, width);
  const H = Math.round(Math.min(window.innerWidth >= 1100 ? 200 : 300, Math.max(180, W * 0.42)));
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const pad = { l: 56, r: 12, t: 12, b: 26 };
  const n = G.hist.length;
  const maxV = Math.max(G.target * 1.1, ...G.hist.flatMap((row) => sides.map((sd) => worthAt(sd, row))));
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => H - pad.b - (Math.max(0, v) / maxV) * (H - pad.t - pad.b);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '11px "Atkinson Hyperlegible", sans-serif';
  for (let i = 0; i <= 4; i++) {
    const v = (maxV / 4) * i;
    ctx.beginPath();
    ctx.moveTo(pad.l, y(v));
    ctx.lineTo(W - pad.r, y(v));
    ctx.stroke();
    ctx.fillText(`${Math.round(v).toLocaleString('en-US')}G`, 4, y(v) + 4);
  }
  // Round numbers along the bottom (every round on short games, fewer on long ones).
  const every = Math.max(1, Math.ceil(n / 10));
  for (let i = 0; i < n; i += every) ctx.fillText(String(i + 1), x(i) - 3, H - 8);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(pad.l, y(G.target));
  ctx.lineTo(W - pad.r, y(G.target));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  // One line per side: a player, or in Teams a team's net worth.
  for (const sd of sides) {
    ctx.strokeStyle = PLAYER_COLORS[sd.lead.color];
    ctx.lineWidth = sd === won ? 4 : 2.5;
    ctx.beginPath();
    G.hist.forEach((row, i) =>
      i ? ctx.lineTo(x(i), y(worthAt(sd, row))) : ctx.moveTo(x(i), y(worthAt(sd, row))),
    );
    ctx.stroke();
  }
}
