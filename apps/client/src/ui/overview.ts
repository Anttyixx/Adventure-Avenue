/**
 * A player's page in the info pop-up (`ui/info.ts`): everything about one player, shown when
 * their player card is clicked or their button is picked in the action bar. Net
 * worth and how it splits between cash, properties and stock, what the next promotion pays, the properties
 * by district (click one to find it on the board), the shares held and, once the game is over,
 * net worth over the game.
 */
import {
  BUILDINGS,
  PLAYER_COLORS,
  cpuLevelName,
  cpuStyleName,
  SUITS,
  allies,
  canPromote,
  shopsClosed,
  isShopLike,
  maxValue,
  goalWorth,
  netWorth,
  wallet,
  ranking,
  promotionPay,
  squareFee,
  stockPrice,
  propertyValue,
  stockValue,
  type GameState,
  type Player,
  type Square,
} from '@aa/engine';
import { SHOP_TIERS, SHOP_TIER_NAMES, STAR3_TIERS, STAR3_TIER_NAMES, propertyIconURL, tierFor } from '../art';
import { suitIconURL, wildIconURL } from '../icons';
import { propIconURL, type PropKey } from '../props';
import { bodyURL, portraitURL } from '../sprites';
import { motelFee, shortName, teamColorName } from '../names';
import { fmt, h } from './dom';
import { lineIcon, playerEffects, statusSparkles } from './effects';

/** Net worth parts, in a fixed order and color (validated dataviz palette, on the dark glass). */
const PARTS = [
  { key: 'cash', label: 'Cash', color: '#3987e5' },
  { key: 'props', label: 'Properties', color: '#d95926' },
  { key: 'stock', label: 'Stock', color: '#199e70' },
] as const;

/**
 * How far a player is from the goal, in words (the player cards' progress bar and the player
 * page): "3,200G to go · 68% of the 10,000G goal", or that they can win at the bank.
 */
export function goalText(target: number, nw: number, out = false): string {
  if (out) return 'Out of the game.';
  const need = target - nw;
  if (need <= 0) return `Reached the ${fmt(target)} goal: back to the bank to win!`;
  const pct = Math.max(0, Math.floor((nw / target) * 100));
  return `${fmt(need)} to go · ${pct}% of the ${fmt(target)} goal`;
}

export interface OverviewHooks {
  /** Shows a Close button in the corner (the info pop-up has its own in the action bar). */
  onClose?(): void;
  /** Find a property on the board (it was clicked). */
  onFind(id: number): void;
}

/** A small clock: the effect lasts until the next turn. */
const clock = () => lineIcon('M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0');

