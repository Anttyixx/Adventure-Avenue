/**
 * The status chip (`.ab-chip`): a round badge in the current player's color with an icon for
 * what is going on. On the status line it sits at the start of the line (over the line's own
 * icon slot); when a question comes it lifts up out of the bar, grows, and becomes the tab on the
 * bar's top-left corner holding the question; when the question is answered it drops back down
 * into the status line. It is one element the whole time and only moves.
 *
 * It lives beside the action bar, not inside it, so the bar can clip its content while it
 * resizes without cutting off the tab above it. It follows the bar frame by frame while
 * anything moves (the bar's resize, the slide in and out, its own move) and rests otherwise.
 */
import { h } from './dom';
import { kindIcon, type IconKind } from './log';

type Rect = { l: number; t: number; w: number; h: number };

/** How long the chip takes to lift up into the tab, and to drop back into the status line. */
const UP_MS = 560;
const DOWN_MS = 520;
/** How far the chip rises past the tab's spot on its way up, before settling. */
const LIFT = 8;
/** The tab's height (one line; a long question wraps onto two), and how much of it the bar's top
 * edge overlaps. */
const TAB_H = 34;
const TAB_OVERLAP = 6;
/** How long the tab follows the growing frame frame by frame. */
const GROW_FOLLOW_MS = 700;

export class StatusChip {
  el = h('div', { class: 'ab-chip', 'aria-hidden': 'true' });
  private mode: 'status' | 'ask' = 'status';
  private kind: IconKind = 'wait';
  /** The tab's size for the current question (measured once per question). */
  private tabW = 0;
  private tabH = TAB_H;
  /** Where the chip is drawn now, relative to the HUD. */
  private at: Rect | null = null;
  private anim: { from: Rect; t0: number; up: boolean } | null = null;
  private until = 0;
  private frame = 0;
  private watch: MutationObserver;
  /**
   * A pop-up's own action bar standing in for the real one (`cover`): the chip is that bar's tab
   * until it closes. `real` keeps what the game's bar wants meanwhile, to go back to.
   */
  private coverBar: HTMLElement | null = null;
  private real: { mode: 'status' | 'ask'; kind?: IconKind; title: string | null; color: string | null } = {
    mode: 'status',
    title: null,
    color: null,
  };

  constructor(
    private bar: HTMLElement,
    private root: HTMLElement,
  ) {
    // The bar shows, hides and changes layout through its classes: follow it whenever they change.
    this.watch = new MutationObserver(() => this.kick());
    this.watch.observe(bar, { attributes: true, attributeFilter: ['class'] });
  }

  destroy() {
    this.watch.disconnect();
    cancelAnimationFrame(this.frame);
  }

  /** True while the chip is the tab above the bar (pop-ups then leave room for it too). */
  get raised() {
    return this.mode === 'ask' && this.bar.classList.contains('show');
  }

  /** How far the tab reaches above the bar while it is up (0 otherwise, and while grown). */
  get headroom() {
    return this.raised && !this.frameEl ? this.tabH - TAB_OVERLAP : 0;
  }

  /** How far the tab will reach above the bar once the panel has shrunk back into it. */
  get restHeadroom() {
    return this.raised ? this.tabH - TAB_OVERLAP : 0;
  }

  /**
   * The action panel (`Hud.updateGrow`): while `frame` (the grown bar) is set, the tab sits on its
   * top edge and `side` (View board) rides on the tab's end, which widens to hold it. The tab
   * tracks the panel's edge exactly as the bar resizes (only its width eases), so it never lags.
   */
  private frameEl: HTMLElement | null = null;
  private side: HTMLElement | null = null;
  private sideW = 0;
  grow(frame: HTMLElement | null, side: HTMLElement | null) {
    const left = this.frameEl && !frame;
    this.frameEl = frame;
    if (this.side && this.side !== side) this.side.classList.remove('show');
    this.side = side;
    this.sideW = side ? side.offsetWidth || 104 : 0;
    // Off the panel: the tab shows what the bar now holds (unless it is still held), as the
    // status line it kept back while on the panel (`status`).
    if (left && !this.held && !this.coverBar) this.restore();
    else if (this.mode === 'ask' || this.over || this.coverBar) this.measure();
    this.move(false);
    this.kick(GROW_FOLLOW_MS);
  }

  /**
   * Another bar the tab sits on for a while, keeping its heading (the bar with Back while looking
   * at the board from a grown pop-up, `Hud.syncPeekBar`). `null` goes back to the usual bar.
   */
  private over: HTMLElement | null = null;
  overBar(bar: HTMLElement | null) {
    if (bar === this.over) return;
    this.over = bar;
    this.move(false);
    this.kick();
  }

