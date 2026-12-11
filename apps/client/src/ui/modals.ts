/**
 * Dialogs and prompts for human decisions: buying and selling stock (and the district picker
 * for stock venture cards), the investment amount, and the building choice for plots and
 * renovations. Choices made on the board (trades, auctions, debt...) are in pick.ts.
 */
import {
  BUILDABLE,
  BUILDINGS,
  buildingAvailable,
  buildingsLeft,
  shareTradePrice,
  shareTradeTotal,
  sharesHeld,
  stockPriceExact,
  clampFactor,
  K,
  PLAYER_COLORS,
  maxValue,
  promotionPay,
  teamMode,
  shopFee,
  stockPrice,
  type BuildingKey,
  type DistrictPurpose,
  type GameState,
  type Player,
} from '@aa/engine';
import { BUILDING_INFO, shortName } from '../names';
import { buttonLabel, clear, fmt, h } from './dom';
import { digitPicker } from './digits';
import { SHOP_TIERS, STAR3_TIERS, propertyIconURL, tierFor } from '../art';
import { waveText, type Hud } from './hud';
import { marketView } from './market';
import { propIconURL, type PropKey } from '../props';

// ------------------------------------------------------------------ stocks

/** A share price, with one decimal when a discount or premium makes it fractional. */
const priceFmt = (v: number) => `${(Math.round(v * 10) / 10).toLocaleString('en-US')}G`;

/**
 * The stock market in a pop-up in the middle of the screen, over the board (pick a district on
 * its map or in its table), while the choice itself sits in the action bar below it.
 */
/**
 * Blur the screen behind a pop-up whenever it covers the player cards. Pop-ups never move to
 * dodge the cards: they line up with the action bar (centered when it is centered, on the left
 * when it sits bottom left), and when that puts them over the cards, their layer gets
 * `.over-cards` (the board and the cards blur under a light wash, so the focus is on the
 * pop-up). Rechecked when its size, the cards or the window change. Returns the function that
 * stops it.
 */
export function blurOverCards(hud: Hud, box: HTMLElement): () => void {
  const place = () => {
    if (!box.isConnected || !box.offsetWidth) return;
    const r = box.getBoundingClientRect();
    const c = hud.cardsWrap.getBoundingClientRect();
    const over =
      c.width > 0 && r.right > c.left + 1 && r.left < c.right && r.bottom > c.top && r.top < c.bottom;
    box.parentElement?.classList.toggle(
      'over-cards',
      over || !!box.parentElement?.classList.contains('over-wide'),
    );
  };
  const watch = new ResizeObserver(place);
  watch.observe(box);
  watch.observe(hud.cardsWrap);
  window.addEventListener('resize', place);
  return () => {
    watch.disconnect();
    window.removeEventListener('resize', place);
  };
}

/**
 * Shrink a pop-up or game board (CSS zoom) when its contents don't fit the room its layer gives
 * it (small phone screens), instead of cutting them off or making them scroll. In the grown action
 * bar it may instead grow, up to `grow` times its size, to fill the frame. Rechecked as its
 * contents, its room or the window change. Returns the function that stops it.
 */
/** A pop-up that would have to shrink below this to fit beside the player cards spreads over them instead. */
const OVER_BEFORE_SHRINK = 0.9;

