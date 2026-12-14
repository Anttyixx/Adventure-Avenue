/**
 * The pop-ups for reading about the game, in the middle of the screen like the stock market:
 * Game info (the Info button beside the info chip: the rules in play, the goal, the turn and the
 * standings), the stock market and the properties (the Stocks and Properties chips under the
 * player cards), and a player's page (their card). Player pages share a stand-in action bar laid
 * over the real one, holding a button per player (whatever the game shows meanwhile is still there
 * when it closes). The Properties page takes over the bar too (a line about it, Close, and a picked
 * property's details). Game info and the stock market leave the real action bar showing what is
 * happening in the game (on big screens), and offer no View board chip (they can simply be closed).
 */
import {
  PLAYER_COLORS,
  SUITS,
  allies,
  canPromote,
  teamMode,
  goalWorth,
  netWorth,
  ranking,
  type GameState,
  type Player,
  type Square,
} from '@aa/engine';
import { bodyURL, portraitURL } from '../sprites';
import { suitIconURL, wildIconURL } from '../icons';
import { clear, fmt, h } from './dom';
import type { Hud } from './hud';
import { POP_OUT } from './motion';
import { marketView } from './market';
import { shortName, teamColorName } from '../names';
import { blurOverCards } from './modals';
import { ordinal, playerOverview, propertyCard, propertyInfo, section } from './overview';

/** Unowned property art is grey, as on the board. */
const UNOWNED_ART = '#9aa3b8';

/** What the info pop-up shows: the game, the stock market, or a player (their id). */
export type InfoPage = 'game' | 'stocks' | 'props' | number;

const STILL = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The pop-ups' opening and closing motion (as for the stock market and View board). */
const AWAY = { transform: 'translateY(30px) scale(0.96)', opacity: 0 };
const HERE = { transform: 'none', opacity: 1 };

export class InfoPopup {
  private layer = h('div', { class: 'info-layer', hidden: true });
  private box = h('div', { class: 'modal glass info-pop', role: 'dialog', 'aria-label': 'Info' });
  /** Stands in for the action bar while the pop-up is open (same place, same look). */
  private bar = h('div', { class: 'prompt-center glass show info-bar', hidden: true });
  private unplace = () => {};
  private release = () => {};
  /**
   * The View board chip is offered for this pop-up (player pages; the stock market and the
   * properties on small screens): its Back chip's words, or false.
   */
  private offered: string | false = false;
  /** The page drawn last, so a page change scrolls back to the top but a refresh keeps its place. */
  private drawn: InfoPage | null = null;

  /** Close, in the pop-up's top right corner: closes the pop-up. */
  private back = h('button', { class: 'btn small info-close', title: 'Close the info pop-up' }, 'Close');
  /** The page now shown (its content swaps with a slide when the page changes). */
  private pageEl: HTMLElement | null = null;

  constructor(private hud: Hud) {
    this.back.onclick = () => hud.toggleInfo(null);
    this.layer.append(this.box);
    hud.root.append(this.layer, this.bar);
    // The page chips get room checks as the window (or the bar) changes size.
    new ResizeObserver(() => this.fitTabs()).observe(this.bar);
  }

  /**
   * When the page chips don't all fit the action bar's widest size, the player chips show just
   * the player's sprite (no name; it stays as the chip's title).
   */
  private fitTabs() {
    const tabs = this.bar.querySelector<HTMLElement>('.info-tabs');
    if (!tabs || this.bar.hidden) return;
    tabs.classList.remove('compact');
    if (tabs.scrollWidth > tabs.clientWidth + 1) tabs.classList.add('compact');
  }

