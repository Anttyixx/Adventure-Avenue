import { describe, expect, it } from 'vitest';
import { cpuAcceptsTrade, cpuDecide } from '../src/cpu';
import { CARDS } from '../src/cards';
import { Game } from '../src/engine';
import { simulate } from '../src/headless';
import {
  confidence,
  isClosed,
  isShopLike,
  market,
  netWorth,
  sellOffCut,
  shareTradeValue,
  stockPrice,
  stockPriceExact,
} from '../src/rules';
import { K } from '../src/constants';
import { BOARDS } from '../src/boards/builtin';
import { MAX_PLAYERS, PLAYER_COLORS, newGame, seatColors } from '../src/setup';
import { cpuSeats } from '../src/headless';
import { at, makeGame } from './helpers';

describe('movement', () => {
  it('never turns back, and a free direction reaches both ways', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    const bank = at(G, 6, 6);
    p.node = bank.id;
    p.prev = -1;
    const both = game.destinations(p, 2).map((r) => r.node);
    expect(both).toContain(at(G, 8, 6).id);
    expect(both).toContain(at(G, 4, 6).id);
    p.prev = at(G, 7, 6).id;
    const one = game.destinations(p, 2).map((r) => r.node);
    expect(one).toEqual([at(G, 4, 6).id]);
  });

  it('branches at forks', () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    p.node = at(G, 0, 2).id;
    p.prev = at(G, 0, 1).id;
    const d = game.destinations(p, 2).map((r) => r.node);
    expect(d.sort()).toEqual([at(G, 0, 4).id, at(G, 1, 3).id].sort());
  });

  it('collects a suit when passing and promotes on passing the bank', async () => {
    // At the fork, take the main road through the bank.
    const { G, game, events } = makeGame('standard', (req) =>
      req.kind === 'path'
        ? req.dests.find((d) => d.path.some((id) => G.nodes[id].t === 'bank'))?.node
        : undefined,
    );
    const p = G.players[0];
    p.suits = [true, false, true, true];
    p.node = at(G, 9, 0).id;
    p.prev = at(G, 8, 0).id;
    // heart (11,0) is 2 steps; the bank (6,3) is 10 steps (via the fork at (11,3)); walk 11 to pass it.
    await game.move(p, 11);
    expect(events.some((e) => e.type === 'promote')).toBe(true);
    expect(p.level).toBe(2);
    expect(p.suits).toEqual([false, false, false, false]);
  });

  it('pays a rival checkpoint toll when passing, and the toll rises', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    const plot = at(G, 4, 6);
    plot.owner = 1;
    plot.b = 'checkpoint';
    plot.value = 200;
    p.node = at(G, 5, 6).id;
    p.prev = at(G, 6, 6).id;
    const cash = p.cash;
    await game.move(p, 2);
    expect(p.cash).toBeLessThanOrEqual(cash - 20);
    expect(plot.toll).toBe(30);
  });

  it('raises the toll without paying when the owner passes their own checkpoint', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    const plot = at(G, 4, 6);
    plot.owner = p.id;
    plot.b = 'checkpoint';
    plot.value = 200;
    p.node = at(G, 5, 6).id;
    p.prev = at(G, 6, 6).id;
    await game.passSquare(p, plot);
    expect(plot.toll).toBe(30);
    expect(G.log.some((l) => l.text.includes('passed their checkpoint'))).toBe(true);
  });
});

describe('circus', () => {
  it('upgrades when the owner stops there, even past their cash if stock covers it', async () => {
    const { G, game, asked } = makeGame('standard', (req) =>
      req.kind === 'circusUpgrade' ? true : undefined,
    );
    const p = G.players[0];
    const plot = at(G, 4, 6);
    plot.owner = p.id;
    plot.b = 'circus';
    plot.lv = 0;
    plot.value = 200;
    p.cash = 100;
    p.shares[0] = 50;
    await game.landPlot(p, plot);
    expect(asked.some((r) => r.kind === 'circusUpgrade')).toBe(true);
    expect(plot.lv).toBe(1);
    expect(plot.value).toBe(200 + K.circusUp[0]);
    expect(p.cash).toBe(100 - K.circusUp[0]);
  });
});