export function playerOverview(G: GameState, p: Player, hooks: OverviewHooks): HTMLElement {
  const color = PLAYER_COLORS[p.color];
  // Teams: the team's page (both teammates, what they own together, the team's place).
  const mates = G.mode === 'teams' ? G.players.filter((q) => allies(G, q, p)) : [p];
  const team = mates.length > 1;
  const nw = team ? goalWorth(G, p) : netWorth(G, p);
  const owned = G.nodes.filter((s) => s.owner >= 0 && mates.some((q) => q.id === s.owner));
  const ranked = ranking(G);
  const sides = team ? ranked.filter((q, i) => ranked.findIndex((r) => allies(G, r, q)) === i) : ranked;
  const rank = sides.findIndex((q) => allies(G, q, p)) + 1;
  const standard = G.rules === 'standard';

  // Columns side by side, each scrolling on its own: who they are and what they are worth; their
  // properties; how their net worth grew, their stock and what they earned.
  const root = h('div', { class: 'pv-body', style: `--pc:${color}` });
  const colA = h('div', { class: 'pv-col pv-col-a' });
  const colB = h('div', { class: 'pv-col pv-col-b' });
  const colC = h('div', { class: 'pv-col pv-col-c' });

  // ---------------------------------------------------------------- head
  // What is affecting them right now, as tiles under the head (a teammate's saved motel spaces too).
  const effects = playerEffects(G, p, { named: team });
  if (team && !p.bankrupt)
    for (const q of mates)
      if (q.id !== p.id)
        effects.push(...playerEffects(G, q, { named: true }).filter((e) => e.key === 'motel'));
  const until = team ? "Until the team's next turn" : 'Until their next turn';
  const effectList = effects.length
    ? h(
        'div',
        { class: 'pv-effects', role: 'list', 'aria-label': 'Effects' },
        ...effects.map((e) =>
          h(
            'div',
            { class: `pv-effect ${e.tone} k-${e.key}`, role: 'listitem', title: e.line },
            h('span', { class: 'pv-effect-ico' }, e.icon()),
            h(
              'span',
              { class: 'pv-effect-text' },
              h(
                'b',
                null,
                e.title,
                // Lasts until the next turn: a small clock (its words on hover).
                e.untilTurn
                  ? h('span', { class: 'pv-effect-turn', title: until, 'aria-label': until }, clock())
                  : null,
              ),
              h('small', null, e.detail),
            ),
          ),
        ),
      )
    : null;
  // A hidden status effect: sparkles in their color rise round the character(s), as on the player card.
  const sparkles = statusSparkles(G, mates);
  colA.append(
    h(
      'div',
      { class: 'pv-head' },
      h(
        'div',
        { class: `pv-avatar ${team ? 'team' : ''}` },
        team
          ? h(
              'div',
              { class: 'pv-sprites' },
              ...mates.map((q) =>
                h('img', { class: 'pv-sprite', src: bodyURL(q.ch, 4), alt: q.name, title: q.name }),
              ),
            )
          : h('img', { class: 'pv-sprite', src: bodyURL(p.ch, 4), alt: '' }),
        sparkles,
      ),
      h(
        'div',
        { class: 'pv-id' },
        team
          ? h(
              'div',
              { class: 'pv-name' },
              teamColorName(p.color),
              // Who is on the team (CPUs with their level).
              h(
                'span',
                { class: 'pv-members' },
                mates
                  .map((q) => (q.cpu ? `${q.name} (${cpuLevelName(q.cpuLevel)} CPU)` : q.name))
                  .join(' & '),
              ),
            )
          : h(
              'div',
              { class: 'pv-name' },
              p.name,
              // CPUs show their level, and their play style in words (rolled at the start of the game).
              p.cpu
                ? h(
                    'span',
                    {
                      class: `pv-cpu lv-${p.cpuLevel ?? 'normal'}`,
                      title: `Plays as a ${cpuStyleName(p.style).toLowerCase()}`,
                    },
                    `${cpuLevelName(p.cpuLevel)} CPU`,
                  )
                : null,
              p.cpu ? h('span', { class: 'pv-style' }, cpuStyleName(p.style)) : null,
            ),
        h(
          'div',
          { class: 'pv-sub' },
          h('span', { class: 'lvl' }, `Lv ${p.level}`),
          p.bankrupt ? null : h('span', { class: `rank r${rank}` }, ordinal(rank)),
          h(
            'span',
            { class: `suits ${canPromote(p) && !p.bankrupt ? 'ready' : ''}` },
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
      ),
      // Net worth, big, on the right of the name and level.
      h('b', { class: 'pv-head-nw', title: 'Net worth' }, fmt(nw)),
    ),
  );
  if (effectList) colA.append(effectList);

  // ---------------------------------------------------------------- progress toward the goal
  // The bar toward the goal; hovering (or tapping) it shows how far along they are.
  // Teams: progress toward the goal is the team's net worth.
  const goal = goalWorth(G, p);
  const pct = Math.max(0, Math.min(100, (goal / G.target) * 100));
  const need = G.target - goal;
  const tip = (G.mode === 'teams' ? 'Team: ' : '') + goalText(G.target, goal, p.bankrupt);
  colA.append(
    h(
      'div',
      { class: 'pv-nw' },
      h(
        'div',
        { class: 'pv-goal', tabindex: '0', 'aria-label': tip },
        h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${pct}%` })),
        h('span', { class: 'pv-tip', role: 'tooltip' }, tip),
      ),
      // Under the bar: how much more net worth the goal needs (left), and what the next promotion
      // pays (right). Fees, salary and other totals are on the end-of-game screen.
      p.bankrupt
        ? null
        : h(
            'div',
            { class: 'pv-under' },
            h(
              'span',
              { class: 'pv-promo', title: 'Collect all four suits, then reach the bank' },
              'Next promotion pays ',
              h('b', null, fmt(promotionPay(G, p))),
            ),
          ),
    ),
  );

  // ---------------------------------------------------------------- what the net worth is made of
  colA.append(section('Net worth breakdown', null, assetMix(G, p), quickFacts(G, p, need)));

  // ---------------------------------------------------------------- properties
  // One list going down, by district: each row has the building on the left and its name, rent
  // and value on the right.
  const sorted = [...owned].sort((a, b) => (standard ? a.d - b.d : a.g - b.g) || a.id - b.id);
  const propBox = h(
    'div',
    { class: 'pv-props pv-list' },
    ...sorted.map((s) => propertyRow(G, s, color, hooks)),
  );
  colC.append(
    section('Properties', null, owned.length ? propBox : h('p', { class: 'pv-empty' }, 'No properties yet.')),
  );

  // ---------------------------------------------------------------- stock
  // Shares, laid out like the stock screen's table: each district's price, the shares this
  // player holds there and what they are worth, with the totals at the bottom.
  if (standard) {
    const pc = PLAYER_COLORS[p.color];
    let shares = 0;
    let worth = 0;
    const rows = G.districts.map((dist, d) => {
      const n = p.shares[d] ?? 0;
      const price = stockPrice(G, d);
      shares += n;
      worth += n * price;
      return h(
        'tr',
        { class: n ? '' : 'none' },
        h(
          'td',
          { class: 'm-dname' },
          h('span', { class: 'swatch', style: `background:${dist.color}` }),
          dist.name,
        ),
        h('td', { class: 'm-price' }, fmt(price)),
        h('td', { class: 'm-cell', style: `--pc:${pc}` }, n ? String(n) : '–'),
        h('td', { class: 'pv-sval' }, n ? fmt(n * price) : '–'),
      );
    });
    const table = h(
      'table',
      { class: 'm-grid pv-grid' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { class: 'm-dname' }, 'District'),
          h('th', { class: 'm-price-h' }, 'Price'),
          h(
            'th',
            { class: 'm-ph', style: `--pc:${pc}`, title: `${p.name}'s shares` },
            h('img', { src: portraitURL(p.ch), alt: p.name }),
          ),
          h('th', { class: 'pv-sval-h' }, 'Value'),
        ),
      ),
      h(
        'tbody',
        null,
        ...rows,
        h(
          'tr',
          { class: 'pv-total' },
          h('td', { class: 'm-dname' }, 'Total'),
          h('td', null),
          h('td', null, String(shares)),
          h('td', { class: 'pv-sval' }, fmt(worth)),
        ),
      ),
    );
    colB.append(section('Shares', null, h('div', { class: 'm-grid-wrap' }, table)));
  }

  root.append(colA, colC, colB);
  // Net worth over the game: only once the game is over.
  const hist = G.hist.map((row) => row[p.id] ?? 0);
  if (G.over && hist.length >= 2)
    colA.append(section('Net worth over the game', null, trend(hist, G.target, color)));

  // The close button stays in the top right corner while the columns scroll.
  return h(
    'div',
    { class: 'pv-inner' },
    hooks.onClose
      ? h('button', { class: 'btn small pv-close', onclick: () => hooks.onClose!() }, 'Close')
      : null,
    root,
  );
}