  open() {
    const hud = this.hud;
    // Measure the real action bar before it is covered, so the stand-in morphs out of it.
    const ask = hud.ask.classList.contains('show') ? hud.ask.getBoundingClientRect() : null;
    hud.root.classList.add('info-open');
    this.layer.hidden = false;
    this.drawn = null;
    this.render();
    this.unplace = blurOverCards(hud, this.box);
    if (STILL()) return;
    // The pop-up rises into place with a little overshoot, then its parts rise in one after
    // another and the net worth ring draws itself.
    this.box.animate([AWAY, { transform: 'translateY(-4px) scale(1.01)', opacity: 1, offset: 0.7 }, HERE], {
      duration: 320,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
    riseIn(this.box, 90);
    if (!this.bar.hidden) this.morphBar(ask, null);
  }

  /**
   * Show the stand-in action bar and offer View board on a player's page (or while a property is
   * shown on the board); on Game info, the stock market and the properties, hide both so the real
   * action bar keeps showing the game (`.hud.info-plain`).
   */
  private syncBar(page: InfoPage) {
    const hud = this.hud;
    const player = typeof page === 'number';
    // On small screens the stock market and the properties grow out of the bar too.
    const wide = this.wide(page);
    // The properties always take over the action bar (its words, Close, and a picked property).
    const stand = player || wide || page === 'props' || this.finding >= 0;
    hud.root.classList.toggle('info-plain', !stand);
    if (stand) this.bar.hidden = false;
    else if (!this.bar.hidden) {
      this.bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      this.bar.classList.remove('morphing');
      clear(this.bar);
      delete this.bar.dataset.page;
      this.bar.hidden = true;
    }
    this.syncTab(page);
    const back = player ? 'Back to info' : page === 'stocks' ? 'Back to stocks' : 'Back to properties';
    if (this.offered && (this.offered !== back || !(player || wide))) this.dropViewBoard();
    if ((player || wide) && !this.offered) {
      // The stock market and the properties just close: no View board on them.
      this.release = hud.offerViewBoard(
        this.layer,
        // Back from a property found on the board (small screens): it is no longer shown.
        (on) => {
          if (!on) this.backFromBoard(true);
        },
        back,
        player,
      );
      this.offered = back;
    }
  }

  /** The stock market or the properties on a screen that grows pop-ups out of the bar. */
  private wide(page: InfoPage) {
    return (page === 'stocks' || page === 'props') && this.hud.growsHere;
  }

  /**
   * While the stand-in bar shows, the status chip is its tab with the pop-up's heading (a player's
   * or team's info, or the property being shown on the board), not the game's news.
   */
  private syncTab(page: InfoPage) {
    const hud = this.hud;
    const G = hud.G;
    if (this.bar.hidden || !G) return hud.coverBar(null);
    if (this.finding >= 0) {
      const owner = G.nodes[this.finding].owner;
      return hud.coverBar(
        this.bar,
        'Shown on the board',
        'property',
        owner >= 0 ? PLAYER_COLORS[G.players[owner].color] : null,
      );
    }
    if (page === 'props') {
      // In the picked property's owner's color.
      const owner = this.chosen >= 0 ? G.nodes[this.chosen].owner : -1;
      return hud.coverBar(
        this.bar,
        'Property info',
        'property',
        owner >= 0 ? PLAYER_COLORS[G.players[owner].color] : null,
      );
    }
    if (this.wide(page)) return hud.coverBar(this.bar, 'Stock market', 'stock', null);
    if (typeof page !== 'number') return hud.coverBar(null);
    const p = G.players[page];
    hud.coverBar(this.bar, teamMode(G) ? 'Team info' : 'Player info', 'card', PLAYER_COLORS[p.color]);
  }

  private dropViewBoard() {
    this.release();
    this.release = () => {};
    this.offered = false;
  }

  close() {
    const hud = this.hud;
    // The chip goes back to the game's bar as the stand-in bar hands over to it.
    hud.coverBar(null);
    this.backFromBoard(true);
    this.chosen = -1;
    // On the action panel, the panel pops the page out and shrinks into the game's bar itself:
    // the stand-in bar just goes.
    const panel = hud.grown;
    this.dropViewBoard();
    if (panel) {
      this.bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      this.bar.classList.remove('morphing');
      clear(this.bar);
      delete this.bar.dataset.page;
      this.bar.hidden = true;
      hud.root.classList.remove('info-open');
    }
    this.unplace();
    const reopened = () => hud.infoPage != null;
    const finish = () => {
      if (reopened()) return;
      this.layer.hidden = true;
      this.bar.hidden = true;
      this.bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      this.bar.classList.remove('morphing');
      clear(this.box);
      clear(this.bar);
      delete this.bar.dataset.page;
      this.pageEl = null;
      hud.root.classList.remove('info-open', 'info-plain');
    };
    if (STILL()) return finish();
    // The pop-up sinks away and stays hidden once it has (no frame of it popping back).
    const plain = this.bar.hidden;
    // Its parts tuck away (last first) as the whole pop-up lifts a touch, then sinks and shrinks.
    popParts(this.box)
      .reverse()
      .forEach((el, i) =>
        el.animate([HERE, { opacity: 0, transform: 'translateY(6px)' }], {
          duration: 140,
          delay: Math.min(i, 8) * 15,
          easing: 'ease-in',
          fill: 'forwards',
        }),
      );
    this.box.animate(POP_OUT, { duration: 240, delay: 40, easing: 'ease-in', fill: 'forwards' }).onfinish = (
      e,
    ) => {
      if (!reopened()) this.layer.hidden = true;
      (e.target as Animation).cancel();
      // No stand-in bar to hand over: the real one has been showing all along.
      if (plain) finish();
    };
    if (plain) return;
    // The stand-in bar morphs to the real bar's size, then the real bar shows underneath while the
    // stand-in fades away on top of it, so the two never blink.
    const ask = hud.ask.classList.contains('show') ? hud.ask.getBoundingClientRect() : null;
    this.morphBar(null, ask, () => {
      if (reopened()) return;
      hud.root.classList.remove('info-open');
      this.bar.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 140,
        easing: 'ease-out',
        fill: 'forwards',
      }).onfinish = finish;
    });
  }

