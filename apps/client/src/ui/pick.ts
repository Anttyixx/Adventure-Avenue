/**
 * Choosing properties on the board instead of from lists: auctions, renovations, debt sales,
 * trades (proposing, answering and counter-offers), the cannon target and the 5x buyout.
 * The candidates light up on the board; tapping one picks it, and a confirm step follows.
 */
import {
  buildingAvailable,
  BUILDABLE,
  K,
  PLAYER_COLORS,
  allies,
  canTradeWith,
  isProperty,
  owns,
  ownedSquares,
  squareFee,
  type BuildingKey,
  type DebtAsset,
  type GameState,
  type Player,
  type Square,
  type TradeOffer,
} from '@aa/engine';
import type { BoardView } from '../board';
import { shortName, squareName } from '../names';
import { buttonLabel, clear, fmt, h } from './dom';
import type { IconKind } from './log';
import type { Hud, PromptButton } from './hud';
import { suitIconURL, wildIconURL } from '../icons';
import { SHOP_TIERS, STAR3_TIERS, propertyIconURL, tierFor } from '../art';
import { portraitURL } from '../sprites';
import { stepper } from './stepper';
import { buildPrompt, stockModal } from './modals';

export interface PickCtx {
  hud: Hud;
  board: BoardView;
  G: GameState;
}

/** Light up `ids` and wait for a tap (or a button). Resolves null for the cancel button. */
export async function pickOnBoard<T = never>(
  { hud, board }: PickCtx,
  ids: number[],
  color: number,
  text: string | Node,
  extra: PromptButton<number | T | null>[] = [],
  opts: {
    labels?: Map<number, string>;
    cancel?: string;
    pins?: boolean;
    /** The tab's heading (then `text` goes in the bar), and the tab's icon. */
    tab?: string;
    kind?: IconKind;
  } = {},
): Promise<number | T | null> {
  board.setChoices(ids, PLAYER_COLORS[color], (id) => hud.resolvePrompt(id), undefined, {
    labels: opts.labels,
    pins: opts.pins,
  });
  const buttons: PromptButton<number | T | null>[] = [...extra];
  if (opts.cancel !== '') buttons.push({ label: opts.cancel ?? 'Cancel', value: null, secondary: true });
  const v = await hud.prompt<number | T | null>(text, buttons, color, opts.kind, opts.tab);
  board.clearChoices();
  return v;
}

/** The Buy button's answer while picking a shop to buy (square ids are never negative). */
const BUY_PICKED = -1;

/**
 * Buying a shop from a venture card (a rival's for 5x its value, `takeover`; or an unowned one):
 * tap a glowing shop on the board, then Buy in the action bar. Tapping another shop switches to
 * it. The bar never lists the shops. Resolves with the shop bought, or null for Skip.
 */
export async function buyOnBoard(
  { hud, board }: PickCtx,
  p: Player,
  options: number[],
  text: string,
  price: (id: number) => number,
  takeover: boolean,
  optional = true,
): Promise<number | null> {
  const G = hud.G;
  const labels = new Map(options.map((id) => [id, fmt(price(id))]));
  board.setChoices(options, PLAYER_COLORS[p.color], (id) => hud.resolvePrompt(id), undefined, { labels });
  let sel: number | null = null;
  for (;;) {
    board.highlight = sel == null ? [] : [sel];
    // Before a pick: what it is for in the tab, what to do in the bar.
    let body: string | HTMLElement = 'Each shop shows its price on the board.';
    if (sel != null) {
      const sq: Square = G.nodes[sel];
      const owner: Player | null = sq.owner >= 0 ? G.players[sq.owner] : null;
      const cost = price(sel);
      body =
        takeover && owner
          ? askFacts(`Buy out ${owner.name}'s ${shortName(G, sq)}?`, [
              ['Shop value', fmt(sq.value)],
              [`${owner.name} gets`, fmt(sq.value * K.buyoutOwnerX)],
              keepRow(p, cost),
            ])
          : askFacts(`Buy ${owner ? `${owner.name}'s ` : ''}${squareName(G, sq)}?`, [
              ['Rivals pay', fmt(feeIfOwned(G, sel, p.id))],
              keepRow(p, cost),
            ]);
    }
    const buttons: PromptButton<number | null>[] = [];
    // A takeover's main button is red, like the buyout on landing: it costs 5x the shop's value.
    if (sel != null)
      buttons.push({
        label: takeover ? 'Buy out' : 'Buy',
        sub: `Price ${fmt(price(sel))}`,
        value: BUY_PICKED,
        main: true,
        danger: takeover,
      });
    if (optional) buttons.push({ label: 'Skip', value: null, secondary: true });
    const v: number | null = await hud.prompt<number | null>(
      body,
      buttons,
      p.color,
      'property',
      sel == null ? text : undefined,
    );
    if (v === BUY_PICKED || v == null) {
      board.clearChoices();
      return v == null ? null : sel;
    }
    sel = v;
  }
}