describe('fees, dividends and commission', () => {
  it('pays dividends to other shareholders and commission to boon holders', async () => {
    const { G, game } = makeGame();
    const [a, b, c, d] = G.players;
    const shop = at(G, 6, 0);
    shop.owner = b.id;
    c.shares[1] = 50;
    d.boon = 0.5;
    const cash = { a: a.cash, b: b.cash, c: c.cash, d: d.cash };
    await game.chargeFee(a, shop, 40);
    expect(a.cash).toBe(cash.a - 40);
    expect(b.cash).toBe(cash.b + 40);
    expect(c.cash).toBe(cash.c + Math.floor((40 * 50) / 250));
    expect(d.cash).toBe(cash.d + 20);
  });

  it('charges nothing when the owner is on a break', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyout' ? false : undefined));
    const [a, b] = G.players;
    const shop = at(G, 6, 0);
    shop.owner = b.id;
    b.onBreak = true;
    const cash = a.cash;
    await game.landShop(a, shop);
    expect(a.cash).toBe(cash);
  });

  it('buyout pays the owner 3x and the bank keeps 2x', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyout' ? true : undefined));
    const [a, b] = G.players;
    a.cash = 5000;
    const shop = at(G, 6, 0);
    shop.owner = b.id;
    const bCash = b.cash;
    await game.landShop(a, shop);
    expect(shop.owner).toBe(a.id);
    expect(b.cash).toBe(bCash + 40 + 600);
    expect(a.cash).toBe(5000 - 40 - 1000);
  });

  it("offers a buyout of a closed rival's shop: no fee, and it opens or stays closed with its buyer", async () => {
    const { G, game, asked } = makeGame('standard', (r) => (r.kind === 'buyout' ? true : undefined));
    const [a, b] = G.players;
    a.cash = 5000;
    b.closed = true;
    const shop = at(G, 6, 0);
    shop.owner = b.id;
    const bCash = b.cash;
    await game.landShop(a, shop);
    expect(asked.some((r) => r.kind === 'buyout')).toBe(true);
    expect(shop.owner).toBe(a.id);
    // No fee, just the buyout: the closed owner still gets their 3x.
    expect(b.cash).toBe(bCash + 600);
    expect(a.cash).toBe(5000 - 1000);
    expect(isClosed(G.players[shop.owner])).toBe(false);
  });

  it('a closed buyer keeps the bought shop closed', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyout' ? true : undefined));
    const [a, b] = G.players;
    a.cash = 5000;
    a.onBreak = true;
    b.closed = true;
    const shop = at(G, 6, 0);
    shop.owner = b.id;
    await game.landShop(a, shop);
    expect(shop.owner).toBe(a.id);
    expect(isClosed(G.players[shop.owner])).toBe(true);
  });
});

describe('classic stocks', () => {
  it('moves the multiplier 10% on 10+ share buys and sales, at the listed price', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyStock' ? { d: 6, n: 20 } : undefined));
    G.stocks = 'classic';
    const p = G.players[0];
    const price = stockPrice(G, 6);
    await game.buyStockFlow(p, 0);
    expect(p.shares[6]).toBe(20);
    expect(p.cash).toBe(2000 - 20 * price);
    expect(G.factor[6]).toBeCloseTo(1.1);
    await game.sellStock(p, 6, 20, 0);
    expect(G.factor[6]).toBeCloseTo(0.99);
  });

  it('charges 10% less at a discount and pays 20% more at a premium', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyStock' ? { d: 6, n: 50 } : undefined));
    G.stocks = 'classic';
    const p = G.players[0];
    const price = stockPrice(G, 6);
    await game.buyStockFlow(p, 0.1);
    expect(p.cash).toBe(2000 - Math.ceil(50 * price * 0.9));
    const q = G.players[1];
    q.shares[6] = 50;
    const now = stockPrice(G, 6);
    await game.sellStock(q, 6, 50, 0.2);
    expect(q.cash).toBe(2000 + Math.floor(50 * now * 1.2));
  });

  it('is what games saved before the choice use', () => {
    const { G } = makeGame();
    delete G.stocks;
    expect(confidence(G, 6)).toBe(1);
    expect(stockPriceExact(G, 6, 999)).toBeCloseTo(stockPriceExact(G, 6, 0));
  });
});

