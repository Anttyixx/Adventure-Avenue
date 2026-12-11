/**
 * The turn flow. The Game runs one turn at a time and never touches the DOM or sockets:
 * whenever a player must choose, it raises a decision request through `io.decide` and
 * waits for the answer; every state change is announced through `io.emit`.
 */
import { K } from './constants';
import { playArcade } from './arcade';
import { CARDS, cardText } from './cards';
import type {
  DecisionAnswer,
  DecisionKind,
  DecisionRequest,
  DebtAsset,
  PreRollAction,
  Route,
  TradeOffer,
} from './decisions';
import type { GameEvent, TravelKind } from './events';
import { randInt, rollMove } from './rng';
import {
  allies,
  canTradeWith,
  bestPlayer,
  goalWorth,
  wallet,
  walletHead,
  promotionPay,
  teamBoon,
  turnMates,
  feeBoost,
  giveShares,
  owns,
  rivalOwned,
  teamMode,
  sharedTeam,
  teammate,
  buildingAvailable,
  bumpFactor,
  dynamicStocks,
  market,
  sellOffCut,
  shareTradeTotal,
  canAfford,
  canPromote,
  expand,
  addStat,
  giveSuit,
  giveWild,
  isProperty,
  shopsClosed,
  suitMates,
  swapTeamLeads,
  investRoom,
  lineBonus,
  linesThrough,
  teamPanels,
  netWorth,
  nextSteps,
  ownedShops,
  ownedSquares,
  ranking,
  shopFee,
  squareFee,
  stockPrice,
  suitCount,
  vacate,
} from './rules';
import { resetVentureGrid } from './setup';
import {
  SUITS,
  type BuildingKey,
  type GameState,
  type LogKind,
  type LogLine,
  type Player,
  type Square,
} from './types';

export interface GameIO {
  decide<T extends DecisionKind>(req: DecisionRequest<T>): Promise<DecisionAnswer<T>>;
  emit(e: GameEvent): void | Promise<void>;
}

/**
 * Every plot building. `retired` ones can no longer be built; they stay listed so games saved
 * with one still show and play it (the Home, replaced by the Motel).
 */
export const BUILDINGS: { b: BuildingKey; name: string; cost: number; retired?: boolean }[] = [
  { b: 'checkpoint', name: 'Checkpoint', cost: K.plotCost },
  { b: 'circus', name: 'Circus', cost: K.plotCost },
  { b: 'balloon', name: 'Balloonport', cost: K.plotCost },
  { b: 'tax', name: 'Tax Office', cost: K.plotCost },
  { b: 'motel', name: 'Motel', cost: K.plotCost },
  { b: 'agency', name: 'Estate Agency', cost: K.plotCost },
  { b: 'star3', name: '3-Star Shop', cost: K.star3Cost },
  { b: 'home', name: 'Home', cost: K.plotCost, retired: true },
];

/** The buildings that can be built now. */
export const BUILDABLE = BUILDINGS.filter((x) => !x.retired);

export const buildingCost = (b: BuildingKey) => BUILDINGS.find((x) => x.b === b)!.cost;
export const buildingName = (b: BuildingKey) => BUILDINGS.find((x) => x.b === b)!.name;

const SUIT_TYPES = SUITS as string[];

/** One payment: from (null = the bank), to (null = the bank), amount. */
type Payment = [Player | null, Player | null, number];

/** How arrivals at special squares read in the history (`Game.logArrival`). */
const ARRIVAL_NAMES: Record<string, string> = {
  bank: 'Bank',
  jackpot: 'Jackpot',
  gain: 'Gain 10G',
  loss: 'Lose 10G',
  venture: 'Venture square',
  change: 'Change-of-suit tile',
  randomSuit: 'Random suit tile',
  roll: 'Roll-on',
  break: 'Take-a-break',
  hike: 'Price Up',
  broker: 'Stockbroker',
  taxi: 'Taxi',
  swap: 'Swap',
  spade: 'Spade tile',
  heart: 'Heart tile',
  diamond: 'Diamond tile',
  club: 'Club tile',
};

export class Game {
  /** Roll-on / roll-again chain depth for the current turn. */
  chain = 0;

  constructor(
    public G: GameState,
    public io: GameIO,
  ) {}

  get current(): Player {
    return this.G.players[this.G.order[this.G.turn]];
  }

  // ---------------------------------------------------------------- plumbing

  ask<T extends DecisionKind>(req: DecisionRequest<T>): Promise<DecisionAnswer<T>> {
    return this.io.decide(req);
  }

  async emit(e: GameEvent) {
    await this.io.emit(e);
  }

  /**
   * While a venture card plays out: its log line's id, so what the card does nests under it. A
   * new roll or landing (the card moving the player) starts its own group instead.
   */
  private logUnder?: string;

  /** Add a log line to the current turn. `involves` lists other players the action affects. */
  async log(
    text: string,
    color?: number,
    kind?: LogKind,
    involves?: number[],
    details: Pick<LogLine, 'sq' | 'action' | 'card'> = {},
  ) {
    const G = this.G;
    if (details.action) this.logUnder = undefined;
    const root = G.log.find(
      (l) => l.round === G.round && l.turn === G.turn && (l.action === 'land' || l.action === 'roll'),
    );
    const under = this.logUnder ? G.log.find((l) => l.id === this.logUnder) : undefined;
    const parent = details.action ? undefined : (under ?? (root?.action === 'land' ? root : undefined));
    const id = String((G.logSeq = (G.logSeq ?? 0) + 1));
    const by = this.current?.id;
    const line: LogLine = { text, color, round: G.round, turn: G.turn, by, kind, id, ...details };
    if (parent?.id) {
      line.parent = parent.id;
      line.sq ??= parent.sq;
    }
    const others = (involves ?? []).filter((id) => id >= 0 && id !== color);
    if (others.length) line.involves = [...new Set(others)];
    this.G.log.unshift(line);
    if (this.G.log.length > 300) this.G.log.length = 300;
    await this.emit({ type: 'log', ...line });
  }

  /** A price-free location label for the history of a landing or transport arrival. */
  async logArrival(p: Player, sq: Square) {
    const district = this.G.districts[sq.d]?.name;
    const name =
      sq.t === 'shop'
        ? `${district ?? 'District'} shop`
        : sq.t === 'plot'
          ? `${district ? district + ' ' : ''}${sq.b ? buildingName(sq.b) : 'vacant plot'}`
          : (ARRIVAL_NAMES[sq.t] ?? sq.t[0].toUpperCase() + sq.t.slice(1));
    await this.log(`${p.name} landed on ${name}.`, p.id, 'move', [], { sq: sq.id, action: 'land' });
  }

  /** Move cash. A null endpoint is public funds: normally the bank, or a jackpot identified by `sq`. */
  async pay(from: Player | null, to: Player | null, amount: number, reason: string, sq?: number) {
    await this.announcePayments(this.applyPayments([[from, to, amount]]), reason, sq);
  }

  /**
   * Several payments that make up one transaction: every balance changes first, then each payment
   * is announced, so no one sees a half-done transaction (e.g. net worth dipping then recovering).
   * Transactions also change the rest of the state (owner, shares, value) before paying.
   */
  async payAll(list: Payment[], reason: string) {
    await this.announcePayments(this.applyPayments(list), reason);
  }

  /** Move the cash for these payments (no events yet); returns the ones that moved anything. */
  applyPayments(list: Payment[]): Payment[] {
    const done: Payment[] = [];
    for (const [from, to, raw] of list) {
      const amount = Math.round(raw);
      if (amount <= 0) continue;
      // A shared team wallet changes for both teammates (a payment between them changes nothing).
      if (from) for (const q of wallet(this.G, from)) q.cash -= amount;
      if (to) for (const q of wallet(this.G, to)) q.cash += amount;
      done.push([from, to, amount]);
    }
    return done;
  }

  async announcePayments(done: Payment[], reason: string, sq?: number) {
    for (const [from, to, amount] of done)
      await this.emit({
        type: 'money',
        from: from ? from.id : -1,
        to: to ? to.id : -1,
        amount,
        reason,
        ...(sq != null ? { sq } : {}),
      });
  }

  // ---------------------------------------------------------------- turn loop

  async run() {
    while (!this.G.over) await this.playTurn();
  }

