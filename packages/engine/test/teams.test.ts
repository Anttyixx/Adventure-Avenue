import { describe, expect, it } from 'vitest';
import { K } from '../src/constants';
import { cpuSeats } from '../src/headless';
import { allies, bestPlayer, goalWorth, netWorth, teamTarget, teammate } from '../src/rules';
import { Game } from '../src/engine';
import { cpuDecide } from '../src/cpu';
import { MAX_PLAYERS, maxSeats, newGame, nextTeamColor, teamColors } from '../src/setup';
import type { DecisionRequest } from '../src/decisions';
import { makeGame, TEST_TOWN } from './helpers';

// Two teams: red (color 0) for seats 0 and 2, blue (color 1) for seats 1 and 3.
const teams = { mode: 'teams' as const, seats: cpuSeats(4).map((s, i) => ({ ...s, team: i % 2 })) };

describe('teams mode', () => {
  it('sets up two teams of two that take their turns as a pair', () => {
    const { G } = makeGame('standard', () => undefined, 3, teams);
    expect(G.mode).toBe('teams');
    expect(G.players.map((p) => p.team)).toEqual([0, 1, 0, 1]);
    expect(G.target).toBe(teamTarget(5000));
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
    expect(G.target).toBe(teamTarget(5000));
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
    // The partner was asked to roll; in round 1 the first of the pair picks.
    expect(asked.some((r) => r.kind === 'teamRoll' && r.pid === mate.id)).toBe(true);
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

  it('the other teammate picks in even rounds', async () => {
    const asked: DecisionRequest[] = [];
    const { G, game } = makeGame(
      'standard',
      (req) => {
        asked.push(req);
        return undefined;
      },
      5,
      teams,
    );
    G.round = 2;
    const first = game.current;
    const mate = teammate(G, first)!;
    // Force different dice: retry seeds until the two rolls differ.
    for (let i = 0; i < 20 && !asked.some((r) => r.kind === 'teamDice'); i++) {
      asked.length = 0;
      G.rng = 1000 + i;
      first.node = G.players[mate.id].node = TEST_TOWN.bank;
      delete mate.teamDie;
      const g2 = new Game(G, {
        decide: async (req) => {
          asked.push(req as DecisionRequest);
          return cpuDecide(G, req) as never;
        },
        emit: () => {},
      });
      await g2.teamRoll(first, mate);
    }
    expect(asked.find((r) => r.kind === 'teamDice')?.pid).toBe(mate.id);
  });

  it("stays at a teammate's shop are free and can't be bought out", async () => {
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
    await game.landShop(p, shop);
    expect(p.cash).toBe(cash);
    expect(asked.some((r) => r.kind === 'buyout')).toBe(false);
    expect(G.log[0].text).toContain('stayed free');
    // A rival's shop still charges.
    shop.owner = 1;
    await game.landShop(p, shop);
    expect(p.cash).toBeLessThan(cash);
  });

  it("the team wins at the bank once both teammates' net worth reaches the goal", async () => {
    const { G, game } = makeGame('standard', () => undefined, 7, teams);
    const p = G.players[0];
    const mate = G.players[2];
    p.cash = G.target / 2;
    mate.cash = G.target / 2 - 10;
    await game.bankVisit(p, false);
    expect(G.over).toBe(false);
    mate.cash += 10;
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