describe('dynamic stocks', () => {
  it('prices rise with the shares held and fall back when they are sold', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyStock' ? { d: 6, n: 99 } : undefined));
    // The demand multiplier on the bare formula (no starting-price offset).
    delete G.market!.offset;
    const p = G.players[0];
    const before = stockPriceExact(G, 6);
    const cost = Math.ceil(shareTradeValue(G, 6, 99, true));
    await game.buyStockFlow(p, 0);
    expect(p.shares[6]).toBe(99);
    expect(p.cash).toBe(2000 - cost);
    // 99 shares: a straight-line rise of shareSlope x 99 x the district's volatility.
    const up = stockPriceExact(G, 6) / before - 1;
    expect(up).toBeCloseTo(K.shareSlope * 99 * market(G).vol[6]);
    await game.sellStock(p, 6, 99, 0);
    // Back to no shares held, less the sell-off dent (99 shares sold in one turn).
    expect(stockPriceExact(G, 6)).toBeCloseTo(before * (1 - sellOffCut(99)));
    // Bought and sold at the average price: the round trip makes no money.
    expect(p.cash).toBeLessThanOrEqual(2000);
  });

  it('charges 10% less when buying at a discount', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyStock' ? { d: 6, n: 50 } : undefined));
    const p = G.players[0];
    const value = shareTradeValue(G, 6, 50, true);
    await game.buyStockFlow(p, 0.1);
    expect(p.shares[6]).toBe(50);
    expect(p.cash).toBe(2000 - Math.ceil(value * 0.9));
  });

  it('pays 20% more when selling at a premium', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    p.shares[6] = 50;
    const value = shareTradeValue(G, 6, 50, false);
    await game.sellStock(p, 6, 50, 0.2);
    expect(p.cash).toBe(2000 + Math.floor(value * 1.2));
  });

  it('dents a district on a 75+ share sell-off, scaling with size, repaired by buying or investing', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyStock' ? { d: 6, n: 50 } : undefined));
    const p = G.players[0];
    p.shares[6] = 400;
    // The seller is paid before the dent lands.
    const value = shareTradeValue(G, 6, 74, false);
    await game.sellStock(p, 6, 74, 0);
    expect(p.cash).toBe(2000 + Math.floor(value));
    expect(confidence(G, 6)).toBe(1);
    await game.sellStock(p, 6, 1, 0);
    expect(confidence(G, 6)).toBeCloseTo(1 - K.dent);
    // Selling more the same turn deepens it: 150 shares = 12% + 9.6%.
    await game.sellStock(p, 6, 75, 0);
    expect(confidence(G, 6)).toBeCloseTo(1 - K.dent * (1 + K.dentDecay));
    expect(sellOffCut(300)).toBeCloseTo(K.dent * (1 + 0.8 + 0.64 + 0.512));
    // Each share bought back repairs K.repairPerShare: 50 shares = 5%.
    const before = confidence(G, 6);
    await game.buyStockFlow(p, 0);
    expect(confidence(G, 6)).toBeCloseTo(before + 50 * K.repairPerShare);
    // Investing counts too: 1,000G invested = 100 shares' worth = 10%.
    game.repairDistrict(6, 1000 * K.investRepair);
    expect(confidence(G, 6)).toBeCloseTo(before + 0.15);
  });

  it('stacks dents across turns down to the confidence floor', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    p.shares[6] = 2000;
    for (let t = 0; t < 4; t++) {
      await game.sellStock(p, 6, 400, 0);
      market(G).sold.fill(0);
      market(G).turnCut.fill(0);
    }
    expect(confidence(G, 6)).toBeCloseTo(K.confMin);
  });

  it('reads old saves with whole 5% dents', () => {
    const { G } = makeGame();
    G.market = { vol: G.market!.vol, dents: [0, 0, 0, 0, 0, 0, 2, 0], sold: [], turnCut: [] } as any;
    delete (G.market as any).cut;
    expect(confidence(G, 6)).toBeCloseTo(0.9);
  });

  it('rolls each district a volatility in range', () => {
    const { G } = makeGame();
    for (const v of market(G).vol) {
      expect(v).toBeGreaterThanOrEqual(K.volMin);
      expect(v).toBeLessThanOrEqual(K.volMax);
    }
  });
});