/** Keep one square lit while a question about it is open. */
function spotlight(board: BoardView, id: number, color: number) {
  board.setChoices([id], PLAYER_COLORS[color], () => {}, undefined, { pins: true });
}

/** A small table of label / value rows for the options panel. */
export function factTable(rows: [string, string | Node, string?][]): HTMLElement {
  return h(
    'div',
    { class: 'facts' },
    ...rows.map(([k, v, cls]) =>
      h('div', { class: `fact ${cls ?? ''}` }, h('span', null, k), h('b', null, v)),
    ),
  );
}

function titled(title: string, ...rest: (Node | string)[]): HTMLElement {
  return h('div', { class: 'rich-body' }, h('div', { class: 'rich-title' }, title), ...rest);
}

/**
 * A question for the action bar: just the question, with the numbers that go with it (price,
 * value, cash...) as chips underneath.
 */
export function question(text: string, chips: [string, string | Node, string?][]): HTMLElement {
  return titled(text, factTable(chips));
}

/**
 * A question for the action bar with one small hint line instead of fact chips: the question goes
 * in the tab, and the hint (the one detail worth knowing, e.g. "Rivals will pay 85G here") sits in
 * small text right beside the buttons. The price itself goes on the main button (`sub`).
 * `lead` adds something before the hint (e.g. the red "In debt" box).
 */
export function ask(text: string, hint: (string | Node)[], ...lead: Node[]): HTMLElement {
  return titled(text, ...lead, h('span', { class: 'q-hint' }, ...hint));
}

/**
 * A question for the action bar with a few short facts beside the buttons, one per line (label
 * on the left, the amount in bold on the right), e.g. "Rivals pay 85G" / "You keep 1,200G". The
 * question goes in the tab; the price itself goes on the main button (`sub`).
 */
export function askFacts(text: string, rows: [string, string, string?][]): HTMLElement {
  return titled(
    text,
    h(
      'div',
      { class: 'q-facts' },
      ...rows.flatMap(([k, v, cls]) => [h('span', null, k), h('b', { class: cls ?? '' }, v)]),
    ),
  );
}

/** "You keep" after paying `cost`: red when it is more than the player's cash. */
export function keepRow(p: Player, cost: number): [string, string, string?] {
  return ['You keep', fmt(p.cash - cost), p.cash < cost ? 'bad' : undefined];
}

/** A bold part of a hint line (the number that matters). */
export const bold = (t: string) => h('b', null, t);

/**
 * The fee rivals would pay on a square if `pid` owned it (and, for a circus, at level `lv`):
 * the square is changed for the sum and put back straight after.
 */
export function feeIfOwned(G: GameState, sqId: number, pid: number, lv?: number): number {
  const sq = G.nodes[sqId];
  const keep = { owner: sq.owner, lv: sq.lv };
  sq.owner = pid;
  if (lv != null) sq.lv = lv;
  const fee = squareFee(G, sq);
  Object.assign(sq, keep);
  return fee;
}

// ------------------------------------------------------------ auction, renovate, debt

/**
 * Auctioning one of your properties: tap one of them on the board (each labeled with its value),
 * then Auction it in the action bar. Tapping another switches to it. Resolves with the property,
 * or null for Cancel.
 */
export async function auctionOnBoard(ctx: PickCtx, p: Player): Promise<number | null> {
  const { G, hud, board } = ctx;
  const mine = ownedSquares(G, p.id).filter(isProperty);
  const labels = new Map(mine.map((s) => [s.id, fmt(s.value)]));
  board.setChoices(
    mine.map((s) => s.id),
    PLAYER_COLORS[p.color],
    (id) => hud.resolvePrompt(id),
    undefined,
    { labels },
  );
  let sel: number | null = null;
  for (;;) {
    board.highlight = sel == null ? [] : [sel];
    const sq: Square | null = sel != null ? G.nodes[sel] : null;
    const body: string | HTMLElement = sq
      ? ask(`Auction your ${squareName(G, sq)}?`, ['Everyone can bid. The highest bid goes to you'])
      : 'Pick one of your properties on the board.';
    const buttons: PromptButton<number | null>[] = [];
    if (sq)
      buttons.push({ label: 'Auction it', sub: `Starts at ${fmt(sq.value)}`, value: BUY_PICKED, main: true });
    buttons.push({ label: 'Cancel', value: null, secondary: true });
    const v: number | null = await hud.prompt<number | null>(
      body,
      buttons,
      p.color,
      'money',
      sq ? undefined : 'Pick a property to auction',
    );
    if (v === BUY_PICKED || v == null) {
      board.highlight = [];
      board.clearChoices();
      return v == null ? null : sel;
    }
    sel = v;
  }
}

