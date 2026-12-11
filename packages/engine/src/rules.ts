/**
 * Derived values and pure state helpers. Nothing here asks for a decision or talks to the UI.
 */
import { K } from './constants';
import type { GameState, Market, Player, Square, BuildingKey, Stats } from './types';

export const ceil5 = (n: number) => Math.ceil(n / 5) * 5;

/** True when a square counts as a shop for fees, expansion, salary and stock price. */
export function isShopLike(sq: Square): boolean {
  return sq.t === 'shop' || (sq.t === 'plot' && sq.b === 'star3');
}

/** True for any property square that can be owned. */
export function isProperty(sq: Square): boolean {
  return sq.t === 'shop' || sq.t === 'plot';
}

/**
 * Whether property owned by `owner` counts as `pid`'s: their own, or in teams games with a shared
 * wallet (`G.sharedCash`) their teammate's too. Teammates then share everything, like one player.
 */
export function owns(G: GameState, owner: number, pid: number): boolean {
  if (owner < 0 || pid < 0) return false;
  if (owner === pid) return true;
  if (!G.sharedCash) return false;
  const a = G.players[owner];
  const b = G.players[pid];
  return !!a && !!b && a.team != null && a.team === b.team;
}

/**
 * Whether property owned by `owner` counts as `pid`'s in a district (its count, domination and
 * expansion): what `pid` owns (`owns`), and in teams games where each teammate keeps their own
 * money (`G.ownWallets`) their teammate's too, so a team builds districts together while each
 * shop stays its buyer's.
 */
export function districtCounts(G: GameState, owner: number, pid: number): boolean {
  if (owns(G, owner, pid)) return true;
  return !!G.ownWallets && owner >= 0 && pid >= 0 && allies(G, owner, pid);
}

/** How many of district (group) `g`'s properties count as `pid`'s (see `districtCounts`). */
export function ownedCount(G: GameState, pid: number, g: number): number {
  if (g < 0) return 0;
  return G.groups[g].filter((id) => districtCounts(G, G.nodes[id].owner, pid)).length;
}

/** Whether every property of district `g` counts as `pid`'s (see `districtCounts`). */
export function dominated(G: GameState, pid: number, g: number): boolean {
  if (g < 0) return false;
  const grp = G.groups[g];
  return grp.length >= 2 && grp.every((id) => districtCounts(G, G.nodes[id].owner, pid));
}

/** A player's tracked stat, 0 for games saved before it was tracked. */
export function stat(p: Player, key: keyof Stats): number {
  return p.stats[key] ?? 0;
}

/** Add to a player's tracked stat (or keep the larger, with `max`). */
export function addStat(p: Player, key: keyof Stats, n: number, max = false) {
  p.stats[key] = max ? Math.max(stat(p, key), n) : stat(p, key) + n;
}

export function isClosed(p: Player): boolean {
  return p.onBreak || p.closed;
}

/** Base used for max value: plots with a 3-Star Shop use the building cost. */
export function shopBase(sq: Square): number {
  return sq.t === 'plot' ? K.star3Cost : sq.base;
}

export function maxValue(G: GameState, sq: Square): number {
  if (sq.owner < 0) return shopBase(sq);
  const k = Math.min(4, ownedCount(G, sq.owner, sq.g));
  return Math.round(shopBase(sq) * (1 + k) * (dominated(G, sq.owner, sq.g) ? K.domMax : 1));
}

export function investRoom(G: GameState, sq: Square): number {
  return Math.max(0, maxValue(G, sq) - sq.value);
}

/** Shop fee a rival would pay right now, ignoring closures. */
export function shopFee(G: GameState, sq: Square): number {
  if (sq.owner < 0) return 0;
  const owner = G.players[sq.owner];
  const k = Math.min(4, ownedCount(G, sq.owner, sq.g));
  const dom = dominated(G, sq.owner, sq.g) ? K.domFee : 1;
  return ceil5(sq.value * K.feeRate * K.mult[k] * dom * feeBoost(G, owner));
}