  /**
   * Morph the stand-in action bar between the real bar's size and its own: its size eases while
   * its tabs fade in (opening) or out (closing). Without a real bar it rises in or sinks away.
   */
  private morphBar(from: DOMRect | null, to: DOMRect | null, after?: () => void) {
    const bar = this.bar;
    const own = bar.getBoundingClientRect();
    const size = (r: DOMRect) => ({ width: `${r.width}px`, height: `${r.height}px` });
    const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
    bar.classList.add('morphing');
    const kids = [...bar.children] as HTMLElement[];
    let anim: Animation;
    if (after) {
      anim = to
        ? bar.animate([size(own), size(to)], { duration: 240, easing: ease, fill: 'forwards' })
        : bar.animate([HERE, { transform: 'translateY(12px)', opacity: 0 }], {
            duration: 200,
            easing: 'ease-in',
            fill: 'forwards',
          });
      for (const k of kids) k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
    } else {
      anim = from
        ? bar.animate([size(from), size(own)], { duration: 300, easing: ease })
        : bar.animate([{ transform: 'translateY(12px)', opacity: 0 }, HERE], { duration: 260, easing: ease });
      for (const k of kids)
        k.animate([{ opacity: 0, transform: 'translateY(4px)' }, HERE], {
          duration: 200,
          delay: 120,
          easing: 'ease-out',
          fill: 'backwards',
        });
    }
    anim.onfinish = () => {
      // Closing keeps the morphed size until `after` has finished handing over.
      if (after) return after();
      bar.classList.remove('morphing');
    };
  }

  /** The property being shown on the board from the pop-up, or -1. */
  private finding = -1;
  /** On the Properties page: the property picked to read about in the action bar, or -1. */
  private chosen = -1;

  /** A property is picked on the Properties page (now showing). */
  private chosenHere(page: InfoPage) {
    return page === 'props' && this.chosen >= 0;
  }

  /**
   * A property tapped on the Properties page: its art glows and the action bar shows what it is,
   * its owner, district, rent and value, with View. Tapping it again (or Back) lets it go.
   */
  choose(id: number) {
    const hud = this.hud;
    const page = hud.infoPage;
    if (page !== 'props' || this.finding >= 0) return;
    if (this.chosen === id) return this.unchoose();
    this.chosen = id;
    this.swapBar(() => this.drawBar(hud.G, page));
    this.syncTab(page);
    this.markChosen();
  }

  /** Let the picked property go: the bar goes back to the page's words and Close. */
  private unchoose() {
    const hud = this.hud;
    const page = hud.infoPage;
    if (this.chosen < 0 || page == null) return;
    this.chosen = -1;
    this.markChosen();
    this.swapBar(() => this.drawBar(hud.G, page));
    this.syncTab(page);
  }

  /** The picked property's card glows (no redraw, so the page keeps its place). */
  private markChosen() {
    this.pageEl?.querySelectorAll<HTMLElement>('.info-props .pv-card').forEach((c) => {
      c.classList.toggle('chosen', Number(c.dataset.id) === this.chosen);
    });
  }

  /**
   * The action bar for a picked property (it grows taller for it): its art; its name, what it is
   * and who owns it, and its district; its rent, value and how high its value can go; Back and View.
   */
  private drawChosen(G: GameState) {
    const sq = G.nodes[this.chosen];
    const owner = sq.owner >= 0 ? G.players[sq.owner] : null;
    const info = propertyInfo(G, sq, owner ? PLAYER_COLORS[owner.color] : UNOWNED_ART);
    const team = owner && teamMode(G) && G.players.some((q) => q.id !== owner.id && allies(G, q, owner));
    const who = owner ? `Owned by ${team ? teamColorName(owner.color) : owner.name}` : null;
    const dist = G.rules === 'standard' ? G.districts[sq.d] : null;
    const mates = G.nodes.filter((q) => q.d >= 0 && (dist ? q.d === sq.d : q.g === sq.g));
    const taken = mates.filter((q) => q.owner >= 0).length;
    const stat = (label: string, value: string) =>
      h('div', { class: 'ib-stat' }, h('span', null, label), h('b', null, value));
    this.bar.dataset.page = `prop:${sq.id}`;
    this.bar.append(
      h(
        'div',
        { class: 'ib-prop' },
        info.src ? h('img', { class: 'ib-prop-art', src: info.src, alt: '' }) : null,
        h(
          'div',
          { class: 'ib-note' },
          h('b', null, info.name),
          h('span', null, who ? `${info.kind} · ${who}` : info.kind),
          h(
            'span',
            { class: 'ib-dist', style: `--dc:${dist?.color ?? '#8a94a8'}` },
            h('i', { class: 'pv-dot' }),
            `${dist?.name ?? 'Row'} · ${taken} of ${mates.length} owned`,
          ),
        ),
      ),
      h(
        'div',
        { class: 'ib-stats' },
        owner ? stat(info.closed ? 'Rent (closed)' : 'Rent', info.rent) : null,
        stat(owner ? 'Value' : 'Price', fmt(sq.value)),
        info.capped ? stat('Max value', fmt(info.capped)) : null,
      ),
      h(
        'div',
        { class: 'ib-btns' },
        h('button', { class: 'btn ghost ib-back', onclick: () => this.unchoose() }, 'Back'),
        h('button', { class: 'btn main ib-view', onclick: () => this.showOnBoard(sq.id) }, 'View'),
      ),
    );
  }
  /** On the Properties page: the player whose properties are picked out, or -1. */
  private pickedOwner = -1;