export async function renovateOnBoard(
  ctx: PickCtx,
  p: Player,
): Promise<{ sq: number; b: BuildingKey } | null> {
  const { G, hud } = ctx;
  const plots = ownedSquares(G, p.id).filter((s) => s.t === 'plot' && s.b);
  for (;;) {
    const id = await pickOnBoard(
      ctx,
      plots.map((s) => s.id),
      p.color,
      'Pick a building you want to renovate.',
      [],
      { tab: 'Renovate a building', kind: 'property' },
    );
    if (id == null) return null;
    const sq = G.nodes[id as number];
    spotlight(ctx.board, sq.id, p.color);
    const options = BUILDABLE.filter(
      (b) => b.b !== sq.b && b.cost + K.renovate <= p.cash && buildingAvailable(G, b.b, sq.id),
    ).map(({ b, cost }) => ({
      b,
      cost,
    }));
    const b = await buildPrompt(
      hud,
      p,
      options,
      `Renovate your ${shortName(G, sq)} into what?`,
      K.renovate,
      sq.id,
    );
    ctx.board.clearChoices();
    if (b) return { sq: sq.id, b };
  }
}

/**
 * In debt: equal ways out, so no button is gold: Sell property (then pick one on the board;
 * picking a lit property works straight away too), Sell stock (with what all your stock is worth
 * under it) and Trade (propose a trade to a player not yet asked during this debt).
 */
export async function debtOnBoard(
  ctx: PickCtx,
  p: Player,
  assets: DebtAsset[],
  trade: number[] = [],
): Promise<number | { d: number; n: number } | { trade: TradeOffer }> {
  const { G, hud, board } = ctx;
  const squares = assets.map((a, i) => ({ a, i })).filter(({ a }) => a.kind === 'square');
  const stocks = assets.map((a, i) => ({ a, i })).filter(({ a }) => a.kind === 'stock');
  const labels = new Map(squares.map(({ a }) => [a.id, `+${fmt(a.amount)}`]));
  const ids = squares.map(({ a }) => a.id);
  // The debt is the one red box in the bar; it pulses to catch the eye.
  const owed = () => h('div', { class: 'q-debt' }, h('span', null, 'You owe'), h('b', null, fmt(-p.cash)));
  for (;;) {
    const stockValue = stocks.reduce((sum, { a }) => sum + a.amount, 0);
    let v: number | 'stock' | 'prop' | 'trade' | null;
    const ways = (ids.length ? 1 : 0) + (stocks.length ? 1 : 0) + (trade.length ? 1 : 0);
    if (ways > 1)
      v = await pickOnBoard<'stock' | 'prop' | 'trade'>(
        ctx,
        ids,
        p.color,
        ask('Pay off your debt', [], owed()),
        [
          ...(trade.length ? [{ label: 'Trade', sub: 'Ask a player', value: 'trade' as const }] : []),
          ...(stocks.length
            ? [{ label: 'Sell stock', sub: `Worth ${fmt(stockValue)}`, value: 'stock' as const }]
            : []),
          ...(ids.length
            ? [{ label: 'Sell property', sub: 'Pick on the board', value: 'prop' as const }]
            : []),
        ],
        { labels, cancel: '' },
      );
    else v = stocks.length ? 'stock' : ids.length ? 'prop' : 'trade';
    if (v === 'trade') {
      board.clearChoices();
      const offer = await tradeOnBoard(ctx, p, undefined, false, false, trade);
      if (offer) return { trade: offer };
      continue;
    }
    if (v === 'prop') {
      // Pick a property: Back returns to the two choices (when there is stock to sell instead).
      v = (await pickOnBoard(
        ctx,
        ids,
        p.color,
        ask(
          'Sell a property',
          ['Pick one on the board. It sells for ', bold(`${K.debtSale * 100}%`), ' of its value'],
          owed(),
        ),
        [],
        { labels, cancel: ways > 1 ? 'Back' : '' },
      )) as number | null;
    }
    if (v === 'stock') {
      // Any number of shares from any district, one sale at a time until cash is back to 0+.
      const r = await stockModal(hud, G, p, 'sell');
      if (r && r.n > 0) return r;
      continue;
    }
    if (v == null) continue;
    const pick = squares.find(({ a }) => a.id === v)!;
    spotlight(board, pick.a.id, p.color);
    const left = -(p.cash + pick.a.amount);
    const ok = await hud.prompt(
      ask(
        `Sell your ${shortName(G, G.nodes[pick.a.id])}?`,
        left > 0 ? ['Debt left after: ', bold(fmt(left))] : ['That pays off your debt'],
      ),
      [
        { label: 'Pick another', value: false, secondary: true },
        { label: 'Sell it', sub: `You get +${fmt(pick.a.amount)}`, value: true, main: true },
      ],
      p.color,
      'money',
    );
    board.clearChoices();
    if (ok) return pick.i;
  }
}