export function fitInLayer(box: HTMLElement, min = 0.55, grow = 1): () => void {
  let busy = false;
  const fit = () => {
    const layer = box.parentElement;
    if (busy || !layer || !box.isConnected) return;
    busy = true;
    box.style.zoom = '';
    box.style.maxHeight = '';
    box.style.maxWidth = '';
    // Start from the room beside the cards each time (and drop a blur this check put there).
    if (layer.classList.contains('over-wide')) layer.classList.remove('over-wide', 'over-cards');
    const cs = getComputedStyle(layer);
    // The room beside the cards: the layer's, or less where the pop-up's own limit keeps it
    // narrower (the stock pop-up's max-width).
    const maxW = getComputedStyle(box).maxWidth;
    // (A percentage is a share of the layer, not a limit of its own.)
    const limit = maxW.endsWith('px') ? parseFloat(maxW) : NaN;
    const roomW = Math.min(
      layer.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      Number.isFinite(limit) ? limit : Infinity,
    );
    const roomH = layer.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    // Its natural size: everything inside it, even what would have to scroll.
    const w = Math.max(box.scrollWidth, box.offsetWidth);
    const hgt = Math.max(box.scrollHeight, box.offsetHeight);
    // In the grown action bar (small screens, Hud.updateGrow) it may also grow to fill the frame.
    const most = layer.parentElement?.classList.contains('grown') ? grow : 1;
    let z = Math.min(most, roomW / w, roomH / hgt);
    // Before shrinking it much, let it spread over the player cards (blurred behind) if that is
    // what it needs: the layer drops the room it keeps for them.
    if (z < OVER_BEFORE_SHRINK && roomW / w < OVER_BEFORE_SHRINK) {
      layer.classList.add('over-cards', 'over-wide');
      const wide =
        layer.clientWidth -
        parseFloat(getComputedStyle(layer).paddingLeft) -
        parseFloat(getComputedStyle(layer).paddingRight);
      z = Math.min(most, wide / w, roomH / hgt);
    }
    if (roomW > 0 && roomH > 0 && Math.abs(z - 1) > 0.02) {
      box.style.maxHeight = 'none';
      box.style.maxWidth = 'none';
      box.style.zoom = String(Math.max(min, z));
    }
    requestAnimationFrame(() => (busy = false));
  };
  const watch = new ResizeObserver(() => requestAnimationFrame(fit));
  watch.observe(box);
  // The room changes when the action bar grows or shrinks around it (the layer's padding).
  if (box.parentElement) watch.observe(box.parentElement);
  const kids = new MutationObserver(() => requestAnimationFrame(fit));
  kids.observe(box, { childList: true, subtree: true });
  window.addEventListener('resize', fit);
  requestAnimationFrame(fit);
  return () => {
    watch.disconnect();
    kids.disconnect();
    window.removeEventListener('resize', fit);
  };
}

/** Screens small enough that the stock market and the auction fill the screen. */
const FILL_SCREENS = '(max-height: 500px), (max-width: 760px)';

/**
 * A pop-up in the middle of the screen whose choices sit in the action bar below it (the stock
 * market, the auction). It never scrolls: it shrinks to fit (`fit`). On small screens it fills the
 * room between the toolbar (so View board stays in reach) and the action bar, with the board
 * blurred behind it. `cls` replaces the stock market's size classes.
 */
