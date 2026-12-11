import { describe, expect, it } from 'vitest';
import { K } from '../src/constants';
import { cpuSeats } from '../src/headless';
import {
  dominated,
  goalWorth,
  netWorth,
  ownedCount,
  ownedShops,
  owns,
  shopFee,
  shopsClosed,
} from '../src/rules';
import { CARDS, cardText } from '../src/cards';
import { newGame } from '../src/setup';
import { Game } from '../src/engine';
import { cpuDecide } from '../src/cpu';
import type { DecisionRequest } from '../src/decisions';
import { makeGame } from './helpers';

// Two teams that keep their own money: red (seats 0 and 2) and blue (seats 1 and 3).
const own = {
  mode: 'teams' as const,
  teamMoney: 'own' as const,
  seats: cpuSeats(4).map((s, i) => ({ ...s, team: i % 2 })),
};

describe('teams with own money', () => {
  it('each teammate has their own wallet; a solo player starts with more', () => {
    const { G, game } = makeGame('standard', () => undefined, 7, own);
    const [p, rival, mate] = G.players;
    expect(G.mode).toBe('teams');
    expect(G.ownWallets).toBe(true);
    expect(G.sharedCash).toBeFalsy();
    expect(G.sharedSuits).toBeFalsy();
    expect(p.cash).toBe(K.startCash);
    game.applyPayments([[p, rival, 500]]);
    expect(p.cash).toBe(K.startCash - 500);
    expect(mate.cash).toBe(K.startCash);
    // The goal counts the whole team's net worth.
    expect(goalWorth(G, p)).toBe(netWorth(G, p) + netWorth(G, mate));
    // A team of one starts with more, to make up for having no teammate.
    const seats = cpuSeats(3).map((s, i) => ({ ...s, team: [0, 0, 1][i] }));
    const G3 = newGame({
      rules: 'standard',
      target: 5000,
      roundCap: 0,
      seats,
      mode: 'teams',
      teamMoney: 'own',
      seed: 3,
    });
    expect(G3.players.map((q) => q.cash)).toEqual([K.startCash, K.startCash, K.ownSoloCash]);
  });

  it('shops belong to whoever bought them, but count toward the team’s districts', () => {
    const { G } = makeGame('standard', () => undefined, 7, own);
    const [p, rival, mate] = G.players;
    const grp = G.groups.find((g) => g.length === 2) ?? G.groups.find((g) => g.length >= 2)!;
    grp.forEach((id, i) => (G.nodes[id].owner = i === 0 ? p.id : mate.id));
    const g = G.nodes[grp[0]].g;
    expect(owns(G, mate.id, p.id)).toBe(false);
    expect(ownedShops(G, p.id).map((s) => s.id)).not.toContain(grp[1]);
    expect(ownedCount(G, p.id, g)).toBe(grp.length);
    expect(dominated(G, p.id, g)).toBe(true);
    expect(dominated(G, mate.id, g)).toBe(true);
    expect(dominated(G, rival.id, g)).toBe(false);
    // The fee is a domination fee for both teammates' shops.
    const sq = G.nodes[grp[0]];
    expect(shopFee(G, sq)).toBeGreaterThan(Math.ceil((sq.value * K.feeRate) / 5) * 5);
  });

  it('landing on a teammate’s shop is free and lets the player invest in their own shops only', async () => {
    const asked: DecisionRequest[] = [];
    const { G, game } = makeGame(
      'standard',
      (req) => {
        asked.push(req);
        return null;
      },
      7,
      own,
    );
    const [p, , mate] = G.players;
    const shops = G.nodes.filter((s) => s.t === 'shop');
    shops[0].owner = mate.id;
    shops[1].owner = p.id;
    const cash = p.cash;
    await game.landShop(p, shops[0]);
    expect(p.cash).toBe(cash);
    const inv = asked.find((r) => r.kind === 'invest');
    expect(inv && inv.kind === 'invest' && inv.shops.map((o) => o.sq)).toEqual([shops[1].id]);
  });

  it('closing one teammate’s shops closes every shop the team controls', async () => {
    const { G, game } = makeGame('standard', () => null, 7, own);
    const [p, rival, mate] = G.players;
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = mate.id;
    p.closed = true;
    expect(shopsClosed(G, mate)).toBe(true);
    expect(shopsClosed(G, rival)).toBe(false);
    const cash = rival.cash;
    await game.landShop(rival, shop);
    expect(rival.cash).toBe(cash);
  });

  it('a Partners teammate can ride the team’s balloon', async () => {
    const asked: DecisionRequest[] = [];
    const { G, game } = makeGame(
      'standard',
      (req) => {
        asked.push(req);
        // Fly to an empty shop (and pass on buying it).
        if (req.kind === 'pickSquare')
          return req.options.find((id) => G.nodes[id].t === 'shop' && G.nodes[id].owner < 0);
        return null;
      },
      7,
      own,
    );
    const [p, , mate] = G.players;
    const plot = G.nodes.find((s) => s.t === 'plot')!;
    Object.assign(plot, { owner: mate.id, b: 'balloon', value: K.plotCost, lv: 0 });
    p.node = plot.id;
    await game.landPlot(p, plot);
    const ride = asked.find((r) => r.kind === 'pickSquare');
    expect(ride && ride.kind === 'pickSquare' && ride.purpose).toBe('balloon');
    expect(ride && ride.kind === 'pickSquare' && ride.options).not.toContain(plot.id);
    expect(G.log.some((l) => l.text.includes('took the balloon'))).toBe(true);
  });

  it('a rival pays the fee to the teammate who bought the shop, in the team’s color', async () => {
    const { G, game } = makeGame('standard', () => undefined, 7, own);
    const [p, rival, mate] = G.players;
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = mate.id;
    expect(G.players[shop.owner].color).toBe(p.color);
    const [mine, theirs] = [p.cash, mate.cash];
    await game.landShop(rival, shop);
    expect(mate.cash).toBeGreaterThan(theirs);
    expect(p.cash).toBe(mine);
  });

  it('Partners teammates may trade before rolling, including suits and Suit Yourself cards', async () => {
    const { G, game } = makeGame('standard', () => undefined, 7, own);
    const [p, rival, mate] = G.players;
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = p.id;
    p.suits = [true, false, false, false];
    mate.suits = [false, true, false, false];
    p.wild = 1;
    const offer = {
      from: p.id,
      to: mate.id,
      give: [shop.id],
      get: [],
      cashGive: 100,
      cashGet: 0,
      suitsGive: [0],
      suitsGet: [1],
      wildGive: 1,
    };
    expect(game.validTrade(offer)).toBe(true);
    // Never a suit the other already holds, or more Suit Yourself cards than held.
    expect(game.validTrade({ ...offer, suitsGive: [1] })).toBe(false);
    expect(game.validTrade({ ...offer, wildGive: 2 })).toBe(false);
    // Suits never go to a rival.
    expect(game.validTrade({ ...offer, to: rival.id, get: [], suitsGet: [] })).toBe(false);
    const [pc, mc] = [p.cash, mate.cash];
    await game.trade(offer);
    expect(shop.owner).toBe(mate.id);
    expect(p.cash).toBe(pc - 100);
    expect(mate.cash).toBe(mc + 100);
    expect(p.suits).toEqual([false, true, false, false]);
    expect(mate.suits).toEqual([true, false, false, false]);
    expect([p.wild, mate.wild]).toEqual([0, 1]);
  });

  it('before rolling, a Partners teammate is its own option (Team trade), not part of Trade', async () => {
    const reqs: DecisionRequest[] = [];
    const answer = (req: DecisionRequest) => {
      if (req.kind === 'preRoll') reqs.push(req);
      return req.kind === 'preRoll' ? { act: 'roll' } : undefined;
    };
    const { G, game } = makeGame('standard', answer as never, 7, own);
    await game.preRoll(G.players[0]);
    const req = reqs[0] as Extract<DecisionRequest, { kind: 'preRoll' }>;
    expect(req.canTeamTrade).toBe(true);
    expect(req.canTrade).toBe(true);
    // With every rival bankrupt, only Team trade is left.
    G.players[1].bankrupt = G.players[3].bankrupt = true;
    await game.preRoll(G.players[0]);
    const late = reqs[1] as Extract<DecisionRequest, { kind: 'preRoll' }>;
    expect([late.canTrade, late.canTeamTrade]).toEqual([false, true]);
  });

  it('United teammates still never trade', () => {
    const united = { ...own, teamMoney: 'shared' as const };
    const { G, game } = makeGame('standard', () => undefined, 7, united);
    const [p, , mate] = G.players;
    expect(game.validTrade({ from: p.id, to: mate.id, give: [], get: [], cashGive: 10, cashGet: 0 })).toBe(
      false,
    );
  });

  it('a CPU teammate accepts unless it would be left short of cash', async () => {
    const { G, game } = makeGame('standard', () => undefined, 7, own);
    const [p, , mate] = G.players;
    mate.cash = 500;
    await game.trade({ from: p.id, to: mate.id, give: [], get: [], cashGive: 0, cashGet: 300 });
    expect(mate.cash).toBe(200);
    await game.trade({ from: p.id, to: mate.id, give: [], get: [], cashGive: 0, cashGet: 100 });
    expect(mate.cash).toBe(200);
  });

  it('a sharp CPU sends its teammate the suit that completes their set, and cash for a fee they could not pay', () => {
    const { G } = makeGame('standard', () => undefined, 7, own);
    const [p, rival, mate] = G.players;
    p.cpuLevel = 'master';
    const req = {
      kind: 'preRoll',
      pid: p.id,
      canStock: false,
      canAuction: false,
      canRenovate: false,
      canTrade: false,
      canTeamTrade: true,
    } as const;
    p.suits = [false, false, false, true];
    p.wild = 0;
    mate.suits = [true, true, true, false];
    mate.wild = 0;
    const a = cpuDecide(G, req) as { act: string; offer?: { to: number; suitsGive?: number[] } };
    expect(a.act).toBe('trade');
    expect(a.offer).toMatchObject({ to: mate.id, suitsGive: [3] });
    // The rival owns every shop, all big, and the teammate has no cash for a fee: cash first.
    for (const sq of G.nodes.filter((n) => n.t === 'shop')) {
      sq.owner = rival.id;
      sq.value = 3000;
    }
    mate.cash = 0;
    p.cash = 5000;
    const b = cpuDecide(G, req) as { act: string; offer?: { cashGive: number } };
    expect(b.act).toBe('trade');
    expect(b.offer!.cashGive).toBeGreaterThan(0);
    // A normal CPU doesn't think of it.
    p.cpuLevel = 'normal';
    expect((cpuDecide(G, req) as { act: string }).act).not.toBe('trade');
  });

  it('cards that name “the other teams” have their own wording', () => {
    const { G } = makeGame('standard', () => undefined, 7, own);
    const card = Object.values(CARDS).find((c) => c.ownText)!;
    expect(cardText(G, card)).toBe(card.ownText);
  });

  it('CPU-only games with own money finish', async () => {
    for (const seed of [1, 2, 3]) {
      const G = newGame({ rules: 'standard', target: 4000, roundCap: 40, seed, ...own });
      const game = new Game(G, { decide: async (req) => cpuDecide(G, req) as never, emit: () => {} });
      for (let i = 0; i < 2000 && !G.over; i++) await game.playTurn();
      expect(G.over).toBe(true);
    }
  });
});