  /**
   * A property clicked in the pop-up: the pop-up steps aside, the board shows the whole map (an
   * auto zoom: zooming in centers on that property) with every other tile greyed and that property
   * glowing, and the action bar morphs into a note with a Back button that brings the pop-up back.
   */
  showOnBoard(id: number) {
    const hud = this.hud;
    if (this.finding >= 0 || hud.infoPage == null) return;
    const G = hud.G;
    const sq = G.nodes[id];
    const owner = G.players[sq.owner];
    const who = owner
      ? `Owned by ${teamMode(G) && G.players.some((q) => q.id !== owner.id && allies(G, q, owner)) ? teamColorName(owner.color) : owner.name}`
      : 'For sale';
    this.finding = id;
    hud.board.spot = id;
    hud.board.spotColor = owner ? PLAYER_COLORS[owner.color] : '#ffffff';
    hud.board.focusSquare = id;
    hud.board.overviewHold = true;
    // In the action panel (small screens) the panel shrinks back into the bar, as for View board,
    // its Back bar naming the property.
    if (hud.grown && this.offered) {
      hud.setPeek(true, { title: shortName(G, sq), line: who });
      return;
    }
    if (STILL()) this.layer.hidden = true;
    else
      this.box.animate([HERE, AWAY], { duration: 180, easing: 'ease-in', fill: 'forwards' }).onfinish = (
        e,
      ) => {
        if (this.finding >= 0) this.layer.hidden = true;
        (e.target as Animation).cancel();
      };
    // The note and its Back button need the stand-in bar, even over a pop-up that has none.
    this.syncBar(hud.infoPage);
    this.swapBar(() =>
      this.bar.append(
        h('div', { class: 'ib-note' }, h('b', null, shortName(G, sq)), h('span', null, who)),
        h(
          'button',
          { class: 'btn main ib-back', onclick: () => this.backFromBoard() },
          hud.infoPage === 'props' ? 'Back to properties' : 'Back to info',
        ),
      ),
    );
  }

  /** Back from the board to the pop-up, which pops back in with its page tabs. */
  backFromBoard(quiet = false) {
    if (this.finding < 0) return;
    const hud = this.hud;
    this.finding = -1;
    hud.board.spot = -1;
    hud.board.focusSquare = -1;
    hud.board.overviewHold = false;
    if (quiet) return;
    this.layer.hidden = false;
    if (!STILL()) this.box.animate([AWAY, HERE], { duration: 220, easing: 'ease-out' });
    const page = hud.infoPage ?? 'game';
    if (typeof page === 'number') {
      this.swapBar(() => this.drawBar(hud.G, page));
      this.syncTab(page);
    } else this.syncBar(page);
    this.render();
  }

  /** Change what the stand-in action bar shows, morphing it from its old size to the new one. */
  private swapBar(fill: () => void) {
    const bar = this.bar;
    const from = bar.getBoundingClientRect();
    bar.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    clear(bar);
    fill();
    if (STILL()) return;
    const to = bar.getBoundingClientRect();
    bar.classList.add('morphing');
    bar.animate(
      [
        { width: `${from.width}px`, height: `${from.height}px` },
        { width: `${to.width}px`, height: `${to.height}px` },
      ],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    ).onfinish = () => bar.classList.remove('morphing');
    for (const k of bar.children)
      k.animate([{ opacity: 0, transform: 'translateY(4px)' }, HERE], {
        duration: 200,
        delay: 100,
        easing: 'ease-out',
        fill: 'backwards',
      });
  }

  /** Bumped on each page change, so a change started earlier stands down. */
  private swapToken = 0;
  /** A page change is running (live refreshes wait; the change draws the latest state anyway). */
  private swapping = false;