// ------------------------------------------------------------ buyout and cannon

export function buyoutPrompt(ctx: PickCtx, p: Player, sqId: number, price: number): Promise<boolean> {
  const { G, hud } = ctx;
  const sq = G.nodes[sqId];
  const owner = G.players[sq.owner];
  return hud.prompt(
    askFacts(`Buy out ${owner.name}'s ${shortName(G, sq)}?`, [
      ['Shop value', fmt(sq.value)],
      [`${owner.name} gets`, fmt(sq.value * K.buyoutOwnerX)],
      keepRow(p, price),
    ]),
    [
      { label: 'No thanks', value: false, secondary: true },
      { label: 'Buy out', sub: `Price ${fmt(price)}`, value: true, main: true, danger: true },
    ],
    p.color,
    'property',
  );
}

/** Passing a motel: stop here, or keep moving. */
export function motelPrompt(
  ctx: PickCtx,
  p: Player,
  sqId: number,
  fee: number,
  left: number,
): Promise<boolean> {
  const { G, hud, board } = ctx;
  const sq = G.nodes[sqId];
  const mine = owns(G, sq.owner, p.id);
  spotlight(board, sqId, p.color);
  return hud
    .prompt(
      ask(mine ? 'Check in at your motel?' : `Check in at ${G.players[sq.owner].name}'s motel?`, [
        'Ends your turn. ',
        bold(`+${left} spaces`),
        ' on your next roll',
      ]),
      [
        { label: 'Check in', sub: fee > 0 ? `Fee ${fmt(fee)}` : 'Free', value: true },
        { label: 'Keep moving', value: false, main: true },
      ],
      p.color,
      'property',
    )
    .finally(() => board.clearChoices());
}

/** Cannon or Swap square: tap a player on the board, then confirm. */
export async function cannonOnBoard(
  ctx: PickCtx,
  p: Player,
  options: number[],
  kind: 'cannon' | 'swap' = 'cannon',
): Promise<number> {
  const { G, hud, board } = ctx;
  const words =
    kind === 'swap'
      ? {
          tab: 'Swap!',
          title: 'Pick the player you want to trade places with.',
          which: 'Swap with which player?',
          go: 'Swap with',
        }
      : {
          tab: 'The cannon!',
          title: 'Pick the player you want to fly to.',
          which: 'Fly to which player?',
          go: 'Fly to',
        };
  for (;;) {
    const nodes = [...new Set(options.map((id) => G.players[id].node))];
    const labels = new Map(
      nodes.map((n) => [
        n,
        options
          .filter((id) => G.players[id].node === n)
          .map((id) => G.players[id].name)
          .join(' & '),
      ]),
    );
    const node = (await pickOnBoard(ctx, nodes, p.color, words.title, [], {
      labels,
      cancel: '',
      tab: words.tab,
      kind: 'move',
    })) as number;
    const here = options.filter((id) => G.players[id].node === node);
    spotlight(board, node, p.color);
    const target = await hud.prompt<number | null>(
      here.length > 1 ? words.which : `${words.go} ${G.players[here[0]].name}?`,
      [
        ...here.map((id) => ({
          label: here.length > 1 ? G.players[id].name : `${words.go} ${G.players[id].name}`,
          value: id,
          main: here.length === 1,
        })),
        { label: 'Pick another', value: null, secondary: true },
      ],
      p.color,
    );
    board.clearChoices();
    if (target != null) return target;
  }
}

// ------------------------------------------------------------ trades

/** Each square's owner color: a trade's Give / Get labels are bordered in whoever owns it now. */
function ownerColors(G: GameState, ids: number[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const id of ids) {
    const owner = G.players[G.nodes[id].owner];
    if (owner) out.set(id, PLAYER_COLORS[owner.color]);
  }
  return out;
}

