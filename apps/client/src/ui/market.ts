/**
 * Stock screen, laid out like the original game's market:
 * - top left: a mini map of the board with the selected district highlighted (and the district
 *   under the pointer outlined);
 * - top right: a district x player grid with each district's share price and every
 *   player's holdings (in Teams, a column per team) (the selected district's row is highlighted);
 * - bottom: one card per square in the selected district with its shop value, the fee a
 *   rival pays there, and how much more can be invested (max. capital).
 * Used by the market drawer and the buy/sell stock pop-up. A district a sell-off has shaken shows
 * a small icon after its name (volatility itself is never shown to players).
 */
import {
  BUILDINGS,
  K,
  PLAYER_COLORS,
  dynamicStocks,
  market,
  investRoom,
  isShopLike,
  squareFee,
  stockPrice,
  teamMode,
  type GameState,
  type Player,
  type Square,
} from '@aa/engine';
import { motelFee } from '../names';
import { SHOP_TIERS, SHOP_TIER_NAMES, STAR3_TIERS, STAR3_TIER_NAMES, propertyIconURL, tierFor } from '../art';
import { cellAt, cellCenter, tileShape, worldSize } from '../geometry';
import { portraitURL } from '../sprites';
import { propIconURL, type PropKey } from '../props';
import { sound } from '../audio';
import { clear, fmt, h } from './dom';

/** Unowned squares use neutral greys so they never look like a player's color. */
const UNOWNED = '#d5dae6';
const UNOWNED_ICON = '#9aa3b8';

/** The least height (px) worth drawing the mini map in; with less room it is left out. */
const MAP_MIN = 70;

/** Remember the last district viewed so the drawer keeps it when it refreshes mid-turn. */
let lastSelected = 0;