/**
 * What a player's net worth is made of: an unfilled ring split by asset (cash, properties and,
 * with stocks, stock), the hovered (or biggest) part named in the middle, and a key with each
 * amount and share. Used on a player's page and on the results screen.
 */
export function assetMix(G: GameState, p: Player): HTMLElement {
  const { donut, parts, values, total, rest, show, arcs } = netWorthRing(G, p, { total: true });
  // How many properties and shares make up those parts.
  const count: Record<string, number> = {
    props: G.nodes.filter((s) => s.owner >= 0 && wallet(G, p).some((q) => q.id === s.owner)).length,
    stock: p.shares.reduce((a, n) => a + n, 0),
  };
  return h(
    'div',
    { class: 'pv-mix' },
    donut,
    h(
      'div',
      { class: 'pv-legend' },
      ...parts.map((part) => {
        const v = values[part.key];
        const row = h(
          'div',
          { class: 'pv-leg' },
          h('i', { style: `background:${part.color}` }),
          h('span', null, part.label, count[part.key] ? h('small', null, ` (${count[part.key]})`) : null),
          h('b', { class: v < 0 ? 'neg' : '' }, fmt(v)),
          h('em', null, total && v > 0 ? `${Math.round((v / total) * 100)}%` : '-'),
        );
        row.onmouseenter = () => {
          show(part);
          arcs.get(part.key)?.classList.add('on');
        };
        row.onmouseleave = () => {
          rest();
          arcs.get(part.key)?.classList.remove('on');
        };
        return row;
      }),
    ),
  );
}