  async playTurn() {
    const G = this.G;
    if (G.over) return;
    const p = this.current;
    if (p.bankrupt) {
      await this.advance();
      return;
    }
    // Turn-start reset: "until your next turn" effects expire. Closed shops reopen just after
    // the turn starts, so it can be shown. Teams: a team's two turns are one team turn, so the
    // effects of both teammates expire together when the team's turn starts (the teammate moving
    // second, who already holds their die, resets nothing).
    const fresh = p.teamDie == null ? turnMates(G, p) : [];
    for (const q of fresh) {
      q.boon = 0;
      q.boost = 1;
    }
    // Sell-offs are counted per turn.
    const m = market(G);
    m.sold.fill(0);
    m.turnCut.fill(0);
    await this.emit({ type: 'turnStart', pid: p.id, round: G.round });
    const reopen = fresh.filter((q) => q.onBreak || q.closed);
    if (reopen.length) {
      await this.emit({ type: 'opened', pids: reopen.map((q) => q.id) });
      for (const q of reopen) {
        q.onBreak = false;
        q.closed = false;
      }
    }

    // Teams: the first of the pair to move starts the team's turn. Each teammate gets ready in
    // turn (trades, stock sales and so on), then both roll a die. The teammate already got ready
    // (and holds their die) when their own turn comes.
    const mate = teammate(G, p);
    const leads = p.teamDie == null && !!mate && !mate.bankrupt && G.order[G.turn + 1] === mate.id;
    if (p.teamDie == null) await this.preRoll(p, leads ? { mate: mate.id, last: false } : undefined);
    if (G.over) return;
    if (leads) {
      await this.log(`${p.name} is ready to roll.`, p.id, 'move');
      await this.emit({ type: 'teamActive', pid: mate.id, prep: true });
      await this.preRoll(mate, { mate: p.id, last: true });
      if (G.over) return;
      await this.log(`${mate.name} is ready to roll.`, mate.id, 'move');
    }

    this.chain = 0;
    if (p.teamDie != null) {
      // Teams: the die handed to this player at the start of the team's turn.
      const die = p.teamDie;
      delete p.teamDie;
      await this.rollAndMove(p, die);
    } else if (leads) {
      const die = await this.teamRoll(p, mate);
      if (G.over) return;
      // Back to the one moving first.
      await this.emit({ type: 'teamActive', pid: p.id });
      await this.rollAndMove(p, die);
    } else await this.rollAndMove(p);
    if (G.over) return;

    await this.settleDebt(p);
    if (G.over) return;
    await this.advance();
  }

  async advance() {
    const G = this.G;
    G.turn++;
    if (G.turn >= G.order.length) {
      G.turn = 0;
      G.round++;
      if (G.mode === 'teams') swapTeamLeads(G);
      G.hist.push(G.players.map((q) => netWorth(G, q)));
      if (G.roundCap && G.round > G.roundCap) {
        await this.endGame(bestPlayer(G) ?? ranking(G)[0], 'Round limit reached');
        return;
      }
      await this.emit({ type: 'roundStart', round: G.round });
    }
  }

  async endGame(winner: Player, reason: string) {
    const G = this.G;
    if (G.over) return;
    G.over = true;
    G.winner = winner.id;
    G.endReason = reason;
    G.hist.push(G.players.map((q) => netWorth(G, q)));
    await this.log(`${winner.name} wins! ${reason}.`, winner.id, 'alert');
    await this.emit({ type: 'gameOver', winner: winner.id, reason });
  }

  // ---------------------------------------------------------------- before rolling

  /**
   * Before rolling: sell stock, trade, auction, renovate, until the player rolls. Teams (`team`):
   * a teammate getting ready at the start of their team's turn; `last` is the one whose "roll"
   * rolls both dice (the other's only says they are ready).
   */
  async preRoll(p: Player, team?: { mate: number; last: boolean }) {
    const G = this.G;
    // A CPU offers at most one trade and holds at most one auction a turn (it would otherwise
    // offer the same refused deal again), and takes at most a few actions in all.
    let traded = false;
    let auctioned = false;
    for (let guard = 0; guard < (p.cpu ? 6 : 200) && !G.over; guard++) {
      const canStock = G.rules === 'standard' && p.shares.some((n) => n > 0);
      const mine = ownedSquares(G, p.id);
      const canTeamTrade = !traded && G.players.some((q) => allies(G, p, q) && canTradeWith(G, p, q));
      const act: PreRollAction = await this.ask({
        kind: 'preRoll',
        pid: p.id,
        canStock,
        canAuction: !auctioned && mine.length > 0 && G.players.some((q) => !allies(G, q, p) && !q.bankrupt),
        canRenovate: mine.some((s) => s.t === 'plot' && s.b),
        // Rivals; a Partners teammate is its own option (Team trade).
        canTrade: !traded && G.players.some((q) => !allies(G, p, q) && canTradeWith(G, p, q)),
        ...(canTeamTrade ? { canTeamTrade } : {}),
        ...(team ? { team } : {}),
      });
      if (!act || act.act === 'roll') return;
      if (p.cpu && act.act === 'trade') traded = true;
      if (p.cpu && act.act === 'auction') auctioned = true;
      if (act.act === 'sellStock') await this.sellStock(p, act.d, act.n, 0);
      else if (act.act === 'trade') await this.trade(act.offer);
      else if (act.act === 'auction') await this.voluntaryAuction(p, act.sq);
      else if (act.act === 'renovate') await this.renovate(p, act.sq, act.b);
    }
  }

  async renovate(p: Player, sqId: number, b: BuildingKey) {
    const sq = this.G.nodes[sqId];
    if (!sq || sq.t !== 'plot' || !owns(this.G, sq.owner, p.id) || !sq.b || sq.b === b) return;
    if (!BUILDABLE.some((x) => x.b === b)) return;
    if (!buildingAvailable(this.G, b, sq.id)) return;
    const cost = buildingCost(b) + K.renovate;
    if (p.cash < cost) return;
    sq.b = b;
    sq.value = buildingCost(b);
    sq.lv = 0;
    sq.toll = K.toll0;
    await this.pay(p, null, cost, 'Renovation');
    await this.emit({ type: 'value', sqs: [sq.id] });
    await this.log(`${p.name} renovated into a ${buildingName(b)}.`, p.id, 'property', [], { sq: sq.id });
    this.expandAndAnnounce(p.id, sq.g);
  }

  // ---------------------------------------------------------------- movement

  /**
   * Roll and walk. `teamDie`: teams mode, the die this player was handed at the start of the
   * team's turn, used instead of a new roll.
   */
  async rollAndMove(p: Player, teamDie?: number) {
    const team = teamDie != null;
    const n = team ? teamDie : rollMove(this.G);
    const bonus = Math.max(0, Math.floor(p.motelMoves ?? 0));
    delete p.motelMoves;
    await this.emit({
      type: 'roll',
      pid: p.id,
      value: n,
      ...(bonus ? { bonus } : {}),
      ...(team ? { team } : {}),
    });
    const did = team ? `moves with the ${n}` : `rolled ${bonus ? n : `a ${n}`}`;
    await this.log(
      bonus ? `${p.name} ${did} + ${bonus} saved spaces: ${n + bonus} spaces to move.` : `${p.name} ${did}.`,
      p.id,
      'move',
      [],
      { action: 'roll' },
    );
    // The saved spaces walk first, then this roll's die (see motelStop).
    await this.move(p, n + bonus, n);
  }

  /**
   * Teams mode, at the start of the team's turn, once both are ready: `p` (moving first) and then
   * `mate` roll a die each, and `p` chooses which die they take (the teammates swap who moves
   * first every round: `advance`). The teammate's die is kept for their own move later this turn
   * (`teamDie`); returns `p`'s die.
   */
  async teamRoll(p: Player, mate: Player): Promise<number> {
    const G = this.G;
    // The one moving first picks.
    const picker = p;
    const other = picker === p ? mate : p;
    // The picker is the one in charge while the dice are rolled and chosen.
    await this.emit({ type: 'teamActive', pid: picker.id });
    const a = rollMove(G);
    await this.emit({ type: 'teamRoll', pid: p.id, value: a });
    await this.log(`${p.name} rolled a ${a}.`, p.id, 'move');
    const b = rollMove(G);
    await this.emit({ type: 'teamRoll', pid: mate.id, value: b });
    await this.log(`${mate.name} rolled a ${b}.`, mate.id, 'move');
    const dice = [
      { pid: p.id, value: a },
      { pid: mate.id, value: b },
    ];
    let pick = picker === p ? 0 : 1;
    if (a !== b) {
      const reach = [0, 1].map((i) => ({
        pick: i,
        moves: [picker, other].map((q) => {
          const die = dice[q === picker ? i : 1 - i].value;
          const steps = die + Math.max(0, Math.floor(q.motelMoves ?? 0));
          return { pid: q.id, die, steps, dests: this.destinations(q, steps) };
        }),
      }));
      const ans = await this.ask({ kind: 'teamDice', pid: picker.id, dice, mate: other.id, reach });
      if (ans === 0 || ans === 1) pick = ans;
    }
    const mine = dice[pick].value;
    const theirs = dice[1 - pick].value;
    const held = [
      { pid: picker.id, value: mine },
      { pid: other.id, value: theirs },
    ];
    await this.emit({ type: 'teamDice', picker: picker.id, dice: held });
    await this.log(
      a === b
        ? `${p.name} and ${mate.name} both move ${a}.`
        : `${picker.name} took the ${mine}; ${other.name} gets the ${theirs}.`,
      picker.id,
      'move',
      [other.id],
    );
    const pDie = picker === p ? mine : theirs;
    mate.teamDie = picker === p ? theirs : mine;
    return pDie;
  }