  /**
   * Draw the current page and the action bar's page tabs (kept up to date as the game goes).
   * `changed`: the player picked another page: the old page's parts pop out (shrinking away),
   * the pop-up morphs to the new page's height, then the new page's parts pop in one by one.
   */
  render(changed = false) {
    const page = this.hud.infoPage;
    const G = this.hud.G;
    if (page == null || !G) return;
    // Another page picked (e.g. a player card) while a property is on the board: back first.
    if (changed && this.finding >= 0) this.backFromBoard();
    if (page !== 'props') this.chosen = -1;
    const old = this.pageEl;
    if (this.finding < 0) {
      this.syncBar(page);
      this.drawBar(G, page);
    }
    if (!this.back.isConnected) this.box.append(this.back);
    const was = this.drawn;
    this.drawn = page;
    if (changed && old && was != null && was !== page && !STILL()) {
      const token = ++this.swapToken;
      this.swapping = true;
      const parts = popParts(old);
      parts.forEach((el, i) =>
        el.animate([HERE, { opacity: 0, transform: 'scale(0.82)' }], {
          duration: 136,
          delay: Math.min(i, 8) * 16,
          easing: 'ease-in',
          fill: 'forwards',
        }),
      );
      setTimeout(
        () => {
          if (token !== this.swapToken || this.hud.infoPage == null) return;
          this.swapping = false;
          const from = this.box.getBoundingClientRect().height;
          const fresh = this.paint(this.hud.infoPage);
          old.replaceWith(fresh);
          // The pop-up morphs to the new page's height (player pages all share one)...
          const to = this.box.getBoundingClientRect().height;
          const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
          if (Math.abs(to - from) > 1)
            this.box.animate([{ height: `${from}px` }, { height: `${to}px` }], {
              duration: 235,
              easing: ease,
            });
          // ...and the new page's parts pop in, one after another.
          fresh.querySelectorAll('.pv-donut').forEach((d) => d.classList.add('drawing'));
          popParts(fresh).forEach((el, i) =>
            el.animate(
              [
                { opacity: 0, transform: 'scale(0.82)' },
                { opacity: 1, transform: 'scale(1.03)', offset: 0.7 },
                HERE,
              ],
              { duration: 253, delay: 144 + Math.min(i, 10) * 27, easing: 'ease-out', fill: 'backwards' },
            ),
          );
        },
        150 + Math.min(parts.length - 1, 8) * 18,
      );
      return;
    }
    if (this.swapping && !changed) return;
    this.swapToken++;
    this.swapping = false;
    // A live refresh (or opening): swap in place and keep the scroll position.
    const scroller = (el: HTMLElement | null) => el?.querySelector<HTMLElement>('.info-scroll, .pv-body');
    const keep = changed || was !== page ? 0 : (scroller(old)?.scrollTop ?? 0);
    const el = this.paint(page);
    if (old) old.replaceWith(el);
    else this.box.append(el);
    const body = scroller(el);
    if (body) body.scrollTop = keep;
  }

  /** Build a page (and set the pop-up's player color and label for it). */
  private paint(page: InfoPage): HTMLElement {
    const G = this.hud.G;
    const p = typeof page === 'number' ? G.players[page] : null;
    this.box.classList.toggle('player', !!p);
    this.box.classList.toggle('stocks', page === 'stocks');
    this.box.classList.toggle('props', page === 'props');
    this.box.style.setProperty('--pc', p ? PLAYER_COLORS[p.color] : 'var(--accent)');
    this.box.setAttribute(
      'aria-label',
      p
        ? `${teamMode(G) ? teamColorName(p.color) : p.name}: info`
        : page === 'stocks'
          ? 'Stock market'
          : page === 'props'
            ? 'Properties'
            : 'Game info',
    );
    const el = h('div', { class: 'info-page' });
    if (p) {
      el.append(playerOverview(G, p, { onFind: (id) => this.showOnBoard(id) }));
    } else if (page === 'props') {
      // The player chips stay pinned at the top; the properties scroll under a soft fade.
      const { owners, list } = propertiesPage(
        G,
        (id) => this.choose(id),
        this.chosen,
        this.pickedOwner,
        (pid) => {
          this.pickedOwner = this.pickedOwner === pid ? -1 : pid;
          this.render();
        },
      );
      el.append(
        h('div', { class: 'modal-head' }, h('h2', null, 'Properties')),
        owners,
        h('div', { class: 'info-scroll info-fade' }, list),
      );
    } else if (page === 'stocks') {
      el.append(
        h('div', { class: 'modal-head' }, h('h2', null, 'Stock market')),
        h(
          'div',
          { class: 'info-scroll' },
          marketView(G, null, undefined, {
            split: true,
            // Online: this device's player; on one device: whoever's turn it is.
            viewer: this.hud.myPid >= 0 ? this.hud.myPid : this.hud.activePid,
          }),
        ),
      );
    } else {
      el.append(
        h('div', { class: 'modal-head' }, h('h2', null, 'Game info')),
        h(
          'div',
          { class: 'info-scroll' },
          gamePage(G, (pid) => this.hud.toggleInfo(pid)),
        ),
      );
    }
    this.pageEl = el;
    return el;
  }