/** Fee for any owned square as shown on the board label. Tax Office returns 0 (it depends on the payer). */
export function squareFee(G: GameState, sq: Square, payer?: Player): number {
  if (sq.owner < 0) return 0;
  const owner = G.players[sq.owner];
  if (sq.t === 'shop') return shopFee(G, sq);
  switch (sq.b) {
    case 'star3':
      return shopFee(G, sq);
    case 'checkpoint':
      return ceil5(sq.toll * feeBoost(G, owner));
    case 'circus':
      return ceil5(K.circus[sq.lv] * feeBoost(G, owner));
    case 'balloon':
      return ceil5(K.balloonFee * feeBoost(G, owner));
    case 'home':
      return ceil5(K.homeFee * owner.level * feeBoost(G, owner));
    case 'motel':
      return ceil5(K.motelFee * feeBoost(G, owner));
    case 'tax':
      return payer ? ceil5(Math.max(0, netWorth(G, payer)) * K.taxRate) : 0;
    default:
      return 0;
  }
}

/** The stock market state, filled in with defaults for games saved before it existed. */
export function market(G: GameState): Market {
  const n = G.districts.length;
  G.market ??= {
    vol: new Array(n).fill(1),
    cut: new Array(n).fill(0),
    sold: new Array(n).fill(0),
    turnCut: new Array(n).fill(0),
  };
  const m = G.market;
  // Saves from before the sell-off rework counted whole 5% dents.
  m.cut ??= (m.dents ?? new Array(n).fill(0)).map((x) => x * 0.05);
  m.turnCut ??= new Array(n).fill(0);
  return m;
}

/** Total shares of a district held by all players (a shared team's shares counted once). */
export function sharesHeld(G: GameState, d: number): number {
  return G.players.reduce((s, p) => s + (walletHead(G, p) ? (p.shares[d] ?? 0) : 0), 0);
}

/** True when the game uses dynamic stocks (games saved before the choice are classic). */
export function dynamicStocks(G: GameState): boolean {
  return G.stocks === 'dynamic';
}

/** How much selling `sold` shares of one district in a turn dents its price (0 below K.sellOff). */
export function sellOffCut(sold: number): number {
  if (sold < K.sellOff) return 0;
  return (K.dent * (1 - Math.pow(K.dentDecay, sold / K.sellOff))) / (1 - K.dentDecay);
}

/** A district's confidence: 1, less what sell-offs have cut and buyers have not yet repaired. */
export function confidence(G: GameState, d: number): number {
  if (!dynamicStocks(G)) return 1;
  return Math.max(K.confMin, 1 - market(G).cut[d]);
}

/**
 * What a district's shops are worth per share, before the multiplier. Classic: the shops' average
 * value x K.stockRate. Dynamic: their average base value x K.stockRate plus their average growth
 * (value above base) x K.growthRate, so growth moves the stock more gently than base value.
 */
export function districtWorth(G: GameState, d: number): number {
  const shops = G.nodes.filter((s) => s.d === d && isShopLike(s));
  if (!shops.length) return 0;
  const avg = shops.reduce((s, q) => s + q.value, 0) / shops.length;
  if (!dynamicStocks(G)) return avg * K.stockRate;
  const base = shops.reduce((s, q) => s + shopBase(q), 0) / shops.length;
  return base * K.stockRate + (avg - base) * K.growthRate;
}

/**
 * The exact share price (before rounding): the district's worth times the multiplier and, with
 * dynamic stocks, confidence and the demand boost from `held` shares held.
 */
export function stockPriceExact(G: GameState, d: number, held = sharesHeld(G, d)): number {
  const worth = districtWorth(G, d);
  if (!worth) return 1;
  if (!dynamicStocks(G)) return Math.max(1, worth * G.factor[d]);
  const m = market(G);
  const boost = shareBoost(held, m.vol[d]);
  // The offset is a fixed shift: buying, sell-offs and cards move the price as they would
  // without it, just from a lower start. Never below the minimum share price.
  return Math.max(K.sharePriceMin, worth * G.factor[d] * confidence(G, d) * boost - (m.offset?.[d] ?? 0));
}

/**
 * Each district's starting price offset (whole gold, subtracted all game): the cheapest
 * district's shares start at K.shareStartMin, the most expensive at K.shareStartMax, and the rest
 * in between in line with their shops' average value. Call at the start of a game, before any
 * shop grows. Districts without shops get 0; when all districts are worth the same, all start
 * at the minimum.
 */
export function shareOffsets(G: GameState): number[] {
  const worth = G.districts.map((_, d) => districtWorth(G, d));
  const known = worth.filter((w) => w > 0);
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  return worth.map((w) => {
    if (w <= 0) return 0;
    const k = hi > lo ? (w - lo) / (hi - lo) : 0;
    return Math.round(w - (K.shareStartMin + k * (K.shareStartMax - K.shareStartMin)));
  });
}

