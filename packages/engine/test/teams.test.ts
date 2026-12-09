import { describe, expect, it } from 'vitest';
import { K } from '../src/constants';
import { cpuSeats } from '../src/headless';
import {
  allies,
  bestPlayer,
  goalWorth,
  netWorth,
  ownedCount,
  ownedSquares,
  owns,
  salary,
  sharesHeld,
  teammate,
} from '../src/rules';
import { Game } from '../src/engine';
import { cpuDecide } from '../src/cpu';
import { CARDS, cardText } from '../src/cards';
import { MAX_PLAYERS, maxSeats, newGame, nextTeamColor, teamColors } from '../src/setup';
import type { DecisionRequest } from '../src/decisions';
import { makeGame } from './helpers';

// Two teams: red (color 0) for seats 0 and 2, blue (color 1) for seats 1 and 3.
const teams = { mode: 'teams' as const, seats: cpuSeats(4).map((s, i) => ({ ...s, team: i % 2 })) };

describe('teams mode', () => {
  it('sets up two teams of two that take their turns as a pair', () => {
    const { G } = makeGame('standard', () => undefined, 3, teams);
    expect(G.mode).toBe('teams');
    expect(G.players.map((p) => p.team)).toEqual([0, 1, 0, 1]);
    expect(G.target).toBe(5000);
    // Both of one team, then both of the other.
    const t = G.order.map((id) => G.players[id].team);
    expect(t[0]).toBe(t[1]);
    expect(t[2]).toBe(t[3]);
    expect(t[0]).not.toBe(t[2]);
    expect(teammate(G, G.players[0])?.id).toBe(2);
    expect(allies(G, 0, 2)).toBe(true);
    expect(allies(G, 0, 1)).toBe(false);
    // Teammates share their team's color.
    expect(G.players.map((p) => p.color)).toEqual([0, 1, 0, 1]);
  });

  it('plays with up to three teams, some of one player', () => {
    const seats = cpuSeats(5).map((s, i) => ({ ...s, team: [4, 4, 2, 2, 5][i] }));
    const G = newGame({ rules: 'standard', target: 5000, roundCap: 0, seats, mode: 'teams', seed: 4 });
    expect(G.players.map((p) => p.team)).toEqual([0, 0, 1, 1, 2]);
    expect(G.players.map((p) => p.color)).toEqual([4, 4, 2, 2, 5]);
    // Each team takes its turns together.
    const t = G.order.map((id) => G.players[id].team!);
    for (let i = 1; i < t.length; i++)
      if (t[i] !== t[i - 1]) expect(t.slice(i).includes(t[i - 1])).toBe(false);
    // A solo player has no teammate and needs the same goal.
    expect(teammate(G, G.players[4])).toBeUndefined();
    expect(G.target).toBe(5000);
  });

  it('random teams deal the players into teams of the same sizes, the same way for a seed', () => {
    const seats = cpuSeats(4).map((q, i) => ({ ...q, team: i < 2 ? 0 : 1 }));
    const deal = (seed: number) =>
      newGame({
        rules: 'standard',
        target: 5000,
        roundCap: 0,
        seats,
        mode: 'teams',
        randomTeams: true,
        seed,
      }).players.map((p) => p.team);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const t = deal(seed);
      expect(t).toEqual(deal(seed));
      expect(t.filter((x) => x === 0)).toHaveLength(2);
      seen.add(t.join());
    }
    // Not always the teams as set.
    expect(seen.size).toBeGreaterThan(1);
  });

  it('teams mode seats six: three full teams', () => {
    expect(maxSeats('teams')).toBe(6);
    expect(maxSeats('normal')).toBe(MAX_PLAYERS);
    const seats = cpuSeats(6);
    const G = newGame({ rules: 'standard', target: 5000, roundCap: 0, seats, mode: 'teams', seed: 9 });
    // With no wishes, players pair up as they come: three teams of two.
    expect(G.players.map((p) => p.team)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(new Set(G.players.map((p) => p.color)).size).toBe(3);
  });

  it('team colors: at most two per team and three teams', () => {
    // Asked colors are kept while they fit; the rest join a team with room.
    expect(teamColors([0, 0, 0, 1])).toEqual([0, 0, 1, 1]);
    expect(teamColors([0, 1, 2, 3, 3])).toEqual([0, 1, 2, 0, 1]);
    // No wishes: players pair up as they come, new teams in their own color.
    expect(teamColors([undefined, undefined, undefined], [3, 1, 5])).toEqual([3, 3, 5]);
    // The chip skips full teams and won't start a fourth team.
    // A solo player may start a new team (a new color) while there are three teams or fewer.
    expect(nextTeamColor([0, 0, 1, 2], 3)).toBe(3);
    // With three other teams in play, only a team with room (blue, then green, are tried).
    expect(nextTeamColor([0, 0, 1, 1, 2], 1)).toBe(2);
    // Nothing else fits: stays.
    expect(nextTeamColor([0, 0, 1, 1, 2, 2], 0)).toBe(0);
  });

  it('falls back to a normal game with only one team', () => {
    const seats = cpuSeats(2).map((s) => ({ ...s, team: 0 }));
    const G = newGame({ rules: 'standard', target: 5000, roundCap: 0, seats, mode: 'teams' });
    expect(G.mode).toBeUndefined();
    expect(G.players.every((p) => p.team == null)).toBe(true);
  });

  it('normal games are unchanged', () => {
    const { G } = makeGame();
    expect(G.mode).toBeUndefined();
    expect(goalWorth(G, G.players[0])).toBe(netWorth(G, G.players[0]));
  });

  it('both teammates get ready in turn before anyone rolls', async () => {
    const order: string[] = [];
    const { G, game, events } = makeGame(
      'standard',
      (req) => {
        if (req.kind === 'preRoll') order.push(`ready:${req.pid}:${req.team?.last}`);
        return req.kind === 'preRoll' ? { act: 'roll' } : undefined;
      },
      11,
      teams,
    );
    const first = game.current;
    const mate = teammate(G, first)!;
    await game.playTurn();
    const seen = events.flatMap((e) =>
      e.type === 'teamRoll' || e.type === 'teamActive' ? [`${e.type}:${e.pid}`] : [],
    );
    // The first of the pair says they are ready, then their teammate gets ready and rolls.
    expect(order).toEqual([`ready:${first.id}:false`, `ready:${mate.id}:true`]);
    // The turn passes to the teammate to get ready, then to the picker (the first of the pair
    // in round 1) for the roll and the choice of dice, then to the first to move.
    expect(seen).toEqual([
      `teamActive:${mate.id}`,
      `teamActive:${first.id}`,
      `teamRoll:${first.id}`,
      `teamRoll:${mate.id}`,
      `teamActive:${first.id}`,
    ]);
    // The teammate already got ready: their own turn goes straight to their move.
    order.length = 0;
    await game.playTurn();
    expect(order).toEqual([]);
  });

  it('teammates share one wallet and one net worth, starting with 3,000G', () => {
    const { G, game } = makeGame('standard', () => undefined, 7, teams);
    const [p, rival, mate] = G.players;
    expect(G.sharedCash).toBe(true);
    expect(p.cash).toBe(K.teamStartCash);
    expect(mate.cash).toBe(K.teamStartCash);
    // A payment from one teammate comes out of both (the same money); a rival's own wallet
    // is the other team's.
    game.applyPayments([[p, rival, 500]]);
    expect(p.cash).toBe(K.teamStartCash - 500);
    expect(mate.cash).toBe(K.teamStartCash - 500);
    expect(rival.cash).toBe(K.teamStartCash + 500);
    expect(G.players[3].cash).toBe(K.teamStartCash + 500);
    // Money moving between teammates changes nothing.
    game.applyPayments([[p, mate, 300]]);
    expect(p.cash).toBe(K.teamStartCash - 500);
    // One net worth: the cash once, plus both teammates' property.
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = mate.id;
    expect(netWorth(G, p)).toBe(p.cash + shop.value);
    expect(netWorth(G, mate)).toBe(netWorth(G, p));
    expect(goalWorth(G, p)).toBe(netWorth(G, p));
  });

  it('a team in debt: the player whose turn it is picks from both teammates’ assets', async () => {
    const asked: DecisionRequest[] = [];
    const { G, game } = makeGame(
      'standard',
      (req) => {
        asked.push(req);
        return 0;
      },
      7,
      teams,
    );
    const [p, , mate] = G.players;
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = mate.id;
    game.applyPayments([[p, null, p.cash + 10]]);
    expect(mate.cash).toBe(-10);
    await game.settleDebt(p);
    const debt = asked.find((r) => r.kind === 'debt');
    expect(debt && debt.pid).toBe(p.id);
    expect(
      debt && debt.kind === 'debt' && debt.assets.some((a) => a.kind === 'square' && a.id === shop.id),
    ).toBe(true);
    expect(p.bankrupt).toBe(false);
    expect(shop.owner).not.toBe(mate.id);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(mate.cash).toBe(p.cash);
  });

  it('teammates share property and stock like one player, and never trade with each other', async () => {
    const { G, game } = makeGame('standard', () => undefined, 7, teams);
    const [p, rival, mate] = G.players;
    // A teammate's shops count as the player's own: districts, investing, auctions.
    const grp = G.groups.find((g) => g.length >= 2)!;
    G.nodes[grp[0]].owner = p.id;
    G.nodes[grp[1]].owner = mate.id;
    expect(owns(G, mate.id, p.id)).toBe(true);
    expect(owns(G, rival.id, p.id)).toBe(false);
    expect(ownedCount(G, p.id, G.nodes[grp[0]].g)).toBe(2);
    expect(ownedSquares(G, p.id).map((s) => s.id)).toContain(grp[1]);
    // Shares bought by one teammate belong to both, and are counted once.
    G.players.forEach((q) => (q.shares[0] = 0));
    p.shares[0] = mate.shares[0] = 10;
    expect(sharesHeld(G, 0)).toBe(10);
    await game.sellStock(mate, 0, 4, 0);
    expect(p.shares[0]).toBe(6);
    expect(mate.shares[0]).toBe(6);
    expect(netWorth(G, p)).toBe(netWorth(G, mate));
    // No trades between teammates; trades with a rival may include the teammate's property.
    expect(game.validTrade({ from: p.id, to: mate.id, give: [], get: [], cashGive: 10, cashGet: 0 })).toBe(
      false,
    );
    expect(
      game.validTrade({ from: p.id, to: rival.id, give: [grp[1]], get: [], cashGive: 0, cashGet: 0 }),
    ).toBe(true);
  });

  it('both teammates roll, the picker chooses a die, and the teammate moves with the other', async () => {
    const asked: DecisionRequest[] = [];
    const { G, game, events } = makeGame(
      'standard',
      (req) => {
        asked.push(req);
        if (req.kind === 'preRoll') return { act: 'roll' };
        if (req.kind === 'teamDice') return 1;
        return undefined;
      },
      11,
      teams,
    );
    const first = game.current;
    const mate = teammate(G, first)!;
    await game.playTurn();
    const rolls = events.filter((e) => e.type === 'teamRoll');
    expect(rolls.map((e) => e.type === 'teamRoll' && e.pid)).toEqual([first.id, mate.id]);
    const [a, b] = rolls.map((e) => (e.type === 'teamRoll' ? e.value : 0));
    // Both got ready first; in round 1 the first of the pair picks.
    expect(asked.filter((r) => r.kind === 'preRoll').map((r) => r.pid)).toEqual([first.id, mate.id]);
    const roll = events.find((e) => e.type === 'roll');
    if (a !== b) {
      const pick = asked.find((r) => r.kind === 'teamDice');
      expect(pick?.pid).toBe(first.id);
      // The picker took dice[1] (the teammate's roll), so the teammate holds dice[0].
      expect(roll).toMatchObject({ pid: first.id, value: b, team: true });
      expect(mate.teamDie).toBe(a);
    } else expect(mate.teamDie).toBe(a);
    // The teammate's turn uses the die they were handed, with no new roll.
    const held = mate.teamDie;
    events.length = 0;
    await game.playTurn();
    expect(events.some((e) => e.type === 'teamRoll')).toBe(false);
    expect(events.find((e) => e.type === 'roll')).toMatchObject({ pid: mate.id, value: held, team: true });
    expect(mate.teamDie).toBeUndefined();
  });

  it('teammates swap who moves first every round, and the first mover picks the die', async () => {
    // Seats 0 and 1 (a CPU and a person) are one team, seats 2 and 3 (two CPUs) the other.
    const seats = cpuSeats(4).map((q, i) => ({ ...q, cpu: i !== 1, team: i < 2 ? 0 : 1 }));
    let seen = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const asked: { req: DecisionRequest; round: number; lead: number }[] = [];
      const ref: { game?: Game } = {};
      const made = makeGame(
        'standard',
        (req) => {
          asked.push({ req, round: ref.game!.G.round, lead: ref.game!.current.id });
          if (req.kind === 'preRoll') return { act: 'roll' };
          return undefined;
        },
        seed,
        { mode: 'teams', seats },
      );
      const game = (ref.game = made.game);
      const G = made.G;
      const person = G.players.find((q) => !q.cpu)!;
      const bot = teammate(G, person)!;
      // The person moves first in round 1, their CPU teammate in round 2.
      expect(G.order.indexOf(person.id) + 1).toBe(G.order.indexOf(bot.id));
      while (G.round <= 2 && !G.over) await game.playTurn();
      // Two swaps later, the person leads again.
      if (G.round === 3) expect(G.order.indexOf(person.id) + 1).toBe(G.order.indexOf(bot.id));
      // Whoever moves first picks the team's die.
      const picks = asked.filter((r) => r.req.kind === 'teamDice');
      for (const r of picks) expect(r.req.pid).toBe(r.lead);
      // The CPU teammate leads in round 2.
      for (const r of asked)
        if (r.round === 2 && r.lead === person.id) expect(r.req.kind).not.toBe('teamDice');
      seen += picks.filter((r) => allies(G, r.req.pid, person.id) && r.round === 2).length;
    }
    // The CPU teammate picked in round 2 in at least one of these games.
    expect(seen).toBeGreaterThan(0);
  });

  it("closed shops and other until-next-turn effects belong to the team's turn", async () => {
    const { G, game, events } = makeGame(
      'standard',
      (req) => (req.kind === 'preRoll' ? { act: 'roll' } : req.kind === 'teamDice' ? 0 : undefined),
      7,
      teams,
    );
    const first = game.current;
    const mate = teammate(G, first)!;
    // Left over from the team's last turn: the teammate's break and fee raise.
    mate.onBreak = true;
    mate.boost = 1.3;
    mate.boon = 0.5;
    await game.playTurn();
    // The team's turn starting reopened the teammate's shops and ended their effects.
    expect(events.find((e) => e.type === 'opened')).toMatchObject({ pids: [mate.id] });
    expect(mate.boost).toBe(1);
    expect(mate.boon).toBe(0);
    // Closed during the team's turn: still closed on the teammate's own turn, which is the same
    // team turn.
    first.closed = true;
    events.length = 0;
    await game.playTurn();
    expect(first.closed).toBe(true);
    expect(events.some((e) => e.type === 'opened')).toBe(false);
  });

  it('a team earns one commission, the strongest either teammate holds', async () => {
    const { G, game } = makeGame('standard', () => undefined, 5, teams);
    const [a, rival, b] = G.players;
    a.boon = 0.2;
    b.boon = 0.5;
    const sq = G.nodes.find((q) => q.t === 'shop')!;
    sq.owner = G.players[3].id;
    const before = a.cash;
    await game.chargeFee(rival, sq, 100);
    expect(a.cash - before).toBe(50);
    expect(b.cash).toBe(a.cash);
  });

  it("teammates' venture panels make lines together for the line bonus", async () => {
    const { G, game, events } = makeGame(
      'standard',
      (req) => (req.kind === 'venturePanel' ? 3 : undefined),
      5,
      teams,
    );
    const [a, , b] = G.players;
    // Row 0: a, b, a, (pick), b — a line of five for the team.
    G.vg.owner.fill(-1);
    G.vg.owner[0] = a.id;
    G.vg.owner[1] = b.id;
    G.vg.owner[2] = a.id;
    G.vg.owner[4] = b.id;
    await game.venture(a);
    const v = events.find((e) => e.type === 'venture');
    expect(v).toMatchObject({ panel: 3, bonus: K.lineBonusPer * 5, line: 5 });
  });

  it('logs both teammates getting ready to roll', async () => {
    const { G, game } = makeGame(
      'standard',
      (req) => (req.kind === 'preRoll' ? { act: 'roll' } : undefined),
      5,
      teams,
    );
    const first = game.current;
    const mate = teammate(G, first)!;
    await game.playTurn();
    const texts = G.log.map((l) => l.text);
    expect(texts).toContain(`${first.name} is ready to roll.`);
    expect(texts).toContain(`${mate.name} is ready to roll.`);
  });

  it('teammates share suits, level up together and get a smaller promotion', async () => {
    const { G, game } = makeGame('standard', () => undefined, 5, teams);
    const p = G.players[0];
    const mate = teammate(G, p)!;
    await game.collectSuit(
      p,
      G.nodes.find((q) => q.t === 'spade')!,
    );
    expect(mate.suits[0]).toBe(true);
    p.suits = mate.suits = [true, true, true, true];
    const before = p.cash;
    const full = salary(G, p);
    await game.promote(p, false);
    expect(p.level).toBe(2);
    expect(mate.level).toBe(2);
    expect(mate.suits).toEqual([false, false, false, false]);
    expect(p.cash - before).toBe(Math.floor(full * K.teamPromotion));
  });

  it('team card text in teams mode', () => {
    const { G } = makeGame('standard', () => undefined, 5, teams);
    const party = Object.values(CARDS).find((c) => c.teamText?.includes('every other team'))!;
    expect(cardText(G, party)).toBe(party.teamText);
    const solo = makeGame('standard', () => undefined, 5).G;
    expect(cardText(solo, party)).toBe(party.text);
  });

  it("landing on a teammate's shop is like your own: no fee, no buyout, invest instead", async () => {
    const asked: DecisionRequest[] = [];
    const { G, game } = makeGame(
      'standard',
      (req) => {
        asked.push(req);
        return undefined;
      },
      7,
      teams,
    );
    const p = G.players[0];
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = 2;
    const cash = p.cash;
    const rivalCash = G.players[1].cash;
    await game.landShop(p, shop);
    expect(G.players[1].cash).toBe(rivalCash);
    expect(asked.some((r) => r.kind === 'buyout')).toBe(false);
    expect(asked.some((r) => r.kind === 'invest')).toBe(true);
    // Older team saves (each teammate with their own money) only stay free.
    G.sharedCash = undefined;
    await game.landShop(p, shop);
    expect(G.log[0].text).toContain('stayed free');
    G.sharedCash = true;
    // A rival's shop still charges.
    shop.owner = 1;
    await game.landShop(p, shop);
    expect(p.cash).toBeLessThan(cash);
  });

  it("the team wins at the bank once the team's net worth reaches the goal", async () => {
    const { G, game } = makeGame('standard', () => undefined, 7, teams);
    const p = G.players[0];
    const mate = G.players[2];
    p.cash = mate.cash = G.target - 10;
    await game.bankVisit(p, false);
    expect(G.over).toBe(false);
    p.cash = mate.cash = G.target;
    await game.bankVisit(p, false);
    expect(G.over).toBe(true);
    expect(G.winner).toBe(p.id);
  });

  it('a bankrupt player loses for their team', () => {
    const { G } = makeGame('standard', () => undefined, 7, teams);
    G.players[0].cash = 99999;
    G.players[2].bankrupt = true;
    expect(bestPlayer(G, 0)?.team).toBe(1);
    expect(bestPlayer(G)?.id).toBe(0);
  });

  it('CPU-only team games finish', async () => {
    const three = {
      mode: 'teams' as const,
      seats: cpuSeats(5).map((s, i) => ({ ...s, team: [0, 0, 1, 1, 2][i] })),
    };
    for (const seed of [1, 2, 3, 4]) {
      const G = newGame({
        rules: 'standard',
        target: 4000,
        roundCap: 40,
        seed,
        ...(seed > 2 ? three : teams),
      });
      const game = new Game(G, { decide: async (req) => cpuDecide(G, req) as never, emit: () => {} });
      for (let i = 0; i < 2000 && !G.over; i++) await game.playTurn();
      expect(G.over).toBe(true);
      expect(G.players[G.winner].team).not.toBeUndefined();
    }
    expect(K.teamGoal).toBeGreaterThan(1);
  });
});