  /** The stand-in action bar on a player's page: a button per player (the tabs only change state). */
  private drawBar(G: GameState, page: InfoPage) {
    if (this.chosenHere(page)) {
      // Already showing this property: leave it (live refreshes would restart its motion).
      if (this.bar.dataset.page === `prop:${this.chosen}` && this.bar.querySelector('.ib-view')) return;
      clear(this.bar);
      return this.drawChosen(G);
    }
    if (this.wide(page) || page === 'props') {
      // The stock market grown, or the properties (any screen): a line about the page, then Close.
      // Already drawn (and still there: closing the pop-up empties the bar but used to leave the
      // page's name, so reopening it showed an empty bar with no way out).
      if (this.bar.dataset.page === page && this.bar.querySelector('.ib-close')) return;
      clear(this.bar);
      this.bar.dataset.page = String(page);
      this.bar.append(
        h(
          'div',
          { class: 'ib-note' },
          h(
            'span',
            { class: 'ib-line' },
            page === 'stocks'
              ? 'Prices and shares in every district.'
              : 'Every property on the board. Tap one to see more about it.',
          ),
        ),
        h('button', { class: 'btn main ib-close', onclick: () => this.hud.toggleInfo(null) }, 'Close'),
      );
      return;
    }
    if (typeof page !== 'number') return;
    if (this.bar.dataset.page) {
      delete this.bar.dataset.page;
      clear(this.bar);
    }
    const tabs = [...this.bar.querySelectorAll<HTMLElement>('.ib-tab')];
    // Teams: a tab per team (its page is known by its teammate with the lowest id).
    const sides = G.players.filter((p) => this.hud.infoKey(p.id) === p.id);
    const pages: InfoPage[] = sides.map((p) => p.id);
    if (tabs.length === pages.length) {
      tabs.forEach((t, i) => {
        t.classList.toggle('on', pages[i] === page);
        t.setAttribute('aria-selected', String(pages[i] === page));
      });
      return;
    }
    const tab = (target: InfoPage, ...label: (Node | string)[]) =>
      h(
        'button',
        {
          class: `ib-tab ${page === target ? 'on' : ''}`,
          role: 'tab',
          'aria-selected': String(page === target),
          onclick: () => this.hud.toggleInfo(target),
        },
        ...label,
      );
    clear(this.bar);
    this.bar.append(
      h(
        'div',
        { class: 'info-tabs', role: 'tablist', 'aria-label': teamMode(G) ? 'Teams' : 'Players' },
        ...sides.map((p) => {
          const members = teamMode(G) ? G.players.filter((q) => allies(G, q, p)) : [p];
          const name = members.length > 1 ? teamColorName(p.color) : p.name;
          const b = tab(
            p.id,
            ...members.map((q) => h('img', { src: portraitURL(q.ch), alt: '' })),
            h('span', { class: 'ib-name' }, name),
          );
          b.classList.add('ib-player');
          if (members.length > 1) b.classList.add('team');
          b.style.setProperty('--pc', PLAYER_COLORS[p.color]);
          b.title = name;
          return b;
        }),
      ),
      // In the grown action bar (small screens) Close sits here with the other controls.
      h('button', { class: 'btn main ib-close', onclick: () => this.hud.toggleInfo(null) }, 'Close'),
    );
    this.fitTabs();
  }
}

/** Opening: the page's parts rise in one after another and the net worth ring draws itself. */
function riseIn(box: HTMLElement, delay: number) {
  box.querySelectorAll('.pv-donut').forEach((d) => d.classList.add('drawing'));
  popParts(box).forEach((el, i) =>
    el.animate(
      [
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' },
      ],
      {
        duration: 260,
        delay: delay + Math.min(i, 10) * 40,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        fill: 'backwards',
      },
    ),
  );
}

/** The parts of a page that pop out and in on a page change (outermost ones only). */
function popParts(page: HTMLElement): HTMLElement[] {
  const all = [
    ...page.querySelectorAll<HTMLElement>(
      '.modal-head, .pv-head, .pv-effects, .pv-nw, .pv-sec, .m-map, .m-shops, .m-grid-wrap, .info-owners',
    ),
  ];
  return all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
}

/**
 * The Game page: the rules in play, the goal and how to win, whose turn it is, and the standings
 * (a row per player; tap one for their page).
 */