  /** Every square the player could stop on after exactly n steps, with the best route to each. */
  destinations(p: Player, n: number): Route[] {
    const G = this.G;
    const all = new Map<number, number[][]>();
    const walk = (node: number, prev: number, left: number, path: number[]) => {
      if (left === 0) {
        const list = all.get(node) ?? [];
        list.push(path);
        all.set(node, list);
        return;
      }
      for (const nx of nextSteps(G.nodes[node], prev)) {
        const sq = G.nodes[nx];
        const target = sq.t === 'portal' ? G.nodes[sq.link ?? -1] : null;
        if (target && target.id !== nx) walk(target.id, -1, left - 1, [...path, nx, target.id]);
        else walk(nx, node, left - 1, [...path, nx]);
      }
    };
    walk(p.node, p.prev, n, []);
    const out: Route[] = [];
    for (const [node, paths] of all) {
      let best = paths[0];
      let bestScore = -Infinity;
      for (const path of paths) {
        const s = this.routeScore(p, path);
        if (s > bestScore) {
          bestScore = s;
          best = path;
        }
      }
      out.push({ node, path: best });
    }
    return out.sort((a, b) => a.node - b.node);
  }

  /** Prefer routes that collect new suits, pass the bank with a promotion ready, and avoid tolls. */
  routeScore(p: Player, path: number[]): number {
    const G = this.G;
    const held = p.suits.slice();
    let change = G.changeSuit;
    let score = 0;
    for (const [index, id] of path.entries()) {
      const sq = G.nodes[id];
      const si = SUIT_TYPES.indexOf(sq.t);
      if (si >= 0 && !held[si]) {
        held[si] = true;
        score += 100;
      } else if (sq.t === 'change') {
        if (!held[change]) {
          held[change] = true;
          score += 100;
        }
        change = (change + 1) % 4;
      } else if (sq.t === 'randomSuit') {
        // Estimate one missing suit without consuming the game's RNG while scoring routes.
        const missing = held.indexOf(false);
        if (missing >= 0) {
          held[missing] = true;
          score += 100;
        }
      } else if (sq.t === 'jackpot') {
        score += index === path.length - 1 ? (sq.pot ?? 0) : -K.jackpotPass;
      } else if ((sq.t === 'gain' || sq.t === 'loss') && index === path.length - 1) {
        score += sq.t === 'gain' ? K.cashTile : -K.cashTile;
      } else if (sq.t === 'bank') {
        if (held.filter(Boolean).length + p.wild >= 4) score += 500;
      } else if (sq.t === 'plot' && sq.b === 'checkpoint' && sq.owner >= 0 && !owns(this.G, sq.owner, p.id)) {
        if (!shopsClosed(G, G.players[sq.owner])) score -= sq.toll;
      }
    }
    return score;
  }

  /**
   * Walk n steps. `die` is this turn's die when the move is a roll that may include saved motel
   * spaces: those are used first, so checking in again only saves what is left of this die.
   */
  async move(p: Player, n: number, die?: number) {
    const G = this.G;
    const dests = this.destinations(p, n);
    let choice = dests[0];
    if (dests.length > 1) {
      const node = await this.ask({ kind: 'path', pid: p.id, dests, steps: n });
      choice = dests.find((d) => d.node === node) ?? dests[0];
    }
    const path = choice.path;
    let left = n;
    let arrivedByWarp = false;
    for (let i = 0; i < path.length; i++) {
      arrivedByWarp = false;
      const next = path[i];
      const from = p.node;
      p.prev = p.node;
      p.node = next;
      left--;
      addStat(p, 'steps', 1);
      await this.emit({ type: 'step', pid: p.id, from, to: next, left });
      if (i + 1 < path.length && G.nodes[next].t === 'portal' && G.nodes[next].link === path[i + 1]) {
        await this.warp(p, path[++i], 'portal', undefined, left > 0);
        arrivedByWarp = true;
      }
      if (left > 0) {
        await this.passSquare(p, G.nodes[p.node], arrivedByWarp);
        if (G.over) return;
        // Passing a motel: the player may stop there instead, giving up the rest of the roll.
        // Only this turn's die can be saved again: any old saved spaces still left are lost.
        const keep = die == null ? left : Math.min(left, die);
        if (await this.motelStop(p, G.nodes[p.node], keep)) return;
      }
    }
    // Arrival at a paired portal does not immediately send the player back.
    if (G.nodes[p.node].t === 'portal') {
      await this.emit({ type: 'land', pid: p.id, sq: p.node });
      if (!arrivedByWarp) await this.logArrival(p, G.nodes[p.node]);
    } else await this.land(p, G.nodes[p.node], arrivedByWarp);
  }

  async passSquare(p: Player, sq: Square, suitCollected = false) {
    if (SUIT_TYPES.includes(sq.t) || sq.t === 'change' || sq.t === 'randomSuit') {
      if (!suitCollected) await this.collectSuit(p, sq, true);
    } else if (sq.t === 'jackpot') {
      sq.pot = (sq.pot ?? 0) + K.jackpotPass;
      await this.pay(p, null, K.jackpotPass, 'Jackpot contribution', sq.id);
      await this.log(
        `${p.name} added ${K.jackpotPass}G to the jackpot. Pot: ${sq.pot}G.`,
        p.id,
        'money',
        [],
        { sq: sq.id },
      );
    } else if (sq.t === 'bank') await this.bankVisit(p, false);
    else if (sq.t === 'plot' && sq.b === 'checkpoint' && sq.owner >= 0) {
      // A rival pays the toll; the owner (or their teammate) pays nothing, but the toll still goes up.
      if (rivalOwned(this.G, sq, p)) await this.payToll(p, sq);
      else await this.raiseToll(p, sq);
    }
  }

  /** Check in while passing: finish the move, pay once, and save the unused spaces. */
  async motelStop(p: Player, sq: Square, left: number): Promise<boolean> {
    if (left <= 0 || sq.t !== 'plot' || sq.b !== 'motel' || sq.owner < 0) return false;
    const owner = this.G.players[sq.owner];
    if (shopsClosed(this.G, owner)) return false;
    // Your own motel, or your teammate's, costs only the small check-in fee (paid to the bank).
    const own = allies(this.G, sq.owner, p);
    const fee = own ? K.motelFee : squareFee(this.G, sq, p);
    const yes = await this.ask({ kind: 'motelStop', pid: p.id, sq: sq.id, fee, left });
    if (yes !== true) return false;
    p.prev = -1;
    p.motelMoves = left;
    await this.emit({ type: 'land', pid: p.id, sq: sq.id });
    await this.logArrival(p, sq);
    if (own) await this.pay(p, null, fee, 'Motel check-in');
    else await this.chargeFee(p, sq, fee);
    await this.log(
      `${p.name} checked in at the motel and saved ${left} spaces for their next roll.`,
      p.id,
      'move',
    );
    return true;
  }

  /** The owner passes their own checkpoint: no money changes hands, the toll rises. */
  async raiseToll(p: Player, sq: Square) {
    sq.toll += K.tollStep;
    await this.emit({ type: 'value', sqs: [sq.id] });
    const whose =
      sq.owner === p.id
        ? 'their'
        : allies(this.G, sq.owner, p)
          ? "their team's"
          : `${this.G.players[sq.owner].name}'s`;
    await this.log(`${p.name} passed ${whose} checkpoint. Its toll is now ${sq.toll}G.`, p.id, 'property');
  }

