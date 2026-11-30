/**
 * Game setup's edit pop-up, opened by tapping a player's name plate in the seat bar: their name
 * (players) or difficulty (bots), their color (normal games; in teams games the team sets it)
 * and their character, all changed on the spot, plus actions such as Remove and Change team.
 */
import { CPU_LEVELS, PLAYER_COLORS, cpuLevelName, type CharId, type CpuLevel } from '@aa/engine';
import { CHARACTERS, characterURL } from '../sprites';
import { NAME_MAX, cleanName } from '../profile';
import { h } from './dom';

export interface SeatEditOptions {
  title: string;
  /** The character now, and characters other players have (with their names). */
  look: CharId;
  taken: Map<CharId, string>;
  onLook(look: CharId): void;
  /** The player's color (index into PLAYER_COLORS). */
  color: number;
  /** Colors other players have (with their names), and picking one; none in teams games. */
  colors?: { taken: Map<number, string>; pick(color: number): void };
  /** Players: their name, saved when changed (cleaned; an empty name keeps the old one). */
  name?: { value: string; set(name: string): void };
  /** Bots: their difficulty. */
  level?: { value: CpuLevel; set(level: CpuLevel): void };
  /** Buttons along the bottom (e.g. Change team, Remove); each closes the pop-up first. */
  actions?: { label: string; danger?: boolean; act(): void }[];
  /** Called once the pop-up has closed (Done, Escape, a tap outside, or an action). */
  onClose?(): void;
}

/** Open the edit pop-up. */
export function editSeat(opts: SeatEditOptions) {
  let look = opts.look;
  let color = opts.color;
  const close = () => {
    document.removeEventListener('keydown', onKey);
    if (nameIn) opts.name?.set(cleanName(nameIn.value));
    layer.remove();
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  const paint = () => modal.style.setProperty('--pc', PLAYER_COLORS[color]);

  const nameIn = opts.name
    ? (h('input', {
        class: 'se-name',
        value: opts.name.value,
        maxlength: String(NAME_MAX),
        'aria-label': 'Name',
        onkeydown: (e: KeyboardEvent) => e.key === 'Enter' && nameIn!.blur(),
        onblur: () => {
          opts.name!.set(cleanName(nameIn!.value));
          settleViewport();
        },
      }) as HTMLInputElement)
    : null;

  const levels = opts.level
    ? h(
        'div',
        { class: 'seg', role: 'radiogroup', 'aria-label': 'Difficulty' },
        ...CPU_LEVELS.map((lv) => {
          const b = h(
            'button',
            {
              class: `seg-btn ${lv === opts.level!.value ? 'on' : ''}`,
              role: 'radio',
              'aria-checked': String(lv === opts.level!.value),
              onclick: () => {
                opts.level!.set(lv);
                for (const x of levels!.querySelectorAll('.seg-btn')) {
                  x.classList.toggle('on', x === b);
                  x.setAttribute('aria-checked', String(x === b));
                }
              },
            },
            cpuLevelName(lv),
          );
          return b;
        }),
      )
    : null;

  const colorRow = opts.colors
    ? h(
        'div',
        { class: 'char-colors' },
        h('span', { class: 'char-colors-label' }, 'Color'),
        ...PLAYER_COLORS.map((hex, i) => {
          const who = opts.colors!.taken.get(i);
          return h('button', {
            class: `color-swatch ${i === color ? 'on' : ''}`,
            style: `--sw:${hex}`,
            disabled: !!who,
            title: who ? `Taken by ${who}` : 'Use this color',
            'aria-label': who ? `Color ${i + 1}, taken by ${who}` : `Color ${i + 1}`,
            'aria-pressed': String(i === color),
            onclick: (e: Event) => {
              if (who || i === color) return;
              color = i;
              for (const x of colorRow!.querySelectorAll('.color-swatch'))
                x.classList.toggle('on', x === e.currentTarget);
              paint();
              opts.colors!.pick(i);
            },
          });
        }),
      )
    : null;

  const grid = h(
    'div',
    { class: 'char-grid' },
    ...CHARACTERS.map((c) => {
      const who = opts.taken.get(c.id);
      return h(
        'button',
        {
          class: `char-card ${c.id === look ? 'on' : ''} ${who ? 'taken' : ''}`,
          disabled: !!who,
          title: who ? `${c.name} (taken by ${who})` : c.name,
          onclick: (e: Event) => {
            look = c.id;
            for (const x of grid.querySelectorAll('.char-card'))
              x.classList.toggle('on', x === e.currentTarget);
            opts.onLook(c.id);
          },
        },
        h('img', { src: characterURL(c.id, 3), alt: '' }),
        h('b', null, c.name),
        who ? h('small', null, who) : null,
      );
    }),
  );

  const modal = h(
    'div',
    { class: 'modal glass char-pick seat-edit', role: 'dialog', 'aria-label': opts.title },
    h(
      'div',
      { class: 'modal-head' },
      h('h2', null, opts.title),
      h('button', { class: 'btn small ghost', onclick: close }, 'Done'),
    ),
    nameIn
      ? h('label', { class: 'se-row' }, h('span', { class: 'char-colors-label' }, 'Name'), nameIn)
      : null,
    levels
      ? h('div', { class: 'se-row' }, h('span', { class: 'char-colors-label' }, 'Difficulty'), levels)
      : null,
    colorRow,
    grid,
    opts.actions?.length
      ? h(
          'div',
          { class: 'se-actions' },
          ...opts.actions.map((a) =>
            h(
              'button',
              {
                class: `btn small ${a.danger ? 'no' : 'ghost'}`,
                onclick: () => {
                  close();
                  a.act();
                },
              },
              a.label,
            ),
          ),
        )
      : null,
  );
  paint();
  const wrap = h(
    'div',
    {
      class: 'modal-wrap',
      onclick: (e: Event) => {
        if (e.target === wrap) close();
      },
    },
    modal,
  );
  const layer = h('div', { class: 'char-pick-layer' }, wrap);
  document.addEventListener('keydown', onKey);
  document.body.append(layer);
  // Not the name box: on phones and tablets that would pop the keyboard up straight away. The
  // name is changed by tapping it.
  (grid.querySelector('.char-card.on') as HTMLElement | null)?.focus({ preventScroll: true });
}

/**
 * After the on-screen keyboard closes, iPhones and iPads can leave the page scrolled or the
 * screen's height short (a big empty band under the game). Scrolling back to the top makes them
 * settle the screen's size again.
 */
function settleViewport() {
  setTimeout(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = document.body.scrollTop = 0;
  }, 60);
}