export function marketView(
  G: GameState,
  initial: number | null,
  onSelect?: (d: number) => void,
  /**
   * `split`: the buy/sell pop-up's layout: the mini map top left, the shop cards under it and the
   * district table down the right side, with a bigger map.
   */
  opts: {
    split?: boolean;
    /** The player looking (buying, selling or just viewing): their column glows in their color. */
    viewer?: number;
  } = {},
): HTMLElement {
  let sel = Math.min(initial ?? lastSelected, G.districts.length - 1);
  const split = !!opts.split;
  const root = h('div', { class: `market ${split ? 'm-split' : ''}` });
  const mapWrap = h('div', { class: 'm-map' });
  const grid = h('div', { class: 'm-grid-wrap' });
  const shops = h('div', { class: 'm-shops' });
  // Split: a grid of the map, the shop list under it and the district table beside them (style.css
  // `.m-split` places them for each screen shape).
  if (split) root.append(mapWrap, shops, grid);
  else root.append(h('div', { class: 'm-top' }, mapWrap, h('div', { class: 'm-right' }, grid)), shops);
  // When the pop-up fills a small screen, the table shows as many districts as fit. The rows are a
  // window onto the list that loops: moving past the last shown district shifts it by one, and
  // past the end of the list it carries on from the first district.
  let first = 0;
  let shown = G.districts.length;

  const select = (d: number) => {
    sound.play('click');
    sel = (d + G.districts.length) % G.districts.length;
    lastSelected = sel;
    onSelect?.(sel);
    draw();
  };

  /** How many district rows fit the table's room (all of them unless the pop-up fills a small screen). */
  const rowsThatFit = () => {
    const n = G.districts.length;
    if (!fitted() || !grid.clientHeight) return n;
    const table = grid.querySelector('table');
    const row = table?.querySelector<HTMLElement>('tbody tr:not(.m-arrow-row)');
    if (!table || !row) return n;
    const head = table.querySelector<HTMLElement>('thead')?.offsetHeight ?? 0;
    const foot = table.querySelector<HTMLElement>('.m-arrow-row')?.offsetHeight ?? 0;
    return Math.max(1, Math.min(n, Math.floor((grid.clientHeight - head - foot) / row.offsetHeight)));
  };
  // The table can settle after it is drawn (the action panel still opening, fonts loading): the
  // glow follows it whenever it changes size.
  const tableWatch = new ResizeObserver(() => root.isConnected && placeGlow());
  const drawTable = () => {
    const n = G.districts.length;
    if (shown >= n) first = 0;
    else {
      // Keep the selection in the window, moving it the shorter way round the loop.
      const at = (sel - first + n) % n;
      if (at >= shown) first = at - shown < n - at ? (sel - shown + 1 + n) % n : sel;
    }
    const order = Array.from({ length: Math.min(shown, n) }, (_, k) => (first + k) % n);
    clear(grid);
    grid.classList.toggle('all', shown >= n);
    const table = holdingsGrid(G, sel, select, order, opts.viewer);
    grid.append(table);
    tableWatch.disconnect();
    tableWatch.observe(table);
    placeGlow();
  };
  /**
   * The viewer's column glow: a frame laid over the column (it never catches taps), sized from
   * the column's heading to its last cell so it follows the table as it redraws or resizes.
   */
  const placeGlow = () => {
    const table = grid.querySelector<HTMLElement>('table');
    const top = table?.querySelector<HTMLElement>('th.mine');
    const cells = table?.querySelectorAll<HTMLElement>('td.mine');
    const last = cells?.[cells.length - 1];
    grid.querySelector('.m-glow')?.remove();
    if (!table || !top || !last || !top.offsetWidth) return;
    // Where a cell sits in the table's wrapper (the glow's frame of reference), adding up its
    // offsets: a row that is itself positioned would otherwise make its cells' offsets start at 0.
    // (Layout offsets, so the pop-up's opening animations don't throw them off.)
    const at = (el: HTMLElement) => {
      let x = 0;
      let y = 0;
      for (let e: HTMLElement | null = el; e && e !== grid; e = e.offsetParent as HTMLElement | null) {
        x += e.offsetLeft;
        y += e.offsetTop;
      }
      return { x, y };
    };
    const head = at(top);
    const end = at(last).y + last.offsetHeight;
    const color = getComputedStyle(top).getPropertyValue('--pc');
    grid.append(
      h('div', {
        class: 'm-glow',
        'aria-hidden': 'true',
        style: `--pc:${color};left:${head.x}px;top:${head.y}px;width:${top.offsetWidth}px;height:${end - head.y}px`,
      }),
    );
  };
  const draw = () => {
    clear(mapWrap);
    mapWrap.append(miniMap(G, sel, select, split ? 1.6 : 1));
    drawTable();
    clear(shops);
    shops.append(split ? shopList(G, sel) : shopStrip(G, sel));
    fitMap();
  };
  /**
   * Whether the pop-up gives the market a set size to fill (small screens, the info pop-up) rather
   * than taking its natural size: then the table shows the rows that fit and the map shrinks.
   */
  const fitted = () => split && !!root.closest('.stock-layer.fill, .info-pop');
  /**
   * When filling a set size, the map takes the room the shop list (and, stacked, the table)
   * leave; with too little room for a readable map it is left out (`.no-map`) rather than cut off.
   */
  const fitMap = () => {
    if (!split) return;
    let room = Infinity;
    if (fitted() && root.clientHeight) {
      const gap = parseFloat(getComputedStyle(root).rowGap) || 0;
      const stacked = grid.offsetTop >= shops.offsetTop + shops.offsetHeight - 1;
      room = root.clientHeight - shops.offsetHeight - gap - (stacked ? grid.offsetHeight + gap : 0);
    }
    root.classList.toggle('no-map', room < MAP_MIN);
  };
  // The room can change (the pop-up opening, a phone turning): show as many rows as now fit.
  new ResizeObserver(() => {
    if (!root.isConnected) return;
    const fit = rowsThatFit();
    if (fit !== shown) {
      shown = fit;
      drawTable();
    } else placeGlow();
    fitMap();
  }).observe(grid);
  if (split) new ResizeObserver(() => root.isConnected && fitMap()).observe(root);

  // Up/down arrow keys move between districts while the screen is open.
  root.tabIndex = 0;
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      select(sel + (e.key === 'ArrowUp' ? -1 : 1));
    }
  });

  draw();
  return root;
}

// ------------------------------------------------------------------ mini map