/**
 * Three quick facts under the net worth chart: how far to the goal, which suits they hold, and
 * how far ahead of the next player (or behind the leader) they are.
 */
function quickFacts(G: GameState, p: Player, need: number): HTMLElement {
  const ranked = ranking(G).filter((q) => !q.bankrupt);
  const mine = netWorth(G, p);
  const first = ranked[0];
  const second = ranked[1];
  const lead =
    !first || !second || p.bankrupt
      ? null
      : first.id === p.id
        ? { label: 'Lead over 2nd', v: mine - netWorth(G, second) }
        : { label: 'Behind 1st', v: mine - netWorth(G, first) };
  const box = (label: string, value: Node | string, cls = '') =>
    h('div', { class: `pv-q ${cls}` }, h('span', null, label), h('b', null, value));
  return h(
    'div',
    { class: 'pv-quick' },
    box('To the goal', p.bankrupt ? '-' : need <= 0 ? 'Reached!' : fmt(need), need <= 0 ? 'good' : ''),
    h(
      'div',
      { class: 'pv-q' },
      h('span', null, 'Suits'),
      h(
        'b',
        { class: 'pv-q-suits' },
        ...SUITS.map((_, i) =>
          h('img', { src: suitIconURL(i, p.suits[i]), alt: p.suits[i] ? SUITS[i] : '' }),
        ),
      ),
    ),
    lead
      ? box(lead.label, `${lead.v >= 0 ? '+' : ''}${fmt(lead.v)}`, lead.v >= 0 ? 'good' : 'bad')
      : box('Lead over 2nd', '-'),
  );
}

/** The colors of the net worth ring's parts (cash, properties, stock), for keys elsewhere. */
export const NET_WORTH_PARTS = PARTS;

/**
 * Just the net worth ring (`.pv-donut`): an arc per part, the hovered (or biggest) part's share in
 * the middle. `assetMix` adds its key; the results table shows the ring on its own.
 */
export function netWorthRing(G: GameState, p: Player, opts: { total?: boolean } = {}) {
  const standard = G.rules === 'standard';
  // Teammates sharing a wallet share a net worth: the ring shows the team's.
  const team = wallet(G, p);
  const values = {
    cash: p.cash,
    props: team.reduce((s, q) => s + propertyValue(G, q), 0),
    stock: team.reduce((s, q) => s + stockValue(G, q), 0),
  };
  const positive = PARTS.filter((s) => standard || s.key !== 'stock');
  const total = positive.reduce((s, part) => s + Math.max(0, values[part.key]), 0);
  const parts = positive.map((part) => ({ ...part, v: Math.max(0, values[part.key]) }));
  const biggest = parts.reduce((a, b) => (b.v > a.v ? b : a), parts[0]);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'pv-donut-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Net worth by asset');
  const R = 40;
  const C = 2 * Math.PI * R;
  const track = document.createElementNS(ns, 'circle');
  for (const [k, v] of Object.entries({ cx: 50, cy: 50, r: R, class: 'pv-donut-track' }))
    track.setAttribute(k, String(v));
  svg.append(track);
  const midPct = h('b', null, '');
  const what = h('span', null, '');
  const show = (part: (typeof parts)[number] | null) => {
    midPct.textContent = part && total ? `${Math.round((part.v / total) * 100)}%` : '-';
    what.textContent = part ? part.label : 'Nothing yet';
  };
  // At rest the middle shows the net worth itself (`total`), or else the biggest part's share;
  // pointing at a part shows that part's share.
  const nwNow = netWorth(G, p);
  const rest = () => {
    if (opts.total) {
      midPct.textContent = fmt(nwNow);
      what.textContent = 'Net worth';
    } else show(biggest.v ? biggest : null);
  };
  // Each part is an arc of the ring, with a 2px gap on either side when there is more than one.
  const shown = parts.filter((part) => part.v > 0);
  const gap = shown.length > 1 ? 2 : 0;
  let at = 0;
  const arcs = new Map<string, SVGCircleElement>();
  for (const part of shown) {
    const len = (part.v / total) * C;
    const arc = document.createElementNS(ns, 'circle');
    for (const [k, v] of Object.entries({
      cx: 50,
      cy: 50,
      r: R,
      class: 'pv-donut-arc',
      stroke: part.color,
      'stroke-dasharray': `${Math.max(0.5, len - gap)} ${C}`,
      'stroke-dashoffset': String(-at),
    }))
      arc.setAttribute(k, String(v));
    const tip = document.createElementNS(ns, 'title');
    tip.textContent = `${part.label}: ${fmt(part.v)} (${Math.round((part.v / total) * 100)}%)`;
    arc.append(tip);
    arc.addEventListener('pointerenter', () => show(part));
    arc.addEventListener('pointerleave', rest);
    arcs.set(part.key, arc);
    svg.append(arc);
    at += len;
  }
  rest();
  const donut = h(
    'div',
    { class: `pv-donut ${opts.total ? 'total' : ''}` },
    svg,
    h('div', { class: 'pv-donut-mid' }, opts.total ? what : null, midPct, opts.total ? null : what),
  );
  return { donut, parts, values, total, biggest, show, rest, arcs };
}

