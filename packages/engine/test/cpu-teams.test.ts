import { describe, expect, it } from 'vitest';
import { cpuBidLimit, cpuDecide, cpuRouteValue } from '../src/cpu';
import { cpuSeats } from '../src/headless';
import { nextSteps } from '../src/rules';
import type { GameState } from '../src/types';
import { makeGame } from './helpers';

// Two teams: seats 0 and 2 against 1 and 3.
const teams = { mode: 'teams' as const, seats: cpuSeats(4).map((s, i) => ({ ...s, team: i % 2 })) };
const plain = { risk: 0.5, stocks: 0.5, trader: 0.5 };

/** Squares by how far they are from `from` (ignoring direction). */
function dist(G: GameState, from: number): number[] {
  const d = new Array(G.nodes.length).fill(Infinity);
  d[from] = 0;
  const q = [from];
  while (q.length) {
    const n = q.shift()!;
    for (const m of G.nodes[n].nb) {
      if (d[m] !== Infinity) continue;
      d[m] = d[n] + 1;
      q.push(m);
    }
  }
  return d;
}

/** Set a team's shared wallet. */
function teamCash(G: GameState, team: number, cash: number) {
  for (const q of G.players) if (q.team === team) q.cash = cash;
}

describe('CPU teamwork', () => {
  it('teammates never bid against each other at an auction', () => {
    const { G } = makeGame('standard', () => undefined, 7, teams);
    const sq = G.nodes.find((s) => s.t === 'shop')!;
    teamCash(G, 0, 5000);
    teamCash(G, 1, 0);
    const [a, mate, rival] = [0, 2, 1];
    expect(cpuBidLimit(G, a, sq.id)).toBeGreaterThan(sq.value);
    expect(cpuBidLimit(G, mate, sq.id)).toBeGreaterThan(sq.value);
    const ans = cpuDecide(G, {
      kind: 'auction',
      pid: a,
      sq: sq.id,
      seller: -1,
      opening: sq.value,
      step: 10,
      bidders: [a, mate, rival],
    });
    // Nobody on the other side can bid, so the team wins at the opening bid.
    expect([a, mate]).toContain(ans.winner);
    expect(ans.price).toBe(sq.value);
  });

  it('a sharp CPU keeps cash for the fees its teammate could still land on this turn', () => {
    const { G } = makeGame('standard', () => undefined, 7, teams);
    const p = G.players[0];
    const mate = G.players[2];
    for (const q of G.players) q.cpuLevel = 'hard';
    p.style = plain;
    // A rival's very costly shop three squares from the teammate, far from the CPU.
    const big = G.nodes.find((s) => s.t === 'shop')!;
    big.owner = 1;
    big.value = 8000;
    const near = dist(G, big.id);
    mate.node = near.findIndex((d) => d === 3);
    p.node = near.findIndex((d) => d > 12);
    teamCash(G, 0, 600);
    const shop = G.nodes.find((s) => s.t === 'shop' && s.owner < 0 && s.g !== big.g)!;
    const ask = () => cpuDecide(G, { kind: 'buyShop', pid: p.id, sq: shop.id, price: 300 });
    // The teammate has already moved: buy.
    delete mate.teamDie;
    expect(ask()).toBe(true);
    // The teammate's die is waiting: keep the cash.
    mate.teamDie = 3;
    expect(ask()).toBe(false);
  });
});

describe('CPU use of special squares', () => {
  it('Hard and up count the suit a Random Suit square hands out on the way; Easy does not', () => {
    const { G } = makeGame('standard', () => undefined, 7);
    const p = G.players[0];
    p.suits = [true, true, false, false];
    const steps = nextSteps(G.nodes[p.node], p.prev);
    const first = steps[0];
    const second = nextSteps(G.nodes[first], p.node)[0];
    const route = { node: second, path: [first, second] };
    const gain = () => {
      const was = G.nodes[first].t;
      G.nodes[first].t = 'shop';
      const before = cpuRouteValue(G, p.id, route);
      G.nodes[first].t = 'randomSuit';
      const after = cpuRouteValue(G, p.id, route);
      G.nodes[first].t = was;
      return after - before;
    };
    // Both see the square as a goal; only the sharper CPU also counts the suit it hands out.
    p.cpuLevel = 'easy';
    const easy = gain();
    p.cpuLevel = 'hard';
    expect(gain()).toBeGreaterThan(easy);
  });

  it('a sharp CPU checks in at a motel to dodge a big fee, and rolls on to a full jackpot', () => {
    const { G } = makeGame('standard', () => undefined, 7);
    const p = G.players[0];
    p.cpuLevel = 'hard';
    p.style = plain;
    p.cash = 2000;
    // The CPU stands on its own motel, with one space left to walk.
    const prev = p.node;
    const motel = nextSteps(G.nodes[prev], p.prev)[0];
    Object.assign(G.nodes[motel], { t: 'plot', b: 'motel', owner: p.id, value: 0 });
    p.prev = prev;
    p.node = motel;
    const ahead = nextSteps(G.nodes[motel], prev);
    const ask = () => cpuDecide(G, { kind: 'motelStop', pid: p.id, sq: motel, fee: 100, left: 1 });
    // Every square ahead is a rival's costly shop: stop here.
    for (const id of ahead) Object.assign(G.nodes[id], { t: 'shop', owner: 1, value: 3000 });
    expect(ask()).toBe(true);
    // A jackpot with a big pot lies ahead: keep going.
    for (const id of ahead)
      Object.assign(G.nodes[id], { t: 'jackpot', owner: -1, value: 0, g: -1, d: -1, pot: 600 });
    expect(ask()).toBe(false);
  });
});