  /** The bar's size at the end of its current resize (set by `Hud.morphAsk`). */
  private end: { w: number; h: number } | null = null;

  /** The bar is resizing to this size: the tab aims for where the bar ends up. */
  resizing(w: number, h: number) {
    this.end = { w, h };
    this.kick();
  }

  /** The tab's width for the current question (the bar is never narrower). */
  get tabWidth() {
    return this.tabW;
  }

  /** The status line: the chip shows `kind`'s icon in the player's color at the line's start. */
  status(kind: IconKind | undefined, color: string | null) {
    this.real = {
      mode: 'status',
      kind: kind ?? this.real.kind,
      title: null,
      color: color ?? this.real.color,
    };
    // On the action panel the tab keeps its heading: the status line shows once it is the bar.
    if (this.coverBar || this.held || this.frameEl) return;
    const down = this.mode === 'ask';
    this.mode = 'status';
    this.el.classList.remove('ask', 'wrap');
    this.paint(kind ?? this.kind, null, color);
    if (down) this.move(false);
    this.kick();
  }

  /**
   * A question: the chip becomes the tab, with the icon and `title` (the question's heading; a
   * long one wraps onto a second line). From the status line it lifts up; from another question
   * it glides to its new size.
   */
  ask(kind: IconKind | undefined, title: string | null, color: string | null) {
    this.real = { mode: 'ask', kind: kind ?? this.real.kind, title, color: color ?? this.real.color };
    if (this.coverBar || this.held) return;
    this.heading = { kind: kind ?? this.kind, title, color };
    const up = this.mode === 'status';
    const before = `${this.kind}|${this.el.querySelector('.abc-text')?.textContent ?? ''}`;
    this.mode = 'ask';
    this.el.classList.add('ask');
    this.paint(kind ?? this.kind, title, color);
    this.measure();
    if (up) this.move(true);
    else if (before !== `${this.kind}|${title ?? ''}`) this.move(false);
    this.kick();
  }

  /**
   * A pop-up shows its own action bar (`bar`) over the game's: the chip glides up to be that bar's
   * tab, holding the pop-up's heading, and stops showing what the game is doing. `null` gives the
   * chip back to the game's bar, as it now is.
   */
  cover(bar: HTMLElement | null, title?: string, kind?: IconKind, color?: string | null) {
    if (!bar) {
      if (!this.coverBar) return;
      this.coverBar = null;
      if (!this.held) this.restore();
      return;
    }
    const same = this.coverBar === bar && this.el.querySelector('.abc-text')?.textContent === title;
    this.coverBar = bar;
    // Same heading (another player's page): only the color changes.
    if (same) {
      if (color) this.el.style.setProperty('--pc', color);
      return this.kick();
    }
    const up = this.mode === 'status';
    this.mode = 'ask';
    this.el.classList.add('ask');
    this.paint(kind ?? this.kind, title ?? null, color ?? null);
    this.heading = { kind: kind ?? this.kind, title: title ?? null, color: color ?? null };
    this.measure();
    this.move(up);
    this.kick();
  }

  /** Show what the game's bar now holds (its question, or the status line). */
  private restore() {
    const r = this.real;
    if (r.mode === 'ask') {
      this.mode = 'ask';
      this.el.classList.add('ask');
      this.paint(r.kind ?? this.kind, r.title, r.color);
      this.measure();
    } else {
      this.mode = 'status';
      this.el.classList.remove('ask', 'wrap');
      this.paint(r.kind ?? this.kind, null, r.color);
    }
    this.move(false);
    this.kick();
  }

  /** The last heading the tab showed (a question's or a pop-up's). */
  private heading: { kind: IconKind; title: string | null; color: string | null } | null = null;
  private held = false;
  /**
   * The action panel is closing (`Hud.updateGrow`): the tab keeps the heading it had (shown
   * again if the question has just ended) and ignores the game until `hold(false)`, when it takes
   * the game's current one as the bar's content waves in.
   */
  hold(on: boolean) {
    if (on === this.held) return;
    this.held = on;
    if (!on) {
      if (!this.coverBar) this.restore();
      return;
    }
    const k = this.heading;
    if (this.mode === 'ask' || this.coverBar || !k) return;
    this.mode = 'ask';
    this.el.classList.add('ask');
    this.paint(k.kind, k.title, k.color);
    this.measure();
    this.move(false);
    this.kick();
  }