const SUIT_LABELS = ['Spade', 'Heart', 'Diamond', 'Club'];

/**
 * A property in a trade: a chip with its district color down the left, its picture, short name
 * and value. Tapping an editable one takes it out of the trade.
 */
function tradeChip(G: GameState, id: number, onRemove?: () => void): HTMLElement {
  const sq = G.nodes[id];
  const dc = G.districts[sq.d]?.color ?? '#9aa3b8';
  const star3 = sq.b === 'star3';
  const art =
    sq.t === 'shop' || star3
      ? h('img', {
          class: 'tx-art',
          src: propertyIconURL(
            star3 ? 'star3' : 'shop',
            tierFor(sq.value, star3 ? STAR3_TIERS : SHOP_TIERS),
            dc,
          ),
          alt: '',
        })
      : null;
  return h(
    onRemove ? 'button' : 'span',
    {
      class: 'tx-chip',
      style: `--dc:${dc}`,
      title: onRemove ? `${squareName(G, sq)}: tap to take it out` : squareName(G, sq),
      onclick: onRemove ?? null,
    },
    art,
    h('span', { class: 'tx-chip-name' }, shortName(G, sq)),
    h('span', { class: 'tx-chip-val' }, fmt(sq.value)),
  );
}

/**
 * Team trades: a player's four suits under their name, drawn bare like on the player cards, with
 * their Suit Yourself cards first when they have any. A suit in the trade (and the card, once any
 * are) lifts with a white glow; a suit the other teammate already holds is grey and can't be
 * picked; a suit the player lacks is the empty outline. The card shows how many are in the trade
 * as a number on its corner (none: no number). With `edit`, tapping a suit adds or removes it,
 * and each tap on the card adds one more, back to none once all of them are in.
 */
function suitRow(
  who: Player,
  other: Player,
  picked: Iterable<number>,
  wild: number,
  edit?: { toggle(i: number): void; tapWild(): void },
): HTMLElement {
  const inTrade = new Set(picked);
  const suits = [0, 1, 2, 3].map((i) => {
    const held = who.suits[i];
    const blocked = held && other.suits[i] && !inTrade.has(i);
    const on = inTrade.has(i);
    const state = !held ? 'none' : blocked ? 'blocked' : on ? 'on' : '';
    const why = !held
      ? `${who.name} has no ${SUIT_LABELS[i].toLowerCase()}`
      : blocked
        ? `${other.name} already has a ${SUIT_LABELS[i].toLowerCase()}`
        : edit
          ? `${SUIT_LABELS[i]}: tap to ${on ? 'take it out' : 'add it'}`
          : SUIT_LABELS[i];
    const live = !!edit && held && !blocked;
    return h(
      live ? 'button' : 'span',
      {
        class: `tx-s ${state}`,
        title: why,
        'aria-pressed': live ? String(on) : null,
        onclick: live ? () => edit!.toggle(i) : null,
      },
      h('img', { src: suitIconURL(i, held), alt: SUIT_LABELS[i] }),
    );
  });
  const card = who.wild
    ? h(
        edit ? 'button' : 'span',
        {
          class: `tx-s wild ${wild ? 'on' : ''}`,
          title: edit
            ? `Suit Yourself cards: ${wild} of ${who.wild} in the trade. Tap to add one more.`
            : `${wild} Suit Yourself card${wild === 1 ? '' : 's'} in the trade`,
          'aria-label': `Suit Yourself cards in the trade: ${wild} of ${who.wild}`,
          onclick: edit ? () => edit.tapWild() : null,
        },
        h('img', { src: wildIconURL(), alt: '' }),
        wild ? h('span', { class: 'tx-n' }, String(wild)) : null,
      )
    : null;
  return h('div', { class: `tx-suits ${card ? 'tight' : ''}` }, card, ...suits);
}

/** What a side of a trade is worth: its cash and the values of its properties. */
const sideWorth = (G: GameState, ids: Iterable<number>, cash: number) =>
  cash + [...ids].reduce((sum, id) => sum + G.nodes[id].value, 0);

/**
 * One side of a trade, an inset card with the player's color down its left edge: their face,
 * "You give" and what the side is worth; between teammates their suit row (`suitRow`); then cash;
 * then the properties as chips (or a dashed hint while there are none; offers, with no `empty`,
 * leave the row out).
 */
