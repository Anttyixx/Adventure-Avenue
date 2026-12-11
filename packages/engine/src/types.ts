/**
 * The game's data types. `GameState` is the whole match as one plain, serializable object
 * (saved to localStorage and copied between devices online), so it holds no classes, Maps or
 * functions. Fields added later are optional so old saves keep loading.
 */
export type RuleSet = 'standard' | 'easy';

export type SuitType = 'spade' | 'heart' | 'diamond' | 'club';
export const SUITS: SuitType[] = ['spade', 'heart', 'diamond', 'club'];

export type SquareType =
  | 'shop'
  | 'plot'
  | 'bank'
  /** Unowned shared pot: pay when passing, collect when stopping. */
  | 'jackpot'
  /** Fixed cash changes on stopping arrivals only. */
  | 'gain'
  | 'loss'
  | 'venture'
  | SuitType
  | 'change'
  /** Gives one random missing suit whenever stepped on. Landing also draws a venture card. */
  | 'randomSuit'
  | 'roll'
  | 'break'
  | 'boon'
  | 'boom'
  | 'broker'
  | 'portal'
  | 'arcade'
  | 'cannon'
  /** Price Up: the lander's fees are K.hike times higher until their next turn. */
  | 'hike'
  /** Taxi: ride straight to any owned property or the bank, with no landing effect. */
  | 'taxi'
  /** Swap: trade places with any other player. */
  | 'swap'
  /** Landing here moves the player to the square in `link` (detached areas). */
  | 'warp'
  /** Blank: a placeholder in the board builder, to lay a board out before choosing each tile. Boards with blanks can't be played. */
  | 'blank';

/** How many properties start as vacant plots (Standard rules), chosen at game setup. */
export type PlotSetting = 'none' | 'few' | 'some' | 'lot' | 'all';
/**
 * How share prices work: 'classic' (every trade of 10+ shares moves the price 10%) or
 * 'dynamic' (prices follow total shares held, with volatility and sell-off confidence).
 */
export type StockSystem = 'classic' | 'dynamic';

/**
 * 'normal': everyone for themselves. 'teams': up to three teams of one or two players. Teammates
 * roll a die each and one of them picks who takes which, each team races to the same goal (its
 * players' net worth added up), and teammates pay nothing at each other's properties.
 */
export type GameMode = 'normal' | 'teams';

/** 'home' is retired (replaced by the motel): it is only found in older saves. */
export type BuildingKey = 'checkpoint' | 'circus' | 'balloon' | 'tax' | 'home' | 'motel' | 'agency' | 'star3';

export interface Square {
  id: number;
  x: number;
  y: number;
  t: SquareType;
  /** Neighbor square ids (graph edges). */
  nb: number[];
  /** Neighbors players can't step to from here: the wrong way down a one-way road. */
  noGo?: number[];
  /**
   * Portal links at this square: the neighbor `to`, reached through this tile's `side`, and what
   * the portal on that side lets players do (missing in older saves: both).
   */
  portals?: { to: number; side: number; toSide?: number; way?: PortalWay }[];
  /** District index 0-6 for shops and plots, else -1. */
  d: number;
  /** Group index used for expansion and domination, else -1. */
  g: number;
  base: number;
  /** Current value. Plots: money spent on the current building (0 when vacant). */
  value: number;
  owner: number;
  /** Plots only: building, circus tier and checkpoint toll. */
  b: BuildingKey | null;
  lv: number;
  toll: number;
  /** Money held by a jackpot tile (missing in older saved games means zero). */
  pot?: number;
  /** Warp squares: where landing here takes you (-1 otherwise; missing in older saves). */
  link?: number;
  /** Transport color/pair slot (0–4). */
  channel?: number;
  /** Portals can lead directly to the bank instead of their matching portal. */
  toBank?: boolean;
}

/** Which character a player plays as: an id from the client's character list (e.g. "farmer"). */
export type CharId = string;

export interface Stats {
  feesEarned: number;
  feesPaid: number;
  salary: number;
  dividends: number;
  commission: number;
  /** For the results screen; games saved before they existed read as 0 (`stat`). */
  /** Squares walked (rides and warps don't count). */
  steps?: number;
  /** Venture cards drawn. */
  ventures?: number;
  /** Shops bought from the bank or a seller (not buyouts or auctions). */
  shopsBought?: number;
  /** Rivals' properties bought out. */
  buyouts?: number;
  /** Cash invested in shops. */
  invested?: number;
  /** The biggest single fee collected. */
  biggestFee?: number;
  /** Cash spent buying shares, and cash received selling them. */
  stockBought?: number;
  stockSold?: number;
}

/** How well a CPU plays (see cpu.ts). */
export type CpuLevel = 'easy' | 'normal' | 'hard' | 'master';
export const CPU_LEVELS: CpuLevel[] = ['easy', 'normal', 'hard', 'master'];

/**
 * A CPU's play style, rolled at the start of a game so no two CPUs play quite alike. Each is 0..1:
 * `risk` low = keeps a big cash cushion, high = spends down to the bone (and bets bigger);
 * `stocks` low = puts its money in shops, high = in shares; `trader` = how keen it is on trades
 * and auctions.
 */