  /** Jump to a square. `passing` defers a portal-through jackpot to passSquare instead of paying it out. */
  async warp(p: Player, to: number, how: TravelKind = 'warp', other?: number, passing = false) {
    const from = p.node;
    p.node = to;
    p.prev = -1;
    await this.emit({ type: 'warp', pid: p.id, to, from, how, ...(other != null ? { other } : {}) });
    await this.logArrival(p, this.G.nodes[to]);
    // Touching a suit is enough, regardless of which ride moved this player.
    const dest = this.G.nodes[to];
    if (SUIT_TYPES.includes(dest.t) || dest.t === 'change' || dest.t === 'randomSuit')
      await this.collectSuit(p, dest);
    if (dest.t === 'jackpot' && !passing) await this.collectJackpot(p, dest);
    if ((dest.t === 'gain' || dest.t === 'loss') && !passing) await this.cashTile(p, dest);
  }

  /** Fixed public cash, without shop fees, commissions or dividends; never triggered by passing. */
  async cashTile(p: Player, sq: Square) {
    const gain = sq.t === 'gain';
    await this.pay(gain ? null : p, gain ? p : null, K.cashTile, gain ? 'Gain tile' : 'Loss tile', sq.id);
    await this.log(
      `${p.name} ${gain ? 'gained' : 'lost'} ${K.cashTile}G on ${gain ? 'Gain' : 'Lose'} ${K.cashTile}G.`,
      p.id,
      'money',
      [],
      { sq: sq.id },
    );
    // A swapped-in player is not the current player and will not reach this turn's debt check.
    if (!gain && p.cash < 0 && !allies(this.G, p, this.current)) await this.settleDebt(p);
  }

  /** The shared pot has no owner, dividends or commissions. A landing never charges a pass fee. */
  async collectJackpot(p: Player, sq: Square) {
    const amount = sq.pot ?? 0;
    sq.pot = 0;
    if (amount <= 0) return;
    await this.pay(null, p, amount, 'Jackpot payout', sq.id);
    await this.log(`${p.name} collected ${amount}G from the jackpot!`, p.id, 'money', [], { sq: sq.id });
  }

  // ---------------------------------------------------------------- suits, bank, promotion

  /** Pick up a suit (`passing` = collected on the way past, without stopping). */
  async collectSuit(p: Player, sq: Square, passing = false) {
    let si = SUIT_TYPES.indexOf(sq.t);
    if (sq.t === 'change') {
      si = this.G.changeSuit;
      this.G.changeSuit = (this.G.changeSuit + 1) % 4;
    }
    if (sq.t === 'randomSuit') {
      const missing = SUITS.map((_, i) => i).filter((i) => !p.suits[i]);
      if (!missing.length) return;
      si = missing[randInt(this.G, missing.length)];
    }
    if (si < 0 || p.suits[si]) return;
    giveSuit(this.G, p, si);
    await this.emit({ type: 'suit', pid: p.id, suit: si, passing });
    await this.log(`${p.name} collected the ${SUITS[si]}.`, p.id, 'suit', [], { sq: sq.id });
  }

  /**
   * Reaching the bank (passing or landing). The win is checked first: a player who arrives with
   * the target net worth wins, but one who only reaches it through this visit's promotion has to
   * come back. Then the promotion. Stock can be bought when landing here, or when passing and
   * leveling up; otherwise passing does nothing.
   */
  async bankVisit(p: Player, landed: boolean) {
    const G = this.G;
    if (goalWorth(G, p) >= G.target) {
      await this.endGame(
        p,
        teamMode(G) ? `Their team reached the ${G.target}G goal` : `Reached the ${G.target}G target`,
      );
      return;
    }
    let promoted = false;
    if (canPromote(p)) {
      await this.promote(p, true);
      promoted = true;
    }
    if (G.rules === 'standard' && (landed || promoted)) await this.buyStockFlow(p, 0);
    if (landed) p.prev = -1;
  }

  /**
   * Promotion: a level up and a salary; the suits (and any Suit Yourself cards used) are spent.
   * Teams sharing their suits are promoted together: the team goes up a level (both teammates)
   * and earns `K.teamPromotion` of a salary.
   */
  async promote(p: Player, useWilds: boolean) {
    const mates = suitMates(this.G, p);
    const team = mates.length > 1;
    if (useWilds) giveWild(this.G, p, -(4 - suitCount(p)));
    const pay = promotionPay(this.G, p);
    for (const q of mates) {
      q.level++;
      q.suits = [false, false, false, false];
    }
    p.stats.salary += pay;
    await this.pay(null, p, pay, 'Salary');
    await this.emit({ type: 'promote', pid: p.id, level: p.level, salary: pay });
    await this.log(
      team
        ? `${p.name}'s team was promoted to level ${p.level} and earned ${pay}G.`
        : `${p.name} was promoted to level ${p.level} and earned ${pay}G.`,
      p.id,
      'suit',
      team ? mates.filter((q) => q !== p).map((q) => q.id) : [],
    );
  }

  // ---------------------------------------------------------------- landing

  async land(p: Player, sq: Square, arrivalHandled = false): Promise<void> {
    const G = this.G;
    await this.emit({ type: 'land', pid: p.id, sq: sq.id });
    if (!arrivalHandled) await this.logArrival(p, sq);
    switch (sq.t) {
      case 'shop':
        return this.landShop(p, sq);
      case 'plot':
        return this.landPlot(p, sq);
      case 'bank':
        return this.bankVisit(p, true);
      case 'gain':
      case 'loss':
        if (!arrivalHandled) await this.cashTile(p, sq);
        return;
      case 'jackpot':
        if (!arrivalHandled) await this.collectJackpot(p, sq);
        return;
      case 'venture':
        return this.venture(p);
      case 'spade':
      case 'heart':
      case 'diamond':
      case 'club':
      case 'randomSuit':
        if (!arrivalHandled) await this.collectSuit(p, sq);
        return this.venture(p);
      case 'change':
        if (!arrivalHandled) await this.collectSuit(p, sq);
        return;
      case 'roll':
        return this.rollAgain(p);
      case 'break':
        p.onBreak = true;
        await this.log(
          sharedTeam(G)
            ? `${p.name} takes a break: their team's shops close until the team's next turn.`
            : `${p.name} takes a break: their shops close until their ${teamMode(G) ? "team's " : ''}next turn.`,
          p.id,
          'effect',
        );
        await this.emit({ type: 'closed', pids: [p.id] });
        return;
      case 'boon':
      case 'boom': {
        const rate = sq.t === 'boon' ? K.boon : K.boom;
        p.boon = Math.max(p.boon, rate);
        await this.log(
          `${p.name} earns ${rate * 100}% commission on every fee until their ${teamMode(G) ? "team's " : ''}next turn.`,
          p.id,
          'effect',
        );
        return;
      }
      case 'hike':
        // Teams: the raise builds on the team's current one (fees use the highest on the team).
        p.boost = Math.round(feeBoost(G, p) * K.hike * 1000) / 1000;
        await this.log(
          sharedTeam(G)
            ? `${p.name}'s team's fees are 10% higher until the team's next turn.`
            : `${p.name}'s fees are 10% higher until their ${teamMode(G) ? "team's " : ''}next turn.`,
          p.id,
          'effect',
        );
        return;
      case 'taxi':
        return this.taxi(p);
      case 'swap':
        return this.swap(p);
      case 'broker':
        if (G.rules === 'easy') return this.venture(p);
        return this.buyStockFlow(p, 0);
      case 'cannon':
        return this.cannon(p);
      case 'portal':
      case 'warp': {
        const to = sq.link ?? -1;
        if (to >= 0 && to !== sq.id && G.nodes[to]) {
          await this.log(`${p.name} warped away.`, p.id, 'move');
          await this.warp(p, to, sq.t === 'portal' ? 'portal' : 'warp');
          // Either kind may lead to the bank: arriving there counts as stopping at it.
          if (G.nodes[to].t === 'bank') await this.bankVisit(p, true);
        }
        return;
      }
      case 'arcade':
        return playArcade(this, p);
    }
  }

  async rollAgain(p: Player) {
    if (this.chain >= K.rollChainMax) {
      await this.log(`${p.name} has rolled enough this turn.`, p.id, 'move');
      return;
    }
    this.chain++;
    await this.log(`${p.name} rolls again!`, p.id, 'move');
    await this.rollAndMove(p);
  }

  async cannon(p: Player) {
    const G = this.G;
    const options = G.players.filter((q) => q.id !== p.id && !q.bankrupt).map((q) => q.id);
    if (!options.length) return;
    let target = await this.ask({ kind: 'cannonTarget', pid: p.id, options });
    if (!options.includes(target)) target = options[0];
    const q = G.players[target];
    await this.log(`${p.name} was fired from the cannon to ${q.name}.`, p.id, 'move', [q.id]);
    await this.warp(p, q.node, 'cannon');
    const dest = G.nodes[q.node];
    if (dest.t === 'bank') await this.bankVisit(p, true);
  }

