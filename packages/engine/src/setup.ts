import { K } from './constants';
import { districtStartingValues } from './property-values';
import { BOARDS } from './boards/builtin';
import { buildDeck } from './cards';
import { rand, shuffle } from './rng';
import { computeRows, netWorth, shareOffsets } from './rules';
import type { CpuStyle, GameMode, GameState, Market, MatchOptions, Player, Square } from './types';

/** Player colors: one more than the most players, so players can swap colors in game setup. */
export const PLAYER_COLORS = ['#e5484d', '#3e7bfa', '#30a46c', '#a855f7', '#f76b15', '#d6409f'];

/** Players per match (humans and CPUs). */
export const MAX_PLAYERS = 5;

/**
 * Each seat's color, in seat order: the color it asked for when that is valid and no earlier seat
 * has it, otherwise the first color nobody has. With no wishes this is 0, 1, 2...
 */
export function seatColors(wants: (number | null | undefined)[]): number[] {
  const out: number[] = [];
  const used = new Set<number>();
  wants.forEach((c, i) => {
    if (c != null && Number.isInteger(c) && c >= 0 && c < PLAYER_COLORS.length && !used.has(c)) {
      out[i] = c;
      used.add(c);
    }
  });
  wants.forEach((_, i) => {
    if (out[i] != null) return;
    const free = PLAYER_COLORS.findIndex((_, k) => !used.has(k));
    out[i] = free;
    used.add(free);
  });
  return out;
}

