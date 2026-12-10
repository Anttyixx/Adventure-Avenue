// What is affecting a player right now (Boon, raised fees, closed shops, saved motel spaces...),
// described once for every place that shows it: the player glance, the player cards' sparkles
// and the info pop-up's player page.
import {
  K,
  canPromote,
  feeBoost,
  isClosed,
  shopsClosed,
  teamBoon,
  teamMode,
  type GameState,
  type Player,
} from '@aa/engine';
import { boonIconURL, suitIconURL } from '../icons';
import { h } from './dom';
import { miniDie } from './teamdice';

/** A small 24 x 24 line icon (design.md: line paths, never emoji). */
export function lineIcon(d: string): HTMLElement {
  const el = h('span', { class: 'pg-line', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  return el;
}

/** One effect on a player. */
export interface PlayerEffect {
  key: 'bankrupt' | 'boon' | 'boom' | 'fees' | 'closed' | 'motel' | 'promote' | 'auto';
  /** Draws its icon (a fresh element each call). */
  icon: () => HTMLElement;
  /** Short name, e.g. "Boon 20%". */
  title: string;
  /** What it does, e.g. "Earns 20% of every fee paid". */
  detail: string;
  /** The glance pop-up's one-line sentence. */
  line: string;
  /** Helps (good) or hurts (bad) the player; neither: ''. */
  tone: 'good' | 'bad' | '';
  /** Lasts until the player's (in Teams the team's) next turn. */
  untilTurn: boolean;
}

/**
 * Every effect on player `p` right now, most important first (none: an empty list). In Teams
 * commissions, fee raises and closed shops are the team's. `auto`: Auto play is on for them.
 */
export function playerEffects(G: GameState, p: Player, opts: { auto?: boolean; named?: boolean } = {}) {
  const out: PlayerEffect[] = [];
  const team = teamMode(G);
  const until = team ? "until the team's next turn" : 'until their next turn';
  if (p.bankrupt)
    return [
      {
        key: 'bankrupt',
        icon: () => lineIcon('M6 6l12 12M18 6 6 18'),
        title: 'Bankrupt',
        detail: 'Out of the game',
        line: 'Bankrupt',
        tone: 'bad',
        untilTurn: false,
      },
    ] satisfies PlayerEffect[];
  const boon = team ? teamBoon(G, p) : p.boon;
  if (boon > 0) {
    const boom = boon >= K.boom;
    const pct = Math.round(boon * 100);
    out.push({
      key: boom ? 'boom' : 'boon',
      icon: () => h('img', { src: boonIconURL(boom ? 'boom' : 'boon'), alt: '' }),
      title: `${boom ? 'Boom' : 'Boon'} ${pct}%`,
      detail: `Earns ${pct}% of every fee`,
      line: `${boom ? 'Boom' : 'Boon'}: earns ${pct}% of every fee paid, ${until}`,
      tone: 'good',
      untilTurn: true,
    });
  }
  const boost = team ? feeBoost(G, p) : p.boost;
  if (boost > 1) {
    const pct = Math.round((boost - 1) * 100);
    out.push({
      key: 'fees',
      icon: () => lineIcon('M12 19V5M6 11l6-6 6 6'),
      title: `Fees +${pct}%`,
      detail: 'Rivals pay more',
      line: `Fees ${pct}% higher ${until}`,
      tone: 'good',
      untilTurn: true,
    });
  }
  if (team ? shopsClosed(G, p) : isClosed(p))
    out.push({
      key: 'closed',
      icon: () => lineIcon('M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'),
      title: 'Shops closed',
      detail: 'Shops charge no fees',
      line: `Shops closed ${until}`,
      tone: 'bad',
      untilTurn: true,
    });
  const saved = p.motelMoves ?? 0;
  if (saved > 0)
    out.push({
      key: 'motel',
      icon: () => miniDie(saved),
      title: `${opts.named ? `${p.name}: ` : ''}+${saved} space${saved > 1 ? 's' : ''}`,
      detail: 'Added to the next roll',
      line: `${saved} saved space${saved > 1 ? 's' : ''} added to the next roll`,
      tone: '',
      untilTurn: false,
    });
  if (canPromote(p))
    out.push({
      key: 'promote',
      icon: () => h('img', { src: suitIconURL(0, true), alt: '' }),
      title: 'Promotion ready',
      detail: 'Head back to the bank',
      line: 'All four suits: back to the bank!',
      tone: 'good',
      untilTurn: false,
    });
  if (opts.auto)
    out.push({
      key: 'auto',
      icon: () => lineIcon('M8 5v14l11-7z'),
      title: 'Auto play',
      detail: 'A CPU plays for them',
      line: 'Auto play is on',
      tone: '',
      untilTurn: false,
    });
  return out;
}

/**
 * Sparkles rising round a character while a Boon (green) or Boom (gold) commission lasts: a
 * soft glow behind it and small particles. Sits in a positioned box round the character and
 * never takes layout room. Null when there is no commission.
 */
export function boonSparkles(boon: number, label: string): HTMLElement | null {
  if (boon <= 0) return null;
  const kind = boon >= K.boom ? 'boom' : 'boon';
  const name = kind === 'boom' ? 'Boom' : 'Boon';
  return h(
    'span',
    {
      class: `pc-fx ${kind}`,
      'data-kind': kind,
      role: 'img',
      'aria-label': `${name}: ${Math.round(boon * 100)}% commission ${label}`,
      title: `${name}: ${Math.round(boon * 100)}% commission on every fee paid ${label}`,
    },
    ...Array.from({ length: 7 }, (_, i) => h('i', { style: `--i:${i}` })),
  );
}
