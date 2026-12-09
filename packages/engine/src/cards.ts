/**
 * The venture deck as data: each card has a title, text and an effect function.
 * Cards marked `std` are stock cards and are left out of the Easy deck.
 */
import type { Game } from './engine';
import { randInt, rollDie } from './rng';
import { K } from './constants';
import {
  canAfford,
  rivalOwned,
  clampFactor,
  isProperty,
  isShopLike,
  netWorth,
  giveShares,
  giveSuit,
  giveWild,
  allies,
  teamMode,
  sharedTeam,
  wallet,
  ownedShops,
  ownedSquares,
  ranking,
  salary,
  stockPrice,
} from './rules';
import type { GameState, Player, RuleSet } from './types';

export interface Card {
  id: string;
  /** Fixed reference number, shared by both rule sets. Never renumber existing cards. */
  number: number;
  title: string;
  text: string;
  /**
   * The card's text in teams mode, for cards that act on whole teams there ("every other team",
   * "your team's shops"); `cardText` picks the right one.
   */
  teamText?: string;
  /**
   * What the card says in teams games where each teammate keeps their own money
   * (`G.ownWallets`), where "you" is the player again; without it the normal `text`.
   */
  ownText?: string;
  std?: boolean;
  /** What the card is about, for grouping in the Guide (no effect on play). Set it on new cards. */
  kind: CardKind;
  run(game: Game, p: Player): Promise<void>;
}

/**
 * What card `c` says in this game: in teams games sharing money its team text, with own wallets
 * its own-wallet text (else the normal one), otherwise the normal text.
 */
export function cardText(G: GameState | undefined, c: Card): string {
  if (!G || !teamMode(G)) return c.text;
  if (G.ownWallets) return c.ownText ?? c.text;
  return c.teamText ?? c.text;
}

/**
 * Teams mode: one player per side among `players` (a team sharing a wallet once, through its
 * first member), so money handed to "every other team" reaches each team once.
 */