  /** The squares a taxi can take you to: every property someone owns, and the bank. */
  taxiStops(): number[] {
    return this.G.nodes.filter((s) => (isProperty(s) && s.owner >= 0) || s.t === 'bank').map((s) => s.id);
  }

  /**
   * Taxi: ride straight to any owned property or the bank, without its landing effect (a property
   * charges nothing and offers nothing; the bank counts as passing it: the win check and a
   * promotion). With no owned property anywhere, it goes straight to the bank without asking.
   */
  async taxi(p: Player): Promise<void> {
    const G = this.G;
    const options = this.taxiStops();
    const banks = options.filter((id) => G.nodes[id].t === 'bank');
    if (!options.length) return;
    let to: number;
    if (options.length === banks.length) to = banks[0];
    else {
      const pick = await this.ask({
        kind: 'pickSquare',
        pid: p.id,
        purpose: 'taxi',
        options,
        optional: false,
      });
      to = pick != null && options.includes(pick) ? pick : (banks[0] ?? options[0]);
    }
    await this.log(
      G.nodes[to].t === 'bank' ? `${p.name} took a taxi to the bank.` : `${p.name} took a taxi.`,
      p.id,
      'move',
    );
    await this.warp(p, to, 'taxi');
    if (G.nodes[to].t === 'bank') await this.bankVisit(p, false);
  }

  /** Swap: trade places with another player. */
  async swap(p: Player) {
    const G = this.G;
    const options = G.players.filter((q) => q.id !== p.id && !q.bankrupt).map((q) => q.id);
    if (!options.length) return;
    let target = await this.ask({ kind: 'swapTarget', pid: p.id, options });
    if (!options.includes(target)) target = options[0];
    const q = G.players[target];
    const mine = p.node;
    await this.log(`${p.name} swapped places with ${q.name}.`, p.id, 'move', [q.id]);
    await this.warp(p, q.node, 'swap', q.id);
    await this.warp(q, mine, 'swapBack');
    // The shared arrival already collected suits for both players; the initiator visits the bank.
    const dest = G.nodes[p.node];
    if (dest.t === 'bank') await this.bankVisit(p, true);
  }

  async landShop(p: Player, sq: Square) {
    const G = this.G;
    if (sq.owner < 0) {
      if (!canAfford(G, p, sq.value)) return;
      const yes = await this.ask({ kind: 'buyShop', pid: p.id, sq: sq.id, price: sq.value });
      if (yes && canAfford(G, p, sq.value)) await this.buySquare(p, sq, sq.value, null, 'bought');
      else if (!yes) await this.log(`${p.name} passed on buying a shop for ${sq.value}G.`, p.id, 'property');
      return;
    }
    // Landing on your own shop (or a teammate's, when they share everything) lets you invest in
    // any of your shops.
    if (owns(G, sq.owner, p.id)) return this.investFlow(p, ownedShops(G, p.id));
    if (allies(G, sq.owner, p)) return this.teammateStay(p, sq);
    return this.rivalShop(p, sq);
  }

  /**
   * Teams mode: landing on a teammate's property costs nothing. With own wallets
   * (`G.ownWallets`) the player may then invest in their own shops (never the teammate's), as on
   * their own shop.
   */
  async teammateStay(p: Player, sq: Square) {
    const owner = this.G.players[sq.owner];
    await this.log(`${p.name} stayed free at ${owner.name}'s place.`, p.id, 'effect', [owner.id], {
      sq: sq.id,
    });
    if (!this.G.ownWallets) return;
    // Partners: the team's buildings that do something for their user (a balloon ride, the
    // agency's shop purchase, calling everyone home) work for the teammate too.
    if (sq.t === 'plot' && (sq.b === 'balloon' || sq.b === 'agency' || sq.b === 'home'))
      return this.ownPlot(p, sq);
    await this.investFlow(p, ownedShops(this.G, p.id));
  }

  async rivalShop(p: Player, sq: Square) {
    const G = this.G;
    const owner = G.players[sq.owner];
    if (shopsClosed(this.G, owner)) {
      // No fee while the owner is closed, but the shop can still be bought out. Shops are open
      // or closed with their owner, so it opens (or stays closed) with whoever buys it.
      await this.log(`${owner.name}'s shop is closed. No fee!`, p.id, 'effect', [owner.id]);
      return this.offerBuyout(p, sq);
    }
    await this.chargeFee(p, sq, shopFee(G, sq));
    if (G.over) return;
    await this.offerBuyout(p, sq);
  }

  /** After paying a rival's property, offer to buy it out for 5x its value. */
  async offerBuyout(p: Player, sq: Square) {
    const G = this.G;
    if (G.over || sq.owner < 0 || allies(G, sq.owner, p) || p.bankrupt) return;
    const price = sq.value * K.buyoutX;
    if (price <= 0 || !canAfford(G, p, price)) return;
    const yes = await this.ask({ kind: 'buyout', pid: p.id, sq: sq.id, price });
    if (yes && canAfford(G, p, price)) await this.buyout(p, sq);
    else if (!yes) {
      const owner = G.players[sq.owner];
      await this.log(`${p.name} passed on buying out ${owner.name}'s shop for ${price}G.`, p.id, 'property', [
        owner.id,
      ]);
    }
  }

  async buyout(p: Player, sq: Square) {
    const owner = this.G.players[sq.owner];
    const price = sq.value * K.buyoutX;
    sq.owner = p.id;
    addStat(p, 'buyouts', 1);
    await this.payAll(
      [
        [p, owner, sq.value * K.buyoutOwnerX],
        [p, null, price - sq.value * K.buyoutOwnerX],
      ],
      'Buyout',
    );
    const what = sq.t === 'plot' && sq.b && sq.b !== 'star3' ? buildingName(sq.b) : 'shop';
    await this.log(
      `${p.name} bought out ${owner.name}'s ${what} for ${price}G.`,
      p.id,
      'property',
      [owner.id],
      { sq: sq.id },
    );
    await this.transfer(sq, p.id);
  }

  /** Buy an unowned square: pay `price` to `seller` (null = bank) and run expansion. */
  async buySquare(p: Player, sq: Square, price: number, seller: Player | null, verb: string) {
    sq.owner = p.id;
    addStat(p, 'shopsBought', 1);
    await this.pay(p, seller, price, 'Purchase');
    await this.log(`${p.name} ${verb} a shop for ${price}G.`, p.id, 'property', [], { sq: sq.id });
    await this.transfer(sq, p.id);
  }

  async transfer(sq: Square, to: number) {
    sq.owner = to;
    await this.emit({ type: 'owner', sq: sq.id, owner: to });
    await this.expandAndAnnounce(to, sq.g);
  }

  async expandAndAnnounce(pid: number, g: number) {
    const changed = expand(this.G, pid, g);
    if (changed.length) await this.emit({ type: 'value', sqs: changed });
  }

  async investFlow(p: Player, shops: Square[]) {
    const options = shops.map((s) => ({ sq: s.id, room: investRoom(this.G, s) })).filter((o) => o.room > 0);
    // Players may invest more than their cash when stock or property could cover it: they sell
    // to pay back the bank at the end of the turn, like any other debt.
    const sellable = this.debtAssets(p).reduce((sum, a) => sum + a.amount, 0);
    const max = Math.floor(Math.min(K.investCap, p.cash + sellable));
    // Say why nothing happens, so landing on your own property never looks like a skipped choice.
    if (!options.length) return this.log(`${p.name} has no shops to invest in.`, p.id, 'property');
    if (max <= 0) return this.log(`${p.name} has no money to invest.`, p.id, 'property');
    const ans = await this.ask({ kind: 'invest', pid: p.id, shops: options, max });
    if (!ans) return this.log(`${p.name} chose not to invest.`, p.id, 'property');
    const opt = options.find((o) => o.sq === ans.sq);
    if (!opt) return;
    const amount = Math.floor(Math.min(ans.amount, opt.room, max));
    if (amount <= 0) return;
    const sq = this.G.nodes[opt.sq];
    sq.value += amount;
    this.repairDistrict(sq.d, amount * K.investRepair);
    addStat(p, 'invested', amount);
    await this.pay(p, null, amount, 'Investment', sq.id);
    await this.emit({ type: 'value', sqs: [sq.id] });
    await this.log(`${p.name} invested ${amount}G.`, p.id, 'property', [], { sq: sq.id });
  }