describe('debt and bankruptcy', () => {
  it('sells assets until cash is not negative', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    p.shares[6] = 10;
    const shop = at(G, 6, 0);
    shop.owner = p.id;
    p.cash = -100;
    await game.settleDebt(p);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(G.over).toBe(false);
  });

  it('can sell just some shares to cover a debt', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'debt' ? { d: 6, n: 5 } : undefined));
    const p = G.players[0];
    p.shares[6] = 40;
    p.cash = -20;
    await game.settleDebt(p);
    expect(p.shares[6]).toBe(35);
    expect(p.cash).toBeGreaterThanOrEqual(0);
  });

  it('can trade a property to another player for the funds, asking each player once', async () => {
    const debts: number[][] = [];
    const { G, game } = makeGame('standard', (r) => {
      if (r.kind === 'debt') {
        debts.push(r.trade ?? []);
        // First ask player 1 (who accepts), then sell whatever is needed.
        if (debts.length === 1)
          return { trade: { from: 0, to: 1, give: [shop.id], get: [], cashGive: 0, cashGet: 300 } };
        return 0;
      }
      if (r.kind === 'answerTrade') return true;
      return undefined;
    });
    const p = G.players[0];
    const shop = at(G, 6, 0);
    shop.owner = p.id;
    G.players[1].cash = 1000;
    p.cash = -200;
    await game.settleDebt(p);
    expect(shop.owner).toBe(1);
    expect(p.cash).toBe(100);
    expect(debts.length).toBe(1);
    expect(debts[0]).toEqual([1, 2, 3]);
  });

  it('goes bankrupt with nothing left to sell and the richest other player wins', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    G.players[2].cash = 9000;
    p.cash = -1;
    await game.settleDebt(p);
    expect(p.bankrupt).toBe(true);
    expect(G.over).toBe(true);
    expect(G.winner).toBe(2);
  });
});

describe('buying into debt and buyouts', () => {
  it('buys a shop without the cash when assets cover it, then sells at the end of the turn', async () => {
    const { G, game } = makeGame('standard', (req) => (req.kind === 'buyShop' ? true : undefined));
    const p = G.players[0];
    const mine = at(G, 6, 0);
    mine.owner = p.id;
    mine.value = 800;
    const target = at(G, 7, 3); // Plaza 360
    p.cash = 100;
    await game.landShop(p, target);
    expect(target.owner).toBe(p.id);
    expect(p.cash).toBe(100 - target.value);
    await game.settleDebt(p);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(p.bankrupt).toBe(false);
  });

  it('does not offer a shop the player could not cover even by selling everything', async () => {
    const { G, game, asked } = makeGame();
    const p = G.players[0];
    p.cash = 50;
    await game.landShop(p, at(G, 7, 3));
    expect(asked.some((r) => r.kind === 'buyShop')).toBe(false);
  });

  it("offers a 5x buyout of a rival's vacant-plot building", async () => {
    const { G, game } = makeGame('standard', (req) => (req.kind === 'buyout' ? true : undefined));
    const p = G.players[0];
    const plot = at(G, 2, 0);
    plot.owner = 1;
    plot.b = 'checkpoint';
    plot.value = 200;
    p.cash = 5000;
    await game.landPlot(p, plot);
    expect(plot.owner).toBe(p.id);
    expect(p.cash).toBeLessThanOrEqual(5000 - 20 - 1000);
  });
});