function tradeSide(
  who: Player,
  label: string,
  parts: {
    cash: HTMLElement | null;
    suits?: HTMLElement | null;
    props: HTMLElement[];
    empty?: string;
    worth: number;
  },
): HTMLElement {
  return h(
    'div',
    { class: 'tx-side', style: `--pc:${PLAYER_COLORS[who.color]}` },
    h(
      'div',
      { class: 'tx-head' },
      h('img', { class: 'tx-face', src: portraitURL(who.ch), alt: '' }),
      h('span', { class: 'tx-who' }, label),
      h('span', { class: 'tx-worth', title: 'Cash and property values on this side' }, fmt(parts.worth)),
    ),
    parts.suits ?? null,
    parts.cash ? h('div', { class: 'tx-line' }, parts.cash) : null,
    parts.props.length || parts.empty
      ? h(
          'div',
          { class: 'tx-props' },
          ...(parts.props.length ? parts.props : [h('span', { class: 'tx-empty' }, parts.empty)]),
        )
      : null,
  );
}

/** What one side of an offer gives, read-only (answering or watching). */
function offerSide(
  G: GameState,
  who: Player,
  other: Player,
  label: string,
  ids: number[],
  cash: number,
  suits: number[] | undefined,
  wild: number | undefined,
): HTMLElement {
  return tradeSide(who, label, {
    cash: cash ? h('span', { class: 'tx-chip cash' }, h('span', { class: 'tx-chip-val' }, fmt(cash))) : null,
    // Teammates: the suit row, with what is in the trade lit.
    suits: allies(G, who, other) ? suitRow(who, other, suits ?? [], wild ?? 0) : null,
    props: ids.map((id) => tradeChip(G, id)),
    worth: sideWorth(G, ids, cash),
  });
}

/** The two arrows between the sides of a trade (a line icon, like the rest of the interface). */
function swapMark(): HTMLElement {
  const el = h('span', { class: 'tx-swap', 'aria-hidden': 'true' });
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/></svg>';
  return el;
}

/** What a trade is worth to the one answering, for the line under Accept. */
function gainText(n: number): string {
  return n >= 0 ? `You gain +${fmt(n)}` : `You lose ${fmt(-n)}`;
}

/** The trade bar's buttons (its title is in the tab above the bar). */
function tradeEnd(btns: HTMLElement): HTMLElement {
  return h('div', { class: 'tx-end' }, btns);
}

/**
 * Build a trade in the action bar: pick the partner, then the board pulls back to show every
 * square, with everything but the two players' properties dimmed. Tapping a property adds it
 * (or takes it out); the bar shows the two sides with an arrow mark between them (you on the
 * left): each with (teammates) its suit row, its cash and its properties. `fixed`
 * locks the partner (counter-offers, prefilled with `start`). `team` is Partners' Team trade:
 * the partner is the player's teammate.
 */