/** Dynamic stocks' demand boost (1 = none) for `held` shares held at volatility `vol`. */
export function shareBoost(held: number, vol: number): number {
  return 1 + K.shareSlope * Math.max(0, held) * vol;
}

/** The listed share price, in whole coins. */
export function stockPrice(G: GameState, d: number): number {
  return Math.max(1, Math.round(stockPriceExact(G, d)));
}

/**
 * The whole-coin price per share for trading `n` shares. Classic: the listed price. Dynamic: the
 * average of the price before and after the trade (so no one profits from moving it themselves),
 * rounded, and never below the listed price when buying or above it when selling. Small trades
 * barely move the price, so they go at the listed price.
 */
export function shareTradePrice(G: GameState, d: number, n: number, buying: boolean): number {
  const listed = stockPrice(G, d);
  if (!dynamicStocks(G) || n <= 0) return listed;
  const held = sharesHeld(G, d);
  const after = buying ? held + n : Math.max(0, held - n);
  const avg = Math.round((stockPriceExact(G, d, held) + stockPriceExact(G, d, after)) / 2);
  return buying ? Math.max(listed, avg) : Math.max(1, Math.min(listed, avg));
}

/** What `n` shares cost (buying) or fetch (selling) before any deal: n x the price per share. */
export function shareTradeValue(G: GameState, d: number, n: number, buying: boolean): number {
  return n * shareTradePrice(G, d, n, buying);
}

/**
 * What a trade of `n` shares costs or pays, in whole gold: buying at `rate` off rounds up,
 * selling at `rate` above rounds down. Tiny float errors (200 x 0.7 = 139.99999...) are ignored.
 */
export function shareTradeTotal(G: GameState, d: number, n: number, buying: boolean, rate = 0): number {
  const raw = shareTradeValue(G, d, n, buying) * (buying ? 1 - rate : 1 + rate);
  const clean = Math.round(raw * 1e6) / 1e6;
  return buying ? Math.ceil(clean) : Math.floor(clean);
}

export function stockValue(G: GameState, p: Player): number {
  if (G.rules === 'easy') return 0;
  return p.shares.reduce((s, n, d) => s + n * stockPrice(G, d), 0);
}

export function propertyValue(G: GameState, p: Player): number {
  return G.nodes.reduce((s, q) => s + (q.owner === p.id ? q.value : 0), 0);
}

export function shopValue(G: GameState, p: Player): number {
  return G.nodes.reduce((s, q) => s + (q.owner === p.id && isShopLike(q) ? q.value : 0), 0);
}

/**
 * A player's net worth: cash, property and stock. Teammates sharing a wallet share one net worth:
 * their cash and shares (both held alike by each, so counted once) and both teammates' property.
 */
export function netWorth(G: GameState, p: Player): number {
  return p.cash + stockValue(G, p) + wallet(G, p).reduce((s, q) => s + propertyValue(G, q), 0);
}

/**
 * The players whose cash and shares are the same as `p`'s: `p` and, in teams games with a shared
 * wallet (`G.sharedCash`), their teammate. Every payment and share change applies to all of them
 * alike (see `giveShares`).
 */
export function wallet(G: GameState, p: Player): Player[] {
  if (!G.sharedCash || p.team == null) return [p];
  const mate = G.players.find((q) => q.id !== p.id && q.team === p.team);
  return mate ? [p, mate] : [p];
}

/**
 * Whether `p` is the one player of their wallet counted when adding up all players' cash or
 * shares (the lowest id), so a shared team's money is counted once.
 */
export function walletHead(G: GameState, p: Player): boolean {
  return wallet(G, p).every((q) => q.id >= p.id);
}

/**
 * The players sharing `p`'s suits, Suit Yourself cards and level: `p` and, in teams games that
 * share suits (`G.sharedSuits`), their teammate. Change suits, wilds and level on all of them.
 */
export function suitMates(G: GameState, p: Player): Player[] {
  if (!G.sharedSuits || p.team == null) return [p];
  const mate = G.players.find((q) => q.id !== p.id && q.team === p.team);
  return mate ? [p, mate] : [p];
}

/** Give `p` (and anyone sharing their suits) suit `si`. */
export function giveSuit(G: GameState, p: Player, si: number) {
  for (const q of suitMates(G, p)) q.suits[si] = true;
}