describe('win check', () => {
  it("does not count a win reached only through this visit's promotion", async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyStock' ? null : undefined));
    const p = G.players[0];
    p.cash = 4200; // + 850 salary crosses 5000, but only after arriving
    p.suits = [true, true, true, true];
    await game.bankVisit(p, true);
    expect(p.level).toBe(2);
    expect(G.over).toBe(false);
    expect(netWorth(G, p)).toBeGreaterThanOrEqual(5000);
    // Coming back to the bank with the target net worth wins.
    await game.bankVisit(p, false);
    expect(G.over).toBe(true);
    expect(G.winner).toBe(p.id);
  });

  it('only offers stock when landing on the bank or leveling up while passing', async () => {
    const { G, game, asked } = makeGame('standard', (r) => (r.kind === 'buyStock' ? null : undefined));
    const p = G.players[0];
    await game.bankVisit(p, false);
    expect(asked.some((r) => r.kind === 'buyStock')).toBe(false);
    await game.bankVisit(p, true);
    expect(asked.filter((r) => r.kind === 'buyStock')).toHaveLength(1);
    p.suits = [true, true, true, true];
    await game.bankVisit(p, false);
    expect(asked.filter((r) => r.kind === 'buyStock')).toHaveLength(2);
  });
});

describe('auctions and trades', () => {
  it('runs a voluntary auction and pays the seller', async () => {
    const { G, game } = makeGame('standard', (r) =>
      r.kind === 'auction' ? { winner: 2, price: r.opening + r.step } : undefined,
    );
    const seller = G.players[0];
    const shop = at(G, 6, 0);
    shop.owner = seller.id;
    const cash = seller.cash;
    const buyer = G.players[2].cash;
    await game.voluntaryAuction(seller, shop.id);
    const price = shop.value + Math.max(K.auctionStepMin, Math.round(shop.value * K.auctionStep));
    expect(shop.owner).toBe(2);
    expect(seller.cash).toBe(cash + price);
    expect(G.players[2].cash).toBe(buyer - price);
  });

  it('announces the auction start and end, asking one live auction decision', async () => {
    const { G, game, events, asked } = makeGame();
    const seller = G.players[0];
    const shop = at(G, 6, 0);
    shop.owner = seller.id;
    await game.voluntaryAuction(seller, shop.id);
    expect(events.find((e) => e.type === 'auctionStart')).toBeTruthy();
    expect(events.some((e) => e.type === 'auctionEnd')).toBe(true);
    const req = asked.filter((r) => r.kind === 'auction');
    expect(req).toHaveLength(1);
    expect(req[0].kind === 'auction' && req[0].bidders).not.toContain(seller.id);
  });

  it('refuses an auction answer the winner cannot pay or below the opening bid', async () => {
    for (const price of [1, 999999]) {
      const { G, game } = makeGame('standard', (r) =>
        r.kind === 'auction' ? { winner: 1, price } : undefined,
      );
      const shop = at(G, 6, 0);
      shop.owner = 0;
      await game.voluntaryAuction(G.players[0], shop.id);
      expect(shop.owner).toBe(0);
    }
  });

  it('lets a bidder go past their cash when assets cover it, selling them right away', async () => {
    let backingId = -1;
    const { G, game, asked } = makeGame('standard', (r) => {
      if (r.kind === 'auction') return r.seller >= 0 ? { winner: 1, price: r.opening } : null;
      if (r.kind === 'debt') return r.assets.findIndex((a) => a.kind === 'square' && a.id === backingId);
      return undefined;
    });
    const shop = at(G, 6, 0);
    shop.owner = 0;
    const bidder = G.players[1];
    const backing = G.nodes.find((s) => s.t === 'shop' && s !== shop)!;
    backingId = backing.id;
    backing.owner = 1;
    backing.value = shop.value * 4;
    bidder.cash = Math.floor(shop.value / 2);
    await game.voluntaryAuction(G.players[0], shop.id);
    expect(shop.owner).toBe(1);
    expect(asked.some((r) => r.kind === 'debt' && r.pid === 1)).toBe(true);
    expect(bidder.cash).toBeGreaterThanOrEqual(0);
  });

  it('returns an unsold property to the bank without charging any bidder', async () => {
    const { G, game, events } = makeGame('standard', (r) => (r.kind === 'auction' ? null : undefined));
    const shop = at(G, 6, 0);
    shop.owner = 0;
    const balances = G.players.map((p) => p.cash);
    await game.voluntaryAuction(G.players[0], shop.id);
    expect(shop.owner).toBe(-1);
    expect(G.players.map((p) => p.cash)).toEqual(balances);
    expect(events).toContainEqual({ type: 'owner', sq: shop.id, owner: -1 });
  });

  it('CPUs settle an auction one step above the runner-up', async () => {
    const { G, game } = makeGame();
    const shop = at(G, 6, 0);
    shop.owner = 0;
    G.players.forEach((p) => (p.cash = 5000));
    await game.voluntaryAuction(G.players[0], shop.id);
    expect(shop.owner).not.toBe(0);
  });

  it('lets the other side send back different terms, and the proposer accept them', async () => {
    const { G, game, asked } = makeGame('standard', (r) => {
      if (r.kind !== 'answerTrade') return undefined;
      // Player 1 counters once (asks for 100G more); player 0 accepts the counter.
      if (r.pid === 1)
        return {
          counter: {
            ...r.offer,
            from: 1,
            to: 0,
            give: r.offer.get,
            get: r.offer.give,
            cashGive: 0,
            cashGet: 300,
          },
        };
      return true;
    });
    const mine = at(G, 6, 0);
    const theirs = at(G, 7, 0);
    mine.owner = 0;
    theirs.owner = 1;
    const cash0 = G.players[0].cash;
    await game.trade({ from: 0, to: 1, give: [mine.id], get: [theirs.id], cashGive: 200, cashGet: 0 });
    expect(asked.filter((r) => r.kind === 'answerTrade').map((r) => r.pid)).toEqual([1, 0]);
    expect(mine.owner).toBe(1);
    expect(theirs.owner).toBe(0);
    expect(G.players[0].cash).toBe(cash0 - 300);
  });

  it('CPU accepts trades worth 1.15x + 20G to it', () => {
    const { G } = makeGame();
    const shop = at(G, 6, 0);
    shop.owner = 1;
    expect(cpuAcceptsTrade(G, { from: 0, to: 1, give: [], get: [shop.id], cashGive: 250, cashGet: 0 })).toBe(
      true,
    );
    expect(cpuAcceptsTrade(G, { from: 0, to: 1, give: [], get: [shop.id], cashGive: 200, cashGet: 0 })).toBe(
      false,
    );
  });
});