  /** A rival pays a fee on `sq`; dividends and commissions are paid on the fee actually paid. */
  async chargeFee(payer: Player, sq: Square, fee: number) {
    const G = this.G;
    if (fee <= 0 || sq.owner < 0) return;
    const owner = G.players[sq.owner];
    await this.pay(payer, owner, fee, 'Fee');
    payer.stats.feesPaid += fee;
    owner.stats.feesEarned += fee;
    addStat(owner, 'biggestFee', fee, true);
    await this.log(`${payer.name} paid ${owner.name} ${fee}G.`, payer.id, 'money', [owner.id], { sq: sq.id });
    if (G.rules === 'standard' && sq.d >= 0) {
      for (const q of G.players) {
        if (owns(G, q.id, payer.id) || !walletHead(G, q) || q.bankrupt || q.shares[sq.d] <= 0) continue;
        const div = Math.floor((fee * q.shares[sq.d]) / K.divDivisor);
        if (div > 0) {
          q.stats.dividends += div;
          await this.pay(null, q, div, 'Dividend');
          await this.log(`${q.name} earned ${div}G in dividends.`, q.id, 'stock');
        }
      }
    }
    for (const q of G.players) {
      // Teams sharing a wallet earn one commission: the strongest either teammate holds.
      const rate = teamBoon(G, q);
      if (owns(G, q.id, payer.id) || !walletHead(G, q) || q.bankrupt || rate <= 0) continue;
      const com = Math.floor(fee * rate);
      if (com > 0) {
        q.stats.commission += com;
        await this.pay(null, q, com, 'Commission');
        await this.log(`${q.name} earned ${com}G in commission.`, q.id, 'money');
      }
    }
  }

  async payToll(p: Player, sq: Square) {
    const owner = this.G.players[sq.owner];
    if (shopsClosed(this.G, owner)) return;
    const fee = squareFee(this.G, sq);
    await this.chargeFee(p, sq, fee);
    sq.toll += K.tollStep;
    await this.emit({ type: 'value', sqs: [sq.id] });
  }

  // ---------------------------------------------------------------- vacant plots

  async landPlot(p: Player, sq: Square) {
    const G = this.G;
    if (sq.owner < 0) {
      const options = BUILDABLE.filter((b) => canAfford(G, p, b.cost) && buildingAvailable(G, b.b)).map(
        ({ b, cost }) => ({ b, cost }),
      );
      if (!options.length) return;
      const b = await this.ask({ kind: 'build', pid: p.id, sq: sq.id, options });
      const cost = b ? buildingCost(b) : 0;
      if (!b) return this.log(`${p.name} passed on building on the vacant plot.`, p.id, 'property');
      if (!canAfford(G, p, cost)) return;
      sq.b = b;
      sq.value = cost;
      sq.lv = 0;
      sq.toll = K.toll0;
      sq.owner = p.id;
      await this.pay(p, null, cost, 'Construction');
      await this.log(`${p.name} built a ${buildingName(b)}.`, p.id, 'property', [], { sq: sq.id });
      await this.transfer(sq, p.id);
      return;
    }
    if (owns(G, sq.owner, p.id)) return this.ownPlot(p, sq);
    if (allies(G, sq.owner, p)) return this.teammateStay(p, sq);
    const owner = G.players[sq.owner];
    if (shopsClosed(this.G, owner)) {
      // Closed: no fee or effect, but it can still be bought out (see rivalShop).
      await this.log(`${owner.name}'s ${buildingName(sq.b!)} is closed.`, p.id, 'effect', [owner.id]);
      return this.offerBuyout(p, sq);
    }
    switch (sq.b) {
      case 'checkpoint':
        await this.payToll(p, sq);
        break;
      case 'agency':
        p.onBreak = true;
        await this.log(
          `${p.name} was talked into a break at ${owner.name}'s Estate Agency. Their shops close.`,
          p.id,
          'effect',
          [owner.id],
        );
        await this.emit({ type: 'closed', pids: [p.id] });
        break;
      case 'star3':
        return this.rivalShop(p, sq);
      default:
        await this.chargeFee(p, sq, squareFee(G, sq, p));
    }
    await this.offerBuyout(p, sq);
  }

  async ownPlot(p: Player, sq: Square) {
    const G = this.G;
    switch (sq.b) {
      case 'checkpoint':
      case 'star3':
        return this.investFlow(p, ownedShops(G, p.id));
      case 'circus': {
        if (sq.lv >= 3) return this.log(`${p.name}'s circus is already at its top level.`, p.id, 'property');
        const cost = K.circusUp[sq.lv];
        // Like any purchase, an upgrade may dip into stock and property value (sold at the end of the turn).
        if (!canAfford(G, p, cost)) {
          return this.log(`${p.name} can't afford the ${cost}G circus upgrade.`, p.id, 'property');
        }
        const yes = await this.ask({ kind: 'circusUpgrade', pid: p.id, sq: sq.id, cost, tier: sq.lv + 1 });
        if (!yes) return this.log(`${p.name} passed on the ${cost}G circus upgrade.`, p.id, 'property');
        if (!canAfford(G, p, cost)) return;
        sq.lv++;
        sq.value += cost;
        await this.pay(p, null, cost, 'Circus upgrade');
        await this.emit({ type: 'value', sqs: [sq.id] });
        await this.log(
          `${p.name} upgraded the circus. Show fee is now ${K.circus[sq.lv]}G.`,
          p.id,
          'property',
        );
        return;
      }
      case 'balloon': {
        const options = G.nodes
          .filter((s) => !(s.t === 'plot' && s.b === 'balloon' && s.owner >= 0 && allies(G, s.owner, p)))
          .map((s) => s.id);
        const to = await this.ask({
          kind: 'pickSquare',
          pid: p.id,
          purpose: 'balloon',
          options,
          optional: true,
        });
        if (to == null || !options.includes(to)) return;
        await this.log(`${p.name} took the balloon.`, p.id, 'move');
        await this.warp(p, to, 'balloon');
        return this.landAfterWarp(p);
      }
      case 'tax': {
        const amt = Math.floor(Math.max(0, netWorth(G, p)) * K.taxOwner);
        await this.log(`The Tax Office pays ${p.name} a ${amt}G rebate.`, p.id, 'money');
        return this.pay(null, p, amt, 'Tax rebate');
      }
      case 'motel':
        return this.investFlow(p, ownedShops(G, p.id));
      case 'home': {
        const others = G.players.filter((q) => q.id !== p.id && !q.bankrupt);
        await this.log(
          `${p.name} called everyone home!`,
          p.id,
          'move',
          others.map((q) => q.id),
        );
        for (const q of others) await this.warp(q, sq.id, 'home');
        return;
      }
      case 'agency': {
        const options = G.nodes
          .filter((s) => s.t === 'shop' && s.owner < 0 && canAfford(G, p, s.value))
          .map((s) => s.id);
        if (!options.length) return;
        const id = await this.ask({
          kind: 'pickSquare',
          pid: p.id,
          purpose: 'agency',
          options,
          optional: true,
        });
        if (id == null) return this.log(`${p.name} passed on buying a shop.`, p.id, 'property');
        if (!options.includes(id)) return;
        const target = G.nodes[id];
        if (canAfford(G, p, target.value)) await this.buySquare(p, target, target.value, null, 'bought');
        return;
      }
    }
  }

  /** Landing after a warp that applies the destination's landing effect (balloon, zoom). */
  async landAfterWarp(p: Player) {
    const sq = this.G.nodes[p.node];
    await this.land(p, sq, true);
  }

  // ---------------------------------------------------------------- venture

  async venture(p: Player) {
    const G = this.G;
    if (G.vg.owner.every((o) => o >= 0)) resetVentureGrid(G);
    let panel = await this.ask({ kind: 'venturePanel', pid: p.id, owner: G.vg.owner.slice() });
    if (!(panel >= 0 && panel < 64) || G.vg.owner[panel] >= 0) panel = G.vg.owner.findIndex((o) => o < 0);
    G.vg.owner[panel] = p.id;
    addStat(p, 'ventures', 1);
    const card = CARDS[G.vg.cards[panel]];
    // Every line of 4+ panels through the new one pays 10G per panel (a full line of 8 pays 200G).
    // Teams: panels either teammate flipped are the team's, so they make lines together.
    const lines = linesThrough(teamPanels(G, G.vg.owner, p.id), panel, p.id);
    const bonus = lines.reduce((s, l) => s + lineBonus(l.length), 0);
    await this.emit({
      type: 'venture',
      pid: p.id,
      panel,
      card: card.id,
      title: card.title,
      text: cardText(this.G, card),
      line: Math.max(1, ...lines.map((l) => l.length)),
      lines,
      bonus,
    });
    // Everyone keeps the card up until the player who drew it has read it and closes it; only
    // then is it logged and any line bonus paid.
    await this.ask({ kind: 'ventureRead', pid: p.id, card: card.id });
    // The line just names the card (the log opens its details); what it does nests under it.
    await this.log(`${p.name} drew ${card.title}.`, p.id, 'card', [], { card: card.id });
    const cardLine = this.G.log[0].id;
    this.logUnder = cardLine;
    if (bonus) {
      const desc = lines.map((l) => l.length).join(' and ');
      await this.log(
        `${p.name} made ${lines.length > 1 ? 'lines' : 'a line'} of ${desc} panels and earned ${bonus}G.`,
        p.id,
        'card',
      );
      await this.pay(null, p, bonus, 'Line bonus');
    }
    await card.run(this, p);
    if (this.logUnder === cardLine) this.logUnder = undefined;
  }