function onePerWallet(G: GameState, players: Player[]): Player[] {
  const seen = new Set<string>();
  return players.filter((q) => {
    const key = wallet(G, q)
      .map((m) => m.id)
      .sort((a, b) => a - b)
      .join();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The Guide's venture card groups. */
export type CardKind = 'move' | 'cash' | 'value' | 'fees' | 'suits' | 'deals' | 'stocks';

const list: Card[] = [
  // Movement
  {
    id: 'rollAgain',
    number: 1,
    kind: 'move',
    title: 'Roll again',
    text: 'Roll the die and move again.',
    run: (g, p) => g.rollAgain(p),
  },
  {
    id: 'move2',
    number: 2,
    kind: 'move',
    title: 'Two more squares',
    text: 'Move 2 more squares.',
    run: (g, p) => g.move(p, 2),
  },
  {
    id: 'zoomBank',
    number: 3,
    kind: 'move',
    title: 'Zoom to the bank',
    text: 'Warp straight to the bank.',
    run: async (g, p) => {
      const bank = g.G.nodes.find((s) => s.t === 'bank')!;
      await g.warp(p, bank.id, 'card');
      await g.landAfterWarp(p);
    },
  },
  {
    id: 'zoomAny',
    number: 4,
    kind: 'move',
    title: 'Zoom anywhere',
    text: 'Warp to any square. Its landing effect applies.',
    run: async (g, p) => {
      const options = g.G.nodes.map((s) => s.id).filter((id) => id !== p.node);
      const to = await g.ask({ kind: 'pickSquare', pid: p.id, purpose: 'zoom', options, optional: false });
      await g.warp(p, to != null && options.includes(to) ? to : options[0], 'card');
      await g.landAfterWarp(p);
    },
  },
  // Cash
  {
    id: 'bank50',
    number: 5,
    kind: 'cash',
    title: 'Bank bonus',
    text: 'Roll the die: the bank pays you 50G times the roll.',
    run: async (g, p) => {
      const n = rollDie(g.G);
      await g.emit({ type: 'roll', pid: p.id, value: n });
      await g.pay(null, p, 50 * n, 'Venture');
      await g.log(`${p.name} rolled ${n} and the bank paid ${50 * n}G.`, p.id, 'money');
    },
  },
  {
    id: 'leader40',
    number: 6,
    kind: 'cash',
    title: 'Tax the leader',
    text: 'Roll the die: the richest rival pays you 40G times the roll.',
    run: async (g, p) => {
      const n = rollDie(g.G);
      await g.emit({ type: 'roll', pid: p.id, value: n });
      const q = g.leader(p);
      if (q) {
        await g.pay(q, p, 40 * n, 'Venture');
        await g.log(`${p.name} rolled ${n} and took ${40 * n}G from ${q.name}.`, p.id, 'money', [q.id]);
      }
    },
  },
  {
    id: 'lose10',
    number: 7,
    kind: 'cash',
    title: 'Pickpocket',
    text: 'Lose 10% of your cash.',
    run: async (g, p) => {
      const amt = Math.floor(Math.max(0, p.cash) * 0.1);
      await g.pay(p, null, amt, 'Venture');
      await g.log(`${p.name} lost ${amt}G.`, p.id, 'money');
    },
  },
  {
    id: 'giveAll30',
    number: 8,
    kind: 'cash',
    title: 'Party time',
    text: 'Give every other player 30G.',
    teamText: 'Give every other team 30G.',
    ownText: 'Give every player on the other teams 30G.',
    run: async (g, p) => {
      // Teams: every other team gets 30G once (a solo player is a team of one); never a teammate.
      // With own wallets, every player on the other teams (each has their own wallet).
      const team = teamMode(g.G);
      const others = onePerWallet(
        g.G,
        g.G.players.filter((q) => !allies(g.G, q, p) && !q.bankrupt),
      );
      for (const q of others) await g.pay(p, q, 30, 'Venture');
      await g.log(
        team
          ? g.G.ownWallets
            ? `${p.name} gave every player on the other teams 30G.`
            : `${p.name} gave every other team 30G.`
          : `${p.name} gave everyone 30G.`,
        p.id,
        'money',
        others.map((q) => q.id),
      );
    },
  },
  {
    id: 'halfSalary',
    number: 9,
    kind: 'cash',
    title: 'Bonus pay',
    text: 'Receive half a salary.',
    run: async (g, p) => {
      const amt = Math.floor(salary(g.G, p) / 2);
      await g.pay(null, p, amt, 'Venture');
      await g.log(`${p.name} received ${amt}G in bonus pay.`, p.id, 'money');
    },
  },
  {
    id: 'giveLast',
    number: 10,
    kind: 'cash',
    title: 'Charity',
    text: 'Give 10% of your cash to the player in last place.',
    teamText: 'Give 10% of your cash to the team in last place.',
    ownText: 'Give 10% of your cash to the poorest player on another team.',
    run: async (g, p) => {
      // Last place counts the drawer too: a player already last (or tied for it) keeps the cash.
      // Teams: the last team other than the drawer's own (never their teammate).
      const team = teamMode(g.G);
      const q = team
        ? ranking(g.G)
            .filter((r) => !allies(g.G, r, p))
            .pop()
        : g.last();
      if (!q || netWorth(g.G, q) >= netWorth(g.G, p)) {
        await g.log(
          team && !g.G.ownWallets
            ? `${p.name}'s team is already in last place, so nothing happens.`
            : team
              ? `${p.name} is poorer than every rival, so nothing happens.`
              : `${p.name} is already in last place, so nothing happens.`,
          p.id,
          'card',
        );
        return;
      }
      const amt = Math.floor(Math.max(0, p.cash) * 0.1);
      await g.pay(p, q, amt, 'Venture');
      await g.log(`${p.name} gave ${amt}G to ${q.name}.`, p.id, 'money', [q.id]);
    },
  },
  {
    id: 'perProperty',
    number: 11,
    kind: 'cash',
    title: 'Property dividend',
    text: 'Receive 30G for every property you own.',
    run: async (g, p) => {
      const amt = 30 * ownedSquares(g.G, p.id).length;
      if (!amt) return g.log(`${p.name} owns no properties, so nothing happens.`, p.id, 'money');
      await g.pay(null, p, amt, 'Venture');
      await g.log(`${p.name} received ${amt}G for their properties.`, p.id, 'money');
    },
  },
  // Shop value
  {
    id: 'shops10',
    number: 12,
    kind: 'value',
    title: 'Renovation boom',
    text: 'All your shops rise 10% in value.',
    run: async (g, p) => {
      const shops = ownedShops(g.G, p.id);
      if (!shops.length) return g.log(`${p.name} has no shops, so nothing happens.`, p.id, 'property');
      await g.log(
        `${p.name}'s ${shops.length === 1 ? 'shop' : `${shops.length} shops`} rose 10% in value.`,
        p.id,
        'property',
      );
      await g.scaleShops(shops, 1.1);
    },
  },
  {
    id: 'shop40',
    number: 13,
    kind: 'value',
    title: 'Hot spot',
    text: 'One random shop of yours rises 40% in value.',
    run: async (g, p) => {
      const sq = g.randomOf(ownedShops(g.G, p.id));
      if (!sq) return g.log(`${p.name} has no shops, so nothing happens.`, p.id, 'property');
      const district = g.G.districts[sq.d]?.name;
      await g.log(
        `${p.name}'s ${district ? district + ' ' : ''}shop rose 40% in value.`,
        p.id,
        'property',
        [],
        {
          sq: sq.id,
        },
      );
      await g.scaleShops([sq], 1.4);
    },
  },
  {
    id: 'district15',
    number: 14,
    kind: 'value',
    title: 'District festival',
    text: "A random district's shops rise 15% in value.",
    run: async (g) => {
      const d = randInt(g.G, g.G.districts.length);
      await g.log(`${g.G.districts[d].name}'s shops rose 15% in value.`, undefined, 'property');
      await g.scaleShops(
        g.G.nodes.filter((s) => s.d === d && isShopLike(s)),
        1.15,
      );
    },
  },
  // Fees
  {
    id: 'allClose',
    number: 15,
    kind: 'fees',
    title: 'Holiday',
    text: "Everyone's shops close until their next turn. Then roll again.",
    run: async (g, p) => {
      for (const q of g.G.players) q.closed = true;
      await g.log("Everyone's shops close until their next turn.", p.id, 'effect');
      await g.emit({ type: 'closed', pids: g.G.players.filter((q) => !q.bankrupt).map((q) => q.id) });
      await g.rollAgain(p);
    },
  },
  {
    id: 'oddEven',
    number: 16,
    kind: 'fees',
    title: 'Odd or even',
    text: "Roll the die. Odd: your shops close. Even: everyone else's shops close.",
    teamText: "Roll the die. Odd: your team's shops close. Even: every other team's shops close.",
    ownText: "Roll the die. Odd: your shops close. Even: every other team's shops close.",
    run: async (g, p) => {
      const n = rollDie(g.G);
      await g.emit({ type: 'roll', pid: p.id, value: n });
      // Teams: "your" shops are the team's (closing the drawer closes the shops they share), and
      // "everyone else" is every other team, never the teammate.
      const team = teamMode(g.G);
      if (n % 2) p.closed = true;
      else for (const q of g.G.players) if (!allies(g.G, q, p)) q.closed = true;
      await g.log(
        team
          ? `${p.name} rolled a ${n}: ${n % 2 ? (g.G.ownWallets ? 'their' : "their team's") : "every other team's"} shops close.`
          : `${p.name} rolled a ${n}: ${n % 2 ? 'their' : "everyone else's"} shops close.`,
        p.id,
        'effect',
      );
      const shut =
        n % 2 ? (team ? wallet(g.G, p) : [p]) : g.G.players.filter((q) => !allies(g.G, q, p) && !q.bankrupt);
      await g.emit({ type: 'closed', pids: shut.map((q) => q.id) });
    },
  },
  {
    id: 'fees30',
    number: 17,
    kind: 'fees',
    title: 'Price hike',
    text: 'Your fees rise 30% until your next turn.',
    teamText: "Your team's fees rise 30% until your team's next turn.",
    run: async (g, p) => {
      // Teams sharing a wallet: the raise covers every shop the team shares (rules.ts feeBoost).
      p.boost = 1.3;
      await g.log(
        sharedTeam(g.G)
          ? `${p.name}'s team's fees are 30% higher until the team's next turn.`
          : `${p.name}'s fees are 30% higher until their next turn.`,
        p.id,
        'effect',
      );
    },
  },
  {
    id: 'commission50',
    number: 18,
    kind: 'fees',
    title: 'Middleman',
    text: 'Earn 50% commission on every fee until your next turn.',
    teamText: "Your team earns 50% commission on every fee until your team's next turn.",
    run: async (g, p) => {
      p.boon = Math.max(p.boon, 0.5);
      await g.log(
        `${p.name} earns 50% commission on every fee until their ${teamMode(g.G) ? "team's " : ''}next turn.`,
        p.id,
        'effect',
      );
    },
  },
  // Suits
  {
    id: 'freeHeart',
    number: 19,
    kind: 'suits',
    title: 'Free heart',
    text: 'Collect the heart suit. If you have it already, take 100G.',
    teamText: 'Your team collects the heart suit. If it has it already, take 100G.',
    run: async (g, p) => {
      if (p.suits[1]) {
        await g.log(`${p.name} already had the heart, so they took 100G.`, p.id, 'money');
        await g.pay(null, p, 100, 'Venture');
      } else {
        giveSuit(g.G, p, 1);
        await g.emit({ type: 'suit', pid: p.id, suit: 1 });
        await g.log(`${p.name} collected the heart.`, p.id, 'suit');
      }
    },
  },
  {
    id: 'wild',
    number: 20,
    kind: 'suits',
    title: 'Suit Yourself',
    text: 'Take a Suit Yourself card: it counts as any one missing suit.',
    teamText: "Take a Suit Yourself card for your team: it counts as any one of your team's missing suits.",
    run: async (g, p) => {
      giveWild(g.G, p, 1);
      await g.emit({ type: 'suit', pid: p.id, suit: -1 });
      await g.log(`${p.name} took a Suit Yourself card.`, p.id, 'suit');
    },
  },
  {
    id: 'promo',
    number: 21,
    kind: 'suits',
    title: 'Sudden promotion',
    text: 'You are promoted on the spot. Your suits are discarded.',
    teamText: "Your team is promoted on the spot. Your team's suits are discarded.",
    run: (g, p) => g.promote(p, false),
  },
  // Property deals
  {
    id: 'investNow',
    number: 22,
    kind: 'deals',
    title: 'Investment opportunity',
    text: 'Invest in any of your shops now.',
    run: (g, p) => g.investFlow(p, ownedShops(g.G, p.id)),
  },
  {
    id: 'forcedBuyout',
    number: 23,
    kind: 'deals',
    title: 'Hostile takeover',
    text: "You may buy any rival's property for 5 times its value.",
    run: async (g, p) => {
      const options = g.G.nodes
        .filter((s) => isProperty(s) && rivalOwned(g.G, s, p) && canAfford(g.G, p, s.value * K.buyoutX))
        .map((s) => s.id);
      if (!options.length) {
        await g.log(`${p.name} cannot afford any rival property right now.`, p.id, 'card');
        return;
      }
      const id = await g.ask({
        kind: 'pickSquare',
        pid: p.id,
        purpose: 'forcedBuyout',
        options,
        optional: true,
      });
      if (id == null) return g.log(`${p.name} passed on the hostile takeover.`, p.id, 'card');
      if (!options.includes(id)) return;
      await g.buyout(p, g.G.nodes[id]);
    },
  },
  // Stocks (Standard only)
  {
    id: 'free20',
    number: 24,
    kind: 'stocks',
    title: 'Gift shares',
    text: 'Receive 20 free shares in a district of your choice.',
    std: true,
    run: async (g, p) => {
      const options = g.G.districts.map((_, d) => d);
      const d = await g.ask({ kind: 'pickDistrict', pid: p.id, purpose: 'free20', options });
      const dd = options.includes(d) ? d : 0;
      giveShares(g.G, p, dd, 20);
      await g.log(`${p.name} received 20 ${g.G.districts[dd].name} shares.`, p.id, 'stock');
    },
  },
  {
    id: 'up20',
    number: 25,
    kind: 'stocks',
    title: 'Bull market',
    text: "Raise a district's stock price by 20%.",
    std: true,
    run: async (g, p) => {
      const options = g.G.districts.map((_, d) => d);
      const d = await g.ask({ kind: 'pickDistrict', pid: p.id, purpose: 'up20', options });
      const dd = options.includes(d) ? d : 0;
      g.G.factor[dd] *= 1.2;
      clampFactor(g.G, dd);
      await g.log(`${g.G.districts[dd].name} stock rose to ${stockPrice(g.G, dd)}G.`, p.id, 'stock');
    },
  },
  {
    id: 'down20',
    number: 26,
    kind: 'stocks',
    title: 'Bear market',
    text: "Cut a district's stock price by 20%.",
    std: true,
    run: async (g, p) => {
      const options = g.G.districts.map((_, d) => d);
      const d = await g.ask({ kind: 'pickDistrict', pid: p.id, purpose: 'down20', options });
      const dd = options.includes(d) ? d : 0;
      g.G.factor[dd] *= 0.8;
      clampFactor(g.G, dd);
      await g.log(`${g.G.districts[dd].name} stock fell to ${stockPrice(g.G, dd)}G.`, p.id, 'stock');
    },
  },
  {
    id: 'dividend10',
    number: 27,
    kind: 'stocks',
    title: 'Special dividend',
    text: 'Receive 10% of the value of your stock.',
    std: true,
    run: async (g, p) => {
      const v = p.shares.reduce((s, n, d) => s + n * stockPrice(g.G, d), 0);
      const pay = Math.floor(v * 0.1);
      if (!pay) return g.log(`${p.name} has no stock, so nothing happens.`, p.id, 'stock');
      await g.log(`${p.name} received ${pay}G in dividends.`, p.id, 'stock');
      await g.pay(null, p, pay, 'Dividend');
    },
  },
  {
    id: 'tax2',
    number: 28,
    kind: 'stocks',
    title: 'Stock tax',
    text: 'Pay 2G for every share you hold.',
    std: true,
    run: async (g, p) => {
      const tax = p.shares.reduce((s, n) => s + n, 0) * 2;
      if (!tax) return g.log(`${p.name} has no stock, so nothing happens.`, p.id, 'stock');
      await g.log(`${p.name} paid ${tax}G in stock tax.`, p.id, 'stock');
      await g.pay(p, null, tax, 'Stock tax');
    },
  },
  {
    id: 'buy10off',
    number: 29,
    kind: 'stocks',
    title: 'Share sale',
    text: 'Buy stock at 10% off.',
    std: true,
    run: (g, p) => g.buyStockFlow(p, 0.1),
  },
  {
    id: 'sell20above',
    number: 30,
    kind: 'stocks',
    title: 'Hot buyer',
    text: 'Sell stock at 20% above the market price.',
    std: true,
    run: async (g, p) => {
      if (!p.shares.some((n) => n > 0)) return g.log(`${p.name} has no stock to sell.`, p.id, 'stock');
      const ans = await g.ask({ kind: 'sellStock', pid: p.id, premium: 0.2 });
      if (ans) await g.sellStock(p, ans.d, ans.n, 0.2);
      else await g.log(`${p.name} passed on selling stock.`, p.id, 'stock');
    },
  },
];

export const CARDS: Record<string, Card> = Object.fromEntries(list.map((c) => [c.id, c]));
export const CARD_LIST = list;

export function buildDeck(rules: RuleSet): string[] {
  return list.filter((c) => rules === 'standard' || !c.std).map((c) => c.id);
}