export interface CpuStyle {
  risk: number;
  stocks: number;
  trader: number;
}

export interface Player {
  id: number;
  slot: number;
  name: string;
  ch: CharId;
  /** Index into PLAYER_COLORS. */
  color: number;
  cpu: boolean;
  /** CPUs: how well they play (old saves: normal). */
  cpuLevel?: CpuLevel;
  /** CPUs: their play style (old saves: a middle-of-the-road one). */
  style?: CpuStyle;
  cash: number;
  level: number;
  suits: [boolean, boolean, boolean, boolean];
  wild: number;
  shares: number[];
  node: number;
  /** Square the player came from; -1 = may move in any direction. */
  prev: number;
  /** Unused spaces saved by checking into a motel; added to the next roll (old saves: 0). */
  motelMoves?: number;
  /**
   * Teams mode: the player's team (0, 1 or 2). Teammates share `color`. Missing outside teams
   * mode.
   */
  team?: number;
  /**
   * Teams mode: the die this player was handed at the start of the team's turn, used for their
   * own move later in that turn (missing when they have none waiting).
   */
  teamDie?: number;
  onBreak: boolean;
  closed: boolean;
  boon: number;
  boost: number;
  bankrupt: boolean;
  stats: Stats;
}

export type LogKind =
  'move' | 'money' | 'property' | 'card' | 'suit' | 'stock' | 'arcade' | 'effect' | 'alert';

export interface LogLine {
  text: string;
  /** Stable links within a saved turn log (missing in legacy saves). */
  id?: string;
  parent?: string;
  /** Tile to locate when this entry is selected. */
  sq?: number;
  action?: 'roll' | 'land';
  /**
   * A venture card drawn (its id, a key of CARDS): the line just names the card ("Rosa drew
   * Holiday."), the log opens the card's details from it, and what the card did nests under it.
   * Missing in older saves, whose card lines spell the card out instead.
   */
  card?: string;
  /** The player the line is about (their color), if any. */
  color?: number;
  /** Whose turn the line was logged in (missing in older saves: read `order[turn]`). */
  by?: number;
  /** Turn the line belongs to: the round and the index into `order` of the player taking it. */
  round?: number;
  turn?: number;
  kind?: LogKind;
  /** Other players affected by this action. */
  involves?: number[];
}

export interface Market {
  /** How strongly shares move each district's price (K.volMin..K.volMax). */
  vol: number[];
  /** How much sell-offs have cut each district's price (confidence = 1 - cut), 0..1 - K.confMin. */
  cut: number[];
  /** Shares of each district sold this turn, and the dent that has caused this turn. */
  sold: number[];
  turnCut: number[];
  /**
   * Whole gold taken off each district's price all game, set at the start so starting prices run
   * from K.shareStartMin to K.shareStartMax (see shareOffsets). Missing in older saves: none.
   */
  offset?: number[];
  /** Games saved before the sell-off rework: whole 5% dents (read once into `cut`). */
  dents?: number[];
}

export interface District {
  name: string;
  color: string;
  /** Omit to use the default average based on walking distance from the bank. */
  startingValue?: number;
}

export interface GameState {
  version: 1;
  rules: RuleSet;
  /** Normal or teams (older saves: normal). In teams mode `target` is the team goal. */
  mode?: GameMode;
  /**
   * Teams games made since teammates share their money: each team has one wallet, kept as the
   * same `cash` on both teammates (see rules.ts `wallet`), and one net worth. Missing in older
   * saves, whose teammates keep their own cash.
   */
  sharedCash?: boolean;
  /**
   * Teams games made since teammates share their suits: one set of suits and Suit Yourself cards
   * and one level per team, kept the same on both teammates (see rules.ts `suitMates`); a team's
   * promotion pays `K.teamPromotion` of a salary. Missing in older saves.
   */
  sharedSuits?: boolean;
  /**
   * Teams games where each teammate keeps their own money, property, stock, suits and level (game
   * setup's Team Style: Partners), playing almost like a normal game: teammates still move together and
   * never pay each other, and a district counts both teammates' properties (see rules.ts
   * `districtCounts`). Missing in shared-money teams games and older saves.
   */
  ownWallets?: boolean;
  /** The vacant plot setting the game started with (older saves: undefined, treated as 'few'). */
  plots?: PlotSetting;
  /** Movement rolls use the weighted die (`K.weightedDie`: 6 and 7 a little rarer). Older saves: fair. */
  weightedDie?: boolean;
  target: number;
  roundCap: number;
  round: number;
  turn: number;
  order: number[];
  boardId: string;
  /** Board name and grid size (older saves predate these: Town, 12 x 7). */
  boardName?: string;
  layout?: BoardLayout;
  cols?: number;
  rows?: number;
  nodes: Square[];
  groups: number[][];
  districts: District[];
  factor: number[];
  /** Which stock rules this game uses (older saves predate the choice: classic). */
  stocks?: StockSystem;
  /** Dynamic stocks' state per district (see market() in rules). */
  market?: Market;
  changeSuit: number;
  vg: { cards: string[]; owner: number[] };
  /** Arcade games (by index) played since every game was last played (older saves: none). */
  arcadePlayed?: number[];
  /** Net worth of every player at the start of each round (and at the end of the match). */
  hist: number[][];
  log: LogLine[];
  /** Monotonic log entry IDs, preserved across saves. */
  logSeq?: number;
  over: boolean;
  winner: number;
  endReason: string;
  players: Player[];
  /** Seeded RNG state; all randomness flows through it. */
  rng: number;
}