export async function tradeOnBoard(
  ctx: PickCtx,
  p: Player,
  start?: TradeOffer,
  fixed = false,
  team = false,
  only?: number[],
): Promise<TradeOffer | null> {
  const { G, hud, board } = ctx;
  // Rivals for Trade; the teammate for Team trade (Partners). In debt, `only` lists who is left.
  const partners = G.players.filter((q) =>
    only ? only.includes(q.id) : canTradeWith(G, p, q) && allies(G, p, q) === team,
  );
  let partner = start ? G.players[start.to] : partners.length === 1 && team ? partners[0] : null;
  if (!partner) {
    const id = await hud.prompt<number | null>(
      'Trade with who?',
      [
        ...partners.map((q) => ({ label: q.name, value: q.id })),
        { label: 'Cancel', value: null, secondary: true },
      ],
      p.color,
    );
    if (id == null) return null;
    partner = G.players[id];
  }
  const q = partner;
  const give = new Set(start?.give ?? []);
  const get = new Set(start?.get ?? []);
  let cashGive = start?.cashGive ?? 0;
  let cashGet = start?.cashGet ?? 0;
  // Partners teammates may also pass suits and Suit Yourself cards.
  const mates = allies(G, p, q);
  const suitsGive = new Set(start?.suitsGive ?? []);
  const suitsGet = new Set(start?.suitsGet ?? []);
  let wildGive = start?.wildGive ?? 0;
  let wildGet = start?.wildGet ?? 0;
  const ids = [...ownedSquares(G, p.id), ...ownedSquares(G, q.id)].filter(isProperty).map((s) => s.id);

  const body = h('div', { class: `trade-bar ${mates ? 'team' : ''}` });
  const send = h(
    'button',
    { class: 'btn main' },
    fixed ? 'Send' : mates ? 'Send' : 'Propose',
  ) as HTMLButtonElement;
  const valid = () =>
    give.size + get.size + suitsGive.size + suitsGet.size > 0 ||
    cashGive > 0 ||
    cashGet > 0 ||
    wildGive > 0 ||
    wildGet > 0;
  /** After a stepper moves: the main button and what each side is worth, without redrawing the bar
   * (a held stepper button must stay the same element). */
  const refresh = () => {
    send.disabled = !valid();
    const [mine, theirs] = body.querySelectorAll('.tx-worth');
    if (mine) mine.textContent = fmt(sideWorth(G, give, cashGive));
    if (theirs) theirs.textContent = fmt(sideWorth(G, get, cashGet));
  };
  /**
   * Partners: a side's suit row (`suitRow`): tapping a suit adds or removes it, and each tap on
   * the Suit Yourself card adds one more, back to none once all of them are in.
   */
  const cardPicker = (
    who: Player,
    other: Player,
    set: Set<number>,
    wild: number,
    setWild: (n: number) => void,
  ): HTMLElement | null =>
    mates
      ? suitRow(who, other, set, wild, {
          toggle: (i) => {
            if (set.has(i)) set.delete(i);
            else set.add(i);
            draw();
          },
          tapWild: () => {
            setWild(wild >= who.wild ? 0 : wild + 1);
            draw();
          },
        })
      : null;
  const lightBoard = () => {
    const labels = new Map<number, string>();
    for (const id of give) labels.set(id, mates ? 'Send' : 'Give');
    for (const id of get) labels.set(id, 'Get');
    board.setChoices(ids, PLAYER_COLORS[p.color], toggle, undefined, {
      labels,
      labelColors: ownerColors(G, ids),
      pins: false,
    });
  };
  const toggle = (id: number) => {
    const set = owns(G, G.nodes[id].owner, p.id) ? give : get;
    if (set.has(id)) set.delete(id);
    else set.add(id);
    lightBoard();
    draw();
  };
  const side = (
    who: Player,
    label: string,
    set: Set<number>,
    cash: number,
    setCash: (v: number) => void,
    suits: HTMLElement | null,
  ) => {
    const has = ownedSquares(G, who.id).some(isProperty);
    return tradeSide(who, label, {
      cash: stepper({
        value: cash,
        min: 0,
        max: Math.max(0, who.cash),
        step: 50,
        label: who === p ? 'cash you give' : `cash ${who.name} gives`,
        onChange: (v) => (setCash(v), refresh()),
      }).el,
      suits,
      props: [...set].map((id) => tradeChip(G, id, () => toggle(id))),
      empty: has ? `Pick ${who === p ? 'your' : `${who.name}'s`} shops on the board` : 'No properties',
      worth: sideWorth(G, set, cash),
    });
  };
  const draw = () => {
    clear(body);
    send.disabled = !valid();
    body.append(
      h(
        'div',
        { class: 'tx-sides' },
        side(
          p,
          mates ? 'You send' : 'You give',
          give,
          cashGive,
          (v) => (cashGive = v),
          cardPicker(p, q, suitsGive, wildGive, (n) => (wildGive = n)),
        ),
        swapMark(),
        side(
          q,
          mates ? `${q.name} sends` : `${q.name} gives`,
          get,
          cashGet,
          (v) => (cashGet = v),
          cardPicker(q, p, suitsGet, wildGet, (n) => (wildGet = n)),
        ),
      ),
      // Propose (or Send) over Cancel, the main one a little bigger.
      tradeEnd(
        h(
          'div',
          { class: 'tb-btns row' },
          h(
            'div',
            { class: 'tb-stack propose' },
            send,
            h('button', { class: 'btn ghost', onclick: () => hud.resolvePrompt(null) }, 'Cancel'),
          ),
        ),
      ),
    );
  };
  send.onclick = () =>
    valid() &&
    hud.resolvePrompt({
      from: p.id,
      to: q.id,
      give: [...give],
      get: [...get],
      cashGive,
      cashGet,
      ...(suitsGive.size ? { suitsGive: [...suitsGive] } : {}),
      ...(suitsGet.size ? { suitsGet: [...suitsGet] } : {}),
      ...(wildGive ? { wildGive } : {}),
      ...(wildGet ? { wildGet } : {}),
    });
  board.overviewHold = true;
  lightBoard();
  draw();
  const offer = await hud.prompt<TradeOffer | null>(
    body,
    [],
    p.color,
    'money',
    fixed ? `Counter-offer to ${q.name}` : `${mates ? 'Team trade' : 'Trade'} with ${q.name}`,
  );
  board.clearChoices();
  board.overviewHold = false;
  return offer;
}