function gamePage(G: GameState, openPlayer: (pid: number) => void): HTMLElement {
  const standard = G.rules === 'standard';
  const turn = G.players[G.order[G.turn]];
  const ranked = ranking(G);
  const leader = ranked[0];
  const owned = G.nodes.filter((s) => s.d >= 0 && s.owner >= 0).length;
  const props = G.nodes.filter((s) => s.d >= 0).length;
  const flipped = G.vg.owner.filter((o) => o >= 0).length;
  const fact = (label: string, value: Node | string) =>
    h('div', { class: 'pv-fact' }, h('span', null, label), h('b', null, value));

  const facts = section(
    'This game',
    null,
    h(
      'div',
      { class: 'pv-facts' },
      fact('Board', G.boardName ?? 'Town'),
      fact('Rules', standard ? 'Standard' : 'Easy'),
      standard ? fact('Stocks', G.stocks === 'classic' ? 'Classic' : 'Dynamic') : null,
      fact('Die', G.weightedDie ? 'Weighted' : 'Fair'),
      G.mode === 'teams' ? fact('Team style', G.ownWallets ? 'Partners' : 'United') : null,
      fact('Round', G.roundCap ? `${Math.min(G.round, G.roundCap)} of ${G.roundCap}` : String(G.round)),
      fact('Turn', turn?.name ?? '-'),
      fact('Properties owned', `${owned} of ${props}`),
      fact('Venture panels flipped', `${flipped} of 64`),
    ),
  );
  const goal = section(
    'How to win',
    null,
    h(
      'p',
      { class: 'info-goal' },
      'Reach ',
      h('b', null, fmt(G.target)),
      G.mode === 'teams'
        ? ' net worth as a team (both teammates added up), then either teammate gets back to the bank.'
        : ' net worth, then get back to the bank.',
      G.roundCap ? ` After round ${G.roundCap}, the richest player wins.` : '',
    ),
    ...(leader
      ? [
          h(
            'p',
            { class: 'pv-note' },
            `${leader.name} leads with ${fmt(netWorth(G, leader))} (${Math.round((netWorth(G, leader) / G.target) * 100)}% of the goal).`,
          ),
        ]
      : []),
  );
  const standings = section(
    'Standings',
    'Tap a player for more',
    h(
      'div',
      { class: 'info-standings' },
      ...ranked.map((p, i) => standingCard(G, p, i + 1, () => openPlayer(p.id))),
    ),
  );
  return h(
    'div',
    { class: 'info-game' },
    h('div', { class: 'pv-col info-col info-left' }, goal, facts),
    h('div', { class: 'pv-col info-col info-standings-col' }, standings),
  );
}

/**
 * One player in the standings, built like their player card on the game screen: their sprite,
 * level, name and suits, the bar toward the goal, cash bottom left and place + net worth bottom
 * right. Tap it for their page.
 */