/** Give `p` (and anyone sharing their suits) `n` Suit Yourself cards (negative: take them). */
export function giveWild(G: GameState, p: Player, n: number) {
  for (const q of suitMates(G, p)) q.wild = Math.max(0, q.wild + n);
}

/**
 * The highest fee boost among the players sharing `owner`'s wallet: in teams games a raise on
 * one teammate's fees ("Price hike", Price Up) covers the shops the team shares.
 */
export function feeBoost(G: GameState, owner: Player): number {
  return Math.max(...wallet(G, owner).map((q) => q.boost));
}

/**
 * Whether `owner`'s shops are closed: their own break or closure, or in teams games their
 * teammate's (a closure shuts every shop the team controls, Partners included).
 */
export function shopsClosed(G: GameState, owner: Player): boolean {
  return turnMates(G, owner).some(isClosed);
}

/** Add (or with a negative `n`, take away) shares for a player and anyone sharing their wallet. */
export function giveShares(G: GameState, p: Player, d: number, n: number) {
  for (const q of wallet(G, p)) q.shares[d] = (q.shares[d] ?? 0) + n;
}

export function salary(G: GameState, p: Player): number {
  const shops = wallet(G, p).reduce((s, q) => s + shopValue(G, q), 0);
  return K.salaryBase + K.salaryLevel * p.level + Math.floor(K.salaryShop * shops);
}

/**
 * What `p`'s next promotion pays: a salary at their level now, or in teams games sharing suits
 * `K.teamPromotion` of it (the team levels up together).
 */
export function promotionPay(G: GameState, p: Player): number {
  return Math.floor(salary(G, p) * (suitMates(G, p).length > 1 ? K.teamPromotion : 1));
}

export function suitCount(p: Player): number {
  return p.suits.filter(Boolean).length;
}

export function canPromote(p: Player): boolean {
  return suitCount(p) + p.wild >= 4;
}

export function activePlayers(G: GameState): Player[] {
  return G.players.filter((p) => !p.bankrupt);
}

export function ranking(G: GameState): Player[] {
  return activePlayers(G)
    .slice()
    .sort((a, b) => netWorth(G, b) - netWorth(G, a));
}

// ------------------------------------------------------------------ teams mode

/** Whether this game is played in teams (older saves: no). */
export function teamMode(G: GameState): boolean {
  return G.mode === 'teams';
}

/**
 * Whether teammates share one wallet, property, stock and suits (a teams game made since money is
 * shared, unless set to own wallets): then "you" on cards and effects means the team.
 */
/**
 * Whether `p` may trade with `q`: any rival, or in Partners teams (`G.ownWallets`) their own
 * teammate too (who keeps their own things). Nobody bankrupt, and never themselves.
 */
export function canTradeWith(G: GameState, p: Player, q: Player): boolean {
  if (p.id === q.id || p.bankrupt || q.bankrupt) return false;
  return !allies(G, p, q) || !!G.ownWallets;
}

export function sharedTeam(G: GameState): boolean {
  return teamMode(G) && !!G.sharedCash;
}

/** The player's teammate in teams mode (undefined otherwise). */
export function teammate(G: GameState, p: Player): Player | undefined {
  if (!teamMode(G) || p.team == null) return undefined;
  return G.players.find((q) => q.id !== p.id && q.team === p.team);
}

/**
 * The players whose "until your next turn" effects (closed shops, breaks, fee raises,
 * commission) end when `p`'s turn starts: `p`, and in teams mode their teammate too, since a
 * team's two turns are one team turn.
 */
export function turnMates(G: GameState, p: Player): Player[] {
  const mate = teammate(G, p);
  return mate ? [p, mate] : [p];
}

/** The commission rate `p`'s wallet earns: the strongest Boon or Boom among those sharing it. */
export function teamBoon(G: GameState, p: Player): number {
  return Math.max(...wallet(G, p).map((q) => (q.bankrupt ? 0 : q.boon)));
}

/** Teams mode, at each new round: teammates swap who moves first (and picks the team's die). */
export function swapTeamLeads(G: GameState) {
  const o = G.order;
  for (let i = 0; i + 1 < o.length; i++) {
    const a = G.players[o[i]];
    const b = G.players[o[i + 1]];
    if (a.team != null && a.team === b.team) {
      o[i] = b.id;
      o[i + 1] = a.id;
      i++;
    }
  }
}