  // ---------------------------------------------------------------- stocks

  async buyStockFlow(p: Player, discount: number) {
    const G = this.G;
    if (G.rules !== 'standard' || p.cash <= 0) return;
    const ans = await this.ask({ kind: 'buyStock', pid: p.id, discount, maxSpend: p.cash });
    if (!ans) return this.log(`${p.name} passed on buying stock.`, p.id, 'stock');
    const d = ans.d;
    if (!(d >= 0 && d < G.factor.length)) return;
    // n x a whole-coin price per share (see shareTradePrice), less any discount.
    const cost = (k: number) => shareTradeTotal(G, d, k, true, discount);
    let n = Math.min(Math.floor(ans.n), K.maxBuy);
    while (n > 0 && cost(n) > p.cash) n--;
    if (n <= 0) return;
    const total = cost(n);
    giveShares(G, p, d, n);
    if (dynamicStocks(G)) this.repairDistrict(d, n);
    else bumpFactor(G, d, true, n);
    addStat(p, 'stockBought', total);
    await this.pay(p, null, total, 'Stock');
    await this.log(`${p.name} bought ${n} ${G.districts[d].name} shares for ${total}G.`, p.id, 'stock');
  }

  /**
   * Shares' worth put back into a district (bought, or invested as shares' worth) repairs its
   * sell-off dent by K.repairPerShare each. Nothing builds up while the district is not dented.
   */
  repairDistrict(d: number, worth: number) {
    const m = market(this.G);
    m.cut[d] = Math.max(0, m.cut[d] - worth * K.repairPerShare);
  }

  async sellStock(p: Player, d: number, n: number, premium: number) {
    const G = this.G;
    if (G.rules !== 'standard' || !(d >= 0 && d < p.shares.length)) return;
    n = Math.min(Math.floor(n), p.shares[d]);
    if (n <= 0) return;
    const amount = shareTradeTotal(G, d, n, false, premium);
    giveShares(G, p, d, -n);
    if (dynamicStocks(G)) {
      // A sell-off: K.sellOff+ shares of one district sold in a turn dent it, more the more
      // are sold. The seller was paid above, before the dent.
      const m = market(G);
      m.sold[d] += n;
      const cut = sellOffCut(m.sold[d]);
      m.cut[d] = Math.min(1 - K.confMin, m.cut[d] + cut - m.turnCut[d]);
      m.turnCut[d] = cut;
    } else bumpFactor(G, d, false, n);
    addStat(p, 'stockSold', amount);
    await this.pay(null, p, amount, 'Stock sale');
    await this.log(`${p.name} sold ${n} ${G.districts[d].name} shares for ${amount}G.`, p.id, 'stock');
  }

  // ---------------------------------------------------------------- trades and auctions

  validTrade(o: TradeOffer): boolean {
    const G = this.G;
    const a = G.players[o.from];
    const b = G.players[o.to];
    // Teammates are one side: they never trade with each other, except Partners teammates
    // (each keeping their own things), who may also pass suits and Suit Yourself cards.
    if (!a || !b || !canTradeWith(G, a, b)) return false;
    const mates = allies(G, a, b);
    if (!Array.isArray(o.give) || !Array.isArray(o.get)) return false;
    const sg = o.suitsGive ?? [];
    const sr = o.suitsGet ?? [];
    const wg = o.wildGive ?? 0;
    const wr = o.wildGet ?? 0;
    if (!Array.isArray(sg) || !Array.isArray(sr)) return false;
    if (!mates && (sg.length || sr.length || wg || wr)) return false;
    // A suit passes only from someone holding it to someone without it.
    const suitOk = (list: number[], from: Player, to: Player) =>
      new Set(list).size === list.length &&
      list.every((i) => Number.isInteger(i) && i >= 0 && i < 4 && from.suits[i] && !to.suits[i]);
    if (!suitOk(sg, a, b) || !suitOk(sr, b, a)) return false;
    if (!Number.isInteger(wg) || !Number.isInteger(wr) || wg < 0 || wr < 0 || wg > a.wild || wr > b.wild)
      return false;
    if (
      o.cashGive < 0 ||
      o.cashGet < 0 ||
      o.cashGive > Math.max(0, a.cash) ||
      o.cashGet > Math.max(0, b.cash)
    )
      return false;
    if (
      !o.give.length &&
      !o.get.length &&
      !o.cashGive &&
      !o.cashGet &&
      !sg.length &&
      !sr.length &&
      !wg &&
      !wr
    )
      return false;
    if (new Set(o.give).size !== o.give.length || new Set(o.get).size !== o.get.length) return false;
    return (
      o.give.every((id) => owns(G, G.nodes[id]?.owner ?? -1, a.id)) &&
      o.get.every((id) => owns(G, G.nodes[id]?.owner ?? -1, b.id))
    );
  }

  async trade(offer: TradeOffer) {
    const G = this.G;
    offer = {
      ...offer,
      cashGive: Math.floor(offer.cashGive || 0),
      cashGet: Math.floor(offer.cashGet || 0),
    };
    if (!this.validTrade(offer)) return;
    // The other side may accept, decline, or send back different terms; up to K.tradeCounters
    // counter-offers go back and forth.
    let accepted = false;
    for (let round = 0; ; round++) {
      const ans = await this.ask({
        kind: 'answerTrade',
        pid: offer.to,
        offer,
        canCounter: round < K.tradeCounters,
      });
      if (ans === true) {
        accepted = this.validTrade(offer);
        break;
      }
      const counter = ans && typeof ans === 'object' ? ans.counter : null;
      if (!counter || round >= K.tradeCounters) break;
      const next: TradeOffer = {
        from: offer.to,
        to: offer.from,
        give: (counter.give ?? []).slice(),
        get: (counter.get ?? []).slice(),
        cashGive: Math.floor(counter.cashGive || 0),
        cashGet: Math.floor(counter.cashGet || 0),
        ...(counter.suitsGive?.length ? { suitsGive: counter.suitsGive.slice() } : {}),
        ...(counter.suitsGet?.length ? { suitsGet: counter.suitsGet.slice() } : {}),
        ...(counter.wildGive ? { wildGive: Math.floor(counter.wildGive) } : {}),
        ...(counter.wildGet ? { wildGet: Math.floor(counter.wildGet) } : {}),
      };
      if (!this.validTrade(next)) break;
      // Back-and-forth terms are not logged; the log shows who is deciding while it happens
      // and one line for how the trade ended.
      offer = next;
    }
    const a = G.players[offer.from];
    const b = G.players[offer.to];
    if (accepted) {
      // Both sides' properties and cash change together, then each part is announced.
      const groups = new Set<number>();
      for (const id of offer.give) G.nodes[id].owner = b.id;
      for (const id of offer.get) G.nodes[id].owner = a.id;
      const cash = this.applyPayments([
        [a, b, offer.cashGive],
        [b, a, offer.cashGet],
      ]);
      // Partners: suits and Suit Yourself cards change hands too.
      const moveSuits = (list: number[] | undefined, from: Player, to: Player) =>
        (list ?? []).forEach((i) => {
          from.suits[i] = false;
          to.suits[i] = true;
        });
      moveSuits(offer.suitsGive, a, b);
      moveSuits(offer.suitsGet, b, a);
      a.wild += (offer.wildGet ?? 0) - (offer.wildGive ?? 0);
      b.wild += (offer.wildGive ?? 0) - (offer.wildGet ?? 0);
      await this.log(`${b.name} accepted ${a.name}'s trade.`, a.id, 'property', [b.id]);
      const cards = (suits: number[] | undefined, wild: number | undefined) =>
        [
          ...(suits ?? []).map((i) => SUITS[i]),
          ...(wild ? [`${wild} Suit Yourself card${wild > 1 ? 's' : ''}`] : []),
        ].join(', ');
      if (cards(offer.suitsGive, offer.wildGive))
        await this.log(`${a.name} gave ${b.name} ${cards(offer.suitsGive, offer.wildGive)}.`, a.id, 'suit', [
          b.id,
        ]);
      if (cards(offer.suitsGet, offer.wildGet))
        await this.log(`${b.name} gave ${a.name} ${cards(offer.suitsGet, offer.wildGet)}.`, b.id, 'suit', [
          a.id,
        ]);
      for (const id of [...offer.give, ...offer.get]) {
        groups.add(G.nodes[id].g);
        await this.emit({ type: 'owner', sq: id, owner: G.nodes[id].owner });
      }
      await this.announcePayments(cash, 'Trade');
      for (const g of groups) {
        await this.expandAndAnnounce(a.id, g);
        await this.expandAndAnnounce(b.id, g);
      }
    } else {
      await this.log(`${b.name} declined ${a.name}'s trade.`, a.id, 'property', [b.id]);
    }
    await this.emit({ type: 'trade', offer, accepted: !!accepted });
  }