export function section(title: string, aside: string | null, ...body: Node[]): HTMLElement {
  return h(
    'section',
    { class: 'pv-sec' },
    h('div', { class: 'pv-sec-head' }, h('h4', null, title), aside ? h('span', null, aside) : null),
    ...body,
  );
}

/** A little card for one property: its picture, its rent (the fee a rival pays) and its value. */
/** What a property card or row shows: its art (in `color`), kind, rent and value. */
export function propertyInfo(G: GameState, s: Square, color: string) {
  const building = s.b ? BUILDINGS.find((b) => b.b === s.b) : null;
  let src = '';
  let kind = building?.name ?? 'Vacant plot';
  if (s.t === 'shop' || s.b === 'star3') {
    const star3 = s.b === 'star3';
    const tier = tierFor(s.value, star3 ? STAR3_TIERS : SHOP_TIERS);
    kind = star3 ? STAR3_TIER_NAMES[tier] : SHOP_TIER_NAMES[tier];
    src = propertyIconURL(star3 ? 'star3' : 'shop', tier, color);
  } else if (s.b) {
    // Other buildings: the same art as the build choice (a circus by its tier).
    src = propIconURL((s.b === 'circus' ? `circus${Math.min(3, s.lv)}` : s.b) as PropKey, color);
  } else if (s.t === 'plot') {
    // An empty plot: the vacant plot art from the board.
    src = propIconURL('vacant', color);
  }
  const owner = G.players[s.owner];
  const closed = !!owner && shopsClosed(G, owner);
  // Nobody pays rent on a property nobody owns yet.
  const rent = !owner
    ? '-'
    : s.b === 'tax'
      ? '10%'
      : s.b === 'agency'
        ? '-'
        : s.b === 'motel'
          ? motelFee(G, s)
          : fmt(squareFee(G, s));
  const capped = isShopLike(s) ? maxValue(G, s) : 0;
  const name = s.t === 'shop' ? `${shortName(G, s)} (${s.base}G)` : shortName(G, s);
  if (!owner) kind = s.t === 'plot' && !s.b ? 'Vacant plot' : 'For sale';
  const title = `${name}: ${kind}. Rent ${rent}${closed ? ' (closed now)' : ''}, value ${fmt(s.value)}${capped ? `, up to ${fmt(capped)}` : ''}. Click to find it on the board.`;
  return { src, kind, closed, rent, name, title, capped };
}

/** Clicking (or Enter/Space on) a property finds it on the board. */
function findable(el: HTMLElement, id: number, hooks: OverviewHooks) {
  el.onclick = () => hooks.onFind(id);
  el.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      hooks.onFind(id);
    }
  };
  return el;
}

