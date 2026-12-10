/**
 * Decision requests the engine raises and the answers it expects. The host (hot-seat client,
 * server or CPU) answers each one; the engine validates answers before applying them.
 */
import type { BuildingKey } from './types';

export interface Route {
  node: number;
  /** Visited tiles, including portal arrivals (which cost no extra movement step). */
  path: number[];
}

export type ReelSymbol = 'seven' | 'coin' | 'wild' | 'stock' | 'bell';

export type MemoryPrize = 'shopsUp' | 'gold' | 'wild' | 'shopsDown' | 'small';

export interface TradeOffer {
  from: number;
  to: number;
  give: number[];
  get: number[];
  cashGive: number;
  cashGet: number;
  /**
   * Partners teammates only (`G.ownWallets`): suits (0-3) the proposer gives / asks for, and
   * Suit Yourself cards each way. Missing on older offers: none.
   */
  suitsGive?: number[];
  suitsGet?: number[];
  wildGive?: number;
  wildGet?: number;
}

export type PreRollAction =
  | { act: 'roll' }
  | { act: 'sellStock'; d: number; n: number }
  | { act: 'trade'; offer: TradeOffer }
  | { act: 'auction'; sq: number }
  | { act: 'renovate'; sq: number; b: BuildingKey };

export interface DebtAsset {
  kind: 'stock' | 'square';
  /** District for stock, square id for squares. */
  id: number;
  amount: number;
}

/** Teams mode: a die rolled by a teammate at the start of the team's turn. */
export interface TeamDie {
  /** Who rolled it. */
  pid: number;
  value: number;
}

/** Teams mode: if the picker takes `dice[pick]`, where each teammate could then move. */
export interface TeamReach {
  pick: number;
  /** One entry per teammate: the die they'd hold, with any saved motel spaces, and the routes. */
  moves: { pid: number; die: number; steps: number; dests: Route[] }[];
}

export type SquarePurpose = 'balloon' | 'zoom' | 'agency' | 'forcedBuyout' | 'taxi';
export type DistrictPurpose = 'free20' | 'up20' | 'down20';

/** Map of decision kind -> [request payload, answer]. */
export interface DecisionMap {
  /**
   * Before rolling. `team` (teams mode, at the start of the team's turn): this player and their
   * teammate (`mate`) each get ready in turn; with `last`, rolling rolls both dice, otherwise the
   * "roll" answer only means this player is ready.
   */
  preRoll: [
    {
      canStock: boolean;
      canAuction: boolean;
      canRenovate: boolean;
      /** A trade with a rival is possible. */
      canTrade: boolean;
      /** Partners teams: a trade with the player's own teammate is possible ("Team trade"). */
      canTeamTrade?: boolean;
      team?: { mate: number; last: boolean };
    },
    PreRollAction,
  ];
  path: [{ dests: Route[]; steps: number }, number];
  /**
   * Teams mode: both teammates rolled (`dice`, one per teammate, in turn order); the picker
   * chooses which die they take (an index into `dice`) and their teammate gets the other.
   * `reach` lists, for each choice, where each teammate could move with their die then.
   */
  teamDice: [{ dice: TeamDie[]; mate: number; reach: TeamReach[] }, number];
  buyShop: [{ sq: number; price: number }, boolean];
  build: [
    { sq: number; options: { b: BuildingKey; cost: number }[]; renovate?: boolean },
    BuildingKey | null,
  ];
  invest: [{ shops: { sq: number; room: number }[]; max: number }, { sq: number; amount: number } | null];
  buyout: [{ sq: number; price: number }, boolean];
  circusUpgrade: [{ sq: number; cost: number; tier: number }, boolean];
  buyStock: [{ discount: number; maxSpend: number }, { d: number; n: number } | null];
  sellStock: [{ premium: number }, { d: number; n: number } | null];
  venturePanel: [{ owner: number[] }, number];
  /** The card is up: the player who drew it closes the venture board when done reading. */
  ventureRead: [{ card: string }, unknown];
  reels: [
    { symbols: ReelSymbol[]; locked: boolean[]; left: number },
    { locked: boolean[]; collect: boolean },
  ];
  arcadeChoice: [
    {
      game: 'Coin Derby' | 'Lucky Wheel' | 'Treasure Split';
      round: number;
      /** Everyone choosing this round, in the order they choose (the player who landed first). */
      order: number[];
      options: string[];
      hint: string;
      maxBet?: number;
    },
    { choice: number; stake?: number },
  ];
  memory: [{ prizes: MemoryPrize[] }, number];
  pickSquare: [{ purpose: SquarePurpose; options: number[]; optional: boolean }, number | null];
  cannonTarget: [{ options: number[] }, number];
  /** Swap square: the player to trade places with. */
  swapTarget: [{ options: number[] }, number];
  /** Passing a motel: pay to check in, end movement and save `left` spaces for the next roll. */
  motelStop: [{ sq: number; fee: number; left: number }, boolean];
  pickDistrict: [{ purpose: DistrictPurpose; options: number[] }, number];
  /** Accept, decline, or send back different terms (a counter-offer from the answering player). */
  answerTrade: [{ offer: TradeOffer; canCounter: boolean }, boolean | { counter: TradeOffer }];
  /**
   * A live auction, answered for everyone at once: the screen runs it in real time (anyone may
   * bid or pass at any moment; it ends 5 seconds after the last bid, or when one bidder is left)
   * and answers with the winner (-1: no sale) and the winning price. `pid` is the player whose
   * turn it is.
   */
  auction: [
    { sq: number; seller: number; opening: number; step: number; bidders: number[] },
    { winner: number; price: number },
  ];
  /** Sell one asset (index into `assets`), or some shares of one district. */
  /**
   * In debt: sell an asset (its index), some shares, or (when `trade` lists players) propose a
   * trade to one of them for the funds. Each player can be asked once per debt.
   */
  debt: [
    { assets: DebtAsset[]; trade?: number[] },
    number | { d: number; n: number } | { trade: TradeOffer },
  ];
}

export type DecisionKind = keyof DecisionMap;

export type DecisionRequest<T extends DecisionKind = DecisionKind> = {
  [P in T]: { kind: P; pid: number } & DecisionMap[P][0];
}[T];

export type DecisionAnswer<T extends DecisionKind> = DecisionMap[T][1];