describe('simulation', () => {
  it('plays 5-player matches to the end', async () => {
    for (let i = 0; i < 20; i++) {
      const r = await simulate(i % 2 ? 'easy' : 'standard', 500 + i, 5000, 0, undefined, 5);
      expect(r.winner).toBeGreaterThanOrEqual(0);
      expect(r.winner).toBeLessThan(5);
    }
  });

  it('finishes 1,000 CPU-only matches without errors', async () => {
    let rounds = 0;
    for (let i = 0; i < 1000; i++) {
      const r = await simulate(i % 2 ? 'easy' : 'standard', i + 1);
      expect(r.winner).toBeGreaterThanOrEqual(0);
      rounds += r.rounds;
    }
    console.log(`average match length: ${(rounds / 1000).toFixed(1)} rounds`);
  }, 60_000);

  it('respects the round limit', async () => {
    const r = await simulate('standard', 3, 10000, 5);
    expect(r.rounds).toBe(6);
    expect(r.reason).toMatch(/Round limit/);
  });
});

describe('log', () => {
  it('tags lines with the turn they belong to, their kind and the other players involved', async () => {
    const { G, game } = makeGame('standard', (r) => (r.kind === 'buyout' ? false : undefined));
    const [a, b] = G.players;
    const shop = at(G, 6, 0);
    shop.owner = b.id;
    G.round = 3;
    G.turn = 2;
    await game.landShop(a, shop);
    const line = G.log.find((l) => l.text.includes('paid'))!;
    expect(line).toMatchObject({ color: a.id, round: 3, turn: 2, kind: 'money', involves: [b.id] });
  });
});