/** Whether two players are on the same side: the same player, or teammates in teams mode. */
export function allies(G: GameState, a: Player | number, b: Player | number): boolean {
  const pa = typeof a === 'number' ? G.players[a] : a;
  const pb = typeof b === 'number' ? G.players[b] : b;
  if (!pa || !pb) return false;
  return pa.id === pb.id || (teamMode(G) && pa.team != null && pa.team === pb.team);
}

/** A property owned by someone on the other side (not the player, not their teammate). */
export function rivalOwned(G: GameState, sq: Square, p: Player): boolean {
  return sq.owner >= 0 && !allies(G, sq.owner, p);
}

/**
 * A team's net worth: with a shared wallet, the one net worth both teammates have; in older saves
 * (each with their own cash), both teammates' added up.
 */
export function teamWorth(G: GameState, team: number): number {
  const members = G.players.filter((q) => q.team === team);
  if (G.sharedCash && members.length) return netWorth(G, members[0]);
  return members.reduce((s, q) => s + netWorth(G, q), 0);
}

/**
 * The net worth that counts toward the goal: the player's own, or in teams mode their team's.
 */
export function goalWorth(G: GameState, p: Player): number {
  return teamMode(G) && p.team != null ? teamWorth(G, p.team) : netWorth(G, p);
}

/** The team goal for a goal picked in setup (K.teamGoal times it, rounded to 100G). */
export function teamTarget(target: number): number {
  return Math.round((target * K.teamGoal) / 100) * 100;
}

/**
 * Who wins when the game ends without anyone reaching the goal. Normal: the richest player.
 * Teams: the richest player on the team with the most net worth, leaving out any team in `lost`.
 */
export function bestPlayer(G: GameState, lost?: number): Player | undefined {
  const r = ranking(G);
  if (!teamMode(G)) return r[0];
  const teams = [...new Set(G.players.map((q) => q.team ?? -1))].filter((t) => t >= 0 && t !== lost);
  teams.sort((a, b) => teamWorth(G, b) - teamWorth(G, a));
  const top = teams[0];
  return G.players
    .filter((q) => q.team === top)
    .sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || netWorth(G, b) - netWorth(G, a))[0];
}

/** The properties a player owns (with a shared team wallet, the team's: see `owns`). */
export function ownedSquares(G: GameState, pid: number): Square[] {
  return G.nodes.filter((s) => owns(G, s.owner, pid));
}

export function ownedShops(G: GameState, pid: number): Square[] {
  return G.nodes.filter((s) => owns(G, s.owner, pid) && isShopLike(s));
}

/**
 * Expansion: when a player gets a 2nd or later square in a group, each of their shops there
 * gains 10% of base, or 30% if the group is now dominated. Never above max value. With own team
 * wallets the teammate's shops there count and grow too (`districtCounts`).
 */
export function expand(G: GameState, pid: number, g: number): number[] {
  if (pid < 0 || g < 0 || ownedCount(G, pid, g) < 2) return [];
  const bonus = dominated(G, pid, g) ? K.expandDom : K.expand;
  const changed: number[] = [];
  for (const id of G.groups[g]) {
    const sq = G.nodes[id];
    if (!districtCounts(G, sq.owner, pid) || !isShopLike(sq)) continue;
    const next = Math.min(maxValue(G, sq), sq.value + Math.round(shopBase(sq) * bonus));
    if (next > sq.value) {
      sq.value = next;
      changed.push(id);
    }
  }
  return changed;
}

/**
 * Whether another `b` can be built: at most K.buildingLimit of each building on the board,
 * unless every property started as a plot. `except` is a square being renovated.
 */
export function buildingAvailable(G: GameState, b: BuildingKey, except = -1): boolean {
  const left = buildingsLeft(G, b, except);
  return left == null || left > 0;
}

/**
 * How many more of `b` can be built (null: no limit, when every property started as a plot).
 * `except` is a square being renovated.
 */
export function buildingsLeft(G: GameState, b: BuildingKey, except = -1): number | null {
  if (G.plots === 'all') return null;
  return Math.max(0, K.buildingLimit - G.nodes.filter((s) => s.b === b && s.id !== except).length);
}

/** Classic stocks: a trade of K.bigTrade+ shares moves the district's multiplier 10%. */
export function bumpFactor(G: GameState, d: number, up: boolean, n: number) {
  if (n < K.bigTrade) return;
  const f = G.factor[d] * (up ? K.tradeUp : K.tradeDown);
  G.factor[d] = Math.min(K.factorMax, Math.max(K.factorMin, f));
}