export function newGame(opts: MatchOptions): GameState {
  const board = opts.board ?? BOARDS[opts.boardId ?? 'town'];
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const pricing = districtStartingValues(board);
  // Every property starts as a shop; vacant plots are picked later (`choosePlots`).
  const nodes: Square[] = board.squares.map((s, id) => {
    return {
      id,
      x: s.x,
      y: s.y,
      t: s.t,
      nb: [],
      d: s.d ?? -1,
      g: -1,
      base: pricing.values[id],
      value: pricing.values[id],
      owner: -1,
      b: null,
      lv: 0,
      toll: K.toll0,
      ...(s.t === 'jackpot' ? { pot: 0 } : {}),
      link: s.t === 'warp' || s.t === 'portal' ? (s.link ?? -1) : -1,
      channel: s.channel,
      toBank: s.toBank,
    };
  });
  for (const [a, b] of board.edges) {
    nodes[a].nb.push(b);
    nodes[b].nb.push(a);
  }
  // Portal links: neighbors through a tile side, wherever they are on the board.
  for (const { a, b, sa, sb, oneWay } of board.portalLinks ?? []) {
    if (!nodes[a] || !nodes[b] || a === b) continue;
    // A road (or another portal) may already join these tiles. Keep every visible endpoint.
    if (!nodes[a].nb.includes(b)) nodes[a].nb.push(b);
    if (!nodes[b].nb.includes(a)) nodes[b].nb.push(a);
    (nodes[a].portals ??= []).push({ to: b, side: sa, toSide: sb, way: oneWay ? 'in' : 'both' });
    (nodes[b].portals ??= []).push({ to: a, side: sb, toSide: sa, way: oneWay ? 'out' : 'both' });
    // Out of an exit there's no way back in.
    if (oneWay) (nodes[b].noGo ??= []).push(a);
  }
  // One-way links: no stepping from `to` back to `from`.
  for (const [a, b] of board.oneWay ?? []) if (nodes[a]?.nb.includes(b)) (nodes[b].noGo ??= []).push(a);
  const colors = seatColors(opts.seats.map((seat) => seat.color));
  const teams = teamsFor(opts, seed);
  // Each CPU's play style comes from its own generator off the seed, so rolling it never changes
  // the game's other randomness.
  const styleOf = (i: number): CpuStyle => {
    const r = { rng: (seed ^ Math.imul(i + 1, 0x9e3779b1)) | 0 };
    return { risk: rand(r), stocks: rand(r), trader: rand(r) };
  };
  // Teams where each teammate keeps their own money: a pair starts with a normal player's cash
  // each, a player on their own with as much as a pair has together.
  const own = !!teams && opts.teamMoney === 'own';
  const soloTeam = (i: number) => !!teams && teams.team.filter((t) => t === teams.team[i]).length < 2;
  const players: Player[] = opts.seats.map((seat, i) => ({
    id: i,
    slot: i,
    name: seat.name,
    ch: seat.ch,
    // Teams: teammates share their team's color.
    color: teams ? teams.colors[i] : colors[i],
    cpu: seat.cpu,
    ...(seat.cpu ? { cpuLevel: seat.level ?? 'normal', style: styleOf(i) } : {}),
    ...(teams ? { team: teams.team[i] } : {}),
    cash: !teams ? K.startCash : own ? (soloTeam(i) ? K.ownSoloCash : K.startCash) : K.teamStartCash,
    level: 1,
    suits: [false, false, false, false],
    wild: 0,
    shares: board.districts.map(() => 0),
    node: board.bank,
    prev: -1,
    onBreak: false,
    closed: false,
    boon: 0,
    boost: 1,
    bankrupt: false,
    stats: { feesEarned: 0, feesPaid: 0, salary: 0, dividends: 0, commission: 0 },
  }));
  const G: GameState = {
    version: 1,
    rules: opts.rules,
    ...(teams
      ? own
        ? { mode: 'teams' as const, ownWallets: true }
        : { mode: 'teams' as const, sharedCash: true, sharedSuits: true }
      : {}),
    target: opts.target,
    roundCap: opts.roundCap,
    round: 1,
    turn: 0,
    order: [],
    boardId: board.id,
    boardName: board.name,
    layout: board.layout ?? 'square',
    cols: board.cols,
    rows: board.rows,
    nodes,
    groups: [],
    districts: board.districts.map((d) => ({ ...d })),
    factor: board.districts.map(() => 1),
    changeSuit: 0,
    vg: { cards: [], owner: [] },
    hist: [],
    log: [],
    over: false,
    winner: -1,
    endReason: '',
    players,
    rng: seed | 0,
    plots: opts.rules === 'standard' ? (opts.plots ?? 'few') : 'none',
    stocks: opts.stocks ?? 'dynamic',
    ...(opts.weightedDie ? { weightedDie: true } : {}),
  };
  if (opts.rules === 'standard') choosePlots(G);
  if (opts.rules === 'standard') {
    G.groups = board.districts.map((_, d) => nodes.filter((s) => s.d === d).map((s) => s.id));
  } else {
    G.groups = computeRows(G);
  }
  G.groups.forEach((grp, g) => grp.forEach((id) => (nodes[id].g = g)));
  if (teams) {
    // Teammates take their turns together: the teams in a random order, and a random order
    // within each team, except that a person teamed with a CPU moves first in the first round
    // (teammates then swap every round: rules.ts swapTeamLeads).
    const order = shuffle(
      G,
      [...new Set(teams.team)].sort((a, b) => a - b),
    );
    G.order = order.flatMap((t) =>
      shuffle(
        G,
        players.filter((p) => p.team === t).map((p) => p.id),
      ).sort((a, b) => Number(players[a].cpu) - Number(players[b].cpu)),
    );
  } else
    G.order = shuffle(
      G,
      players.map((p) => p.id),
    );
  resetVentureGrid(G);
  G.market = newMarket(G);
  G.market.offset = shareOffsets(G);
  G.hist.push(players.map((p) => netWorth(G, p)));
  return G;
}

/** Teams mode: the most players on one team, and the most teams. */
export const TEAM_SIZE = 2;
export const MAX_TEAMS = 3;

/** The most players in a game: MAX_PLAYERS, or in teams mode three full teams (six). */
export function maxSeats(mode?: GameMode): number {
  return mode === 'teams' ? TEAM_SIZE * MAX_TEAMS : MAX_PLAYERS;
}

/**
 * Teams mode: each seat's team color (an index into PLAYER_COLORS), in seat order. A team is the
 * players sharing a color: at most TEAM_SIZE on one, at most MAX_TEAMS teams. A seat keeps the
 * color it asked for while that fits; the others join the first team with room in seat order,
 * or start a new team in their own color (`own`, when no team has it) or the first color free.
 */