  /** Follow the bar for a while (it is resizing, sliding or changing layout). */
  kick(ms = 900) {
    this.until = Math.max(this.until, performance.now() + ms);
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  /** Fill the chip: the icon, and the question beside it when there is one. */
  private paint(kind: IconKind, title: string | null, color: string | null) {
    let icon = this.el.querySelector<HTMLElement>(':scope > .abc-ico');
    const changed = kind !== this.kind || !icon;
    this.kind = kind;
    if (color) this.el.style.setProperty('--pc', color);
    // The same kind keeps its icon element, so its looping animation carries on smoothly instead
    // of restarting with every new status message.
    if (changed || !icon) {
      icon = kindIcon(kind);
      icon.removeAttribute('style');
      icon.removeAttribute('title');
      icon.className = `abc-ico k-${kind}`;
      // The painted three dots are cut into one slice per dot, so each can bounce in turn like
      // the dots at the end of the status text.
      const art = kind === 'wait' ? icon.querySelector('img') : null;
      if (art)
        icon.replaceChildren(
          ...[0, 1, 2].map((i) =>
            h('span', { class: 'abc-dot' }, h('img', { src: art.src, alt: '', style: `left:${-100 * i}%` })),
          ),
        );
      this.el.querySelector(':scope > .abc-ico')?.remove();
      this.el.prepend(icon);
    }
    const oldText = this.el.querySelector(':scope > .abc-text');
    const old = oldText?.textContent ?? null;
    const text = title && title !== old ? h('span', { class: 'abc-text' }, title) : null;
    if (title !== old) {
      oldText?.remove();
      if (text) this.el.append(text);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pop = [
      { transform: 'scale(.4)', opacity: 0 },
      { transform: 'scale(1.08)', opacity: 1, offset: 0.65 },
      { transform: 'none', opacity: 1 },
    ];
    if (changed) icon.animate(pop, { duration: 340, easing: 'ease-out' });
    if (text && title !== old)
      text.animate(
        [
          { transform: 'translateY(6px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 280, delay: 140, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' },
      );
  }

  /**
   * The tab's size with its current content: one line when it fits (at most min(460px, 60% of
   * the window) wide), otherwise that width with the question wrapped.
   */
  private measure() {
    const s = this.el.style;
    const keep = { width: s.width, height: s.height };
    const max = Math.min(460, (document.documentElement.clientWidth || window.innerWidth) * 0.6);
    this.el.classList.remove('wrap');
    s.height = 'auto';
    s.width = 'max-content';
    let w = this.el.offsetWidth;
    if (w > max) {
      this.el.classList.add('wrap');
      s.width = `${max}px`;
      w = max;
    }
    // Grown: room on the tab's end for View board.
    if (this.side) w += this.sideW + 10;
    this.tabW = Math.ceil(w);
    this.tabH = Math.max(TAB_H, Math.ceil(this.el.offsetHeight));
    Object.assign(s, keep);
  }

  /** Start a move from wherever the chip is drawn now. */
  private move(up: boolean) {
    if (!this.at || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.anim = null;
      return;
    }
    this.anim = { from: { ...this.at }, t0: performance.now(), up };
  }

  /** Where the chip belongs now, relative to the HUD, or null when the bar is hidden. */
  private target(): Rect | null {
    const bar = this.over ?? this.coverBar ?? this.bar;
    // On the action panel the tab goes with the panel (a closed pop-up's bar may be hidden while
    // the panel shrinks, with the tab still holding its heading).
    const framed = this.frameEl && (this.mode === 'ask' || this.coverBar || this.over) ? this.frameEl : null;
    const shown = framed ?? bar;
    if (!shown.classList.contains('show') || shown.hidden) return null;
    const base = this.root.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    // Grown: the tab straddles the frame's top edge, at its left.
    if (framed) {
      const f = framed.getBoundingClientRect();
      return {
        l: f.left - base.left + 14,
        t: f.top - base.top - this.tabH / 2,
        w: this.tabW,
        h: this.tabH,
      };
    }
    if (this.mode === 'ask' || this.over) {
      // Head for where the bar will be once it finishes resizing, not where it is this frame, so
      // the tab flies straight to its corner instead of landing short and sliding along. The bar
      // grows from its bottom middle (bottom left when it sits bottom left).
      let { left, top, width } = b;
      if (this.end && bar === this.bar && bar.classList.contains('morphing')) {
        if (!bar.closest('.ab-left')) left = b.left + b.width / 2 - this.end.w / 2;
        top = b.bottom - this.end.h;
        width = this.end.w;
      }
      const phone = width < 560;
      return {
        l: left - base.left + (phone ? 16 : 22),
        t: top - base.top - (this.tabH - TAB_OVERLAP),
        w: this.tabW,
        h: this.tabH,
      };
    }
    // The status line keeps an empty slot where its icon goes: sit on it (it is laid out at its
    // final place while the bar resizes, so the chip goes straight there).
    const slot = [...bar.querySelectorAll<HTMLElement>('.ab-slot')].find(
      (s) => !s.closest('.ask-leaving') && s.offsetWidth,
    );
    if (slot) {
      // While the bar resizes, its content (the slot too) is pinned where it will sit once the
      // resize is done. The chip instead keeps the slot's place from the bar's start edge on the
      // bar as it is this frame, so it rides along with the edge as the bar grows or shrinks (a
      // centered bar grows from its middle, so its start edge moves) instead of jumping to the end.
      const r = slot.getBoundingClientRect();
      let { left: x, top: y } = r;
      if (this.end && bar.classList.contains('morphing')) {
        const endLeft = bar.closest('.ab-left') ? b.left : b.left + b.width / 2 - this.end.w / 2;
        x = b.left + (r.left - endLeft);
        y = b.top + (r.top - (b.bottom - this.end.h));
      }
      // And never outside the bar.
      const inset = 8;
      const l = Math.min(Math.max(x, b.left + inset), b.right - inset - r.width);
      const t = Math.min(Math.max(y, b.top + inset / 2), b.bottom - inset / 2 - r.height);
      return { l: l - base.left, t: t - base.top, w: r.width, h: r.height };
    }
    // Resizing into or out of the action panel with no line yet: no icon until there is one.
    if (bar.classList.contains('panel-morph')) return null;
    // No line yet (the bar is waiting for its next message): the start of the bar.
    return { l: b.left - base.left + 12, t: b.top - base.top + (b.height - 28) / 2, w: 28, h: 28 };
  }

  /** Put View board on the end of the tab (or on the frame's top edge when there is no tab). */
  private placeSide(r: Rect) {
    const s = this.side;
    if (!s) return;
    const sh = s.offsetHeight || 26;
    let l: number;
    let t: number;
    if (this.mode === 'ask' || this.coverBar || this.over) {
      l = r.l + r.w - this.sideW - 5;
      t = r.t + (r.h - sh) / 2;
    } else {
      // No tab: on the frame's top edge at its left (or the bar's).
      const base = this.root.getBoundingClientRect();
      const f = (this.frameEl ?? this.over ?? this.coverBar ?? this.bar).getBoundingClientRect();
      l = f.left - base.left + 14;
      t = f.top - base.top - sh / 2;
    }
    s.style.left = `${l}px`;
    s.style.top = `${t}px`;
    s.classList.add('show');
  }

  private tick = (now: number) => {
    this.frame = 0;
    const goal = this.target();
    const el = this.el;
    el.classList.toggle('show', !!goal);
    if (goal) {
      let r = goal;
      // The line's slot jumped (new words, a new layout) while nothing was resizing: glide there
      // instead of snapping.
      const at = this.at;
      if (
        !this.anim &&
        at &&
        this.mode === 'status' &&
        !this.bar.classList.contains('morphing') &&
        Math.hypot(goal.l - at.l, goal.t - at.t) > 6 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        this.anim = { from: { ...at }, t0: now, up: false };
      const a = this.anim;
      // On a growing or shrinking frame: stay on its edge, only the width eases.
      if (a && this.frameEl) a.from = { ...a.from, l: goal.l, t: goal.t };
      if (a) {
        const k = Math.min(1, (now - a.t0) / (a.up ? UP_MS : DOWN_MS));
        // Up: eases out and rises a little past the tab before settling. Down: the same easing
        // as the bar's resize, so the chip moves with the bar in one smooth line.
        const e = a.up ? 1 - Math.pow(1 - k, 3) : 1 - Math.pow(1 - k, 4);
        const lift = a.up ? -LIFT * Math.sin(Math.PI * Math.min(1, k * 1.15)) : 0;
        r = {
          l: a.from.l + (goal.l - a.from.l) * e,
          t: a.from.t + (goal.t - a.from.t) * e + lift,
          w: a.from.w + (goal.w - a.from.w) * e,
          h: a.from.h + (goal.h - a.from.h) * e,
        };
        if (k >= 1) this.anim = null;
      }
      this.at = r;
      Object.assign(el.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.w}px`, height: `${r.h}px` });
      this.placeSide(r);
    } else {
      this.side?.classList.remove('show');
      this.at = null;
      this.anim = null;
    }
    // A pop-up's bar resizes and slides on its own: follow it the whole time it is up.
    if (this.anim || now < this.until || this.coverBar || this.over)
      this.frame = requestAnimationFrame(this.tick);
  };
}