describe('Charity venture card', () => {
  it('gives 10% of cash to the player in last place', async () => {
    const { G, game } = makeGame();
    const [p, q] = G.players;
    p.cash = 2000;
    q.cash = 100;
    const before = q.cash;
    await CARDS.giveLast.run(game, p);
    expect(p.cash).toBe(1800);
    expect(q.cash).toBe(before + 200);
  });

  it('does nothing when the drawer is already last', async () => {
    const { G, game } = makeGame();
    const p = G.players[0];
    p.cash = 50;
    const cash = G.players.map((x) => x.cash);
    await CARDS.giveLast.run(game, p);
    expect(G.players.map((x) => x.cash)).toEqual(cash);
    expect(G.log.some((l) => l.text.includes('already in last place'))).toBe(true);
  });
});

describe('transactions', () => {
  it('changes ownership and cash together, so net worth never dips mid-purchase', async () => {
    const { G } = makeGame();
    const p = G.players[0];
    const shop = G.nodes.find((s) => s.t === 'shop' && s.owner < 0)!;
    const before = netWorth(G, p);
    const seen: number[] = [];
    const game = new Game(G, {
      decide: async () => undefined as never,
      emit: (e) => {
        if (e.type === 'money' || e.type === 'owner') seen.push(netWorth(G, p));
      },
    });
    await game.buySquare(p, shop, shop.value, null, 'bought');
    // Paying the shop's value for the shop leaves net worth where it was at every step.
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((nw) => nw === before)).toBe(true);
  });
});

describe('investing', () => {
  it("names the shop in the investment's payment, so the coins can fly to it", async () => {
    const shopId = { id: -1 };
    const { G, game, events } = makeGame('standard', (req) =>
      req.kind === 'invest' ? { sq: shopId.id, amount: 50 } : undefined,
    );
    const p = G.players[0];
    const shop = G.nodes.find((s) => s.t === 'shop')!;
    shop.owner = p.id;
    shopId.id = shop.id;
    await game.investFlow(p, [shop]);
    const pay = events.find((e) => e.type === 'money' && e.reason === 'Investment');
    expect(pay).toMatchObject({ sq: shop.id, from: p.id, to: -1 });
  });
  it('says so, instead of asking, when no shop can take more', async () => {
    const { G, game, asked, events } = makeGame();
    const p = G.players[0];
    await game.investFlow(p, []);
    expect(asked.some((r) => r.kind === 'invest')).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'log', text: `${p.name} has no shops to invest in.` }),
    );
  });
});

describe('shop growth and stock', () => {
  it('counts growth above base at the growth rate with dynamic stocks, and at the base rate in classic', () => {
    const { G } = makeGame();
    // The bare formula, without the starting-price offset.
    delete G.market!.offset;
    const shops = G.nodes.filter((s) => s.d === 0 && isShopLike(s));
    const before = stockPriceExact(G, 0);
    shops[0].value += 100;
    expect(stockPriceExact(G, 0) - before).toBeCloseTo((100 / shops.length) * K.growthRate);
    G.stocks = 'classic';
    shops[0].value -= 100;
    const classic = stockPriceExact(G, 0);
    shops[0].value += 100;
    expect(stockPriceExact(G, 0) - classic).toBeCloseTo((100 / shops.length) * K.stockRate);
  });
});