/** `scale` makes the whole map bigger (the buy/sell pop-up has room for a larger one). */
function miniMap(G: GameState, d: number, select: (d: number) => void, scale = 1): HTMLElement {
  const cols = G.cols ?? 12;
  const rows = G.rows ?? 7;
  // Shrink cells on big boards so the map keeps about the same size.
  const cell = Math.max(
    10,
    Math.min(Math.round(21 * scale), Math.floor((260 * scale) / cols), Math.floor((150 * scale) / rows)),
  );
  const pad = 6;
  const cv = h('canvas', { class: 'minimap' }) as HTMLCanvasElement;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  // Scale board space (100 units per cell) down to the map.
  const k = cell / 100;
  const world = worldSize(G);
  const W = (world.w - 100) * k + pad * 2;
  const H = (world.h - 100) * k + pad * 2;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = `${W}px`;
  cv.style.height = `${H}px`;
  // Its natural size, which a fitted map (style.css) never grows past.
  cv.style.setProperty('--map-w', `${W}px`);
  cv.style.setProperty('--map-h', `${H}px`);
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const pos = (sq: { x: number; y: number }) => {
    const c = cellCenter(G.layout, sq.x, sq.y);
    return { x: pad + (c.x - 50) * k, y: pad + (c.y - 50) * k };
  };

  const drawRoads = () => {
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 4;
    for (const sq of G.nodes) {
      for (const n of sq.nb) {
        // Portal links aren't roads: no line across the map.
        if (n < sq.id || sq.portals?.some((q) => q.to === n)) continue;
        const a = pos(sq);
        const b = pos(G.nodes[n]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  };
  const s = cell - 5;
  /** Draw the squares; `hover` is the district under the pointer (its squares are outlined). */
  const paint = (hover: number) => {
    ctx.clearRect(0, 0, W, H);
    drawRoads();
    for (const sq of G.nodes) {
      const c = pos(sq);
      const inD = sq.d === d;
      const inHover = hover >= 0 && sq.d === hover;
      const isProp = sq.d >= 0;
      ctx.globalAlpha = isProp && !inD && !inHover ? 0.45 : 1;
      // Owned squares take the owner's color; unowned property is a neutral light grey so it is
      // never mistaken for a player's color.
      ctx.fillStyle = sq.owner >= 0 ? PLAYER_COLORS[G.players[sq.owner].color] : isProp ? UNOWNED : '#3a4670';
      tileShape(ctx, G.layout, c.x, c.y, s / 2, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (sq.t === 'plot' && !sq.b) {
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        tileShape(ctx, G.layout, c.x, c.y, s / 2 - 1, 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (inD || inHover) {
        // The selected district is outlined in gold (like its row); the one under the pointer
        // in white, so all of its properties stand out.
        ctx.strokeStyle = inD ? '#ffd166' : '#ffffff';
        ctx.lineWidth = 2;
        tileShape(ctx, G.layout, c.x, c.y, s / 2 + 2, 5);
        ctx.stroke();
      }
      if (inD) {
        ctx.fillStyle = sq.owner >= 0 ? '#fff' : '#101a33';
        ctx.font = '11px "Lilita One", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const p = sq.owner >= 0 ? G.players[sq.owner] : null;
        ctx.fillText(p ? (p.name[0]?.toUpperCase() ?? '') : '', c.x, c.y + 1);
      }
      if (sq.t === 'bank') {
        ctx.fillStyle = '#ffd84a';
        ctx.font = '12px "Lilita One", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('G', c.x, c.y + 1);
      }
    }
  };
  let hovered = -1;
  paint(-1);

  // Hover shows the square; clicking a district square selects that district.
  const hit = (e: MouseEvent) => {
    const r = cv.getBoundingClientRect();
    // The map may be drawn smaller than its natural size to fit the screen, and centered in a
    // bigger box (`object-fit: contain`).
    const f = Math.max(0.01, Math.min(r.width / W, r.height / H));
    const x = (e.clientX - r.left - (r.width - W * f) / 2) / f;
    const y = (e.clientY - r.top - (r.height - H * f) / 2) / f;
    const c = cellAt(G.layout, cols, rows, (x - pad) / k + 50, (y - pad) / k + 50);
    return c ? G.nodes.find((q) => q.x === c.x && q.y === c.y) : undefined;
  };
  const hoverDistrict = (dist: number) => {
    if (dist === hovered) return;
    hovered = dist;
    paint(dist);
  };
  cv.addEventListener('mousemove', (e) => {
    const sq = hit(e);
    cv.title =
      sq && sq.d >= 0
        ? `${G.districts[sq.d].name}: ${sq.owner >= 0 ? G.players[sq.owner].name : 'for sale'}, ${fmt(sq.value)}`
        : '';
    cv.style.cursor = sq && sq.d >= 0 ? 'pointer' : 'default';
    hoverDistrict(sq && sq.d >= 0 ? sq.d : -1);
  });
  cv.addEventListener('mouseleave', () => hoverDistrict(-1));
  cv.addEventListener('click', (e) => {
    const sq = hit(e);
    if (sq && sq.d >= 0) select(sq.d);
  });
  return cv;
}

// ------------------------------------------------------------------ district x player grid

/** A small falling-chart icon for a district a sell-off has shaken (its price is cut until repaired). */
function shakenIcon(G: GameState, d: number): HTMLElement {
  const el = h('span', { class: 'm-shake' });
  if (!dynamicStocks(G)) return el;
  const cut = market(G).cut[d];
  if (cut <= 0.001) return el;
  el.classList.add('on');
  el.title = `Shaken: a sell-off cut this price. Buying ${Math.ceil(cut / K.repairPerShare)} shares or investing in its shops repairs it.`;
  el.innerHTML =
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3l4.5 5 3-3L14 10.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 11.5h4.5V7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  el.setAttribute('aria-label', 'Shaken');
  return el;
}

/** `order`: the districts to show, top to bottom (a window onto the list that may wrap round). */
/**
 * The table's holder columns: one per player, or in Teams one per team (its players in seat
 * order), since teammates hold their stock together. Partners teammates (`G.ownWallets`) each
 * keep their own stock, so they get a column each.
 */
function holderColumns(G: GameState): Player[][] {
  if (!teamMode(G)) return G.players.map((p) => [p]);
  // Partners: one column per player (they hold their own stock), teammates side by side.
  if (G.ownWallets) {
    const seen = new Set<number>();
    const cols: Player[][] = [];
    for (const p of G.players) {
      if (seen.has(p.id)) continue;
      for (const q of G.players)
        if (q.id === p.id || (p.team != null && q.team === p.team)) {
          seen.add(q.id);
          cols.push([q]);
        }
    }
    return cols;
  }
  const cols: Player[][] = [];
  const byTeam = new Map<number, Player[]>();
  for (const p of G.players) {
    const col = p.team != null ? byTeam.get(p.team) : undefined;
    if (col) col.push(p);
    else {
      const fresh = [p];
      if (p.team != null) byTeam.set(p.team, fresh);
      cols.push(fresh);
    }
  }
  return cols;
}

/**
 * A column's shares in district `d`. New teams games keep teammates' shares equal (one shared
 * holding, so count it once); older teams saves held them apart, so add them up.
 */
function columnShares(G: GameState, col: Player[], d: number): number {
  if (G.sharedCash) return col[0].shares[d] ?? 0;
  return col.reduce((n, p) => n + (p.shares[d] ?? 0), 0);
}

function holdingsGrid(
  G: GameState,
  sel: number,
  select: (d: number) => void,
  order: number[] = G.districts.map((_, d) => d),
  viewer?: number,
): HTMLElement {
  const players = holderColumns(G);
  /** Marks the viewer's column (see `placeGlow`). */
  const mine = (col: Player[]) => (col.some((p) => p.id === viewer) ? 'mine' : '');
  /** Partners: teammates' own columns sit side by side; round only the pair's outer corners. */
  const mate = (i: number) => {
    const t = players[i][0].team;
    if (!G.ownWallets || t == null) return '';
    if (players[i + 1]?.[0].team === t) return 'mate-l';
    if (players[i - 1]?.[0].team === t) return 'mate-r';
    return '';
  };
  const head = h(
    'tr',
    null,
    h(
      'th',
      { class: 'm-dname' },
      h('button', { class: 'm-arrow', onclick: () => select(sel - 1), title: 'Previous district' }, '▲'),
    ),
    h('th', { class: 'm-price-h' }, 'Price'),
    ...players.map((col, i) =>
      h(
        'th',
        {
          class: `m-ph ${col.every((p) => p.bankrupt) ? 'out' : ''} ${col.length > 1 ? 'pair' : ''} ${mate(i)} ${mine(col)}`,
          style: `--pc:${PLAYER_COLORS[col[0].color]}`,
          title: col.map((p) => p.name).join(' & '),
        },
        h(
          'span',
          { class: 'm-ph-faces' },
          ...col.map((p) => h('img', { src: portraitURL(p.ch), alt: p.name })),
        ),
      ),
    ),
  );
  const rows = order.map((d) => {
    const dist = G.districts[d];
    return h(
      'tr',
      {
        class: d === sel ? 'sel' : '',
        onclick: () => select(d),
      },
      h(
        'td',
        { class: 'm-dname' },
        h('span', { class: 'swatch', style: `background:${dist.color}` }),
        dist.name,
        shakenIcon(G, d),
      ),
      h('td', { class: 'm-price' }, fmt(stockPrice(G, d))),
      ...players.map((col) => {
        const n = columnShares(G, col, d);
        return h(
          'td',
          { class: `m-cell ${mine(col)}`, style: `--pc:${PLAYER_COLORS[col[0].color]}` },
          n ? String(n) : '–',
        );
      }),
    );
  });
  const foot = h(
    'tr',
    { class: 'm-arrow-row' },
    h(
      'td',
      { class: 'm-dname' },
      h('button', { class: 'm-arrow', onclick: () => select(sel + 1), title: 'Next district' }, '▼'),
    ),
    h('td', { colspan: String(players.length + 1) }),
  );
  return h('table', { class: 'm-grid' }, h('thead', null, head), h('tbody', null, ...rows, foot));
}

// ------------------------------------------------------------------ shops in the district

function shopStrip(G: GameState, d: number): HTMLElement {
  const squares = G.nodes.filter((s) => s.d === d);
  const labels = h(
    'div',
    { class: 'm-labels' },
    h('span', null, 'Shop value'),
    h('span', null, 'Shop fee'),
    h('span', null, 'Max. capital'),
  );
  return h('div', { class: 'm-strip' }, labels, ...squares.map((sq) => shopCard(G, sq)));
}

function shopCard(G: GameState, sq: Square): HTMLElement {
  const owner = sq.owner >= 0 ? G.players[sq.owner] : null;
  const color = owner ? PLAYER_COLORS[owner.color] : 'rgba(255,255,255,0.25)';
  const vacant = sq.t === 'plot' && !sq.b;
  const building = sq.t === 'plot' && sq.b ? BUILDINGS.find((b) => b.b === sq.b)!.name : null;
  const { fee, room } = shopNumbers(G, sq);
  return h(
    'div',
    { class: `m-shop ${owner ? 'owned' : ''}`, style: `--pc:${color}` },
    h(
      'div',
      { class: 'm-shop-top' },
      shopIcon(G, sq),
      h('small', null, owner ? owner.name : building ? building : vacant ? 'Plot' : 'For sale'),
    ),
    h('b', null, vacant ? '–' : fmt(sq.value)),
    h('b', null, fee),
    h('b', null, room),
  );
}

/** What a square's fee and room to invest read as in the shop cards and list. */
function shopNumbers(G: GameState, sq: Square) {
  const owner = sq.owner >= 0 ? G.players[sq.owner] : null;
  const fee = !owner
    ? '–'
    : sq.b === 'tax'
      ? '10%'
      : sq.b === 'agency'
        ? 'Break'
        : sq.b === 'motel'
          ? motelFee(G, sq)
          : fmt(squareFee(G, sq));
  const room = owner && isShopLike(sq) ? fmt(investRoom(G, sq)) : '–';
  return { fee, room };
}

/**
 * The buy/sell pop-up's shops in the selected district: a compact list, one row per shop (its
 * picture, owner, value, fee and max. capital), so every shop shows at any screen size. Rows the
 * player owns are tinted in their color, like their column in the district table.
 */
function shopList(G: GameState, d: number): HTMLElement {
  const squares = G.nodes.filter((s) => s.d === d);
  const head = h(
    'tr',
    null,
    h('th', { class: 'ms-ico' }, 'Shop'),
    h('th', { class: 'ms-who' }),
    h('th', null, 'Value'),
    h('th', null, 'Fee'),
    h('th', { title: 'Max. capital: how much more can be invested' }, 'Max. cap.'),
  );
  const rows = squares.map((sq) => {
    const owner = sq.owner >= 0 ? G.players[sq.owner] : null;
    const vacant = sq.t === 'plot' && !sq.b;
    const building = sq.t === 'plot' && sq.b ? BUILDINGS.find((b) => b.b === sq.b)!.name : null;
    const { fee, room } = shopNumbers(G, sq);
    const who = owner ? owner.name : vacant ? 'Vacant plot' : 'For sale';
    return h(
      'tr',
      {
        class: owner ? 'owned' : '',
        style: owner ? `--pc:${PLAYER_COLORS[owner.color]}` : '',
      },
      h('td', { class: 'ms-ico' }, shopIcon(G, sq)),
      h(
        'td',
        { class: 'ms-who' },
        h('span', { class: 'ms-name' }, who),
        building ? h('small', null, building) : null,
      ),
      h('td', null, vacant ? '–' : fmt(sq.value)),
      h('td', null, fee),
      h('td', null, room),
    );
  });
  // Room for the biggest district's shops, whichever district is shown, so the list (and the map
  // above it) never changes size from one district to the next.
  const most = Math.max(...G.nodes.map((s) => (s.d >= 0 ? G.nodes.filter((o) => o.d === s.d).length : 0)));
  for (let i = rows.length; i < most; i++)
    rows.push(h('tr', { class: 'ms-fill', 'aria-hidden': 'true' }, h('td', { colspan: '5' })));
  return h('table', { class: 'm-shoplist' }, h('thead', null, head), h('tbody', null, ...rows));
}

/** A square's picture for the shop cards and list: owned ones in the owner's color, with their initial. */
function shopIcon(G: GameState, sq: Square): HTMLElement {
  const owner = sq.owner >= 0 ? G.players[sq.owner] : null;
  const color = owner ? PLAYER_COLORS[owner.color] : 'rgba(255,255,255,0.25)';
  const vacant = sq.t === 'plot' && !sq.b;
  const icon = h('div', {
    class: `m-shop-ico ${vacant ? 'vacant' : ''} ${owner ? 'owned' : ''}`,
    style: `--dc:${owner ? color : UNOWNED_ICON}`,
  });
  const initial = owner ? (owner.name[0] ?? '').toUpperCase() : undefined;
  if (sq.t === 'shop' || sq.b === 'star3') {
    // Shops and 3-Star Shops use the same value-based art as the board.
    const star3 = sq.b === 'star3';
    const tier = tierFor(sq.value, star3 ? STAR3_TIERS : SHOP_TIERS);
    icon.classList.add('art');
    icon.title = star3 ? STAR3_TIER_NAMES[tier] : SHOP_TIER_NAMES[tier];
    icon.append(
      h('img', {
        src: propertyIconURL(star3 ? 'star3' : 'shop', tier, owner ? color : UNOWNED_ICON, initial),
        alt: icon.title,
      }),
    );
  } else {
    // Other buildings and an empty plot: the same art as the board (a circus by its tier, a
    // vacant plot's own picture), in the owner's color.
    const key = vacant ? 'vacant' : sq.b === 'circus' ? `circus${Math.min(3, sq.lv)}` : sq.b;
    const src = key ? propIconURL(key as PropKey, owner ? color : UNOWNED_ICON) : '';
    const name = vacant ? 'Vacant plot' : (BUILDINGS.find((b) => b.b === sq.b)?.name ?? '');
    if (src) {
      icon.classList.remove('vacant');
      icon.classList.add('art');
      icon.title = name;
      icon.append(h('img', { src, alt: name }));
    } else if (vacant) icon.innerHTML = '<span>VACANT</span>';
    else
      icon.innerHTML =
        '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>' +
        (initial ? `<b>${initial}</b>` : '');
  }
  return icon;
}