function standingCard(G: GameState, p: Player, place: number, onclick: () => void): HTMLElement {
  const nw = netWorth(G, p);
  // Teams: the bar and "can win" go by the team's net worth.
  const goal = goalWorth(G, p);
  const pct = Math.max(0, Math.min(100, (goal / G.target) * 100));
  const num = (n: number) => Math.round(n).toLocaleString('en-US');
  return h(
    'button',
    {
      class: `pcard info-pcard ${p.bankrupt ? 'bankrupt' : ''} ${goal >= G.target && !p.bankrupt ? 'can-win' : ''}`,
      style: `--pc:${PLAYER_COLORS[p.color]}`,
      onclick,
      title: `${p.name}: open their page`,
    },
    h('div', { class: 'pc-side' }, h('img', { class: 'portrait body', src: bodyURL(p.ch), alt: '' })),
    h(
      'div',
      { class: 'pc-main' },
      h(
        'div',
        { class: 'pc-row pc-top' },
        h('span', { class: 'lvl' }, `Lv ${p.level}`),
        h('span', { class: 'pname' }, p.name),
        h(
          'span',
          { class: `suits ${canPromote(p) && !p.bankrupt ? 'ready' : ''}` },
          p.wild ? h('span', { class: 'wild' }, h('img', { src: wildIconURL(), alt: 'Wild' })) : null,
          ...SUITS.map((_, i) => h('img', { src: suitIconURL(i, p.suits[i]), alt: SUITS[i] })),
        ),
      ),
      h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${pct}%` })),
      h(
        'div',
        { class: 'pc-row money' },
        h(
          'span',
          { class: 'm-cash', title: 'Cash' },
          h('span', { class: 'gc', 'aria-hidden': 'true' }),
          num(p.cash),
        ),
        h(
          'span',
          { class: 'm-nw', title: 'Net worth' },
          p.bankrupt ? null : h('span', { class: `rank r${place}` }, ordinal(place)),
          h('span', { class: 'nw' }, num(nw)),
        ),
      ),
    ),
  );
}

/**
 * The Properties page: every property (owned or not), district by district (rows in Easy rules), each as
 * a card in its owner's color with their portrait, under a chip per player with how many they own
 * and what they are worth. Tap a card to read about it in the action bar (`onFind`).
 */
function propertiesPage(
  G: GameState,
  onFind: (id: number) => void,
  chosen: number,
  picked: number,
  onPick: (pid: number) => void,
): { owners: HTMLElement; list: HTMLElement } {
  const standard = G.rules === 'standard';
  const owned = G.nodes.filter((s) => s.d >= 0 && s.owner >= 0);
  // Every property of each district (owned or not), two districts to a row.
  const groups = new Map<number, Square[]>();
  for (const s of G.nodes.filter((q) => q.d >= 0)) {
    const key = standard ? s.d : s.g;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  const box = h('div', { class: 'pv-props info-props' });
  for (const [key, squares] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    const dist = standard ? G.districts[key] : null;
    const taken = squares.filter((s) => s.owner >= 0).length;
    box.append(
      h(
        'div',
        { class: 'pv-pgroup', style: `--dc:${dist?.color ?? '#8a94a8'}` },
        h(
          'div',
          { class: 'pv-group' },
          h('i', { class: 'pv-dot' }),
          h('span', null, dist?.name ?? 'Row'),
          h('em', null, `${taken} of ${squares.length} owned`),
        ),
        h(
          'div',
          { class: 'pv-cards' },
          ...squares.map((s) => {
            const owner = s.owner >= 0 ? G.players[s.owner] : null;
            // Unowned properties are drawn in grey and dimmed, with no owner badge.
            const color = owner ? PLAYER_COLORS[owner.color] : UNOWNED_ART;
            const card = propertyCard(G, s, color, { onFind });
            card.dataset.id = String(s.id);
            if (s.id === chosen) card.classList.add('chosen');
            if (!owner) {
              card.classList.add('unowned');
              return card;
            }
            card.classList.add('owned-by');
            // A player picked in the chips: their properties glow, everyone else's fade.
            // (Teams: a team is picked, so both teammates' properties glow.)
            if (picked >= 0) card.classList.add(allies(G, owner, picked) ? 'picked' : 'faded');
            card.style.setProperty('--pc', color);
            // The owner's whole sprite sits at the bottom right of the building, a little over it.
            const art = card.firstElementChild;
            if (art) {
              const box = h('span', { class: 'pv-card-art' });
              art.replaceWith(box);
              box.append(art, h('img', { class: 'pv-card-who', src: bodyURL(owner.ch), alt: owner.name }));
            }
            return card;
          }),
        ),
      ),
    );
  }
  // A chip per player (tap to pick out their properties): how many they own and what they are
  // worth. Teams: a chip per team (both teammates' faces, the team's name), as teams own together.
  const teams = teamMode(G);
  const sides = G.players.filter((p) => !teams || !G.players.some((q) => q.id < p.id && allies(G, q, p)));
  const owners = h(
    'div',
    {
      class: 'info-owners',
      role: 'group',
      'aria-label': `Pick a ${teams ? 'team' : 'player'} to highlight their properties`,
    },
    ...sides.map((p) => {
      const mine = owned.filter((s) => allies(G, s.owner, p.id));
      const members = teams ? G.players.filter((q) => allies(G, q, p)) : [p];
      const name = members.length > 1 ? teamColorName(p.color) : p.name;
      const on = picked >= 0 && allies(G, picked, p.id);
      return h(
        'button',
        {
          class: `info-owner ${on ? 'on' : ''} ${members.length > 1 ? 'team' : ''}`,
          style: `--pc:${PLAYER_COLORS[p.color]}`,
          'aria-pressed': String(on),
          title: on ? 'Show everyone again' : `Highlight ${name}'s properties`,
          onclick: () => onPick(p.id),
        },
        h(
          'span',
          { class: 'info-owner-faces' },
          ...members.map((q) => h('img', { src: portraitURL(q.ch), alt: '' })),
        ),
        h(
          'span',
          { class: 'info-owner-text' },
          h('span', { class: 'info-owner-name' }, name),
          h(
            'span',
            { class: 'info-owner-sub' },
            h('b', null, String(mine.length)),
            ` ${mine.length === 1 ? 'property' : 'properties'} · worth `,
            h('b', null, fmt(mine.reduce((sum, s) => sum + s.value, 0))),
          ),
        ),
      );
    }),
  );
  const list = section(
    'Properties',
    `${owned.length} of ${G.nodes.filter((s) => s.d >= 0).length} owned`,
    box,
  );
  return { owners, list };
}