export function clampFactor(G: GameState, d: number) {
  G.factor[d] = Math.min(K.factorMax, Math.max(K.factorMin, G.factor[d]));
}

/** Reset a plot to vacant. */
export function vacate(sq: Square) {
  sq.owner = -1;
  sq.value = 0;
  sq.b = null;
  sq.lv = 0;
  sq.toll = K.toll0;
}

/**
 * The venture grid's panel owners with `pid`'s teammate's panels counted as `pid`'s (teams mode:
 * a team's flipped panels make lines together). Outside teams mode, `owner` unchanged.
 */
export function teamPanels(G: GameState, owner: number[], pid: number): number[] {
  return owner.map((o) => (o >= 0 && o !== pid && allies(G, o, pid) ? pid : o));
}

/** Longest straight line of `pid` through panel i of the 8x8 venture grid. */
/**
 * Lines of `pid`'s panels through panel `i` on the 8x8 venture grid, one per direction
 * (horizontal, vertical, both diagonals), as lists of panel indexes. Only lines of at least
 * `min` panels are returned.
 */
export function linesThrough(owner: number[], i: number, pid: number, min = K.lineBonusMin): number[][] {
  const x0 = i % 8;
  const y0 = Math.floor(i / 8);
  const out: number[][] = [];
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]) {
    const cells = [i];
    for (const s of [1, -1]) {
      let x = x0 + dx * s;
      let y = y0 + dy * s;
      while (x >= 0 && x < 8 && y >= 0 && y < 8 && owner[y * 8 + x] === pid) {
        cells.push(y * 8 + x);
        x += dx * s;
        y += dy * s;
      }
    }
    if (cells.length >= min) out.push(cells.sort((a, b) => a - b));
  }
  return out;
}

export function lineThrough(owner: number[], i: number, pid: number): number {
  const x0 = i % 8;
  const y0 = Math.floor(i / 8);
  let best = 1;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ]) {
    let n = 1;
    for (const s of [1, -1]) {
      let x = x0 + dx * s;
      let y = y0 + dy * s;
      while (x >= 0 && x < 8 && y >= 0 && y < 8 && owner[y * 8 + x] === pid) {
        n++;
        x += dx * s;
        y += dy * s;
      }
    }
    best = Math.max(best, n);
  }
  return best;
}

export function lineBonus(len: number): number {
  if (len >= 8) return K.lineBonusFull;
  if (len >= K.lineBonusMin) return K.lineBonusPer * len;
  return 0;
}

/** Cash plus what the player's stock and property would raise if sold to cover a debt. */
export function spendable(G: GameState, p: Player): number {
  const props = G.nodes.reduce(
    (s, q) => s + (owns(G, q.owner, p.id) ? Math.floor(q.value * K.debtSale) : 0),
    0,
  );
  return p.cash + stockValue(G, p) + props;
}

/**
 * Purchases may take cash below zero when the player could sell stock or property to cover it;
 * they must sell at the end of the turn (see settleDebt).
 */
export function canAfford(G: GameState, p: Player, price: number): boolean {
  return spendable(G, p) >= price;
}

/**
 * Where a player on `sq` can step next, having come from `prev`: any way but back and never the
 * wrong way down a one-way road. At a dead end they turn around; with no way out at all (a board
 * mistake), any neighbor.
 */
export function nextSteps(sq: Square, prev: number): number[] {
  const open = sq.noGo?.length ? sq.nb.filter((x) => !sq.noGo!.includes(x)) : sq.nb;
  const ahead = open.filter((x) => x !== prev);
  return ahead.length ? ahead : open.length ? open : sq.nb;
}

/** Row groups for Easy rules: connected runs of property squares. */
export function computeRows(G: GameState): number[][] {
  const seen = new Set<number>();
  const groups: number[][] = [];
  for (const sq of G.nodes) {
    if (!isProperty(sq) || seen.has(sq.id)) continue;
    const grp: number[] = [];
    const stack = [sq.id];
    seen.add(sq.id);
    while (stack.length) {
      const id = stack.pop()!;
      grp.push(id);
      // Rows follow roads only: a portal link doesn't join two runs.
      for (const n of G.nodes[id].nb) {
        if (G.nodes[id].portals?.some((q) => q.to === n)) continue;
        if (!seen.has(n) && isProperty(G.nodes[n])) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    groups.push(grp.sort((a, b) => a - b));
  }
  return groups;
}