export interface SeatConfig {
  name: string;
  cpu: boolean;
  ch: CharId;
  /** Index into PLAYER_COLORS the player chose; missing or taken: the first free color. */
  color?: number;
  /** CPUs: how well they play (default normal). */
  level?: CpuLevel;
  /**
   * Teams mode: the seat's team color (index into PLAYER_COLORS). Seats with the same color are a
   * team (see `teamColors`).
   */
  team?: number;
}

export interface MatchOptions {
  rules: RuleSet;
  target: number;
  roundCap: number;
  seats: SeatConfig[];
  seed?: number;
  boardId?: string;
  /** A custom board to play on; overrides `boardId`. */
  board?: BoardDef;
  /** Standard rules: how many properties start as vacant plots (default 'few'). */
  plots?: PlotSetting;
  /** Movement rolls use the weighted die (6 and 7 a little rarer; default off). */
  weightedDie?: boolean;
  /** Standard rules: the stock system (default 'dynamic'). */
  stocks?: StockSystem;
  /**
   * Normal or teams (default normal). Teams: up to three teams of one or two (seats' `team`);
   * `target` is then every team's goal (setup suggests `teamTarget`, K.teamGoal times a player's).
   */
  mode?: GameMode;
  /**
   * Teams: shuffle the players into new teams as the game starts (keeping how many teams there
   * are and their sizes), with the game's own seeded randomness.
   */
  randomTeams?: boolean;
  /**
   * Teams: whether teammates share one wallet, property, stock and suits (`shared`, the default)
   * or each keep their own (`own`, see `GameState.ownWallets`).
   */
  teamMoney?: TeamMoney;
}

/** How teammates hold their money in a teams game (see `MatchOptions.teamMoney`). */
export type TeamMoney = 'shared' | 'own';

export interface BoardSquareDef {
  x: number;
  y: number;
  t: SquareType;
  /** District index for shops and plots. */
  d?: number;
  /** Editor assignment order: the oldest property leaves a full district when another is painted. */
  districtOrder?: number;
  /** Legacy per-property price in older board files; new games use district averages. */
  base?: number;
  /** Legacy Auto flag, retained when importing older board files. */
  autoBase?: boolean;
  /** Legacy board hint; new games pick vacant plots randomly from the game setting. */
  plot?: boolean;
  /** Warp squares: the index of the square landing here takes you to. */
  link?: number;
  /** Transport color/pair slot (0–4). */
  channel?: number;
  /** Portals can lead directly to the bank instead of their matching portal. */
  toBank?: boolean;
}

/**
 * How cells sit on the grid. `square`: a plain grid, 4 neighbors per cell. `hex`: pointy-top
 * hexagons in offset rows (every odd row shifted half a cell right), 6 neighbors per cell.
 */
export type BoardLayout = 'square' | 'hex';

/**
 * A portal link between squares `a` and `b`: players leave `a` through its side `sa` and come
 * out of `b`'s side `sb` (and back the same way), as if the tiles were neighbors. A side is an
 * index into `neighborCells` (square: right, left, down, up; hex: right, left, up-left, up-right,
 * down-left, down-right) and must face an empty cell.
 *
 * Each end is a portal: two-way (players enter and exit there), an entrance (enter only) or an
 * exit (exit only). A two-way link joins two two-way portals; a one-way link joins an entrance
 * (`a`) to an exit (`b`), and several entrances may lead to one exit.
 */
export interface PortalLink {
  a: number;
  b: number;
  sa: number;
  sb: number;
  /** One way: `a`'s side is an entrance and `b`'s an exit. */
  oneWay?: boolean;
}

/** What a portal lets players do: enter and exit, enter only, or exit only. */
export type PortalWay = 'both' | 'in' | 'out';
/** A board as data: squares on a grid, districts and the connections between squares. */
export interface BoardDef {
  id: string;
  name: string;
  author?: string;
  /** Grid shape; boards without one are square. */
  layout?: BoardLayout;
  cols: number;
  rows: number;
  districts: District[];
  squares: BoardSquareDef[];
  /** Pairs of indices into `squares` that are connected. */
  edges: [number, number][];
  /**
   * One-way links: [from, to] pairs (each a road in `edges` or a portal link) players may only
   * take from -> to.
   */
  oneWay?: [number, number][];
  /** Portal links: a side of one tile opening onto a side of a tile elsewhere on the board. */
  portalLinks?: PortalLink[];
  /** Index of the bank square (start position). */
  bank: number;
}