export function teamColors(wants: (number | null | undefined)[], own: (number | undefined)[] = []): number[] {
  const out: number[] = [];
  const count = new Map<number, number>();
  const add = (i: number, c: number) => {
    out[i] = c;
    count.set(c, (count.get(c) ?? 0) + 1);
  };
  const fits = (c: number) => (count.get(c) ?? 0) < TEAM_SIZE && (count.has(c) || count.size < MAX_TEAMS);
  wants.forEach((c, i) => {
    if (c != null && Number.isInteger(c) && c >= 0 && c < PLAYER_COLORS.length && fits(c)) add(i, c);
  });
  wants.forEach((_, i) => {
    if (out[i] != null) return;
    const room = [...count].find(([, n]) => n < TEAM_SIZE)?.[0];
    const mine = own[i];
    const fresh = mine != null && !count.has(mine) ? mine : PLAYER_COLORS.findIndex((_, k) => !count.has(k));
    // (Until six players are placed, three teams can't all be full, so one has room.)
    add(i, room ?? fresh);
  });
  return out;
}

/**
 * Teams mode: the next team color for seat `i` (tapping its team chip): the next color after its
 * own that has room for one more, or that starts a new team while there are fewer than
 * MAX_TEAMS. Its own color when nothing else fits.
 */
export function nextTeamColor(teams: number[], i: number): number {
  const others = teams.filter((_, k) => k !== i);
  const n = PLAYER_COLORS.length;
  for (let step = 1; step < n; step++) {
    const c = (teams[i] + step) % n;
    const members = others.filter((x) => x === c).length;
    if (members >= TEAM_SIZE) continue;
    if (!members && new Set(others).size >= MAX_TEAMS) continue;
    return c;
  }
  return teams[i];
}

/**
 * Teams mode: each seat's team (0, 1, 2 in order of first appearance) and team color, or undefined
 * for a normal game (not teams mode, or fewer than two teams).
 */
function teamsFor(opts: MatchOptions, seed: number): { team: number[]; colors: number[] } | undefined {
  if (opts.mode !== 'teams' || opts.seats.length < 2) return undefined;
  let colors = teamColors(
    opts.seats.map((seat) => seat.team),
    opts.seats.map((seat) => seat.color),
  );
  // Random teams: the same teams (colors and sizes), with the players dealt into them at random,
  // off their own generator so the game's other randomness is unchanged.
  if (opts.randomTeams) colors = shuffle({ rng: (seed ^ 0x5bd1e995) | 0 }, colors);
  const ids = [...new Set(colors)];
  if (ids.length < 2) return undefined;
  return { team: colors.map((c) => ids.indexOf(c)), colors };
}

/** Pick the configured number of vacant plots independently in each district, using the game RNG. */
function choosePlots(G: GameState) {
  const setting = G.plots ?? 'few';
  const count = K.plotsPerDistrict[setting];
  if (!count) return;
  for (let d = 0; d < G.districts.length; d++) {
    const properties = G.nodes.filter((s) => s.t === 'shop' && s.d === d);
    const chosen = shuffle(G, properties).slice(0, setting === 'all' ? properties.length : count);
    for (const sq of chosen) {
      sq.t = 'plot';
      sq.value = 0;
    }
  }
}

export function resetVentureGrid(G: GameState) {
  const deck = buildDeck(G.rules);
  const cards: string[] = [];
  // Every card appears at least twice, the rest are random picks from the deck.
  while (cards.length < 64) {
    const batch = shuffle(G, deck.slice());
    cards.push(...batch.slice(0, 64 - cards.length));
  }
  G.vg = { cards: shuffle(G, cards), owner: new Array(64).fill(-1) };
}

/** Deep copy, used for saves and snapshots. The state is plain JSON. */
export function cloneState(G: GameState): GameState {
  return JSON.parse(JSON.stringify(G));
}

/** A fresh stock market: each district's volatility rolled with the game's random numbers. */
export function newMarket(G: GameState): Market {
  const n = G.districts.length;
  return {
    vol: G.districts.map(() => +(K.volMin + rand(G) * (K.volMax - K.volMin)).toFixed(3)),
    cut: new Array(n).fill(0),
    sold: new Array(n).fill(0),
    turnCut: new Array(n).fill(0),
  };
}