describe('district starting prices', () => {
  it('gives built-in districts a distance-based average and a 30G spread at either end', () => {
    const G = newGame({
      rules: 'easy',
      target: 5000,
      roundCap: 0,
      seats: cpuSeats(2),
      seed: 1,
      board: BOARDS.town,
    });
    const averages = G.districts.map((_, d) => {
      const prices = G.nodes
        .filter((s) => s.d === d)
        .map((s) => s.base)
        .sort((a, b) => a - b);
      const average = prices.reduce((a, b) => a + b, 0) / prices.length;
      expect(prices).toEqual([
        average - K.districtProperty.spread,
        average,
        average,
        average + K.districtProperty.spread,
      ]);
      return average;
    });
    expect(Math.min(...averages)).toBe(K.districtProperty.defaultMin);
    expect(Math.max(...averages)).toBe(K.districtProperty.defaultMax);
  });
});

describe('CPU choices', () => {
  it('flips the venture panel that extends its line', () => {
    const { G } = makeGame();
    const owner = new Array(64).fill(-1);
    owner[0] = owner[1] = owner[2] = 0;
    owner[9] = 1;
    expect(cpuDecide(G, { kind: 'venturePanel', pid: 0, owner })).toBe(3);
  });

  it('dumps its stock in a district to stop a rival close to the goal', () => {
    const { G } = makeGame();
    const [p, q] = G.players;
    G.target = 3000;
    q.cash = 2900;
    p.cash = 100;
    q.shares[2] = 100;
    p.shares[2] = 120;
    p.shares[4] = 120;
    expect(
      cpuDecide(G, {
        kind: 'preRoll',
        pid: 0,
        canStock: true,
        canAuction: false,
        canRenovate: false,
        canTrade: false,
      }),
    ).toEqual({
      act: 'sellStock',
      d: 2,
      n: 120,
    });
    q.cash = 1000;
    expect(
      cpuDecide(G, {
        kind: 'preRoll',
        pid: 0,
        canStock: true,
        canAuction: false,
        canRenovate: false,
        canTrade: false,
      }),
    ).toEqual({ act: 'roll' });
  });

  it('buys stock where shops can still grow, starting with its own', () => {
    const { G } = makeGame();
    const p = G.players[0];
    p.cash = 3000;
    const d = 3;
    for (const s of G.nodes) if (s.d === d && isShopLike(s)) s.owner = p.id;
    const ans = cpuDecide(G, { kind: 'buyStock', pid: 0, discount: 0, maxSpend: 3000 });
    expect(ans?.d).toBe(d);
  });
});

describe('player colors', () => {
  it('has one more color than the most players', () => {
    expect(PLAYER_COLORS.length).toBe(MAX_PLAYERS + 1);
    expect(new Set(PLAYER_COLORS).size).toBe(PLAYER_COLORS.length);
  });

  it('gives seats the color they chose, or the first free one, never the same twice', () => {
    expect(seatColors([undefined, undefined, undefined])).toEqual([0, 1, 2]);
    expect(seatColors([5, undefined, 0, undefined])).toEqual([5, 1, 0, 2]);
    // A color an earlier seat has, or one that doesn't exist, falls back to a free one.
    expect(seatColors([3, 3, 99, -1])).toEqual([3, 0, 1, 2]);
  });

  it('starts a game with the chosen colors', () => {
    const seats = cpuSeats(3).map((s, i) => ({ ...s, color: [5, undefined, 1][i] }));
    const G = newGame({ rules: 'standard', target: 5000, roundCap: 0, seats, seed: 1, board: BOARDS.town });
    expect(G.players.map((p) => p.color)).toEqual([5, 0, 1]);
  });
});