export function stockPopup(hud: Hud, title: string, content: Node, cls = 'wide xl') {
  const box = h(
    'div',
    { class: `modal glass ${cls} stock-pop`, role: 'region', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h2', null, title)),
    content,
  );
  const layer = h('div', { class: 'stock-layer' }, box);
  const small = matchMedia(FILL_SCREENS);
  const fill = () => layer.classList.toggle('fill', small.matches);
  fill();
  small.addEventListener('change', fill);
  hud.root.append(layer);
  const unplace = blurOverCards(hud, box);
  let release = () => {};
  let unfit = () => {};
  return {
    /** Shrink the pop-up when its contents don't fit the screen (instead of scrolling). */
    fit: () => {
      unfit = fitInLayer(box);
    },
    /** Offer the toolbar's View board chip for this pop-up; `onPeek` hears it hide and return. */
    offer: (onPeek: (on: boolean) => void) => {
      // Its bar has its own Back to stocks, so no Back chip on the tab.
      release = hud.offerViewBoard(layer, onPeek, null);
    },
    close: () => {
      small.removeEventListener('change', fill);
      release();
      unplace();
      unfit();
      layer.remove();
    },
  };
}

/**
 * The action bar while the stock pop-up is hidden: a short note and a button back to it.
 */
function boardPeekBar(hud: Hud) {
  return [
    h(
      'div',
      { class: 'm-sum m-card stock-peek' },
      h('div', { class: 'm-total' }, 'Looking at the board'),
      h('div', { class: 'hint' }, 'The stock market is hidden. Come back to it to finish.'),
    ),
    h(
      'div',
      { class: 'tb-btns' },
      h('button', { class: 'btn main', onclick: () => hud.setPeek(false) }, 'Back to stocks'),
    ),
  ];
}

/**
 * Buying or selling shares: the market in a pop-up, and in the action bar the share counter,
 * what the deal does (cost, price, cash and shares now and after) and Buy/Sell or Skip.
 */
export async function stockModal(
  hud: Hud,
  G: GameState,
  p: Player,
  mode: 'buy' | 'sell',
  rate = 0,
  /** The district to start on (default: the first, or the first with shares to sell). */
  start?: number,
): Promise<{ d: number; n: number } | null> {
  let d =
    start ??
    (mode === 'sell'
      ? Math.max(
          0,
          p.shares.findIndex((n) => n > 0),
        )
      : 0);
  let n = 0;
  const bar = h('div', { class: 'stock-bar' });
  // The main button says how many, with the total under it ("Buy 10 shares" / "Total 100G").
  const go = h('button', {
    class: 'btn main two',
    onclick: () => n > 0 && hud.resolvePrompt({ d, n }),
  }) as HTMLButtonElement;
  /** The price per share for this many shares before any deal, and after it. */
  const market = (k = n) => shareTradePrice(G, d, Math.max(1, k), mode === 'buy');
  const unit = (k = n) => market(k) * (mode === 'buy' ? 1 - rate : 1 + rate);
  const maxN = () => {
    if (mode === 'sell') return p.shares[d];
    // The most they can pay for: big buys cost a little more per share, so count down to it.
    let k = Math.min(K.maxBuy, Math.floor(p.cash / unit(1)));
    while (k > 0 && shareTradeTotal(G, d, k, true, rate) > p.cash) k--;
    return k;
  };
  /** The share price once this trade is done: more shares held raise it, fewer lower it. */
  const priceAfter = () => {
    const held = sharesHeld(G, d) + (mode === 'buy' ? n : -n);
    return Math.max(1, Math.round(stockPriceExact(G, d, Math.max(0, held))));
  };
  const sum = h('div', { class: 'm-sum m-card' });
  const update = () => {
    // The same whole-coin total the engine charges (or pays).
    const total = shareTradeTotal(G, d, n, mode === 'buy', rate);
    const cashAfter = p.cash + (mode === 'buy' ? -total : total);
    const now = stockPrice(G, d);
    const after = priceAfter();
    clear(sum);
    sum.append(
      h('div', { class: 'm-total' }, `${mode === 'buy' ? 'Buy' : 'Sell'} ${G.districts[d].name} shares`),
      // At a discount (buying) or a premium (selling): a chip in the card's top right corner.
      ...(rate
        ? [
            h(
              'span',
              { class: 'm-deal-tag m-corner' },
              mode === 'buy' ? `${rate * 100}% off` : `${rate * 100}% above`,
            ),
          ]
        : []),
      // The market: its price and the player's shares, now and after this trade.
      mLine('Market price', fmt(now), fmt(after), after > now ? 'up' : after < now ? 'down' : ''),
      mLine('Shares you hold', String(p.shares[d]), String(p.shares[d] + (mode === 'buy' ? n : -n)), 'held'),
      // What the player pays or gets: the price per share (the listed price, a coin or so more on
      // very big buys; a deal crosses out the market's price and glows their own) and their cash.
      perShare(market(), unit(), !!rate),
      mLine('Your cash', fmt(p.cash), fmt(cashAfter), cashAfter < 0 ? 'down' : ''),
    );
    go.disabled = n <= 0;
    clear(go);
    go.append(
      buttonLabel(
        `${mode === 'buy' ? 'Buy' : 'Sell'} ${n} share${n === 1 ? '' : 's'}`,
        `${mode === 'buy' ? 'Total' : 'You get'} ${fmt(total)}`,
      ),
    );
  };
  let peeking = false;
  const draw = () => {
    clear(bar);
    if (peeking) {
      bar.append(...boardPeekBar(hud));
      return;
    }
    const max = Math.max(0, maxN());
    n = Math.min(n || Math.min(10, max), max);
    // Arrows above and below each digit set the number of shares (no slider: easier on phones),
    // with Max right beside them. Then the main button stacked over Skip, the same width.
    const picker = digitPicker({
      max,
      value: n,
      minButton: false,
      onChange: (v) => {
        n = v;
        update();
      },
    });
    update();
    bar.append(
      sum,
      picker.el,
      h(
        'div',
        { class: 'tb-btns' },
        go,
        h(
          'button',
          { class: 'btn ghost', onclick: () => hud.resolvePrompt(null) },
          mode === 'buy' ? 'Skip' : 'Cancel',
        ),
      ),
    );
  };
  const pop = stockPopup(
    hud,
    mode === 'buy'
      ? rate
        ? 'Buy stock at 10% off'
        : 'Buy stock'
      : rate
        ? 'Sell stock at 20% above'
        : 'Sell stock',
    marketView(
      G,
      d,
      (i) => {
        d = i;
        n = 0;
        draw();
      },
      { split: true, viewer: p.id },
    ),
  );
  pop.offer((on) => {
    peeking = on;
    draw();
  });
  pop.fit();
  draw();
  try {
    return await hud.prompt<{ d: number; n: number } | null>(
      bar,
      [],
      p.color,
      'stock',
      mode === 'buy' ? 'Buy stock' : 'Sell stock',
    );
  } finally {
    pop.close();
  }
}

/**
 * The "Price per share" row: what the player pays (or gets) for each share. With a discount or premium the
 * market's price is crossed out and the player's own price glows beside it.
 */
function perShare(market: number, mine: number | string, deal: boolean) {
  return h(
    'div',
    { class: 'm-line m-pay' },
    h('span', null, 'Price per share'),
    deal ? h('s', { class: 'm-was' }, priceFmt(market)) : h('span', null),
    h('span', null),
    h('b', { class: deal ? 'm-deal-price' : '' }, typeof mine === 'string' ? mine : priceFmt(mine)),
  );
}

/** A "label: now → after" row of a deal summary. */
function mLine(label: string, a: string, b: string, cls = '') {
  return h(
    'div',
    { class: `m-line ${cls}` },
    h('span', null, label),
    h('span', { class: 'm-now' }, a),
    h('span', { class: 'm-arrow' }, '→'),
    h('b', null, b),
  );
}

/** How many free shares the Gift shares card gives. */
const GIFT_SHARES = 20;

/**
 * Venture cards that pick a district (20 free shares, stock up or down 20%): the stock screen,
 * with the amount fixed. Pick the district on the map or in the list, then confirm.
 */
export async function districtStockModal(
  hud: Hud,
  G: GameState,
  p: Player,
  purpose: DistrictPurpose,
): Promise<number> {
  // Start on the district the player holds most of (or the first).
  let d = Math.max(0, p.shares.indexOf(Math.max(...p.shares)));
  const bar = h('div', { class: 'stock-bar' });
  const title = {
    free20: `Gift shares: ${GIFT_SHARES} free shares`,
    up20: 'Bull market: raise a stock 20%',
    down20: 'Bear market: cut a stock 20%',
  }[purpose];
  /** The district's price once the card has moved it (worked out, then put back). */
  const priceAfter = () => {
    if (purpose === 'free20') return stockPrice(G, d);
    const f = G.factor[d];
    G.factor[d] *= purpose === 'up20' ? 1.2 : 0.8;
    clampFactor(G, d);
    const after = stockPrice(G, d);
    G.factor[d] = f;
    return after;
  };
  let peeking = false;
  const draw = () => {
    clear(bar);
    if (peeking) {
      bar.append(...boardPeekBar(hud));
      return;
    }
    const now = stockPrice(G, d);
    const after = priceAfter();
    const name = G.districts[d].name;
    const free = purpose === 'free20';
    const sum = h(
      'div',
      { class: 'm-sum m-card' },
      h(
        'div',
        { class: 'm-total' },
        // Gift shares just names the district; the rows below show the shares and "Free".
        free ? `Get ${name} shares` : `${name} stock ${purpose === 'up20' ? 'rises' : 'falls'} `,
        free ? null : h('b', null, '20%'),
      ),
      mLine('Market price', fmt(now), fmt(after), after > now ? 'up' : after < now ? 'down' : ''),
      ...(free
        ? [
            mLine('Shares you hold', String(p.shares[d]), String(p.shares[d] + GIFT_SHARES), 'up'),
            perShare(now, 'Free', false),
          ]
        : [mLine('Your shares are worth', fmt(p.shares[d] * now), fmt(p.shares[d] * after))]),
      h('div', { class: 'hint' }, 'Pick a district on the map or in the list.'),
    );
    bar.append(
      sum,
      h(
        'div',
        { class: 'tb-btns' },
        h(
          'button',
          { class: 'btn main two', onclick: () => hud.resolvePrompt(d) },
          free
            ? buttonLabel(`Take ${GIFT_SHARES} shares`, 'Free')
            : buttonLabel(`Pick ${name}`, `Price ${purpose === 'up20' ? '+' : '−'}20%`),
        ),
      ),
    );
  };
  const pop = stockPopup(
    hud,
    title,
    marketView(
      G,
      d,
      (i) => {
        d = i;
        draw();
      },
      { split: true, viewer: p.id },
    ),
  );
  pop.offer((on) => {
    peeking = on;
    draw();
  });
  pop.fit();
  draw();
  try {
    return await hud.prompt<number>(
      bar,
      [],
      p.color,
      'stock',
      purpose === 'free20' ? 'Gift shares' : purpose === 'up20' ? 'Bull market' : 'Bear market',
    );
  } finally {
    pop.close();
  }
}

// ------------------------------------------------------------------ invest

/**
 * How much to invest in one shop. A small pop-up shows the shop (picture, name, how big it can
 * grow), the fee a rival pays now and after as two big cards, then what else changes (its value,
 * the district's stock price, the salary and your cash). The amount (the digit picker, as for
 * stocks), Invest and Back sit in the action bar, the question in its tab.
 */
export async function investAmountModal(
  hud: Hud,
  G: GameState,
  sqId: number,
  lim: number,
): Promise<number | null> {
  const sq = G.nodes[sqId];
  const owner = G.players[sq.owner];
  // Start at what cash covers; more is allowed when stock or property could pay it back.
  let amount = owner.cash > 0 ? Math.min(lim, owner.cash) : lim;
  /** Values with `extra` added to this shop (computed on the real state, then put back). */
  const preview = (extra: number) => {
    const before = sq.value;
    sq.value = before + extra;
    const out = {
      value: sq.value,
      fee: shopFee(G, sq),
      price: sq.d >= 0 ? stockPrice(G, sq.d) : 0,
      salary: promotionPay(G, owner),
    };
    sq.value = before;
    return out;
  };
  const now = preview(0);
  // The name alone ("Brick Row shop"); its value is on the card below.
  const name = shortName(G, sq);

  // The pop-up: the shop card, the two fee cards, the rows and a one-line note.
  const star3 = sq.b === 'star3';
  const pic = h('img', {
    src: propertyIconURL(
      star3 ? 'star3' : 'shop',
      tierFor(sq.value, star3 ? STAR3_TIERS : SHOP_TIERS),
      PLAYER_COLORS[owner.color],
      (owner.name[0] ?? '').toUpperCase(),
    ),
    alt: '',
  });
  const after = h('b', { class: 'inv-after' });
  const rows = h('div', { class: 'inv-table' });
  const note = h('p', { class: 'inv-note' });
  const body = h(
    'div',
    { class: 'invest' },
    h(
      'div',
      { class: 'inv-shop' },
      h('span', { class: 'inv-pic', style: `--pc:${PLAYER_COLORS[owner.color]}` }, pic),
      h('div', null, h('h3', null, name), h('small', null, `Can grow to ${fmt(maxValue(G, sq))}`)),
    ),
    h(
      'div',
      { class: 'inv-cmp' },
      h('div', { class: 'inv-card' }, h('small', null, 'Fee a rival pays now'), h('b', null, fmt(now.fee))),
      h('span', { class: 'inv-arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'inv-card' }, h('small', null, 'After investing'), after),
    ),
    rows,
    note,
  );
  // The pop-up sits over the board like the stock market's, with its choices in the action bar.
  const pop = stockPopup(hud, name, body, 'inv-pop');

  const row = (label: string, a: string, b: string, bad = false) =>
    h(
      'div',
      { class: `inv-row ${bad ? 'bad' : ''}` },
      h('span', null, label),
      h('span', null, a),
      h('b', null, `→ ${b}`),
    );
  // The action bar, as for stocks: the amount on the digit picker (with 0 and Max), then Invest
  // (the amount under it) stacked over Back.
  const go = h('button', {
    class: 'btn main two',
    onclick: () => amount > 0 && hud.resolvePrompt(amount),
  }) as HTMLButtonElement;
  const update = () => {
    const a = preview(amount);
    after.textContent = fmt(a.fee);
    const left = owner.cash - amount;
    clear(rows);
    rows.append(
      row('Shop value', fmt(now.value), fmt(a.value)),
      G.rules === 'standard' && sq.d >= 0
        ? row(`${G.districts[sq.d].name} stock`, fmt(now.price), fmt(a.price))
        : '',
      row(teamMode(G) ? "Your team's promotion pay" : 'Your salary', fmt(now.salary), fmt(a.salary)),
      row('Your cash', fmt(owner.cash), fmt(left), left < 0),
    );
    note.classList.toggle('bad', left < 0);
    note.textContent =
      left < 0
        ? 'That is more than your cash: sell stock or property at the end of your turn to cover it.'
        : 'Your net worth stays the same: the cash becomes shop value.';
    go.disabled = amount <= 0;
    clear(go);
    go.append(buttonLabel('Invest', fmt(amount)));
  };
  const picker = digitPicker({
    max: lim,
    value: amount,
    suffix: 'G',
    onChange: (v) => {
      amount = v;
      update();
    },
  });
  update();
  const bar = h(
    'div',
    { class: 'stock-bar inv-bar' },
    picker.el,
    h(
      'div',
      { class: 'tb-btns' },
      go,
      h('button', { class: 'btn ghost', onclick: () => hud.resolvePrompt(null) }, 'Back'),
    ),
  );
  pop.fit();
  try {
    return await hud.prompt<number | null>(bar, [], owner.color, 'property', `Invest in ${name}?`);
  } finally {
    pop.close();
  }
}

// ------------------------------------------------------------------ build / renovate

/**
 * Pick a building, in the action bar: the question in the tab, the same-size building cards
 * (picture, name, price) in a grid of four across on the left, and a panel on the right with the
 * hovered or picked building's details (what a rival pays and what the owner gets, or why it
 * can't be built) and Skip / Build (with the cost under it) below them. Tapping a card selects
 * it (hovering or focusing one previews it); tapping the selected card again, or Build, builds
 * it. `extra` is added to every cost (renovating). Cash is on the player's card, so it is not
 * repeated here.
 */
export function buildPrompt(
  hud: Hud,
  p: Player,
  options: { b: BuildingKey; cost: number }[],
  text: string,
  extra = 0,
  /** Renovating: the square whose building is being replaced. */
  renovating = -1,
): Promise<BuildingKey | null> {
  const color = PLAYER_COLORS[p.color];
  const verb = extra ? 'Renovate' : 'Build';
  const cost = (b: BuildingKey) => BUILDINGS.find((x) => x.b === b)!.cost + extra;
  /** Why a building can't be chosen, or null when it can. */
  const blocked = (b: BuildingKey) =>
    options.some((o) => o.b === b)
      ? null
      : !buildingAvailable(hud.G, b, renovating)
        ? `All ${K.buildingLimit} are already built.`
        : 'You can’t afford it right now.';
  let picked: BuildingKey | null = null;

  // The question goes in the tab. The cards sit in a grid on the left; the panel on the right
  // shows the hovered or picked building (what it does for rivals and for you), with Skip and
  // Build under it. The panel keeps its size, so the bar never resizes while choosing.
  const title = h('div', { class: 'bp-title' }, text);
  const empty = 'Pick a building to see what it does.';
  // The details panel: every building's details sit invisibly in the same spot (`.bp-ghost`), so
  // the panel is as tall as the longest from the start and never grows when one is picked.
  const live = h('div', { class: 'bp-live', role: 'status', 'aria-live': 'polite' });
  const det = h('div', { class: 'bp-det' });
  // The cost of the building picked sits under Build; before a pick it says to pick one, so the
  // button keeps its size.
  const go = h(
    'button',
    { class: 'btn main two', disabled: true },
    buttonLabel(verb, 'Pick one'),
  ) as HTMLButtonElement;
  const skip = h('button', { class: 'btn ghost', onclick: () => hud.resolvePrompt(null) }, 'Skip');
  /** A building's details: name and cost, what it does for rivals and for you, and any note. */
  const details = (b: BuildingKey): Node[] => {
    const def = BUILDINGS.find((x) => x.b === b)!;
    const why = blocked(b);
    const over = !why && cost(b) > p.cash;
    const out: Node[] = [
      h('div', { class: 'bp-det-title' }, def.name, h('span', { class: 'bp-cost' }, fmt(cost(b)))),
      h('p', null, h('em', null, 'Rivals: '), BUILDING_INFO[b].rival),
      h('p', null, h('em', null, 'You: '), BUILDING_INFO[b].owner),
    ];
    // Renovating: how the cost adds up (the building's price plus the swap fee).
    if (extra)
      out.push(
        h(
          'div',
          { class: 'bp-break' },
          h('span', null, 'Price ', h('b', null, fmt(def.cost))),
          h('span', null, '+ Swap ', h('b', null, fmt(extra))),
          h('span', { class: 'bp-sum' }, '= ', h('b', null, fmt(cost(b)))),
        ),
      );
    if (why) out.push(h('p', { class: 'bp-note bad' }, why));
    else if (over)
      out.push(h('p', { class: 'bp-note' }, 'More than your cash: sell at the end of your turn.'));
    return out;
  };
  for (const def of BUILDABLE)
    det.append(h('div', { class: 'bp-ghost', 'aria-hidden': 'true' }, ...details(def.b)));
  det.append(live);
  /**
   * Show a building's details in the panel, or the hint when none is picked or pointed at. New
   * details wave in letter by letter, like the rest of the bar's text; the first hint comes in
   * with the box itself, in the bar's own wave.
   */
  const describe = (b: BuildingKey | null, wave = true) => {
    clear(live);
    live.classList.toggle('empty', !b);
    if (!b) live.append(h('p', { class: 'bp-hint' }, empty));
    else live.append(...details(b));
    if (wave) waveText(live);
  };
  describe(null, false);
  const cards: HTMLButtonElement[] = BUILDABLE.map((def) => {
    const key = (def.b === 'star3' ? 'star0' : def.b === 'circus' ? 'circus0' : def.b) as PropKey;
    // How many more can go up on this board (renovating counts the building being replaced).
    const left = buildingsLeft(hud.G, def.b, renovating);
    const card = h(
      'button',
      {
        class: `bp-card ${blocked(def.b) ? 'off' : ''}`,
        'aria-label': `${def.name}, ${fmt(cost(def.b))}`,
        'aria-pressed': 'false',
      },
      h('img', { src: propIconURL(key, color), alt: '' }),
      // How many more may go up, as a dot per building the board allows (filled = still free).
      left == null
        ? null
        : h(
            'span',
            {
              class: `bp-left ${left ? '' : 'none'}`,
              role: 'img',
              'aria-label': `${left} of ${K.buildingLimit} left`,
              title: `${left} more can be built`,
            },
            ...Array.from({ length: K.buildingLimit }, (_, i) => h('i', { class: i < left ? 'on' : '' })),
          ),
      h('span', { class: 'bp-name' }, def.name),
      h('span', { class: 'bp-price' }, fmt(cost(def.b))),
    ) as HTMLButtonElement;
    card.onmouseenter = card.onfocus = () => describe(def.b);
    card.onmouseleave = card.onblur = () => describe(picked);
    card.onclick = () => {
      // A second tap on the chosen building builds it.
      if (picked === def.b && !blocked(def.b)) return hud.resolvePrompt(def.b);
      picked = def.b;
      for (const c of cards) c.setAttribute('aria-pressed', String(c === card));
      go.disabled = !!blocked(def.b);
      clear(go);
      go.append(buttonLabel(verb, `Cost ${fmt(cost(def.b))}`));
      go.setAttribute('aria-label', blocked(def.b) ? verb : `${verb} ${def.name}`);
      describe(def.b);
    };
    return card;
  });
  go.onclick = () => picked && !blocked(picked) && hud.resolvePrompt(picked);
  return hud.prompt<BuildingKey | null>(
    h(
      'div',
      { class: 'bp', style: `--pc:${color}` },
      title,
      h('div', { class: 'bp-cards', role: 'group', 'aria-label': 'Buildings' }, ...cards),
      h('div', { class: 'bp-panel' }, det, h('div', { class: 'bp-actions' }, skip, go)),
    ),
    [],
    p.color,
    'property',
  );
}

// ------------------------------------------------------------------ trades

// ------------------------------------------------------------------ auction / debt