/**
 * Someone else is deciding on a trade: everyone else sees the terms on the table (what each side
 * gives, labelled on the board) without any buttons, and who is deciding. Returns a function that
 * takes it down once they have answered.
 */
export function watchTradeOnBoard(ctx: PickCtx, o: TradeOffer): () => void {
  const { G, hud, board } = ctx;
  const a = G.players[o.from];
  const b = G.players[o.to];
  const team = allies(G, a, b);
  const body = h(
    'div',
    { class: `trade-bar watching ${team ? 'team' : ''}` },
    h(
      'div',
      { class: 'tx-sides' },
      offerSide(G, a, b, `${a.name} gives`, o.give, o.cashGive, o.suitsGive, o.wildGive),
      swapMark(),
      offerSide(G, b, a, `${b.name} gives`, o.get, o.cashGet, o.suitsGet, o.wildGet),
    ),
    tradeEnd(h('div', { class: 'tb-waiting' }, `${b.name} is deciding…`)),
  );
  const labels = new Map<number, string>();
  for (const id of o.give) labels.set(id, `${a.name} gives`);
  for (const id of o.get) labels.set(id, `${b.name} gives`);
  board.setChoices([...o.give, ...o.get], PLAYER_COLORS[a.color], () => {}, undefined, {
    labels,
    labelColors: ownerColors(G, [...o.give, ...o.get]),
    pins: false,
    fit: false,
  });
  let open = true;
  void hud.prompt(
    body,
    [],
    b.color,
    'money',
    `${a.name} offers ${b.name} a ${team ? 'team trade' : 'trade'}`,
  );
  return () => {
    if (!open) return;
    open = false;
    hud.resolvePrompt(null);
    board.clearChoices();
  };
}

/**
 * Answer an offer in the action bar: what each side gives, with the properties labelled on the
 * zoomed-out board. Accept, decline, or send back different terms.
 */
export async function answerTradeOnBoard(
  ctx: PickCtx,
  o: TradeOffer,
  canCounter: boolean,
): Promise<boolean | { counter: TradeOffer }> {
  const { G, hud, board } = ctx;
  const a = G.players[o.from];
  const b = G.players[o.to];
  const team = allies(G, a, b);
  const body = h(
    'div',
    { class: `trade-bar ${team ? 'team' : ''}` },
    h(
      'div',
      { class: 'tx-sides' },
      offerSide(G, a, b, 'You get', o.give, o.cashGive, o.suitsGive, o.wildGive),
      swapMark(),
      offerSide(G, b, a, 'You give', o.get, o.cashGet, o.suitsGet, o.wildGet),
    ),
    tradeEnd(
      h(
        'div',
        { class: 'tb-btns row' },
        canCounter
          ? h('button', { class: 'btn', onclick: () => hud.resolvePrompt('counter') }, 'Counter')
          : null,
        // Accept stacked over Decline, the same width. Accept shows what the deal is worth to you
        // (what you get, less what you give).
        h(
          'div',
          { class: 'tb-stack answer' },
          h(
            'button',
            { class: 'btn main two', onclick: () => hud.resolvePrompt('yes') },
            buttonLabel(
              'Accept',
              gainText(sideWorth(G, o.give, o.cashGive) - sideWorth(G, o.get, o.cashGet)),
            ),
          ),
          h('button', { class: 'btn no', onclick: () => hud.resolvePrompt('no') }, 'Decline'),
        ),
      ),
    ),
  );
  const labels = new Map<number, string>();
  for (const id of o.give) labels.set(id, 'You get');
  for (const id of o.get) labels.set(id, 'You give');
  board.overviewHold = true;
  board.setChoices([...o.give, ...o.get], PLAYER_COLORS[a.color], () => {}, undefined, {
    labels,
    labelColors: ownerColors(G, [...o.give, ...o.get]),
    pins: false,
  });
  const v = await hud.prompt<'yes' | 'no' | 'counter'>(
    body,
    [],
    b.color,
    'money',
    `${team ? 'Team trade' : 'Trade'} offer from ${a.name}`,
  );
  board.clearChoices();
  board.overviewHold = false;
  if (v === 'yes') return true;
  if (v === 'no') return false;
  // Counter-offer: start from the same deal seen from this side, then edit it.
  const counter = await tradeOnBoard(
    ctx,
    b,
    {
      from: b.id,
      to: a.id,
      give: o.get,
      get: o.give,
      cashGive: o.cashGet,
      cashGet: o.cashGive,
      suitsGive: o.suitsGet,
      suitsGet: o.suitsGive,
      wildGive: o.wildGet,
      wildGet: o.wildGive,
    },
    true,
  );
  return counter ? { counter } : false;
}