/** A little card for one property: its picture, its rent (the fee a rival pays) and its value. */
export function propertyCard(G: GameState, s: Square, color: string, hooks: OverviewHooks): HTMLElement {
  const info = propertyInfo(G, s, color);
  const plot = s.t === 'plot' && !s.b;
  const card = h(
    'div',
    { class: `pv-card ${info.closed ? 'closed' : ''}`, tabindex: '0', role: 'button', title: info.title },
    info.src
      ? h('img', { class: plot ? 'pv-plot' : '', src: info.src, alt: '' })
      : h('span', { class: 'pv-card-none' }, '·'),
    // Nobody owns it yet: "For sale" instead of a rent.
    s.owner < 0
      ? h('span', { class: 'pv-card-sale' }, 'For sale')
      : h('span', { class: 'pv-card-rent' }, info.rent),
    // An empty plot has no value of its own yet: a dash and a coin.
    plot && s.owner < 0
      ? h('span', { class: 'pv-card-val' }, '–', h('span', { class: 'gc', role: 'img', 'aria-label': 'G' }))
      : h('span', { class: 'pv-card-val' }, fmt(s.value)),
  );
  return findable(card, s.id, hooks);
}

/**
 * A property as a row of the player page's list: the building on the left; what it is, its
 * district (with its color), its rent and its value on the right.
 */
function propertyRow(G: GameState, s: Square, color: string, hooks: OverviewHooks): HTMLElement {
  const info = propertyInfo(G, s, color);
  const dist = G.rules === 'standard' ? G.districts[s.d] : null;
  const row = h(
    'div',
    {
      class: `pv-row ${info.closed ? 'closed' : ''}`,
      tabindex: '0',
      role: 'button',
      title: info.title,
      style: `--dc:${dist?.color ?? '#8a94a8'}`,
    },
    h(
      'span',
      { class: 'pv-row-art' },
      info.src ? h('img', { src: info.src, alt: '' }) : h('span', { class: 'pv-card-none' }, '·'),
    ),
    h(
      'span',
      { class: 'pv-row-info' },
      // What it is (the shop's look, or the building), then its district.
      h('span', { class: 'pv-row-name' }, info.kind),
      h('span', { class: 'pv-row-kind' }, h('i', { class: 'pv-dot' }), dist?.name ?? 'Row'),
    ),
    h(
      'span',
      { class: 'pv-row-nums' },
      h(
        'span',
        { class: 'pv-row-rent', title: 'Rent: the fee a rival pays here' },
        h('small', null, 'Rent '),
        info.rent,
      ),
      h('span', { class: 'pv-row-val' }, 'Value ', fmt(s.value)),
    ),
  );
  return findable(row, s.id, hooks);
}

/** Net worth after each round as a line, with the goal dashed; hover for the exact value. */
function trend(values: number[], goal: number, color: string): HTMLElement {
  const W = 300;
  const H = 86;
  const pad = { l: 4, r: 4, t: 8, b: 8 };
  const top = Math.max(goal, ...values) * 1.05;
  const low = Math.min(0, ...values);
  const x = (i: number) => pad.l + (i / (values.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - ((v - low) / (top - low)) * (H - pad.t - pad.b);
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag: string, attrs: Record<string, string | number>) => {
    const e = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'pv-trend');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Net worth after each round');
  svg.append(
    el('line', { x1: pad.l, x2: W - pad.r, y1: y(goal), y2: y(goal), class: 'pv-goal' }),
    el('polyline', {
      points: values.map((v, i) => `${x(i)},${y(v)}`).join(' '),
      fill: 'none',
      stroke: color,
      'stroke-width': 2,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
      'vector-effect': 'non-scaling-stroke',
    }),
  );
  const cross = el('line', { y1: pad.t, y2: H - pad.b, class: 'pv-cross' });
  const dot = el('circle', { r: 4, fill: color, class: 'pv-dotc' });
  svg.append(cross, dot);
  const label = h('div', { class: 'pv-trend-label' }, `Now: ${fmt(values[values.length - 1])}`);
  const show = (i: number) => {
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    dot.setAttribute('cx', String(x(i)));
    dot.setAttribute('cy', String(y(values[i])));
    const last = i === values.length - 1;
    label.textContent = `${last ? 'Now' : i === 0 ? 'Start' : `After round ${i}`}: ${fmt(values[i])}`;
  };
  show(values.length - 1);
  svg.addEventListener('pointermove', (e) => {
    const r = svg.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((fx - pad.l) / (W - pad.l - pad.r)) * (values.length - 1));
    show(Math.max(0, Math.min(values.length - 1, i)));
  });
  svg.addEventListener('pointerleave', () => show(values.length - 1));
  return h(
    'div',
    { class: 'pv-trend-box' },
    label,
    svg,
    h('div', { class: 'pv-trend-key' }, h('i', { class: 'goal' }), `Goal ${fmt(goal)}`),
  );
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