  async voluntaryAuction(p: Player, sqId: number) {
    const sq = this.G.nodes[sqId];
    if (!sq || !owns(this.G, sq.owner, p.id) || !isProperty(sq)) return;
    await this.log(`${p.name} put a property up for auction.`, p.id, 'property');
    await this.auction(sq, p, sq.value);
  }

  /**
   * Run an auction. `seller` null means the bank (debt sale). The auction itself is live: every
   * bidder may raise (opening bid, then + step) or pass at any moment, and it ends 5 seconds after
   * the last bid or when one bidder is left. The screen runs that and answers one `auction`
   * decision with the winner and price, which are checked here.
   */
  async auction(sq: Square, seller: Player | null, opening: number, formerOwner?: Player) {
    const G = this.G;
    opening = Math.max(1, Math.round(opening));
    const step = Math.max(K.auctionStepMin, Math.round(sq.value * K.auctionStep));
    const start = G.turn;
    const bidders: number[] = [];
    // Listed in turn order, starting after the active player. Anyone in debt sits out, and so does
    // the player who just sold this property to the bank (no buying it straight back).
    for (let i = 1; i <= G.order.length; i++) {
      const q = G.players[G.order[(start + i) % G.order.length]];
      if (q.bankrupt || q.cash < 0) continue;
      if ((seller && allies(G, q, seller)) || (formerOwner && allies(G, q, formerOwner))) continue;
      bidders.push(q.id);
    }
    await this.emit({
      type: 'auctionStart',
      sq: sq.id,
      seller: seller ? seller.id : -1,
      opening,
      step,
      bidders,
    });
    const ans = bidders.length
      ? await this.ask({
          kind: 'auction',
          pid: this.current.id,
          sq: sq.id,
          seller: seller ? seller.id : -1,
          opening,
          step,
          bidders,
        })
      : null;
    const winner = ans && bidders.includes(ans.winner) ? G.players[ans.winner] : null;
    const price = Math.round(ans?.price ?? 0);
    // A bid may go past the winner's cash while selling their stock and property could cover it.
    if (!winner || price < opening || !canAfford(G, winner, price)) {
      const noBids = !ans || ans.winner < 0;
      if (noBids) {
        sq.owner = -1;
        await this.emit({ type: 'owner', sq: sq.id, owner: -1 });
      }
      await this.log(
        noBids ? 'Nobody bid. The property returned to the bank.' : 'No valid bid. No sale.',
        seller?.id,
        'property',
      );
      await this.emit({ type: 'auctionEnd', sq: sq.id, winner: -1, price: 0 });
      return;
    }
    sq.owner = winner.id;
    await this.pay(winner, seller, price, 'Auction');
    await this.log(
      `${winner.name} won the auction for ${price}G.`,
      winner.id,
      'property',
      seller ? [seller.id] : [],
      { sq: sq.id },
    );
    await this.transfer(sq, winner.id);
    await this.emit({ type: 'auctionEnd', sq: sq.id, winner: winner.id, price });
    // The player whose turn it is settles debt at the end of the turn; anyone else sells now.
    if (winner.cash < 0 && !allies(G, winner, this.current)) await this.settleDebt(winner);
  }

  // ---------------------------------------------------------------- debt and bankruptcy

  debtAssets(p: Player): DebtAsset[] {
    const G = this.G;
    const out: DebtAsset[] = [];
    if (G.rules === 'standard') {
      p.shares.forEach((n, d) => {
        if (n > 0) out.push({ kind: 'stock', id: d, amount: n * stockPrice(G, d) });
      });
    }
    for (const sq of ownedSquares(G, p.id)) {
      out.push({ kind: 'square', id: sq.id, amount: Math.floor(sq.value * K.debtSale) });
    }
    return out;
  }

  async settleDebt(p: Player) {
    const G = this.G;
    // Players already asked for a trade during this debt (each is asked once).
    const asked = new Set<number>();
    while (p.cash < 0 && !G.over) {
      const assets = this.debtAssets(p);
      if (!assets.length) {
        await this.bankrupt(p);
        return;
      }
      const trade = G.players.filter((q) => !asked.has(q.id) && canTradeWith(G, p, q)).map((q) => q.id);
      const ans = await this.ask({ kind: 'debt', pid: p.id, assets, ...(trade.length ? { trade } : {}) });
      // A trade for funds: the other side answers as usual, then the debt is checked again.
      if (ans && typeof ans === 'object' && 'trade' in ans) {
        const offer = ans.trade;
        if (offer && offer.from === p.id && trade.includes(offer.to)) {
          asked.add(offer.to);
          await this.trade(offer);
        }
        continue;
      }
      // Selling some shares of one district (as many as the player likes).
      if (ans && typeof ans === 'object') {
        const d = Math.floor(ans.d);
        const n = Math.min(p.shares[d] ?? 0, Math.max(1, Math.floor(ans.n)));
        if (G.rules === 'standard' && n > 0) {
          await this.sellStock(p, d, n, 0);
          continue;
        }
      }
      let i = typeof ans === 'number' ? ans : 0;
      if (!(i >= 0 && i < assets.length)) i = 0;
      const a = assets[i];
      if (a.kind === 'stock') {
        await this.sellStock(p, a.id, p.shares[a.id], 0);
      } else {
        const sq = G.nodes[a.id];
        await this.pay(null, p, a.amount, 'Sold to bank');
        await this.log(`${p.name} sold a property to the bank for ${a.amount}G.`, p.id, 'property');
        if (sq.t === 'plot') {
          vacate(sq);
          await this.emit({ type: 'owner', sq: sq.id, owner: -1 });
        } else {
          sq.owner = -1;
          await this.emit({ type: 'owner', sq: sq.id, owner: -1 });
          await this.auction(sq, null, a.amount, p);
        }
      }
    }
  }

  async bankrupt(p: Player) {
    const G = this.G;
    p.bankrupt = true;
    for (const sq of ownedSquares(G, p.id)) {
      if (sq.t === 'plot') vacate(sq);
      else sq.owner = -1;
      await this.emit({ type: 'owner', sq: sq.id, owner: -1 });
    }
    p.shares = p.shares.map(() => 0);
    await this.log(`${p.name} went bankrupt!`, p.id, 'alert');
    await this.emit({ type: 'bankrupt', pid: p.id });
    // Teams: a bankrupt player's team loses.
    const best = teamMode(G) ? bestPlayer(G, p.team) : ranking(G)[0];
    if (best) await this.endGame(best, `${p.name} went bankrupt`);
  }

  // ---------------------------------------------------------------- helpers for cards and arcade

  /** The richest player, leaving out `exclude` (and in teams mode, their teammate too). */
  leader(exclude?: Player): Player | undefined {
    return ranking(this.G).filter((q) => !exclude || !allies(this.G, q, exclude))[0];
  }

  last(exclude?: Player): Player | undefined {
    const r = ranking(this.G).filter((q) => q !== exclude);
    return r[r.length - 1];
  }

  async scaleShops(sqs: Square[], factor: number) {
    for (const sq of sqs) sq.value = Math.max(1, Math.round(sq.value * factor));
    // `look`: shown where it happens (cards and games change shops anywhere on the board).
    if (sqs.length) await this.emit({ type: 'value', sqs: sqs.map((s) => s.id), look: true });
  }

  randomOf<T>(arr: T[]): T | undefined {
    return arr.length ? arr[randInt(this.G, arr.length)] : undefined;
  }
}
