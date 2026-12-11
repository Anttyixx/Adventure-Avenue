/**
 * UI Lab: a sandbox page (#ui-lab) for viewing and testing UI elements without playing a game.
 * It builds a sample match (a few rounds played by CPUs), shows the real board and HUD, and a
 * control panel that triggers each element: player card states, prompts, banners, board
 * effects, dialogs, the venture grid, arcade minigames, the log, the market and the results.
 */
import {
  netWorth,
  squareFee,
  BUILDABLE,
  CPU_LEVELS,
  BUILT_IN_BOARDS,
  CARD_LIST,
  Game,
  K,
  SUITS,
  PLAYER_COLORS,
  cloneState,
  cpuIO,
  randInt,
  isShopLike,
  lineBonus,
  linesThrough,
  newGame,
  maxSeats,
  teamColors,
  ownedShops,
  ranking,
  investRoom,
  market,
  neighborCells,
  canTradeWith,
  type BoardDef,
  type BuildingKey,
  type GameState,
  type Player,
  type TradeOffer,
} from '@aa/engine';
import { SHOP_TIERS, SHOP_TIER_NAMES, STAR3_TIERS, STAR3_TIER_NAMES, propertyIconURL } from '../art';
import { propIconURL, drawProp, loadAllProps, ART_SOURCES, type PropKey } from '../props';

/** The grey unowned property art is drawn in (as on the board). */
const UNOWNED_ART = '#8a94a8';
import { BoardView, ZOOM_STEP, portalGates, drawPortalRing } from '../board';
import { ZOOM_MAX_OUT } from '../zoom';
import { CHARACTERS, shuffledCharacters } from '../sprites';
import { clear, fmt, h } from './dom';
import { shortName } from '../names';
import { VentureView } from './games';
import { irisToGame } from '../game-opening';
import { HotSeat } from '../host';
import { luckyReels, memoryBlocks, coinDerby, luckyWheel, treasureSplit } from '@aa/engine';
import { Hud, LOG_STYLE_KEY, growTest, logStyle } from './hud';
import { paymentActivity, paymentLogMatches, preRollPrompt } from './activity';
import { clearGuest, loadGuest, saveGuest } from '../save';
import { mainMenu, openPlayerCard, pickMode } from './menu';
import { openEditor } from './editor';
import { openCollection } from './collection';
import { openWhatsNew } from './whatsnew';
import { openCredits } from './credits';
import { pickCharacter } from './charpick';
import { resumeLobby } from './online';
import { soundControls } from './soundpanel';
import { moneySfx, SFX_NAMES, TRACK_NAMES, sound, type Sfx, type Track } from '../audio';
import { guestSetup, setupScreen, type SetupRoom } from './start';
import type { LobbyInfo, LobbySeat } from '../net/protocol';
import type { LocalSeat } from '../net/hostroom';
import { buildPrompt, districtStockModal, stockModal } from './modals';
import { guideModal } from './guide';
import { showResults } from './results';
import type { IconKind } from './log';
import { investOnBoard } from './invest';
import { chooseTeamDie, watchTeamDice } from './teamdice';
import { editSeat } from './seatedit';
import { AuctionView, LiveAuction } from './auction';
import { confettiRain } from './confetti';
import { TIMING as T } from '../timing';
import { BUILD, IS_DEV_BUILD, VERSION_LABEL } from '../build';
import { inviteURL } from '../net/protocol';
import {
  answerTradeOnBoard,
  auctionOnBoard,
  buyoutPrompt,
  buyOnBoard,
  feeIfOwned,
  question,
  ask,
  askFacts,
  keepRow,
  bold,
  cannonOnBoard,
  debtOnBoard,
  motelPrompt,
  renovateOnBoard,
  tradeOnBoard,
} from './pick';

export { LAB_SECTIONS } from './lab-sections';
import { LAB_NEW_PUSHES, LAB_RECENT, LAB_RECENT_WINDOW } from './lab-recent';

/**
 * The control panel's tabs, each holding some sections. "New" shows only the new controls
 * (`lab-recent.ts`), wherever they are.
 */
const LAB_TABS: { id: string; title: string; sections: string[] }[] = [
  { id: 'new', title: 'New', sections: [] },
  { id: 'players', title: 'Players', sections: ['cards'] },
  { id: 'bar', title: 'Action bar', sections: ['prompts', 'banners'] },
  { id: 'allbar', title: 'Every bar use', sections: ['allbar'] },
  { id: 'board', title: 'Board', sections: ['board'] },
  { id: 'turns', title: 'Turn moments', sections: ['turns'] },
  { id: 'dialogs', title: 'Dialogs', sections: ['dialogs'] },
  { id: 'venture', title: 'Venture', sections: ['games'] },
  { id: 'arcade', title: 'Arcade', sections: ['arcade'] },
  { id: 'panels', title: 'Log & info', sections: ['panels'] },
  { id: 'builder', title: 'Board builder', sections: ['builder'] },
  { id: 'art', title: 'Artwork', sections: ['art'] },
  { id: 'sound', title: 'Sound', sections: ['sound'] },
  { id: 'screens', title: 'Menus', sections: ['screens'] },
];
const LAB_TAB_KEY = 'aa-lab-tab';
const STILL = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Whether the controls pop-up was open (opened and closed with the version chip). */
const LAB_OPEN_KEY = 'aa-lab-open';

const rnd = (n: number) => Math.floor(Math.random() * n);

/** What this device remembers about new controls: the ones tapped, and when each was first seen. */
const LAB_NEW_KEY = 'aa-lab-new';
type NewMemory = { used: string[]; seen: Record<string, number> };

/**
 * The controls that count as new on this device (`lab-recent.ts`): listed in a recent push, not
 * tapped yet, and seen in the Lab no more than `LAB_NEW_PUSHES` pushes ago. Each is keyed by its
 * push and label, so a control changed again later is new again. `markUsed` forgets one.
 */
function newControls() {
  const now = BUILD.n ?? 0;
  let mem: NewMemory = { used: [], seen: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(LAB_NEW_KEY) ?? 'null') as NewMemory | null;
    if (saved && Array.isArray(saved.used) && saved.seen) mem = saved;
  } catch {
    /* nothing remembered: everything recent is new */
  }
  const used = new Set(mem.used);
  // Newest entry first: a label listed by several pushes takes the newest one.
  const keyOf = new Map<string, string>();
  for (const e of LAB_RECENT) {
    // Without a commit count (a local copy without git history) only the newest entry counts.
    if (now ? e.at > now || now - e.at > LAB_RECENT_WINDOW : e !== LAB_RECENT[0]) continue;
    for (const label of e.labels) if (!keyOf.has(label)) keyOf.set(label, `${e.at}|${label}`);
  }
  const seen: Record<string, number> = {};
  const labels = new Set<string>();
  for (const [label, key] of keyOf) {
    if (used.has(key)) continue;
    seen[key] = mem.seen[key] ?? now;
    if (now - seen[key] <= LAB_NEW_PUSHES) labels.add(label);
  }
  // Keep only what still matters, so the memory never grows.
  const keys = new Set(keyOf.values());
  const save = () => {
    try {
      localStorage.setItem(LAB_NEW_KEY, JSON.stringify({ used: [...used].filter((k) => keys.has(k)), seen }));
    } catch {
      /* not remembered */
    }
  };
  save();
  return {
    labels,
    /** The owner tapped this control: it stops glowing (and leaves New the next time the Lab opens). */
    markUsed(label: string) {
      const key = keyOf.get(label);
      if (!key || used.has(key)) return;
      used.add(key);
      save();
    },
  };
}

/**
 * Which board the lab plays on: Town with portal links (square, the default) or Twin Lakes (hex),
 * remembered per browser.
 */
const LAB_BOARD_KEY = 'aa-lab-board';
function labBoard(): 'twin-lakes' | 'portals' {
  try {
    return localStorage.getItem(LAB_BOARD_KEY) === 'hex' ? 'twin-lakes' : 'portals';
  } catch {
    return 'portals';
  }
}

/**
 * Town with every kind of portal link across its park: a two-way pair, and two entrances on the
 * top road leading to one exit on the bottom road.
 */
function portalTown(): BoardDef {
  const b = structuredClone(BUILT_IN_BOARDS.find((x) => x.id === 'town') ?? BUILT_IN_BOARDS[0]);
  const at = (x: number, y: number) => b.squares.findIndex((s) => s.x === x && s.y === y);
  // Tiles on the top and bottom roads whose park side (down, side 2; up, side 3) is empty.
  const open = (y: number, side: number) =>
    b.squares.flatMap((s, i) => {
      const [nx, ny] = neighborCells(b.layout, s.x, s.y)[side];
      return s.y === y && at(nx, ny) < 0 ? [i] : [];
    });
  const ys = b.squares.map((s) => s.y);
  const top = open(Math.min(...ys), 2);
  const bottom = open(Math.max(...ys), 3);
  b.id = 'lab-portals';
  b.name = 'Town with portals';
  b.portalLinks = [
    { a: top[1], sa: 2, b: bottom[1], sb: 3 },
    { a: top[4], sa: 2, b: bottom[5], sb: 3, oneWay: true },
    { a: top[6], sa: 2, b: bottom[5], sb: 3, oneWay: true },
  ];
  return b;
}

/**
 * The board builder opened over the Lab on `start`, with the control `press` (a CSS selector)
 * pressed once it's open, and a Back to UI Lab button.
 */
function openLabBuilder(root: HTMLElement, start: BoardDef | null, press: string | null, onPlay: () => void) {
  const holder = h('div', { class: 'lab-screen' });
  root.append(holder);
  const close = openEditor(holder, start, {
    onExit: () => holder.remove(),
    onPlay: () => {
      holder.remove();
      onPlay();
    },
  });
  if (press) holder.querySelector<HTMLButtonElement>(press)?.click();
  holder.append(
    h(
      'button',
      {
        class: 'btn small lab-back',
        onclick: () => {
          close();
          holder.remove();
        },
      },
      'Back to UI Lab',
    ),
  );
}

/** A sample match; `playSample` then plays a few rounds so cards, the board and the log have content. */
function sampleState(): GameState {
  const names = ['Rosa', 'Milo', 'Juno', 'Kai'];
  const chars = shuffledCharacters(names.length);
  return newGame({
    rules: 'standard',
    target: 5000,
    roundCap: 0,
    ...(labBoard() === 'portals' ? { board: portalTown() } : { boardId: labBoard() }),
    // One bot of each level, so the player pages show them all.
    seats: names.map((name, i) => ({
      name,
      cpu: true,
      ch: chars[i],
      level: CPU_LEVELS[i % CPU_LEVELS.length],
    })),
  });
}

/**
 * Put one of every building on the board (spread out, owners taking turns) so their art can be
 * seen in place. Uses shops nobody owns where it can.
 */
function showcaseBuildings(G: GameState) {
  const missing = BUILDABLE.filter((b) => !G.nodes.some((s) => s.b === b.b));
  const shops = G.nodes.filter((s) => s.t === 'shop');
  const free = shops.filter((s) => s.owner < 0);
  const pool = free.length >= missing.length ? free : shops;
  missing.forEach((b, i) => {
    const sq = pool[Math.floor(((i + 0.5) * pool.length) / missing.length)];
    sq.t = 'plot';
    sq.b = b.b;
    sq.value = b.cost;
    sq.lv = b.b === 'circus' ? 1 : 0;
    sq.toll = K.toll0;
    sq.owner = G.players[i % G.players.length].id;
  });
}

async function playSample(G: GameState, turns: number) {
  const game = new Game(
    G,
    cpuIO(() => G),
  );
  for (let i = 0; i < turns && !G.over; i++) await game.playTurn();
  // Show the first two seats as humans so the P1/P2 tags appear.
  G.players[0].cpu = false;
  G.players[1].cpu = false;
}

/**
 * Give every player some shares in a few districts (CPU sample games rarely buy any), so the
 * stock tables, net worth breakdowns and player pages show stock.
 */
function sampleStocks(G: GameState) {
  G.players.forEach((p, i) => {
    p.shares = G.districts.map(() => 0);
    for (let k = 0; k < 3; k++) {
      const d = (i * 2 + k * 3) % G.districts.length;
      p.shares[d] += 10 + ((i * 7 + k * 13) % 5) * 10;
    }
  });
}

/** Bonus lines and payout for a venture panel, as the engine would compute them. */
function labLines(owner: number[], panel: number, pid: number): [number[][], number] {
  const lines = linesThrough(owner, panel, pid);
  return [lines, lines.reduce((s, l) => s + lineBonus(l.length), 0)];
}

export async function openLab(app: HTMLElement, section?: string) {
  const G = sampleState();
  await playSample(G, 24);
  showcaseBuildings(G);
  sampleStocks(G);
  const game = new Game(G, { decide: () => new Promise(() => {}), emit: () => {} });

  const root = h('div', { class: 'game lab' });
  app.append(root);
  const boardHost = h('div', { class: 'board-host' });
  root.append(boardHost);
  const board = new BoardView(boardHost);
  // Test scripts can reach the Lab's board (e.g. to measure frame rates).
  if (IS_DEV_BUILD) (window as unknown as { __aaLabBoard?: BoardView }).__aaLabBoard = board;
  board.onGate = (opening) => sound.play(opening ? 'shutterUp' : 'shutterDown');
  const hud = new Hud(root, board, {
    onToggleFast: () => hud.tick('Fast CPU only affects real games.'),
    onQuit: () => {
      location.hash = '';
      location.reload();
    },
    onGuide: () => guideModal(hud, G),
    quitQuestion: () => 'Leave the UI Lab and go back to the main menu?',
  });
  board.zoomOut = 1;
  hud.setFastLabel(false);
  // The build being tested, in its own chip right of the info chip. It opens and closes the
  // controls pop-up.
  const verChip = h(
    'button',
    {
      class: 'lab-ver glass',
      title: `Build ${BUILD.sha} from ${BUILD.branch}. Tap to open or close the UI Lab.`,
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
    },
    h('span', { class: 'lab-ver-tag' }, 'UI Lab'),
    `${VERSION_LABEL} ${BUILD.branch} ${BUILD.sha}`,
  ) as HTMLButtonElement;
  hud.infoChip.after(verChip);

  let target = 0;
  const cur = (): Player => G.players[target];
  const refresh = () => {
    board.dirty = true;
    board.snapTokens();
    hud.render(G);
  };
  /**
   * The game log's test turn: events reach the open log one at a time, `gap` ms apart, as a real
   * turn feeds them (statuses that become waiting lines, a roll, a landing with a purchase under
   * it, a venture card with what it did under the card), then the next player's turn begins.
   */
  const playLogTurn = async (gap: number) => {
    const pause = () => new Promise((r) => setTimeout(r, gap));
    const p = G.players[G.order[G.turn]];
    const shop = G.nodes.find((n) => n.t === 'shop')!;
    const venture = G.nodes.find((n) => n.t === 'venture') ?? shop;
    const step = async (f: () => Promise<void> | void) => {
      await f();
      refresh();
      hud.refreshLog();
      await pause();
    };
    await step(() => hud.status(`${p.name} is deciding what to do...`, 'wait'));
    await step(() => game.log(`${p.name} rolled a 3.`, p.id, 'move', [], { action: 'roll' }));
    await step(() => hud.status(`${p.name} is moving...`, 'move'));
    await step(() => game.logArrival(p, shop));
    await step(() =>
      game.log(`${p.name} bought a shop for ${shop.value}G.`, p.id, 'property', [], { sq: shop.id }),
    );
    // The waiting line's text changes in place (the old text fades as the new one uncovers).
    await step(() => hud.status(`${p.name} is deciding whether to buy stock...`, 'stock'));
    await step(() => hud.status(`${p.name} is choosing where to go...`, 'move'));
    await step(() => game.logArrival(p, venture));
    await step(() => game.log(`${p.name} drew Holiday.`, p.id, 'card', [], { card: 'allClose' }));
    await step(async () => {
      // What the card did hangs under the card's line, as in a real game.
      const card = G.log[0].id;
      await game.log("Everyone's shops close until their next turn.", p.id, 'effect');
      G.log[0].parent = card;
    });
    await step(() => {
      G.turn = (G.turn + 1) % G.order.length;
      setActive(G.order[G.turn]);
      hud.status(`${G.players[G.order[G.turn]].name} is deciding what to do...`, 'wait');
    });
    await step(() =>
      game.log(`${G.players[G.order[G.turn]].name} rolled a 6.`, G.order[G.turn], 'move', [], {
        action: 'roll',
      }),
    );
  };
  const setActive = (pid: number) => {
    board.activePid = pid;
    board.followPid = pid;
    hud.activePid = pid;
    refresh();
  };
  board.setState(G);
  setActive(G.order[G.turn]);
  hud.tick('UI Lab: tap the version chip (top left) to open or close the controls.');

  const pick = { hud, board, G };
  const result = (label: string, v: unknown) => {
    const text = v === undefined ? 'closed' : JSON.stringify(v);
    hud.tick(`${label} returned: ${text.length > 120 ? text.slice(0, 117) + '...' : text}`);
  };

  // ------------------------------------------------------------ control panel

  const panel = h('div', { class: 'lab-panel glass', role: 'dialog', 'aria-label': 'UI Lab' });
  /** Bumped when a board control hides the pop-up, or the pop-up is opened or closed by hand. */
  let staging = 0;
  const body = h('div', { class: 'lab-body' });
  /** Open or close the controls pop-up (remembered on this device). */
  const setOpen = (on: boolean) => {
    panel.hidden = !on;
    verChip.classList.toggle('on', on);
    verChip.setAttribute('aria-expanded', String(on));
    try {
      localStorage.setItem(LAB_OPEN_KEY, on ? '1' : '0');
    } catch {
      /* not remembered */
    }
  };
  verChip.onclick = () => {
    // Opening or closing by hand cancels a board button's automatic reopen.
    staging++;
    setOpen(panel.hidden);
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden && !document.querySelector('.modal-wrap')) setOpen(false);
  });
  // Search: shows only the controls (or sections) whose names match, across every category.
  const search = h('input', {
    class: 'lab-search',
    type: 'search',
    placeholder: 'Search controls...',
    'aria-label': 'Search controls',
  }) as HTMLInputElement;
  // Categories, down the left side: each shows a few sections; "New" shows only the glowing
  // (recently changed) controls.
  let tab = 'new';
  try {
    const saved = localStorage.getItem(LAB_TAB_KEY);
    if (saved && LAB_TABS.some((t) => t.id === saved)) tab = saved;
  } catch {
    /* private mode: start on New */
  }
  const rail = h('nav', { class: 'lab-rail', role: 'tablist', 'aria-orientation': 'vertical' });
  const filter = () => {
    const q = search.value.trim().toLowerCase();
    const shown = LAB_TABS.find((t) => t.id === tab)!;
    for (const b of rail.querySelectorAll<HTMLElement>('.lab-cat')) {
      const on = b.dataset.tab === tab && !q;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
    let hits = 0;
    for (const sec of body.querySelectorAll<HTMLElement>('.lab-sec')) {
      const title = sec.querySelector('h4')?.textContent?.toLowerCase() ?? '';
      const inTab = tab === 'new' || shown.sections.includes(sec.dataset.sec ?? '');
      const whole = q ? title.includes(q) : tab !== 'new';
      let any = false;
      for (const b of sec.querySelectorAll<HTMLElement>('.lab-row > button')) {
        const hit = q
          ? whole || (b.textContent ?? '').toLowerCase().includes(q)
          : inTab && (whole || !!b.dataset.new);
        b.hidden = !hit;
        any ||= hit;
        if (hit) hits++;
      }
      // Sub-header groups show while any of their controls do, or their toggle matches (a new
      // toggle shows its group in New, with only that group's new controls).
      for (const g of sec.querySelectorAll<HTMLElement>('.lab-group')) {
        const toggles = [...g.querySelectorAll<HTMLElement>('.lab-toggle')];
        const toggleHit = toggles.some((t) =>
          q ? (t.dataset.label ?? '').toLowerCase().includes(q) : inTab && (whole || !!t.dataset.new),
        );
        const btns = [...g.querySelectorAll<HTMLElement>('.lab-row > button')];
        const titleHit = !!q && (g.querySelector('h5')?.textContent ?? '').toLowerCase().includes(q);
        if (titleHit) for (const b of btns) b.hidden = false;
        const show = whole || toggleHit || titleHit || btns.some((b) => !b.hidden);
        g.hidden = !show;
        if (toggleHit || titleHit) {
          any = true;
          hits++;
        }
      }
      // Sections without buttons (e.g. the sound sliders) show with their category.
      sec.hidden = q ? !any && !whole : !inTab || (tab === 'new' ? !any : false);
      // Rows left empty by the filter take no space.
      for (const r of sec.querySelectorAll<HTMLElement>('.lab-row')) {
        const btns = [...r.children].filter((c) => c.tagName === 'BUTTON') as HTMLElement[];
        r.hidden = btns.length > 0 && btns.every((b) => b.hidden);
      }
    }
    empty.hidden = hits > 0 || [...body.querySelectorAll('.lab-sec')].some((x) => !(x as HTMLElement).hidden);
    empty.textContent = tab === 'new' && !q ? 'Nothing new to try right now.' : 'No controls match.';
  };
  const empty = h('p', { class: 'lab-empty hint', hidden: true }, 'No controls match.');
  for (const t of LAB_TABS)
    rail.append(
      h(
        'button',
        {
          class: 'lab-cat',
          role: 'tab',
          'data-tab': t.id,
          onclick: () => {
            tab = t.id;
            search.value = '';
            try {
              localStorage.setItem(LAB_TAB_KEY, tab);
            } catch {
              /* not remembered */
            }
            filter();
            body.scrollTop = 0;
          },
        },
        h('span', { class: 'lab-cat-name' }, t.title),
        h('span', { class: 'lab-cat-n' }),
      ),
    );
  search.oninput = filter;
  // The target player: the one player-related controls act on.
  const pickerRow = h('div', { class: 'lab-players', role: 'group', 'aria-label': 'Target player' });
  panel.append(
    h(
      'div',
      { class: 'lab-head' },
      h('h3', null, 'UI Lab'),
      search,
      h(
        'button',
        {
          class: 'lab-close',
          'aria-label': 'Close the UI Lab',
          onclick: () => {
            staging++;
            setOpen(false);
          },
        },
        '×',
      ),
    ),
    h('div', { class: 'lab-target' }, h('span', { class: 'lab-target-label' }, 'Player'), pickerRow),
    h('div', { class: 'lab-main' }, rail, h('div', { class: 'lab-body-wrap' }, body, empty)),
  );
  root.append(panel);
  let startOpen = true;
  try {
    startOpen = localStorage.getItem(LAB_OPEN_KEY) !== '0';
  } catch {
    /* open */
  }
  setOpen(startOpen || !!section);

  const sections = new Map<string, HTMLElement>();
  const fresh = newControls();
  const isNew = (label: string) => fresh.labels.has(label);
  /** Where a section's next rows go: the section itself, or its latest sub-header group. */
  const groupOf = new Map<HTMLElement, HTMLElement>();
  const addSection = (id: string, title: string, note?: string) => {
    const el = h(
      'section',
      { class: 'lab-sec', id: `lab-${id}`, 'data-sec': id },
      h('h4', null, title),
      note ? h('p', { class: 'hint' }, note) : null,
    );
    body.append(el);
    sections.set(id, el);
    return el;
  };
  const row = (sec: HTMLElement, ...buttons: HTMLElement[]) =>
    (groupOf.get(sec) ?? sec).append(h('div', { class: 'lab-row' }, ...buttons));
  /**
   * A sub-header inside a section: the rows after it (until the next one) form its group. Toggle
   * chips (`toggle`) sit at the right of the header, so a view switch is always in sight.
   */
  const sub = (sec: HTMLElement, title: string, ...toggles: HTMLElement[]) => {
    const group = h(
      'div',
      { class: 'lab-group' },
      h('div', { class: 'lab-sub' }, h('h5', null, title), ...toggles),
    );
    sec.append(group);
    groupOf.set(sec, group);
  };
  /**
   * A switch between views or settings (who is watching, the cards' layout...), shown as a row of
   * chips with the current one lit. `pick` runs when a chip is tapped; `current` says which is on.
   */
  const toggle = (label: string, options: string[], current: () => number, pick: (i: number) => unknown) => {
    const chips = options.map((o, i) =>
      h(
        'button',
        {
          class: 'lab-chip',
          type: 'button',
          onclick: () =>
            run(async () => {
              fresh.markUsed(label);
              wrap.classList.remove('lab-new');
              await pick(i);
              paint();
            }),
        },
        o,
      ),
    );
    const paint = () => {
      const on = current();
      chips.forEach((c, i) => {
        c.classList.toggle('on', i === on);
        c.setAttribute('aria-pressed', String(i === on));
      });
    };
    const wrap = h(
      'div',
      {
        class: `lab-toggle ${isNew(label) ? 'lab-new' : ''}`,
        'data-new': isNew(label) ? '1' : null,
        role: 'group',
        'aria-label': label,
        'data-label': label,
        title: isNew(label) ? 'Recently updated' : null,
      },
      h('span', { class: 'lab-toggle-name' }, label),
      ...chips,
    );
    paint();
    return wrap;
  };
  const run = async (fn: () => unknown) => {
    try {
      await fn();
    } catch (err) {
      console.error(err);
      hud.tick(`Error: ${(err as Error).message}`);
    }
  };
  const btn = (label: string, fn: () => unknown, onBoard = false, focus = true) =>
    h(
      'button',
      {
        // Controls for things changed recently shake once and keep a soft glow.
        class: `btn small ${isNew(label) ? 'lab-new' : ''}`,
        title: isNew(label) ? 'Recently updated' : null,
        // In New until the Lab opens again, even once tapped (the glow goes at once).
        'data-new': isNew(label) ? '1' : null,
        onclick: (e: MouseEvent) => {
          // Tapped: no longer new (it stays listed in New until the Lab opens again).
          fresh.markUsed(label);
          const b = e.currentTarget as HTMLElement;
          b.classList.remove('lab-new');
          b.removeAttribute('title');
          return onBoard ? playOnBoard(fn, focus) : run(fn);
        },
      },
      label,
    );
  /**
   * A control whose effect plays on the board: the pop-up steps aside while it plays and the
   * camera zooms in on the target player, as in a game (`focus: false` for the zoom controls,
   * which move the camera themselves).
   */
  const boardBtn = (label: string, fn: () => unknown, focus = true) => btn(label, fn, true, focus);
  const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
  /** Resolves once the board has no effects playing and the camera has come to rest (at most 8s). */
  const boardSettled = async () => {
    const until = performance.now() + 8000;
    const still = () =>
      !board.fx.length &&
      !board.screenFx.length &&
      !board.lookAt &&
      Math.abs(board.cam.x - board.camTarget.x) < 1 &&
      Math.abs(board.cam.y - board.camTarget.y) < 1 &&
      Math.abs(board.cam.z - board.camTarget.z) < 0.002;
    while (performance.now() < until && !still()) await wait(100);
  };
  /**
   * Board controls: hide the pop-up, wait 0.5s, play the effect, wait for it (and the camera) to
   * finish, wait 0.5s, then bring the pop-up back where it was (same tab and scroll). Opening or
   * closing the pop-up by hand meanwhile cancels the reopen.
   */
  const playOnBoard = async (fn: () => unknown, focus = true) => {
    // Zoom in on the player the effect is about (the camera follows them, so a ride stays in
    // view), and go back to the Lab's overview once it has played.
    const view = { zoom: board.zoomOut, follow: board.followPid };
    const zoomIn = () => {
      if (!focus) return;
      board.followPid = cur().id;
      board.zoomOut = 0;
    };
    const zoomBack = () => {
      if (!focus) return;
      board.zoomOut = view.zoom;
      board.followPid = view.follow;
    };
    if (panel.hidden) {
      zoomIn();
      await wait(focus ? 450 : 0);
      await run(fn);
      await boardSettled();
      return zoomBack();
    }
    const token = ++staging;
    const scroll = body.scrollTop;
    if (!STILL())
      await panel.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.97)' }], {
        duration: 160,
        easing: 'ease-in',
      }).finished;
    panel.hidden = true;
    zoomIn();
    await wait(500);
    await run(fn);
    await boardSettled();
    await wait(500);
    zoomBack();
    if (token !== staging || !panel.hidden) return;
    panel.hidden = false;
    body.scrollTop = scroll;
    if (!STILL())
      panel.animate(
        [
          { opacity: 0, transform: 'scale(0.97)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 200,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        },
      );
  };

  // Player picker shared by the sections (in the pop-up's header).
  const drawPicker = () => {
    clear(pickerRow);
    G.players.forEach((p, i) =>
      pickerRow.append(
        h(
          'button',
          {
            class: `lab-player ${i === target ? 'on' : ''}`,
            style: `--pc:${PLAYER_COLORS[p.color]}`,
            'aria-pressed': String(i === target),
            onclick: () => {
              target = i;
              drawPicker();
            },
          },
          p.name,
        ),
      ),
    );
  };
  drawPicker();

  // Player cards
  {
    const s = addSection('cards', 'Player cards', 'Changes apply to the target player.');
    sub(s, 'Movement & suits');
    row(
      s,
      btn('Motel saved movement', () => {
        cur().motelMoves = cur().motelMoves ? 0 : 2;
        refresh();
      }),
    );
    row(
      s,
      ...['♠', '♥', '♦', '♣'].map((c, i) =>
        btn(`Toggle ${c}`, () => {
          cur().suits[i] = !cur().suits[i];
          refresh();
        }),
      ),
    );
    sub(s, 'Level, stocks & character');
    row(
      s,
      btn('+ Wild card', () => {
        cur().wild++;
        refresh();
      }),
      btn('- Wild card', () => {
        cur().wild = Math.max(0, cur().wild - 1);
        refresh();
      }),
      btn('Level up', () => {
        cur().level++;
        refresh();
      }),
      btn('Info: player page', () => hud.toggleInfo(cur().id)),
      btn('Stocks: random for everyone', () => {
        for (const p of G.players)
          p.shares = G.districts.map(() => (Math.random() < 0.4 ? 10 * (1 + rnd(8)) : 0));
        refresh();
        hud.tick('Every player now holds some random shares.');
      }),
      btn('Stocks: +10 shares (target)', () => {
        const d = rnd(G.districts.length);
        cur().shares[d] += 10;
        refresh();
        hud.tick(`${cur().name} got 10 ${G.districts[d].name} shares.`);
      }),
      btn('Stocks: clear (target)', () => {
        cur().shares = G.districts.map(() => 0);
        refresh();
      }),
      btn('Swap characters', () => {
        // Every player moves on to the next character, to see each one on the player cards.
        for (const p of G.players) {
          const i = CHARACTERS.findIndex((c) => c.id === p.ch);
          p.ch = CHARACTERS[(i + G.players.length) % CHARACTERS.length].id;
        }
        refresh();
      }),
    );
    // Teams mode: one card per team, the teammate moving first big, the acting one's name lit.
    let solo: { color: number; team?: number; cash: number }[] | null = null;
    /** Teams mode on (a card per team) or back off. */
    const teamsOn = () => {
      if (solo) {
        // Back to everyone for themselves.
        G.players.forEach((p, i) => Object.assign(p, solo![i]));
        G.mode = 'normal';
        delete G.sharedCash;
        delete G.ownWallets;
        solo = null;
      } else {
        solo = G.players.map((p) => ({ color: p.color, team: p.team, cash: p.cash }));
        // Teammates side by side in turn order: 1st & 2nd, 3rd & 4th, then a solo player.
        G.mode = 'teams';
        G.order.forEach((id, i) => {
          const p = G.players[id];
          p.team = Math.floor(i / 2);
          p.color = G.players[G.order[i - (i % 2)]].color;
          // Teammates share one wallet: the first's cash.
          p.cash = G.players[G.order[i - (i % 2)]].cash;
        });
        G.sharedCash = true;
      }
      refresh();
      hud.tick(solo ? 'Teams mode: a card per team.' : 'Back to a card per player.');
    };
    sub(s, 'Teams');
    row(
      s,
      btn('Team cards (teams mode)', () => teamsOn()),
      // A team's page (tapping a teammate on a team card): turn on teams mode first.
      // Teams where each teammate keeps their own money, shops and suits (the Partners team style).
      btn('Team cards (Partners)', () => {
        // Turns teams mode on first when it is off.
        if (G.mode !== 'teams') teamsOn();
        if (G.ownWallets) {
          delete G.ownWallets;
          G.sharedCash = true;
          G.players.forEach(
            (p) => (p.cash = G.players[G.order.find((id) => G.players[id].team === p.team)!].cash),
          );
        } else {
          delete G.sharedCash;
          G.ownWallets = true;
          G.players.forEach((p, i) => (p.cash = solo?.[i]?.cash ?? p.cash));
        }
        refresh();
        hud.tick(
          G.ownWallets ? 'Partners: teammates keep their own money.' : 'United: teammates share everything.',
        );
      }),
      btn('Team page (teams mode)', () => {
        if (G.mode !== 'teams') return hud.tick('Tap "Team cards (teams mode)" first.');
        hud.toggleInfo(cur().id);
      }),
      btn("Teammate's turn (team cards)", () => {
        const p = G.players[hud.activePid];
        const mate =
          p && G.mode === 'teams' ? G.players.find((q) => q.id !== p.id && q.team === p.team) : undefined;
        if (!mate) return hud.tick('Turn on Team cards first (and pick a player on a team of two).');
        setActive(mate.id);
      }),
    );
    sub(s, 'Money & goal');
    row(
      s,
      btn('Reach the target (can win)', () => {
        cur().cash += Math.max(0, G.target - netWorth(G, cur()));
        refresh();
      }),
      btn('+500G cash', () => {
        cur().cash += 500;
        refresh();
      }),
      btn('-500G cash', () => {
        cur().cash -= 500;
        refresh();
      }),
    );
    sub(s, 'Effects');
    row(
      s,
      btn('Toggle Closed', () => {
        cur().onBreak = !cur().onBreak;
        refresh();
      }),
      btn('Toggle Boon', () => {
        cur().boon = cur().boon === K.boon ? 0 : K.boon;
        refresh();
      }),
      btn('Toggle Boom', () => {
        cur().boon = cur().boon === K.boom ? 0 : K.boom;
        refresh();
      }),
      btn('Toggle raised fees', () => {
        cur().boost = cur().boost > 1 ? 1 : K.boostRate;
        refresh();
      }),
      // The glance pop-up a player card shows while pointing at its character.
      btn('Card glance', () => {
        hud.setCardsMode('list');
        refresh();
        setOpen(false);
        const card = document.querySelector<HTMLElement>(`.pcard:has(.portrait[data-pid="${cur().id}"])`);
        if (card) hud.showGlance(cur().id, card);
      }),
    );
    sub(
      s,
      'Card layout & order',
      toggle(
        'Card layout',
        ['List', 'Stack'],
        () => (hud.cardsMode === 'list' ? 0 : 1),
        (i) => hud.setCardsMode(i ? 'smart' : 'list'),
      ),
    );
    row(
      s,
      btn('Make active', () => setActive(cur().id)),
      btn('Longest name (10 letters)', () => {
        cur().name = 'Maximilian';
        refresh();
      }),
      // Every card takes the width the longest name needs, between a minimum and a maximum.
      btn('Card width: short names', () => {
        ['Al', 'Bo', 'Cy', 'Di', 'Ed', 'Fy'].forEach((n, i) => G.players[i] && (G.players[i].name = n));
        refresh();
        hud.tick('Short names: the cards shrink to their minimum width.');
      }),
      btn('Card width: 12-letter names', () => {
        G.players.forEach((p, i) => (p.name = i % 2 ? 'Bartholomeus' : 'Wilhelmina'));
        refresh();
        hud.tick('Long names: the cards grow to their maximum; longer names slide.');
      }),
      btn('Cards: mixed card heights', () => {
        G.players.forEach((p, i) => {
          p.boost = i % 2 ? 1.3 : 1;
        });
        hud.setCardsMode('smart');
        refresh();
        hud.tick('Extra status rows on some cards. Advance the turn or open the stack to check alignment.');
      }),
      btn('Stack: hover during a pop-up', () => {
        G.players.forEach((p, i) => {
          p.suits = [true, true, true, true];
          p.wild = 1;
          p.boon = i % 2 ? K.boom : K.boon;
        });
        hud.setCardsMode('smart');
        refresh();
        setOpen(false);
        hud.toggleInfo('game');
        hud.tick('Hover over the stack to see the cards. Use View board before clicking them.');
      }),
      // A folded stack opens into a list for a moment, as when tapped.
      btn('Cards: open the stack', () => {
        if (hud.cardsMode === 'list') hud.setCardsMode('smart');
        window.setTimeout(() => hud.openStack('tap'), 600);
      }),
      // A player who isn't up gets paid: in a stack their card rises out for a moment.
      btn('Stack: pay someone else', () => {
        if (hud.cardsMode !== 'smart') hud.setCardsMode('smart');
        const others = G.players.filter((p) => p.id !== hud.activePid && !p.bankrupt);
        const p = others[rnd(others.length)];
        if (!p) return;
        p.cash += 100 + rnd(4) * 50;
        refresh();
      }),
      btn('Next player (card stack)', () => {
        const i = G.order.indexOf(hud.activePid);
        setActive(G.order[(i + 1) % G.order.length]);
      }),
      btn('Toggle bankrupt', () => {
        cur().bankrupt = !cur().bankrupt;
        refresh();
      }),
      btn('Toggle CPU / human', () => {
        cur().cpu = !cur().cpu;
        refresh();
      }),
    );
  }

  // Prompts and banners
  {
    let s = addSection('prompts', 'Action bar');
    sub(s, 'Status line timing');
    row(
      s,
      btn('Action lifecycle', async () => {
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        hud.cancelPrompt();
        hud.action('handoff-demo', `Passing the turn to ${cur().name}...`, 'move');
        await wait(900);
        hud.action('rolling-demo', `${cur().name} is rolling...`, 'move');
        await wait(T.dieRoll);
        hud.action('rolled-demo', `${cur().name} rolled a 4.`, 'move');
        await wait(T.dieHold);
        hud.action('moving-demo', `${cur().name} is moving...`, 'move');
        await wait(300);
        hud.tick(`${cur().name} collected the spade.`, 'suit', T.actionResult, true);
        for (let i = 0; i < 4; i++) {
          await wait(300);
          hud.action('moving-demo', `${cur().name} is moving...`, 'move');
        }
        hud.action('landing-demo', `${cur().name} landed on a shop.`, 'move');
        await wait(T.land);
        hud.action('payment-demo', `${cur().name} bought the property.`, 'property');
      }),
      btn('Event burst → quiet fallback', async () => {
        hud.cancelPrompt();
        hud.action('burst-moving', `${cur().name} is moving...`, 'move');
        hud.tick(`${cur().name} collected the spade.`, 'suit', T.actionResult, true);
        await new Promise((r) => setTimeout(r, 250));
        hud.tick(`${cur().name} paid a shop fee.`, 'money', T.actionResult, true);
        await new Promise((r) => setTimeout(r, 2200));
        hud.action('burst-bank', `${cur().name} reached the bank.`, 'move');
        hud.status(`${cur().name} is deciding what to do...`, 'wait', true);
      }),
      btn('Turn handoff', async () => {
        const next = G.players[(board.followPid + 1) % G.players.length];
        hud.cancelPrompt();
        hud.action('end-turn-demo', 'The previous turn is complete.', 'move');
        await new Promise((r) => setTimeout(r, T.turnEnd));
        board.handoffTo(next.id, T.turnCamera);
        hud.action('handoff-demo', `Passing the turn to ${next.name}...`, 'move');
      }),
      btn('Buy result timing', async () => {
        const copy = cloneState(G);
        const p = copy.players[cur().id];
        const sq = copy.nodes.find((n) => n.t === 'shop')!;
        sq.owner = -1;
        hud.status(`${p.name} is deciding whether to buy the shop...`, 'property', true);
        const yes = await hud.prompt(
          'Buy this property?',
          [
            { label: 'Buy', value: true, main: true },
            { label: 'Pass', value: false },
          ],
          p.color,
        );
        if (!yes) {
          hud.tick(`${p.name} passed on the property.`, 'property');
          return;
        }
        let payment: Extract<import('@aa/engine').GameEvent, { type: 'money' }> | null = null;
        const game = new Game(copy, {
          ...cpuIO(() => copy),
          emit: async (event) => {
            if (event.type === 'money') {
              payment = event;
              const completed = paymentActivity(copy, event);
              if (completed) hud.tick(completed.text, completed.kind);
              await new Promise((resolve) => setTimeout(resolve, T.beforePay + T.money));
            } else if (event.type === 'log' && (!payment || !paymentLogMatches(copy, payment, event.text)))
              hud.tick(event.text, event.kind);
          },
        });
        await game.buySquare(p, sq, sq.value, null, 'bought');
      }),
      btn('Observer result → waiting', () => {
        hud.cancelPrompt();
        hud.tick(`${cur().name} landed on Bay Market.`, 'move', 2500);
        hud.status(`${cur().name} is deciding whether to buy the shop...`, 'property');
      }),
      btn('Text reveal', async () => {
        hud.cancelPrompt();
        hud.tick('Your turn is coming up…', 'wait');
        await new Promise((resolve) => setTimeout(resolve, 650));
        await hud.prompt(
          'Choose a venture tile, then press OK to reveal your reward.',
          [{ label: 'OK', value: true, main: true }],
          cur().color,
        );
      }),
      btn('Repeated status text', async () => {
        hud.cancelPrompt();
        for (let i = 0; i < 8; i++) {
          hud.tick('Waiting for the next player…', 'wait');
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }),
    );
    sub(s, 'Prompts');
    row(
      s,
      // More choices than fit beside the player cards: the bar spreads over them, blurred behind.
      btn('Action bar: too many choices', async () =>
        result(
          'Too many choices',
          await hud.prompt(
            'A long question that needs a lot of room in the action bar to show every one of its choices',
            Array.from({ length: 12 }, (_, i) => ({ label: `Choice number ${i + 1}`, value: i + 1 })),
            cur().color,
          ),
        ),
      ),
      btn('Action bar resize test', async () => {
        // Includes updates faster than a morph, as happens during chained game events.
        const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        const short = () => {
          void hud.prompt('Ready?', [{ label: 'OK', value: true, main: true }]);
        };
        const long = () => {
          void hud.prompt(
            question('Property dividend', [
              [
                'Reward',
                'Receive 30G for every property you own. Buy shares, improve your shops, and return to the bank to collect your promotion.',
              ],
            ]),
            [
              { label: 'OK', value: true, main: true },
              { label: 'Details', value: false },
            ],
            cur().color,
          );
        };
        short();
        await wait(350);
        long();
        await wait(350);
        short();
        await wait(80);
        long();
        await wait(80);
        hud.cancelPrompt();
        hud.status('Waiting for the next player…', 'wait');
        await wait(80);
        long();
        await wait(350);
        short();
      }),
      btn('Turn prompt', async () =>
        result(
          'Turn prompt',
          await hud.prompt(
            "It's your turn.",
            [
              { label: 'Roll', value: 'roll', main: true, big: true },
              { label: 'Auction', value: 'auction' },
              { label: 'Renovate', value: 'renovate' },
              { label: 'Trade', value: 'trade' },
              { label: 'Sell stock', value: 'sell' },
            ],
            cur().color,
            'move',
          ),
        ),
      ),
      // Teams: each teammate gets ready in turn and taps Ready to roll; the second's rolls both dice.
      ...[false, true].map((last) =>
        btn(last ? 'Team turn prompt (second teammate)' : 'Team turn prompt (first teammate)', async () => {
          const mate = G.players[(target + 1) % G.players.length];
          const ask = preRollPrompt(G, {
            kind: 'preRoll',
            pid: cur().id,
            canStock: true,
            canAuction: true,
            canRenovate: false,
            canTrade: true,
            canTeamTrade: true,
            team: { mate: mate.id, last },
          });
          result(
            ask.main,
            await hud.prompt(
              ask.text,
              [
                { label: ask.main, value: 'roll', main: true, big: true },
                { label: 'Auction', value: 'auction' },
                // Partners: trading with the teammate is its own option.
                { label: 'Team trade', value: 'teamTrade' },
                { label: 'Trade', value: 'trade' },
                { label: 'Sell stock', value: 'sell' },
              ],
              cur().color,
              'move',
            ),
          );
        }),
      ),
      btn('Buy prompt', async () => {
        const sq = G.nodes.find((s) => s.t === 'shop')!;
        result(
          'Buy prompt',
          await hud.prompt(
            askFacts(`Buy this ${shortName(G, sq)}?`, [
              ['Rivals pay', fmt(feeIfOwned(G, sq.id, cur().id))],
              keepRow(cur(), sq.value),
            ]),
            [
              { label: 'Buy', sub: `Price ${fmt(sq.value)}`, value: true, main: true },
              { label: 'Pass', value: false, secondary: true },
            ],
            cur().color,
            'property',
          ),
        );
      }),
      btn('Circus upgrade', async () => {
        const sq = G.nodes.find((s) => s.t === 'plot' && s.b === 'circus');
        if (!sq) return hud.tick('This board has no circus.');
        const tier = Math.min(K.circus.length - 1, sq.lv + 1);
        result(
          'Circus upgrade',
          await hud.prompt(
            ask('Upgrade your circus?', [
              'Rivals pay ',
              bold(fmt(feeIfOwned(G, sq.id, cur().id))),
              ' → ',
              bold(fmt(feeIfOwned(G, sq.id, cur().id, tier))),
            ]),
            [
              { label: 'Upgrade', sub: `Cost ${fmt(500)}`, value: true, main: true },
              { label: 'Not now', value: false, secondary: true },
            ],
            cur().color,
          ),
        );
      }),
      btn('Bid prompt', async () =>
        result(
          'Bid prompt',
          await hud.prompt(
            ask('Bid on the Plaza shop?', ['Worth ', bold(fmt(340)), '. Milo bid ', bold(fmt(374))]),
            [
              { label: 'Bid', sub: `Your bid ${fmt(408)}`, value: true, main: true },
              { label: 'Pass', value: false, secondary: true },
            ],
            cur().color,
          ),
        ),
      ),
    );
    sub(s, 'Board choices');
    row(
      s,
      btn('Path choice (roll 4)', async () => {
        const p = cur();
        setActive(p.id);
        const dests = game.destinations(p, 4);
        board.setChoices(
          dests.map((d) => d.node),
          PLAYER_COLORS[p.color],
          (id) => hud.resolvePrompt(id),
          new Map(dests.map((d) => [d.node, d.path])),
        );
        const node = await hud.prompt<number>('Pick where to stop.', [], p.color, 'move', 'You rolled 4.');
        board.clearChoices();
        result('Path choice', node);
      }),
      btn('Path choice (watching)', async () => {
        // Another player is choosing: their options glow here (no zoom), then they walk.
        const p = cur();
        setActive(p.id);
        const dests = game.destinations(p, 4);
        board.setChoices(
          dests.map((d) => d.node),
          PLAYER_COLORS[p.color],
          () => {},
          new Map(dests.map((d) => [d.node, d.path])),
          { fit: false },
        );
        hud.status(`${p.name} is choosing where to go...`, 'move', true);
        await new Promise((r) => setTimeout(r, 2500));
        const pick = dests[rnd(dests.length)].node;
        board.previewRoute(pick);
        await new Promise((r) => setTimeout(r, 700));
        board.clearChoices();
        result('They picked', pick);
      }),
      btn('Pick any square', async () => {
        const p = cur();
        board.setChoices(
          G.nodes.map((n) => n.id),
          PLAYER_COLORS[p.color],
          (id) => hud.resolvePrompt(id),
        );
        const id = await hud.prompt<number | null>(
          'Pick the square to go to.',
          [{ label: 'Skip', value: null, secondary: true }],
          p.color,
          'move',
          'Fly to any square.',
        );
        board.clearChoices();
        result('Pick square', id);
      }),
      btn('Gift shares (venture card)', async () =>
        result('Gift shares', await districtStockModal(hud, G, cur(), 'free20')),
      ),
      btn('Bull market (venture card)', async () =>
        result('Bull market', await districtStockModal(hud, G, cur(), 'up20')),
      ),
      btn('Bear market (venture card)', async () =>
        result('Bear market', await districtStockModal(hud, G, cur(), 'down20')),
      ),
    );
    sub(s, 'Status line & device');
    row(
      s,
      btn('Status: last action', () => hud.tick(`${cur().name} bought a shop for 240G.`, 'property')),
      btn('Status: waiting on', () => hud.status(`${cur().name} is buying stocks...`, 'stock')),
      btn('Pass the device', async () => {
        await hud.passDevice(cur());
        result('Pass the device', 'ok');
      }),
    );
    // Status icons: every kind's icon and its animation, on the status line and in the question
    // tab, seen by the player whose turn it is or by someone watching that turn.
    {
      const KINDS: [IconKind, string, string][] = [
        ['wait', 'is deciding what to do...', 'Ready to roll?'],
        ['move', 'is moving...', "It's your turn."],
        ['money', 'paid 120G in fees.', 'Sell this shop for 300G?'],
        ['property', 'bought a shop for 240G.', 'Buy this shop?'],
        ['card', 'drew a venture card.', 'Use this card?'],
        ['suit', 'picked up a heart.', 'Trade a suit?'],
        ['stock', 'is buying stocks...', 'Buy stocks?'],
        ['arcade', 'is playing at the arcade...', 'Play the arcade game?'],
        ['effect', 'is getting a boon...', 'Use the boon?'],
        ['alert', "can't pay and must sell a shop!", 'Sell a shop to pay?'],
        ['crown', 'wins!', 'Play again?'],
      ];
      let watching = false;
      /** Whose turn it is: the picked player, or (watching) the next player after them. */
      const turnOf = () => {
        const p = watching ? G.players[(target + 1) % G.players.length] : cur();
        G.turn = Math.max(0, G.order.indexOf(p.id));
        setActive(p.id);
        return p;
      };
      const showStatus = (kind: IconKind, line: string) => hud.status(`${turnOf().name} ${line}`, kind);
      const showAsk = async (kind: IconKind, line: string, title: string) => {
        const p = turnOf();
        // Someone watching never gets the question: they see the deciding player's status line.
        if (watching) return hud.status(`${p.name} is deciding... (${line})`, kind);
        const q = title;
        const buttons =
          kind === 'move'
            ? [
                { label: 'Roll', value: 'roll', main: true },
                { label: 'Trade', value: 'trade' },
              ]
            : [
                { label: 'Yes', value: 'yes', main: true },
                { label: 'No', value: 'no', secondary: true },
              ];
        result(`Question tab (${kind})`, await hud.prompt(q, buttons, p.color, kind));
      };
      sub(
        s,
        'Status icons',
        toggle(
          'Icons view',
          ['Active player', 'Watching'],
          () => (watching ? 1 : 0),
          (i) => (watching = i === 1),
        ),
      );
      row(
        s,
        btn('Status icons: play all', async () => {
          for (const [kind, line] of KINDS) {
            showStatus(kind, line);
            await wait(2200);
          }
        }),
      );
      row(s, ...KINDS.map(([kind, line]) => btn(`Status icon: ${kind}`, () => showStatus(kind, line))));
      row(
        s,
        ...KINDS.map(([kind, line, title]) => btn(`Question tab: ${kind}`, () => showAsk(kind, line, title))),
      );
    }
    s = addSection('banners', 'Banners');
    row(
      s,
      btn('Turn banner', () =>
        hud.banner(`${cur().name}'s turn`, PLAYER_COLORS[cur().color], 1300, cur().ch),
      ),
      // Banners size to their words: a short name and a long one.
      btn('Team turn banner', () =>
        hud.banner(`Red Team's turn`, PLAYER_COLORS[0], 1600, [G.players[0].ch, G.players[1].ch]),
      ),
      btn('Turn banners: short and long names', () => {
        hud.banner(`Al's turn`, PLAYER_COLORS[1], 2200, G.players[1]?.ch);
        hud.banner(`Bartholomew's turn`, PLAYER_COLORS[2], 2200, G.players[2]?.ch);
      }),
      btn('Promotion banner', () => {
        board.confetti(cur().id);
        hud.banner(
          `${cur().name} reached level ${cur().level + 1}! +1,250G`,
          PLAYER_COLORS[cur().color],
          2200,
        );
      }),
      btn('Bankrupt banner', () => hud.banner(`${cur().name} went bankrupt!`, '#e5484d', 2400)),
    );
  }

  // Board effects
  {
    const s = addSection('board', 'Board effects', 'Effects play on the target player.');
    const pos = () => board.tokenPos(cur().id);
    sub(s, 'Portals');
    // Portal links: the Lab's board (Town) has every kind (a two-way pair, and two entrances
    // leading to one exit). Show one, as a tap does, or open the board in the builder.
    row(
      s,
      ...(['out', 'both'] as const).map((way) =>
        boardBtn(way === 'out' ? 'Portal: entrance to exit' : 'Portal: two-way flow', () => {
          const gate = portalGates(G).find((g) => g.way === way);
          if (!gate) return hud.tick('Switch to the square board to try its portals.');
          board.showPortal(gate);
        }),
      ),
      boardBtn('Travel through a portal', async () => {
        // The target player walks three tiles up to a portal, goes through it and walks three
        // more on the other side, with the camera following them as in a game.
        const gate = portalGates(G).find((g) => g.way !== 'out');
        if (!gate) return hud.tick('Switch to the square board to try its portals.');
        const p = cur(),
          was = p.node;
        const roads = (n: number) =>
          G.nodes[n].nb.filter((m) => !G.nodes[n].portals?.some((q) => q.to === m));
        /** Up to three tiles further along the roads from `n`, never back over `seen`. */
        const walk = (n: number, seen: number[]) => {
          const out: number[] = [];
          for (let at = n; out.length < 3;) {
            const next = roads(at).find((m) => !seen.includes(m) && !out.includes(m) && m !== n);
            if (next == null) break;
            out.push(next);
            at = next;
          }
          return out;
        };
        const approach = [...walk(gate.node, []).reverse(), gate.node];
        const exit = gate.to[0];
        const after = walk(exit, [...approach, exit]);
        const steps = [...approach.slice(1), exit, ...after];
        p.node = approach[0];
        p.prev = -1;
        setActive(p.id);
        board.snapTokens();
        await new Promise((r) => setTimeout(r, 700));
        try {
          let left = steps.length;
          for (let i = 0; i < steps.length; i++) {
            const from = p.node;
            p.node = steps[i];
            left--;
            if (from === gate.node && p.node === exit) await board.portalStep(p.id, from, exit, left);
            else await board.step(p.id, p.node, left);
          }
          await new Promise((r) => setTimeout(r, 600));
        } finally {
          p.node = was;
          board.snapTokens();
          refresh();
        }
      }),
      btn('Portal links in the builder', () =>
        openLabBuilder(root, portalTown(), '.ed-tool-button[aria-label="Links"]', () =>
          hud.tick('Board builder test play pressed.'),
        ),
      ),
      ...(['normal', 'types'] as const).map((view) =>
        btn(view === 'types' ? 'Builder: tile type view' : 'Builder: blank tiles', () => {
          // A sample board with a few tiles left blank, opened in the chosen view.
          const board = portalTown();
          board.squares
            .filter((sq) => sq.t !== 'bank')
            .filter((_, i) => i % 9 === 4)
            .forEach((sq) => {
              sq.t = 'blank';
              delete sq.d;
            });
          try {
            localStorage.setItem('adventure-avenue-editor-view', view);
          } catch {
            /* private browsing */
          }
          openLabBuilder(root, board, null, () => hud.tick('Board builder test play pressed.'));
        }),
      ),
    );
    sub(s, 'Rolls & walking');
    row(
      s,
      boardBtn('Motel bonus roll', async () => {
        setActive(cur().id);
        await board.rollDie(
          5,
          () => hud.action('motel-bonus', 'Rolled 5 + 2 saved = 7 spaces.', 'move'),
          T.dieHold,
          true,
          2,
        );
        setTimeout(() => (board.die = null), 1200);
      }),
      // Teams mode: both teammates roll over their heads, then the dice change hands.
      boardBtn('Team roll (dice over heads)', async () => {
        const p = cur();
        const mate = G.players[(target + 1) % G.players.length];
        setActive(p.id);
        board.frameIds = [p.node, mate.node];
        const a = 1 + rnd(K.dieSides);
        const b = 1 + ((a + rnd(K.dieSides - 1)) % K.dieSides);
        await board.rollTeamDie(p.id, a);
        await board.rollTeamDie(mate.id, b);
        await new Promise((r) => setTimeout(r, 700));
        // Both dice pop away (the picker would choose in the action bar), then pop back in.
        await board.popTeamDice();
        await new Promise((r) => setTimeout(r, 500));
        await board.holdTeamDice([
          { pid: p.id, value: b },
          { pid: mate.id, value: a },
        ]);
        setTimeout(() => {
          board.teamDice.clear();
          board.frameIds = null;
        }, 1800);
      }),
      boardBtn('Roll die', async () => {
        setActive(cur().id);
        await board.rollDie(1 + rnd(K.dieSides));
        // No walk follows here: put the shrunk die away.
        setTimeout(() => (board.die = null), 1200);
      }),
      boardBtn('Roll and walk', async () => {
        // The die shrinks beside the player and counts the steps down as they walk.
        const p = cur();
        setActive(p.id);
        const n = 1 + rnd(K.dieSides);
        // The camera zooms out to frame everywhere the roll could land (zoom it while it waits),
        // and goes back to the player's own zoom with the first step.
        const routes = game.destinations(p, n);
        board.frameIds = [p.node, ...routes.flatMap((r) => r.path)];
        await board.rollDie(n);
        await new Promise((r) => setTimeout(r, 2000));
        board.frameIds = null;
        const route = routes[0].path;
        board.walkTarget = route[route.length - 1];
        for (let i = 0; i < route.length; i++) {
          p.prev = p.node;
          p.node = route[i];
          await board.step(p.id, route[i], route.length - 1 - i);
        }
        board.walkTarget = -1;
        p.prev = -1;
        refresh();
      }),
      boardBtn('Walk 3 squares', async () => {
        const p = cur();
        setActive(p.id);
        const route = game.destinations(p, 3)[0].path;
        board.walkTarget = route[route.length - 1];
        for (let i = 0; i < route.length; i++) {
          p.prev = p.node;
          p.node = route[i];
          await board.step(p.id, route[i], route.length - 1 - i);
        }
        board.walkTarget = -1;
        board.ring(p.node, '#ffffff');
        p.prev = -1;
        refresh();
      }),
      boardBtn('Walk with a stop', async () => {
        // A stop on the way (like a pop-up while passing): the walk cycle stops until it carries on.
        const p = cur();
        setActive(p.id);
        const route = game.destinations(p, 3)[0].path;
        for (let i = 0; i < route.length; i++) {
          p.prev = p.node;
          p.node = route[i];
          await board.step(p.id, route[i], route.length - 1 - i);
          if (i === 0) await new Promise((r) => setTimeout(r, 1500));
        }
        p.prev = -1;
        refresh();
      }),
      boardBtn('Point at a player', async () => {
        // As if the pointer were on the target player's card: they grow and show their arrows.
        board.cardHoverPid = cur().id;
        await new Promise((r) => setTimeout(r, 3000));
        board.cardHoverPid = -1;
      }),
      boardBtn('Location pin sprites', async () => {
        board.spot = cur().node;
        board.spotColor = PLAYER_COLORS[cur().color];
        await new Promise((resolve) => setTimeout(resolve, 2000));
        board.spot = -1;
      }),
      boardBtn('Direction arrows', () => {
        setActive(cur().id);
        board.directionsPid = board.directionsPid === cur().id ? -1 : cur().id;
      }),
      boardBtn('Warp', async () => {
        const p = cur();
        const to = rnd(G.nodes.length);
        p.node = to;
        p.prev = -1;
        await board.warp(p.id, to);
        refresh();
      }),
    );
    // Every ride straight to a square, each with its own animation (BoardView.travel).
    const ride = (how: 'warp' | 'portal' | 'cannon' | 'taxi' | 'balloon' | 'card', sfx: Sfx) => async () => {
      const p = cur();
      const from = p.node;
      let to = rnd(G.nodes.length);
      if (to === from) to = (to + 5) % G.nodes.length;
      p.node = to;
      p.prev = -1;
      sound.play(sfx);
      await board.travel(p.id, to, how, { from });
      refresh();
    };
    sub(s, 'Rides');
    row(
      s,
      boardBtn('Ride: warp beam', ride('warp', 'warp')),
      boardBtn('Ride: portal tile vortex', ride('portal', 'warp')),
      boardBtn('Ride: cannon shot', ride('cannon', 'cannon')),
      boardBtn('Ride: taxi', ride('taxi', 'honk')),
      boardBtn('Ride: balloon', ride('balloon', 'whoosh')),
      boardBtn('Ride: venture card stars', ride('card', 'warp')),
      boardBtn('Ride: swap places', async () => {
        const p = cur();
        const q = G.players[(p.id + 1) % G.players.length];
        const [a, b] = [p.node, q.node];
        p.node = b;
        q.node = a;
        sound.play('whoosh');
        await board.travel(p.id, b, 'swap', { from: a, other: { pid: q.id, to: a } });
        refresh();
      }),
    );
    sub(s, 'Coins');
    row(
      s,
      boardBtn('Coins: bank to player', () => {
        board.coins(board.bankPos(), pos(), 6);
        board.floatText(pos().x, pos().y, '+300G', '#7cf29a');
      }),
      boardBtn('Coins: invest in a shop', () => {
        // Investing: the coins fly from the player into one of their shops.
        const sq =
          G.nodes.find((n) => n.owner === cur().id && n.t === 'shop') ?? G.nodes.find((n) => n.t === 'shop')!;
        const to = board.center(sq);
        board.coins(pos(), to, 4);
        board.floatText(pos().x, pos().y + 22, '-200G', '#ff8a8a');
        board.ring(sq.id, '#ffd166', true);
      }),
      boardBtn('Coins: player to rival', () => {
        const q = G.players[(target + 1) % G.players.length];
        const to = board.tokenPos(q.id);
        board.coins(pos(), to, 3);
        board.floatText(pos().x, pos().y + 22, '-120G', '#ff8a8a');
        board.floatText(to.x, to.y, '+120G', '#7cf29a');
      }),
    );
    row(
      s,
      boardBtn('Coins: lose a fee to a rival', () => {
        // Money lost against the player's will: the coins spill out first, then fly over.
        const q = G.players[(target + 1) % G.players.length];
        const to = board.tokenPos(q.id);
        sound.play(moneySfx('lose'));
        board.floatText(pos().x, pos().y + 22, '-240G', '#ff8a8a');
        board.spillCoins(pos(), to, 5, () => {
          sound.play(moneySfx('get'));
          board.floatText(to.x, to.y, '+240G', '#7cf29a');
        });
      }),
      boardBtn('Coins: lose to the bank', () => {
        sound.play(moneySfx('lose'));
        board.floatText(pos().x, pos().y + 22, '-400G', '#ff8a8a');
        board.spillCoins(pos(), board.bankPos(), 8);
      }),
      boardBtn('Coins: spend on a purchase', () => {
        sound.play(moneySfx('spend'));
        board.coins(pos(), board.bankPos(), 4);
        board.floatText(pos().x, pos().y + 22, '-200G', '#ff8a8a');
      }),
    );
    sub(s, 'Rings & tooltips');
    row(
      s,
      boardBtn('Gold ring + sparkles', () => board.ring(cur().node, '#ffd166', true)),
      boardBtn('White ring', () => board.ring(cur().node, '#ffffff')),
      boardBtn('Confetti', () => board.confetti(cur().id)),
      boardBtn('Tooltip: special square', () => {
        // Hover text for a square that is not a property, in the middle of the screen.
        const sq = G.nodes.find((n) => n.t === 'cannon' || n.t === 'arcade' || n.t === 'boon') ?? G.nodes[0];
        hud.showTooltip(sq.id, window.innerWidth / 2, window.innerHeight / 2);
      }),
      boardBtn('Tooltip: shop for sale', () => {
        const sq = G.nodes.find((n) => n.t === 'shop' && n.owner < 0) ?? G.nodes[0];
        hud.showTooltip(sq.id, window.innerWidth / 2, window.innerHeight / 2);
      }),
      boardBtn('Tooltip: owned shop', () => {
        const sq = G.nodes.find((n) => n.t === 'shop' && n.owner >= 0) ?? G.nodes[0];
        hud.showTooltip(sq.id, window.innerWidth / 2, window.innerHeight / 2);
      }),
      boardBtn('Tooltip: Partners shop', () => {
        // An owned shop drawn as if its owner and the next player were Partners teammates: the
        // owner's chip, then the team that controls it. The game goes back to how it was.
        const sq = G.nodes.find((n) => n.t === 'shop' && n.owner >= 0) ?? G.nodes[0];
        const o = G.players[Math.max(0, sq.owner)];
        const mate = G.players[(o.id + 1) % G.players.length];
        const keep = { mode: G.mode, own: G.ownWallets, teams: G.players.map((p) => p.team) };
        G.mode = 'teams';
        G.ownWallets = true;
        G.players.forEach((p, i) => (p.team = p === o || p === mate ? 0 : 1 + (i % 2)));
        try {
          hud.showTooltip(sq.id, window.innerWidth / 2, window.innerHeight / 2);
        } finally {
          G.mode = keep.mode;
          if (keep.own) G.ownWallets = true;
          else delete G.ownWallets;
          G.players.forEach((p, i) => (p.team = keep.teams[i]));
        }
      }),
      ...([true, false] as const).map((up) =>
        boardBtn(up ? 'Stock rise' : 'Stock fall', async () => {
          // The camera frames the district of the target player's square (or the first).
          const d = Math.max(0, G.nodes[cur().node].d);
          const ids = G.nodes.filter((n) => n.d === d).map((n) => n.id);
          const dist = G.districts[d];
          board.lookAt = board.frameSquares(ids);
          await new Promise((r) => setTimeout(r, T.stockZoom));
          const [a, b] = up ? [12, 14] : [14, 11];
          hud.banner(
            `${dist.name} stock ${up ? 'up' : 'down'}! ${fmt(a)} → ${fmt(b)}`,
            dist.color,
            T.stockRise,
          );
          board.stockFx(ids, T.stockRise, up);
          await new Promise((r) => setTimeout(r, T.stockRise));
          board.lookAt = null;
        }),
      ),
    );
    sub(s, 'Celebrations & shop changes');
    row(
      s,
      boardBtn('Victory', async () => {
        const p = cur();
        setActive(p.id);
        const at = board.tokenPos(p.id);
        board.lookAt = { x: at.x, y: at.y - 20, z: board.followZoom() };
        await new Promise((r) => setTimeout(r, T.stockZoom));
        board.dance(p.id, T.victory);
        confettiRain(hud.root, T.victory + 600);
        hud.banner(`${p.name} wins!`, PLAYER_COLORS[p.color], T.victory);
        await new Promise((r) => setTimeout(r, T.victory));
        board.lookAt = null;
      }),
      boardBtn('Promotion dance', () => {
        board.confetti(cur().id);
        board.dance(cur().id);
      }),
      boardBtn(
        'Zoom modes',
        async () => {
          // The zoom chip's border: blue for auto zoom, red for locked zoom, grey for free zoom.
          const p = cur();
          setActive(p.id);
          hud.tick('Auto zoom (blue): the game frames squares; you can still zoom.');
          board.frameIds = game.destinations(p, 6).flatMap((r) => r.path);
          await new Promise((r) => setTimeout(r, 3000));
          board.frameIds = null;
          hud.tick('Locked zoom (red): only the game moves the zoom.');
          board.showHold = true;
          await new Promise((r) => setTimeout(r, 3000));
          board.showHold = false;
          hud.tick('Free zoom (grey): your own zoom again.');
        },
        false,
      ),
      boardBtn('Shops closing', async () => {
        // Close the target player's shops (gates come down and stay down).
        const p = cur();
        p.closed = true;
        refresh();
        await board.closeShops(G.nodes.filter((n) => n.owner === p.id).map((n) => n.id));
      }),
      boardBtn('Shops reopening', async () => {
        // The gates roll back up, then the shops are open again.
        const p = cur();
        p.closed = true;
        refresh();
        board.openShops(G.nodes.filter((n) => n.owner === p.id).map((n) => n.id));
        await new Promise((r) => setTimeout(r, 1500));
        p.closed = false;
        p.onBreak = false;
        refresh();
      }),
      boardBtn('Random suit tile', async () => {
        const p = cur();
        const sq = G.nodes.find((n) => n.t === 'randomSuit' || n.t === 'spade')!;
        sq.t = 'randomSuit';
        p.node = sq.id;
        p.prev = -1;
        p.suits = [true, false, true, false];
        await game.passSquare(p, sq);
        const suit = p.suits[1] ? 1 : 3;
        refresh();
        board.collectFx(p.id, ['♠', '♥', '♦', '♣'][suit], '#ffffff');
        hud.tick(`${p.name} collected the ${SUITS[suit]}.`, 'suit');
      }),
      boardBtn('Suit pickup text', () => board.floatText(pos().x, pos().y, '♥', '#ff6b6b')),
      boardBtn('Suit collected in passing', () => board.collectFx(cur().id, '♠', '#ffffff')),
      boardBtn('Shop value rises', () => {
        const sq = ownedShops(G, cur().id)[0] ?? G.nodes.find((n) => n.t === 'shop')!;
        board.valueFx(sq.id, 40);
      }),
      boardBtn('Shop value falls', () => {
        const sq = ownedShops(G, cur().id)[0] ?? G.nodes.find((n) => n.t === 'shop')!;
        board.valueFx(sq.id, -25);
      }),
      // Hot spot and other value cards: the camera flies to the shop, the rise plays there.
      btn('Hot spot card (camera to the shop)', async () => {
        const shops = G.nodes.filter((n) => n.t === 'shop');
        const sq = shops[rnd(shops.length)];
        board.lookAt = board.frameSquares([sq.id]);
        await new Promise((r) => setTimeout(r, T.stockZoom));
        board.ring(sq.id, '#ffd166', true);
        // An owned shop shows its fee rising; an unowned one its value.
        const up = Math.round(sq.value * 0.4);
        board.valueFx(
          sq.id,
          sq.owner >= 0 ? squareFee(G, { ...sq, value: sq.value + up }) - squareFee(G, sq) : up,
        );
        await new Promise((r) => setTimeout(r, T.value));
        board.lookAt = null;
      }),
    );
    sub(s, 'Squares & zoom');
    row(
      s,
      boardBtn('Toggle shops closed (gates)', () => {
        cur().onBreak = !cur().onBreak;
        refresh();
      }),
      boardBtn('Tax Office and Estate Agency labels', () => {
        const active = G.order[G.turn];
        const rival = G.players.find((p) => p.id !== active)!.id;
        const tiles = G.nodes.filter((n) => n.t === 'plot' || n.t === 'shop').slice(0, 4);
        tiles.forEach((sq, i) => {
          sq.t = 'plot';
          sq.b = i < 2 ? 'tax' : 'agency';
          sq.owner = i % 2 ? rival : active;
          sq.value = K.plotCost;
        });
        board.frameIds = tiles.map((sq) => sq.id);
        refresh();
      }),
      boardBtn('New squares and Motel', () => {
        // Price Up, Taxi and Swap squares, and a Motel, near the start of the board.
        const specials = G.nodes.filter((n) => ['venture', 'roll', 'break', 'boon'].includes(n.t));
        (['hike', 'taxi', 'swap'] as const).forEach((t, i) => {
          if (specials[i]) specials[i].t = t;
        });
        const plot = G.nodes.find((n) => n.t === 'plot');
        if (plot) {
          plot.b = 'motel';
          plot.owner = cur().id;
          plot.value = K.plotCost;
        }
        refresh();
      }),
      boardBtn('Zoom in', () => board.zoomBy(-ZOOM_STEP), false),
      boardBtn('Zoom out', () => board.zoomBy(ZOOM_STEP), false),
    );
  }

  // Dialogs
  {
    const s = addSection('dialogs', 'Dialogs', 'Each dialog returns its answer to the status line.');
    sub(s, 'Stocks');
    row(
      s,
      btn('Buy stock', async () => result('Buy stock', await stockModal(hud, G, cur(), 'buy'))),
      btn('Buy stock (shaken district)', async () => {
        // A sell-off cut the second district's price: its name gets the shaken icon.
        market(G).cut[1] = 0.06;
        result('Buy stock', await stockModal(hud, G, cur(), 'buy', 0, 1));
      }),
      btn('Buy stock (10% off)', async () =>
        result('Buy stock', await stockModal(hud, G, cur(), 'buy', 0.1)),
      ),
      btn('Sell stock', async () => {
        if (!cur().shares.some((n) => n > 0)) cur().shares[rnd(G.districts.length)] += 30;
        result('Sell stock', await stockModal(hud, G, cur(), 'sell'));
      }),
      btn('Sell stock (20% above)', async () => {
        if (!cur().shares.some((n) => n > 0)) cur().shares[rnd(G.districts.length)] += 30;
        result('Sell stock', await stockModal(hud, G, cur(), 'sell', 0.2));
      }),
    );
    sub(s, 'Shops & building');
    row(
      s,
      btn('No shops to invest in', () => hud.tick(`${cur().name} has no shops to invest in.`, 'property')),
      btn('Invest', async () => {
        let shops = ownedShops(G, cur().id);
        if (!shops.length) {
          const free = G.nodes.find((n) => isShopLike(n) && n.owner < 0);
          if (free) free.owner = cur().id;
          shops = ownedShops(G, cur().id);
          refresh();
        }
        const opts = shops.map((sq) => ({ sq: sq.id, room: Math.max(1, investRoom(G, sq)) }));
        result(
          'Invest',
          await investOnBoard(hud, board, G, cur(), opts, Math.min(K.investCap, Math.max(1, cur().cash))),
        );
      }),
      btn('Build', async () =>
        result(
          'Build',
          await buildPrompt(
            hud,
            cur(),
            BUILDABLE.filter((b) => b.cost <= Math.max(cur().cash, 1000)).map(({ b, cost }) => ({ b, cost })),
            'What will you build on this plot?',
          ),
        ),
      ),
      btn('Renovate', async () => {
        if (!G.nodes.some((n) => n.t === 'plot' && n.owner === cur().id && n.b)) {
          const plot = G.nodes.find((n) => n.t === 'plot' && !n.b) ?? G.nodes.find((n) => n.t === 'plot')!;
          plot.owner = cur().id;
          plot.b = 'circus' as BuildingKey;
          plot.value = K.plotCost;
          refresh();
        }
        result('Renovate', await renovateOnBoard(pick, cur()));
      }),
    );
    /**
     * Run `fn` with `a` and `b` as Partners teammates (own money, same team) holding some suits
     * and Suit Yourself cards to trade, then put everything back.
     */
    const asPartners = async <T>(a: Player, b: Player, fn: () => Promise<T>): Promise<T> => {
      const keep = {
        mode: G.mode,
        ownWallets: G.ownWallets,
        sharedCash: G.sharedCash,
        sharedSuits: G.sharedSuits,
        teams: G.players.map((p) => p.team),
        a: { suits: [...a.suits], wild: a.wild },
        b: { suits: [...b.suits], wild: b.wild },
      };
      G.mode = 'teams';
      G.ownWallets = true;
      delete G.sharedCash;
      delete G.sharedSuits;
      a.team = b.team = 0;
      G.players.forEach((p, i) => p !== a && p !== b && (p.team = 1 + (i % 2)));
      a.suits = [true, true, true, false];
      a.wild = 2;
      b.suits = [false, false, true, true];
      b.wild = 1;
      try {
        return await fn();
      } finally {
        G.mode = keep.mode;
        for (const k of ['ownWallets', 'sharedCash', 'sharedSuits'] as const) {
          if (keep[k]) G[k] = true;
          else delete G[k];
        }
        G.players.forEach((p, i) => (p.team = keep.teams[i]));
        Object.assign(a, keep.a);
        Object.assign(b, keep.b);
        refresh();
      }
    };
    sub(s, 'Trades');
    row(
      s,
      btn('Propose trade', async () => result('Trade', await tradeOnBoard(pick, cur()))),
      // A Partners team trade: the player and the next one play as teammates for the trade,
      // with a few suits and Suit Yourself cards between them.
      btn('Propose team trade', async () => {
        const q = G.players[(target + 1) % G.players.length];
        const r = await asPartners(cur(), q, () => tradeOnBoard(pick, cur(), undefined, false, true));
        result('Team trade', r);
      }),
      btn('Trade offer received', async () => {
        const q = G.players[(target + 1) % G.players.length];
        const give = ownedShops(G, q.id)
          .slice(0, 1)
          .map((sq) => sq.id);
        const get = ownedShops(G, cur().id)
          .slice(0, 1)
          .map((sq) => sq.id);
        const offer: TradeOffer = { from: q.id, to: cur().id, give, get, cashGive: 150, cashGet: 0 };
        result('Answer trade', await answerTradeOnBoard(pick, offer, true));
      }),
      // A Partners teammate's offer: suits and a Suit Yourself card change hands too.
      btn('Teammate trade offer', async () => {
        const q = G.players[(target + 1) % G.players.length];
        const offer: TradeOffer = {
          ...{ from: q.id, to: cur().id, give: [], get: [], cashGive: 100, cashGet: 0 },
          ...{ suitsGive: [0], suitsGet: [2], wildGive: 1 },
        };
        result('Answer trade', await asPartners(q, cur(), () => answerTradeOnBoard(pick, offer, true)));
      }),
    );
    /**
     * A whole trade played out on its own: choosing who to trade with, the offer being put
     * together and proposed, then the other player receiving and accepting it (with its sound).
     * Each button "taps" itself before the next step.
     */
    const tradeCycle = async (team: boolean) => {
      const p = cur();
      const q = G.players[(target + 1) % G.players.length];
      const tap = async (text: string) => {
        await wait(1500);
        const b = [...hud.root.querySelectorAll<HTMLButtonElement>('.prompt-center button')].find((x) =>
          x.textContent?.trim().startsWith(text),
        );
        b?.classList.add('lab-tap');
        await wait(260);
      };
      const offer: TradeOffer = {
        from: p.id,
        to: q.id,
        give: ownedShops(G, p.id)
          .slice(0, 1)
          .map((sq) => sq.id),
        get: team
          ? []
          : ownedShops(G, q.id)
              .slice(0, 1)
              .map((sq) => sq.id),
        cashGive: team ? 100 : 0,
        cashGet: team ? 0 : 150,
        ...(team ? { suitsGive: [0] } : {}),
      };
      const run = async () => {
        if (!team) {
          const pickWho = hud.prompt<number | null>(
            'Trade with who?',
            [
              ...G.players.filter((x) => x.id !== p.id).map((x) => ({ label: x.name, value: x.id })),
              { label: 'Cancel', value: null, secondary: true },
            ],
            p.color,
          );
          await tap(q.name);
          hud.resolvePrompt(q.id);
          await pickWho;
          await wait(300);
        }
        const proposing = tradeOnBoard(pick, p, offer, false, team);
        await tap(team ? 'Send' : 'Propose');
        hud.resolvePrompt(offer);
        await proposing;
        await wait(500);
        const answering = answerTradeOnBoard(pick, offer, true);
        await tap('Accept');
        hud.resolvePrompt('yes');
        await answering;
        sound.play(team ? 'tradeTeam' : 'tradeDeal');
        hud.tick(`${q.name} accepted ${p.name}'s ${team ? 'team ' : ''}trade.`, 'property');
      };
      await (team ? asPartners(p, q, run) : run());
    };
    row(
      s,
      btn('Full trade cycle', () => tradeCycle(false)),
      btn('Full team trade cycle', () => tradeCycle(true)),
    );
    /** A team dice choice for the Lab: the current player picks, the next player is their teammate. */
    const teamDiceReq = () => {
      const p = cur();
      const mate = G.players[(target + 1) % G.players.length];
      const a = 1 + rnd(K.dieSides);
      const b = 1 + ((a + rnd(K.dieSides - 1)) % K.dieSides);
      const probe = new Game(G, { decide: async () => null as never, emit: () => {} });
      const dice = [
        { pid: p.id, value: a },
        { pid: mate.id, value: b },
      ];
      const reach = [0, 1].map((i) => ({
        pick: i,
        moves: [p, mate].map((q) => {
          const die = dice[q === p ? i : 1 - i].value;
          return { pid: q.id, die, steps: die, dests: probe.destinations(q, die) };
        }),
      }));
      return { kind: 'teamDice' as const, pid: p.id, dice, mate: mate.id, reach };
    };
    sub(s, 'Board picks & payments');
    row(
      s,
      btn('Auction a property', async () => {
        if (!G.nodes.some((n) => n.owner === cur().id)) {
          const free = G.nodes.find((n) => n.t === 'shop' && n.owner < 0);
          if (free) free.owner = cur().id;
          refresh();
        }
        result('Auction', await auctionOnBoard(pick, cur()));
      }),
      btn('Debt', async () => {
        const p = cur();
        const cash = p.cash;
        p.cash = -350;
        if (!p.shares.some((n) => n > 0)) p.shares[rnd(G.districts.length)] += 20;
        const assets = game.debtAssets(p);
        const others = G.players.filter((q) => canTradeWith(G, p, q)).map((q) => q.id);
        const i = await debtOnBoard(pick, p, assets, others);
        p.cash = cash;
        result('Debt', typeof i === 'number' ? assets[i] : i);
      }),
      btn('Buyout (5x)', async () => {
        const q = G.players[(target + 1) % G.players.length];
        const sq = ownedShops(G, q.id)[0] ?? G.nodes.find((n) => n.t === 'shop')!;
        if (sq.owner < 0) sq.owner = q.id;
        refresh();
        result('Buyout', await buyoutPrompt(pick, cur(), sq.id, sq.value * K.buyoutX));
      }),
      // The Hostile takeover venture card: tap a rival's shop, then Buy.
      btn('Hostile takeover (venture card)', async () => {
        const p = cur();
        const options = G.nodes
          .filter((n) => isShopLike(n) && n.owner >= 0 && n.owner !== p.id)
          .map((n) => n.id);
        result(
          'Hostile takeover',
          await buyOnBoard(
            pick,
            p,
            options,
            "Pick a rival's shop to buy out.",
            (id) => G.nodes[id].value * K.buyoutX,
            true,
          ),
        );
      }),
      btn('Swap target', async () =>
        result(
          'Swap',
          await cannonOnBoard(
            pick,
            cur(),
            G.players.filter((q) => q.id !== cur().id).map((q) => q.id),
            'swap',
          ),
        ),
      ),
      // Teams mode: the picker chooses a die; the board lights where each teammate could go.
      btn('Team dice tray', async () => {
        result('Team dice', await chooseTeamDie(hud, board, G, teamDiceReq()));
      }),
      // The teammate's view while a CPU (or a friend online) picks: it flips its pick, then picks.
      btn('Team dice tray (teammate watching)', async () => {
        const w = watchTeamDice(hud, board, G, teamDiceReq());
        for (const sel of [1, 0, 1]) {
          await new Promise((r) => setTimeout(r, 1300));
          w.setSel(sel);
        }
        await new Promise((r) => setTimeout(r, 1300));
        await w.done();
        hud.tick('The picker took their die.');
      }),
      btn('Motel stop', async () => {
        const q = G.players[(target + 1) % G.players.length];
        const plot = G.nodes.find((n) => n.t === 'plot') ?? G.nodes.find((n) => n.t === 'shop')!;
        plot.t = 'plot';
        plot.b = 'motel';
        plot.owner = q.id;
        plot.value = K.plotCost;
        refresh();
        result('Motel', await motelPrompt(pick, cur(), plot.id, K.motelFee, 3));
      }),
      btn('Taxi / fly anywhere (no highlights)', async () => {
        const list = G.nodes.map((n) => n.id);
        board.setChoices(list, PLAYER_COLORS[cur().color], (id) => hud.resolvePrompt(id), undefined, {
          plain: true,
        });
        const id = await hud.prompt<number | null>(
          'Ride to any owned property or the bank.',
          [{ label: 'Skip', value: null, secondary: true }],
          cur().color,
          'move',
          'Taxi!',
        );
        board.clearChoices();
        result('Taxi', id ?? undefined);
      }),
      btn('Cannon target', async () =>
        result(
          'Cannon',
          await cannonOnBoard(
            pick,
            cur(),
            G.players.filter((q) => q.id !== cur().id).map((q) => q.id),
          ),
        ),
      ),
    );
    sub(s, 'Guides');
    row(
      s,
      btn('Guide', () => guideModal(hud, G)),
      btn('Venture card guide', () => guideModal(hud, G, 'venture')),
    );
  }

  // Venture and arcade
  {
    const s = addSection('games', 'Venture & arcade');
    row(
      s,
      btn('Venture grid (play)', async () => {
        const p = cur();
        const view = new VentureView(hud, G, p.id);
        const panel = await view.pick();
        G.vg.owner[panel] = p.id;
        const card = CARD_LIST[rnd(CARD_LIST.length)];
        G.vg.cards[panel] = card.id;
        await view.reveal(panel, card.title, card.text, ...labLines(G.vg.owner, panel, p.id), 1);
        await view.read();
        view.close();
        result('Venture panel', panel);
      }),
      btn('Venture (CPU view)', async () => {
        const p = cur();
        const view = new VentureView(hud, G, p.id);
        const free = G.vg.owner.map((o, i) => (o < 0 ? i : -1)).filter((i) => i >= 0);
        const panel = free[rnd(free.length)];
        G.vg.owner[panel] = p.id;
        const card = CARD_LIST[rnd(CARD_LIST.length)];
        G.vg.cards[panel] = card.id;
        await view.reveal(panel, card.title, card.text, ...labLines(G.vg.owner, panel, p.id), 1);
        // Watching: the board stays up until the player who drew the card closes it.
        await new Promise((r) => setTimeout(r, 4000));
        view.close();
      }),
      btn('Line of 5 bonus', async () => {
        const p = cur();
        const y = rnd(8);
        for (let x = 0; x < 4; x++) G.vg.owner[y * 8 + x] = p.id;
        const panel = y * 8 + 4;
        G.vg.owner[panel] = -1;
        const view = new VentureView(hud, G, p.id);
        G.vg.owner[panel] = p.id;
        G.vg.cards[panel] = 'bank50';
        await view.reveal(
          panel,
          'Bank bonus',
          'Roll the die: the bank pays you 50G times the roll.',
          ...labLines(G.vg.owner, panel, p.id),
          1,
        );
        await view.read();
        view.close();
      }),
      btn('Full row bonus', async () => {
        const p = cur();
        const y = rnd(8);
        for (let x = 0; x < 8; x++) G.vg.owner[y * 8 + x] = p.id;
        const panel = y * 8 + 3;
        G.vg.owner[panel] = -1;
        const view = new VentureView(hud, G, p.id);
        G.vg.owner[panel] = p.id;
        G.vg.cards[panel] = 'bank50';
        await view.reveal(
          panel,
          'Bank bonus',
          'Roll the die: the bank pays you 50G times the roll.',
          ...labLines(G.vg.owner, panel, p.id),
          1,
        );
        await view.read();
        view.close();
      }),
    );
  }

  // Real rolls in a separate, non-saving game, to see the whole moment as players do.
  {
    const s = addSection(
      'turns',
      'Turn moments',
      'Real rolls with the target player, in a separate game. Your saved match is untouched.',
    );
    /**
     * A real turn moment in a separate, non-saving game (like the arcade games below): the target
     * player is the only person, `setup` puts them in place, then their turn starts and they roll.
     * `die` fixes the roll (by choosing the random seed that gives it).
     */
    // A fresh match: players jump out of the bank, roll for turn order, then the cards arrive.
    // "From setup" adds the circle wipe from game setup (a stand-in screen) before it.
    const opening = async (fromSetup: boolean) => {
      {
        const beforeMusic = sound.currentTrack;
        if (fromSetup)
          irisToGame(
            document.body.appendChild(h('div', { class: 'lab-setup-standin' }, h('h2', null, 'Game setup'))),
          );
        const sample = newGame({
          rules: 'standard',
          target: 5000,
          roundCap: 0,
          seats: G.players.map((p) => ({ name: p.name, cpu: p.cpu, ch: p.ch })),
          board: BUILT_IN_BOARDS[0],
          seed: 42,
        });
        const mount = h('div', { class: 'arcade-lab-game' });
        document.body.append(mount);
        const host = new HotSeat(mount, sample, () => mount.remove(), false, null, true);
        try {
          await host.playOpening();
          await wait(1400);
        } finally {
          host.destroy();
          mount.remove();
          sound.music(beforeMusic);
        }
      }
    };
    sub(s, 'Game opening');
    row(
      s,
      btn('Game opening', () => opening(false)),
      btn('Game opening (from setup)', () => opening(true)),
    );
    sub(s, 'Money tiles');
    row(
      s,
      btn('Board builder: money tiles', () => {
        const board = structuredClone(BUILT_IN_BOARDS[0]);
        const specials = board.squares.filter((sq) => sq.t === 'venture');
        specials[0].t = 'gain';
        specials[1].t = 'loss';
        const mount = h('div', { class: 'lab-screen' });
        root.append(mount);
        const close = openEditor(mount, board, {
          onExit: () => mount.remove(),
          onPlay: () => mount.remove(),
        });
        mount.querySelector<HTMLButtonElement>('.ed-tool-button[aria-label="Draw"]')?.click();
        mount.querySelector('.ed-tool[data-tool="gain"]')?.scrollIntoView({ block: 'nearest' });
        mount.append(
          h(
            'button',
            {
              class: 'btn small lab-back',
              onclick: () => {
                close();
                mount.remove();
              },
            },
            'Back to UI Lab',
          ),
        );
      }),
      btn('Gain and Lose tiles', async () => {
        const sample = cloneState(G);
        const p = sample.players[cur().id];
        const tiles = sample.nodes.filter((n) => n.t === 'venture').slice(0, 2);
        tiles.forEach((sq, i) => {
          sq.t = i ? 'loss' : 'gain';
          sq.owner = -1;
          sq.d = -1;
          sq.value = sq.base = 0;
        });
        p.cash = Math.max(100, p.cash);
        const mount = h('div', { class: 'arcade-lab-game' });
        document.body.append(mount);
        const host = new HotSeat(mount, sample, () => mount.remove(), false);
        host.board.followPid = host.board.activePid = p.id;
        host.hud.activePid = p.id;
        host.hud.render(sample);
        try {
          for (const sq of tiles) {
            p.node = sq.id;
            host.board.snapTokens();
            host.board.lookAt = host.board.frameSquares([sq.id]);
            host.refresh();
            await wait(600);
            await host.game.passSquare(p, sq);
            await host.game.land(p, sq);
            await wait(1700);
          }
        } finally {
          host.destroy();
          mount.remove();
        }
      }),
      btn('Jackpot: pass and collect', async () => {
        const sample = cloneState(G);
        const p = sample.players[cur().id];
        const sq = sample.nodes.find((n) => n.t === 'venture')!;
        sq.t = 'jackpot';
        sq.owner = -1;
        sq.d = -1;
        sq.value = sq.base = 0;
        sq.pot = 30;
        p.node = sq.id;
        p.cash = Math.max(100, p.cash);
        const mount = h('div', { class: 'arcade-lab-game' });
        document.body.append(mount);
        const host = new HotSeat(mount, sample, () => mount.remove(), false);
        host.board.followPid = host.board.activePid = p.id;
        host.hud.activePid = p.id;
        host.hud.render(sample);
        try {
          await wait(500);
          await host.game.passSquare(p, sq);
          await wait(1000);
          await host.game.land(p, sq);
          await wait(1800);
        } finally {
          host.destroy();
          mount.remove();
        }
      }),
    );
    // A motel owned by a rival of p (a vacant plot or shop is turned into one if the board has none).
    const labMotel = (S: GameState, p: Player) => {
      let motel = S.nodes.find((n) => n.t === 'plot' && n.b === 'motel');
      if (!motel) {
        motel = S.nodes.find((n) => n.t === 'plot') ?? S.nodes.find((n) => n.t === 'shop')!;
        motel.t = 'plot';
        motel.b = 'motel';
        motel.value = K.plotCost;
      }
      motel.owner = S.players.find((q) => q.id !== p.id)?.id ?? -1;
      return motel;
    };
    const rollMoment = async (setup: (G: GameState, p: Player) => void, die?: number) => {
      const sample = cloneState(G);
      sample.players.forEach((p) => {
        p.cpu = p.id !== cur().id;
        p.bankrupt = false;
      });
      const p = sample.players[cur().id];
      sample.turn = Math.max(0, sample.order.indexOf(p.id));
      setup(sample, p);
      const mount = h('div', { class: 'arcade-lab-game' });
      document.body.append(mount);
      const host = new HotSeat(mount, sample, () => mount.remove(), false);
      try {
        await host.emit({ type: 'turnStart', pid: p.id, round: sample.round });
        if (die) {
          for (let seed = 1; seed < 100000; seed++)
            if (1 + randInt({ rng: seed }, K.dieSides) === die) {
              sample.rng = seed;
              break;
            }
        }
        await host.game.rollAndMove(p);
        await new Promise((r) => setTimeout(r, 1500));
      } finally {
        host.destroy();
        mount.remove();
      }
    };
    sub(s, 'Motel');
    row(
      s,
      btn('Roll and choose where to land', () =>
        rollMoment((S, p) => {
          // Free to go either way (as after leaving the bank), so the roll always offers a choice.
          const start = S.nodes.find((n) => n.t !== 'bank' && n.nb.length === 2) ?? S.nodes[p.node];
          p.node = start.id;
          p.prev = -1;
          delete p.motelMoves;
        }, 4),
      ),
      btn('Roll after a motel check-in', () =>
        rollMoment((S, p) => {
          // Checked in at a motel last turn with 6 spaces left, then rolls a 7: the saved die
          // pops out of the motel beside the roll and counts down first. They may go either way.
          const motel = labMotel(S, p);
          p.node = motel.id;
          p.prev = -1;
          p.motelMoves = 6;
        }, 7),
      ),
      btn('Check in again with two dice', () =>
        rollMoment((S, p) => {
          // 4 saved + a roll of 3, one square before another motel: checking in there keeps
          // only the roll's 3, and the old saved die puffs away.
          const motel = labMotel(S, p);
          const before = S.nodes.find((n) => n.nb.length === 2 && n.nb.includes(motel.id))!;
          p.node = before.id;
          p.prev = before.nb.find((id) => id !== motel.id)!;
          p.motelMoves = 4;
        }, 3),
      ),
    );
  }

  // Use the real engine and host so the lab exercises the same decisions as a landed arcade.
  {
    const s = addSection(
      'arcade',
      'Arcade Lab',
      'Play the real games with sample players. Your saved match is untouched.',
    );
    for (const [label, play] of [
      ['Lucky Reels', luckyReels],
      ['Memory Blocks', memoryBlocks],
      ['Coin Derby', coinDerby],
      ['Lucky Wheel', luckyWheel],
      ['Treasure Split', treasureSplit],
    ] as const)
      row(
        s,
        btn(label, async () => {
          const sample = cloneState(G);
          sample.players.forEach((p) => {
            p.cpu = p.id !== cur().id;
            p.bankrupt = false;
          });
          const mount = h('div', { class: 'arcade-lab-game' });
          document.body.append(mount);
          const host = new HotSeat(mount, sample, () => mount.remove(), false);
          try {
            await play(host.game, sample.players[cur().id]);
          } finally {
            host.destroy();
            mount.remove();
          }
        }),
      );
  }

  {
    const s = addSection(
      'art',
      'Bonus tile artwork',
      'Boon and Boom use matching burst shapes around their coins.',
    );
    row(
      s,
      btn('Arcade sprite artwork', () => {
        const names = [
          'seven',
          'coin',
          'star',
          'diamond',
          'clover',
          'wild',
          'card-back',
          'card-front',
          'chest-closed',
          'chest-open',
          'wheel-frame',
          'pointer',
          'finish',
          'chip',
          'coin-pile',
        ] as const;
        const body = h(
          'div',
          {
            style:
              'display:grid;grid-template-columns:repeat(auto-fit,minmax(80px,1fr));gap:12px;min-width: min(580px,70vw)',
          },
          ...names.map((name) =>
            h(
              'figure',
              { style: 'margin:0;text-align:center' },
              h('img', {
                src: propIconURL(`arcade-${name}`, '#3e7bfa'),
                alt: name,
                width: 64,
                height: 64,
                style: 'object-fit:contain',
              }),
              h('figcaption', { style: 'font-size:11px' }, name),
            ),
          ),
          ...['#ff4d4d', '#3e7bfa', '#35c46a'].map((color) =>
            h('img', {
              src: propIconURL('location-pin', color),
              alt: 'Location pin',
              width: 64,
              height: 64,
              style: 'object-fit:contain',
            }),
          ),
        );
        const m = hud.modal('Arcade sprite artwork', body, { onClose: () => m.close() });
      }),
      btn('Updated symbol artwork', () => {
        const keys: PropKey[] = [
          'spade',
          'heart',
          'diamond',
          'club',
          'random-suit',
          'arcade-wild',
          'warp',
          'boon',
          'boom',
        ];
        const body = h(
          'div',
          { style: 'display:flex;flex-wrap:wrap;justify-content:center;gap:16px' },
          ...keys.map((key) =>
            h(
              'figure',
              { style: 'margin:0;display:grid;justify-items:center;gap:6px' },
              h('img', { src: propIconURL(key, '#9b63df'), alt: key, width: 88, height: 88 }),
              h('figcaption', null, key === 'arcade-wild' ? 'Suit Yourself' : key),
            ),
          ),
        );
        const m = hud.modal('Updated symbol artwork', body, { onClose: () => m.close() });
      }),
      btn('Boon and Boom artwork', () => {
        const body = h(
          'div',
          { style: 'display:flex;justify-content:center;gap:32px;flex-wrap:wrap;padding:16px' },
          ...(['boon', 'boom'] as const).map((key) =>
            h(
              'figure',
              { style: 'margin:0;display:grid;justify-items:center;gap:12px' },
              h('img', {
                src: propIconURL(key, '#808080'),
                alt: key === 'boon' ? 'Boon' : 'Boom',
                width: 128,
                height: 128,
              }),
              h('figcaption', null, key === 'boon' ? 'Boon' : 'Boom'),
            ),
          ),
        );
        const m = hud.modal('Boon and Boom artwork', body, { onClose: () => m.close() });
      }),
    );
  }

  // Transport sprite and motion preview, with the actual board renderer in each pair color.
  {
    const s = addSection(
      'art',
      'Transport artwork',
      'Flat star warp pads and animated portal link rings. Colors match their linked partners.',
    );
    row(
      s,
      btn('Warp landing pad', () => {
        const boardDef = BUILT_IN_BOARDS.find(
          (b) => b.layout !== 'hex' && b.squares.some((sq) => sq.t === 'warp'),
        )!;
        const sample = newGame({
          rules: 'standard',
          target: 10000,
          roundCap: 0,
          board: boardDef,
          seats: G.players.map((p) => ({ name: p.name, cpu: true, ch: p.ch })),
        });
        sample.players[0].node = sample.nodes.find((sq) => sq.t === 'warp')!.id;
        const mount = h('div', { class: 'lab-screen' });
        root.append(mount);
        const preview = new HotSeat(mount, sample, () => mount.remove(), false);
        preview.board.followPid = 0;
        preview.board.activePid = 0;
        preview.board.zoomOut = 0;
        preview.hud.activePid = 0;
        preview.hud.renderCards();
        mount.append(
          h(
            'button',
            {
              class: 'btn small lab-back',
              onclick: () => {
                preview.destroy();
                mount.remove();
              },
            },
            'Back to UI Lab',
          ),
        );
      }),
      btn('Warp and portal artwork', () => {
        const canvas = h('canvas', {
          width: 1000,
          height: 340,
          style: 'width:100%;height:auto;display:block',
          'aria-label': 'Warp and portal colors',
        });
        let frame = 0;
        const m = hud.modal('Warp and portal artwork', canvas, {
          wide: true,
          onClose: () => {
            cancelAnimationFrame(frame);
            m.close();
          },
        });
        const paint = (now: number) => {
          if (!canvas.isConnected) return;
          const ctx = canvas.getContext('2d')!;
          ctx.clearRect(0, 0, 1000, 340);
          const colors = ['#8b5cf6', '#06b6d4', '#f97316', '#ec4899', '#22c55e'];
          ctx.fillStyle = '#f8efd7';
          ctx.font = '700 18px "Atkinson Hyperlegible",sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('Warp pairs', 500, 27);
          ctx.fillText('Portal links', 500, 187);
          const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
          colors.forEach((color, i) => {
            const x = 100 + i * 200;
            drawProp(ctx, 'warp', color, x, 102, 105, 108);
            ctx.save();
            ctx.translate(x, 260);
            ctx.scale(1.65, 1.65);
            drawPortalRing(ctx, { x: 0, y: 0 }, color, still ? 0 : (now / 4200) * Math.PI * 2);
            ctx.restore();
          });
          frame = requestAnimationFrame(paint);
        };
        frame = requestAnimationFrame(paint);
      }),
    );
  }

  // Landscape previews
  {
    const s = addSection(
      'art',
      'Landscape',
      'The ground under the board: solid grass with a river and foliage around the board by default (GROUND_SET in props.ts; textured restores the painted grass, ponds and paving). Use the zoom chip to inspect both scales.',
    );
    row(
      s,
      ...(['square', 'hex'] as const).map((layout) =>
        btn(`Town terrain: ${layout}`, () => {
          const mount = h('div', { class: 'lab-screen' });
          root.append(mount);
          const sample = newGame({
            rules: 'standard',
            target: 10000,
            roundCap: 0,
            boardId: layout === 'hex' ? 'prism-junction' : 'town',
            seats: G.players.map((p) => ({ name: p.name, cpu: true, ch: p.ch })),
          });
          const preview = new HotSeat(mount, sample, () => mount.remove(), false);
          preview.board.followPid = 0;
          preview.board.zoomOut = ZOOM_MAX_OUT;
          mount.append(
            h(
              'button',
              {
                class: 'btn small lab-back',
                onclick: () => {
                  preview.destroy();
                  mount.remove();
                },
              },
              'Back to UI Lab',
            ),
          );
        }),
      ),
    );
  }

  // Property designs
  {
    const s = addSection(
      'art',
      'Property designs',
      'Every property design: shops and the 3-Star Shop change as their value grows; then the buildings and the bank.',
    );
    row(
      s,
      btn('Tile sprites and tint layers', async () => {
        // This gallery shows every image, the ones the game doesn't load at start-up too.
        await loadAllProps();
        const rows = Object.entries(ART_SOURCES).map(([key, source]) =>
          h(
            'div',
            { class: 'art-row' },
            h(
              'div',
              { class: 'art-name' },
              h('b', null, key),
              h('small', null, source.tint ? 'Base · tint · red · blue' : 'Base only'),
            ),
            h('img', { src: source.base, alt: `${key} base` }),
            source.tint ? h('img', { src: source.tint, alt: `${key} tint` }) : null,
            h('img', { src: propIconURL(key as PropKey, '#e5484d'), alt: `${key} red` }),
            h('img', { src: propIconURL(key as PropKey, '#3e7bfa'), alt: `${key} blue` }),
          ),
        );
        const m = hud.modal('Tile sprites and tint layers', h('div', { class: 'art-grid' }, ...rows), {
          wide: true,
          onClose: () => m.close(),
        });
      }),
      btn('Design gallery', () => {
        // Every player color (not just this game's players), with the owner's initial where a
        // player has that color.
        const colors = PLAYER_COLORS.map((c, i) => ({
          c,
          initial: G.players.find((p) => p.color === i)?.name[0]?.toUpperCase(),
        }));
        const art = (src: string, title = '') => h('img', { src, alt: title, title });
        const artRow = (name: string, note: string, imgs: HTMLElement[]) =>
          h(
            'div',
            { class: 'art-row' },
            h('div', { class: 'art-name' }, h('b', null, name), note ? h('small', null, note) : null),
            ...imgs,
          );
        const grid = (kind: 'shop' | 'star3', tiers: number[], names: string[]) =>
          h(
            'div',
            { class: 'art-grid' },
            ...tiers.map((min, t) =>
              artRow(`${names[t]}`, `from ${fmt(min)}`, [
                art(propertyIconURL(kind, t, UNOWNED_ART), 'Unowned'),
                ...colors.map(({ c, initial }) => art(propertyIconURL(kind, t, c, initial))),
              ]),
            ),
          );
        const CIRCUS_NAMES = ['Circus', 'Circus (level 1)', 'Circus (level 2)', 'Circus (level 3)'];
        const buildings: [PropKey, string, string][] = [
          ['checkpoint', 'Checkpoint', 'base + tint'],
          ...[0, 1, 2, 3].map((l): [PropKey, string, string] => [
            `circus${l as 0 | 1 | 2 | 3}`,
            CIRCUS_NAMES[l],
            '',
          ]),
          ['balloon', 'Balloonport', ''],
          ['tax', 'Tax Office', ''],
          ['motel', 'Motel', ''],
          ['home', 'Home', 'retired'],
          ['agency', 'Estate Agency', ''],
        ];
        const buildingGrid = h(
          'div',
          { class: 'art-grid' },
          ...buildings.map(([key, name, note]) =>
            artRow(name, note, [
              art(propIconURL(key, UNOWNED_ART), 'Unowned'),
              ...colors.map(({ c }) => art(propIconURL(key, c))),
            ]),
          ),
        );
        const special = h(
          'div',
          { class: 'art-grid' },
          artRow('Bank', 'no owner', [art(propIconURL('bank', UNOWNED_ART), 'Bank')]),
        );
        const m = hud.modal(
          'Property designs',
          h(
            'div',
            null,
            h('p', { class: 'hint' }, 'Unowned (grey) first, then every player color.'),
            h('h4', null, 'Shops'),
            grid('shop', SHOP_TIERS, SHOP_TIER_NAMES),
            h('h4', null, '3-Star Shop'),
            grid('star3', STAR3_TIERS, STAR3_TIER_NAMES),
            h('h4', null, 'Buildings'),
            buildingGrid,
            h('h4', null, 'Special squares'),
            special,
          ),
          { wide: true, onClose: () => m.close() },
        );
      }),
    );
    row(
      s,
      btn("Grow target's shops +300G", () => {
        const shops = ownedShops(G, cur().id);
        if (!shops.length) {
          const free = G.nodes.find((n) => n.t === 'shop' && n.owner < 0);
          if (free) free.owner = cur().id;
        }
        for (const sq of ownedShops(G, cur().id)) sq.value += 300;
        for (const sq of ownedShops(G, cur().id)) board.ring(sq.id, '#ffd166', true);
        refresh();
      }),
      btn("Shrink target's shops -300G", () => {
        for (const sq of ownedShops(G, cur().id))
          sq.value = Math.max(sq.t === 'plot' ? K.star3Cost : sq.base, sq.value - 300);
        refresh();
      }),
      btn('Build a 3-Star Shop', () => {
        const plot =
          G.nodes.find((n) => n.t === 'plot' && (!n.b || n.owner === cur().id)) ??
          G.nodes.find((n) => n.t === 'plot');
        if (!plot) return hud.tick('This board has no plots (Easy rules).');
        if (plot.b !== 'star3') plot.value = K.star3Cost;
        plot.owner = cur().id;
        plot.b = 'star3';
        board.ring(plot.id, '#ffd166', true);
        refresh();
      }),
    );
  }

  // Sound effects, music and the volume settings.
  {
    const s = addSection('sound', 'Sound', 'Tap the page once first: browsers only play sound after a tap.');
    sub(s, 'Money');
    // The money sounds side by side: the classic set the game plays (see MONEY_SOUNDS in
    // audio.ts) and the metallic coin set tried before.
    row(
      s,
      btn('Money in', () => sound.play('coin')),
      btn('Money spent', () => sound.play('pay')),
      btn('Money lost', () => sound.play('coinLose')),
    );
    row(
      s,
      btn('Coin clinks: in', () => sound.play('coinGet')),
      btn('Coin clinks: spent', () => sound.play('coinSpend')),
      btn('Coin clinks: lost', () => sound.play('coinDrop')),
    );
    sub(s, 'Sound effects');
    row(s, ...SFX_NAMES.map((n) => btn(n, () => sound.play(n))));
    sub(s, 'Music');
    row(
      s,
      ...(Object.keys(TRACK_NAMES) as Track[]).map((t) =>
        btn(`Music: ${TRACK_NAMES[t]}`, () => sound.music(t)),
      ),
      btn('Stop music', () => sound.music(null)),
    );
    row(
      s,
      btn('Music pop-up', () => hud.musicBtn.click()),
    );
    s.append(soundControls());
  }

  // Full screens: the main menu and game setup open over the lab with a way back.
  {
    const s = addSection(
      'screens',
      'Menus & online',
      'Opens over the lab. Buttons on the screen report here.',
    );
    const overlay = (open: (holder: HTMLElement, done: (msg: string) => void) => () => void) => {
      const holder = h('div', { class: 'lab-screen' });
      root.append(holder);
      let close = () => {};
      const done = (msg: string) => {
        close();
        holder.remove();
        hud.tick(msg);
      };
      close = open(holder, done);
      holder.append(
        h(
          'button',
          { class: 'btn small lab-back', onclick: () => done('Closed the screen.') },
          'Back to UI Lab',
        ),
      );
    };
    /**
     * Game setup with a stand-in room: `friends` joined players arrive after a moment (-1: no
     * connection, so no join code).
     */
    const setup = (friends: number, mode: 'normal' | 'teams' = 'normal') =>
      overlay((holder, done) => {
        const listeners = new Set<() => void>();
        let seats: LobbySeat[] = [];
        const remotes: LobbySeat[] = [];
        const room: SetupRoom = {
          code: 'KQZD',
          get joined() {
            return seats.filter((x) => x.kind === 'remote').length;
          },
          // Teams: every seat's team settled from what it asked for, as the real room does.
          lobby: () => {
            const teams = teamColors(
              seats.map((x) => x.team),
              seats.map((x, i) => x.color ?? i),
            );
            const shown = mode === 'teams' ? seats.map((x, i) => ({ ...x, team: teams[i] })) : seats;
            return { boardName: '', rules: 'standard' as const, target: 0, roundCap: 0, mode, seats: shown };
          },
          setSeatTeam(i: number, team: number) {
            if (seats[i]) seats[i].team = team;
            listeners.forEach((f) => f());
          },
          clearReady() {
            for (const x of seats) if (x.kind === 'remote') x.ready = false;
            listeners.forEach((f) => f());
          },
          configure(locals: LocalSeat[], bots: LocalSeat[]) {
            seats = [
              ...locals.map((l, i) => ({
                kind: i ? ('local' as const) : ('host' as const),
                ...l,
                online: true,
              })),
              ...remotes,
              ...bots.map((b) => ({ kind: 'cpu' as const, ...b, online: true })),
            ].slice(0, maxSeats(mode));
            listeners.forEach((f) => f());
          },
          setSettings: () => {},
          setStarting: () => {},
          kick(i: number) {
            remotes.splice(remotes.indexOf(seats[i]), 1);
            seats = seats.filter((_, k) => k !== i);
            listeners.forEach((f) => f());
          },
          onChange(f: () => void) {
            listeners.add(f);
            return () => listeners.delete(f);
          },
          seatConfigs: () => [],
          leave: () => {},
        };
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        return setupScreen(
          holder,
          {
            onStart: (o, online) =>
              done(
                `Setup: start ${online ? 'online' : 'on this device'} on ${o.board?.name} with ${o.seats.length || seats.length} players.`,
              ),
            onBack: () => done('Setup: back to menu.'),
          },
          async () => {
            await wait(700);
            if (friends < 0) return null;
            for (let k = 0; k < friends; k++) {
              const p = G.players[k + 1];
              remotes.push({ kind: 'remote', name: p.name, look: p.ch, online: true });
            }
            // The friends tap Ready a little later, one after the other.
            remotes.forEach((r, k) =>
              setTimeout(
                () => {
                  r.ready = true;
                  listeners.forEach((f) => f());
                },
                2500 + k * 1500,
              ),
            );
            return room;
          },
          mode,
        );
      });
    /** The locked game setup a player who joined sees (`teams`: a teams game). */
    const joinedGame = (teams: boolean) =>
      overlay((holder, done) => {
        const looks = G.players.map((p) => p.ch);
        const lobby: LobbyInfo = {
          boardName: 'Town',
          board: BUILT_IN_BOARDS[0],
          rules: 'standard',
          target: 7000,
          roundCap: 30,
          plots: 'some',
          ...(teams ? { mode: 'teams' as const } : {}),
          seats: [
            { kind: 'host', name: 'Rosa', look: looks[0], color: 0, team: 0, online: true, ready: true },
            { kind: 'remote', name: 'Milo', look: looks[1], color: 1, team: 0, online: true, ready: false },
            {
              kind: 'cpu',
              name: 'Bram',
              look: looks[2],
              color: 2,
              level: 'master',
              team: 1,
              online: true,
              ready: true,
            },
            // Teams: a full team (tapping it shows that only the host can move you there).
            ...(teams
              ? [
                  {
                    kind: 'cpu' as const,
                    name: 'Ivo',
                    look: looks[3] ?? null,
                    color: 3,
                    level: 'easy' as const,
                    team: 1,
                    online: true,
                    ready: true,
                  },
                ]
              : []),
            { kind: 'open', name: '', look: null, online: false },
          ],
        };
        const view = guestSetup(
          holder,
          {
            code: 'KQZD',
            seat: 1,
            lobby,
            setLook: (id) => {
              lobby.seats[1].look = id;
              view.update();
            },
            setColor: (color) => {
              lobby.seats[1].color = color;
              view.update();
            },
            // As the host does: a full team refuses the move.
            setTeam: (team) => {
              const full =
                lobby.seats.filter((q, i) => i !== 1 && q.kind !== 'open' && q.team === team).length >= 2;
              if (!full) lobby.seats[1].team = team;
              view.update();
            },
            setName: (name) => {
              lobby.seats[1].name = name.trim().slice(0, 12) || lobby.seats[1].name;
              view.update();
            },
            // Everyone else is ready here, so tapping Ready shows the "Starting..." state.
            setReady: (on) => {
              lobby.seats[1].ready = on;
              lobby.starting = on;
              view.update();
            },
            leave: () => {},
          },
          { onBack: () => done('Joined game: Leave pressed.') },
        );
        return view.close;
      });
    const menu = (withSave: boolean, guest = false) =>
      overlay((holder, done) => {
        // The rejoin button reads this device's last guest game; a sample one is shown here.
        const had = loadGuest();
        if (guest) saveGuest('KQZD', G.players[1].name);
        const close = mainMenu(
          holder,
          {
            onPlay: (mode) => done(`Main menu: Play pressed (${mode}).`),
            onJoin: (code) => done(`Main menu: Join ${code} pressed.`),
            onContinue: () => done('Main menu: Continue pressed.'),
            onRejoin: (g) => done(`Main menu: Rejoin room ${g.code} as ${g.name} pressed.`),
            onCollection: () => done('Main menu: Board collection pressed.'),
          },
          withSave ? { state: cloneState(G), savedAt: Date.now() - 12 * 60000 } : null,
        );
        if (guest) {
          if (had) saveGuest(had.code, had.name);
          else clearGuest();
        }
        return close;
      });
    sub(s, 'Main menu & pop-ups');
    row(
      s,
      btn('Main menu (saved game)', () => menu(true)),
      btn('Main menu (no save)', () => menu(false)),
      btn('Board collection', () =>
        overlay((holder, done) =>
          openCollection(holder, {
            onBack: () => done('Board collection: Back pressed.'),
            onView: (b) => done(`Board collection: view ${b.name}.`),
            onNew: () => done('Board collection: New board pressed.'),
          }),
        ),
      ),
      btn('Main menu (rejoin offer)', () => menu(false, true)),
      btn('Main menu (save + rejoin)', () => menu(true, true)),
      btn("What's new", () => openWhatsNew(document.body)),
      btn('Credits', () => openCredits(document.body)),
      btn('Character picker', async () => {
        // Rosa and Milo have the first two characters and colors, so those show as taken.
        let color = 2;
        const id = await pickCharacter({
          current: CHARACTERS[2].id,
          taken: new Map([
            [CHARACTERS[0].id, 'Rosa'],
            [CHARACTERS[1].id, 'Milo'],
          ]),
          color: PLAYER_COLORS[2],
          colors: {
            current: 2,
            taken: new Map([
              [0, 'Rosa'],
              [1, 'Milo'],
            ]),
            pick: (c) => (color = c),
          },
        });
        result('Character picker', `${id ?? 'no character change'}, color ${color + 1}`);
      }),
      btn('Player card', () => openPlayerCard(document.body, () => {})),
      // Game setup's edit pop-up (tapping a name plate in the seat bar), for a player and a bot.
      btn('Edit player pop-up', () =>
        editSeat({
          title: 'Your player',
          look: cur().ch,
          taken: new Map(G.players.filter((q) => q !== cur()).map((q) => [q.ch, q.name])),
          onLook: (id) => hud.tick(`Edit: character ${id}`),
          color: cur().color,
          colors: { taken: new Map(), pick: (c) => hud.tick(`Edit: color ${c + 1}`) },
          name: { value: cur().name, set: (v) => hud.tick(`Edit: name ${v}`) },
          actions: [{ label: 'Remove player', danger: true, act: () => hud.tick('Edit: remove') }],
        }),
      ),
      btn('Edit bot pop-up', () =>
        editSeat({
          title: 'Edit bot',
          look: cur().ch,
          taken: new Map(),
          onLook: (id) => hud.tick(`Edit: character ${id}`),
          color: cur().color,
          colors: { taken: new Map(), pick: (c) => hud.tick(`Edit: color ${c + 1}`) },
          level: { value: 'normal', set: (lv) => hud.tick(`Edit: level ${lv}`) },
          actions: [{ label: 'Remove bot', danger: true, act: () => hud.tick('Edit: remove') }],
        }),
      ),
    );
    sub(s, 'Game setup');
    row(
      s,
      btn('Game setup', () => setup(0)),
      btn('Game setup (friend joined)', () => setup(1)),
      btn('Game setup (offline)', () => setup(-1)),
      // The "New game" pop-up after Play: pick Normal or Teams.
      btn('Mode picker (after Play)', async () =>
        result('Mode', (await pickMode(document.body)) ?? 'cancelled'),
      ),
      // Game setup after picking Teams.
      btn('Teams setup', () => setup(0, 'teams')),
      btn('Joined game (locked setup)', () => joinedGame(false)),
      // Teams: the joined player (Milo) changes their own team with the chip on their seat.
      btn('Joined teams game (locked setup)', () => joinedGame(true)),
    );
    /**
     * The host's Continue game screen for a saved game: the host, a friend who is back, a friend
     * not back yet, then bots. `teams`: the same players in two teams of two (and a bot alone).
     */
    const continueSaved = (teams: boolean) =>
      overlay((holder, done) => {
        const lobby = () => ({
          boardName: G.boardName ?? 'Town',
          board: labBoard() === 'portals' ? portalTown() : BUILT_IN_BOARDS.find((b) => b.id === labBoard()),
          mode: teams ? ('teams' as const) : ('normal' as const),
          plots: G.plots,
          stocks: G.stocks,
          rules: G.rules,
          target: G.target,
          roundCap: G.roundCap,
          seats: G.players.map((p, i) => ({
            kind: i === 0 ? ('host' as const) : i <= 2 ? ('remote' as const) : ('cpu' as const),
            name: p.name,
            look: p.ch,
            online: i !== 2,
            color: p.color,
            ...(teams ? { team: [0, 2, 0, 2, 4][i] } : {}),
          })),
        });
        return resumeLobby(
          holder,
          { code: 'KQZD', lobby, onChange: () => () => true },
          'KQZD',
          {
            onResume: () => done('Resume game pressed.'),
            onBack: () => done('Back pressed.'),
          },
          G.round,
        );
      });
    sub(s, 'Online');
    row(
      s,
      btn('Online: continue saved game', () => continueSaved(false)),
      btn('Online: continue saved teams game', () => continueSaved(true)),
    );
  }

  // Log, market and results
  {
    let s = addSection('panels', 'Log, menus & results');
    sub(
      s,
      'Game log',
      // The log's look (remembered on this device), shown at once.
      toggle(
        'Log style',
        ['Stacked', 'Panel'],
        () => (logStyle() === 'stack' ? 0 : 1),
        (i) => {
          try {
            localStorage.setItem(LOG_STYLE_KEY, i ? 'panel' : 'stack');
          } catch {
            /* private mode: no switch */
          }
          hud.toggleLog(false);
          hud.toggleLog(true);
        },
      ),
    );
    row(
      s,
      btn('Game log', () => hud.toggleLog()),
      btn('Log: venture card pop-up', () => hud.showCard('allClose')),
      // Teams wording: the card pop-up as a Teams game shows it.
      btn('Log: venture card pop-up (Teams)', () => {
        const mode = G.mode;
        G.mode = 'teams';
        hud.showCard('giveAll30');
        G.mode = mode;
      }),
      btn('Log: landing and purchase', async () => {
        const p = G.players[G.order[G.turn]];
        const sq = G.nodes.find((n) => n.t === 'shop')!;
        await game.log(`${p.name} rolled a 4.`, p.id, 'move', [], { action: 'roll' });
        await game.logArrival(p, sq);
        await game.log(`${p.name} bought a shop for ${sq.value}G.`, p.id, 'property', [], { sq: sq.id });
        refresh();
        hud.toggleLog(true);
      }),
      btn('Log: lines typing in', async () => {
        // Opens the log, then a waiting line and new entries arrive one at a time: each types in
        // and the log slides up to make room.
        const p = G.players[G.order[G.turn]];
        const sq = G.nodes.find((n) => n.t === 'shop')!;
        hud.toggleLog(true);
        const pause = () => new Promise((r) => setTimeout(r, 900));
        hud.status(`${p.name} is deciding...`, 'wait');
        await pause();
        await game.log(`${p.name} rolled a 5.`, p.id, 'move', [], { action: 'roll' });
        hud.refreshLog();
        await pause();
        hud.status(`${p.name} is moving...`, 'move');
        await pause();
        await game.logArrival(p, sq);
        hud.refreshLog();
        await pause();
        await game.log(`${p.name} bought a shop for ${sq.value}G.`, p.id, 'property', [], { sq: sq.id });
        refresh();
        hud.refreshLog();
      }),

      btn('Log: play a turn', async () => {
        // A whole turn arrives in the open log one event at a time, the way a game feeds it:
        // waiting lines, a roll, a landing, a purchase, a venture card with what it did nested
        // beneath it, then the next player's turn starting in a new box.
        hud.toggleLog(true);
        await playLogTurn(1000);
      }),
      btn('Log: several lines at once', async () => {
        // Three lines in one go: they should come in one after another, not all together.
        hud.toggleLog(true);
        const p = G.players[G.order[G.turn]];
        const sq = G.nodes.find((n) => n.t === 'shop')!;
        await game.log(`${p.name} rolled a 2.`, p.id, 'move', [], { action: 'roll' });
        await game.logArrival(p, sq);
        await game.log(`${p.name} paid 40G.`, p.id, 'money', [], { sq: sq.id });
        refresh();
        hud.refreshLog();
      }),
      btn('Log: long turn (full size)', async () => {
        // A turn with more entries than fit: its full-size button shows beside "Turn N".
        hud.toggleLog(true);
        const p = G.players[G.order[G.turn]];
        const shops = G.nodes.filter((n) => n.t === 'shop');
        for (let i = 0; i < 9; i++) {
          const sq = shops[i % shops.length];
          await game.log(`${p.name} rolled a ${1 + (i % 6)}.`, p.id, 'move', [], { action: 'roll' });
          await game.logArrival(p, sq);
          await game.log(`${p.name} paid ${20 + i * 10}G.`, p.id, 'money', [], { sq: sq.id });
        }
        refresh();
        hud.refreshLog();
      }),
    );
    sub(s, 'Game menu & auctions');
    row(
      s,
      btn('Game menu', () => hud.toggleMenu(true)),
      btn('Quit confirm', () => hud.confirmQuit()),
      btn('Room code button', () => hud.setRoom('KQZD', inviteURL('KQZD'))),
      btn('Live auction', async () => {
        // The real live auction: you bid in the action bar, the others are CPUs.
        const sq = G.nodes.find((n) => n.t === 'shop')!;
        const bidders = G.players.map((q) => q.id);
        const step = Math.max(K.auctionStepMin, Math.round(sq.value * K.auctionStep));
        const req = {
          kind: 'auction' as const,
          pid: cur().id,
          sq: sq.id,
          seller: -1,
          opening: sq.value,
          step,
          bidders,
        };
        const view = new AuctionView(hud, G, sq.id, -1, sq.value, step, bidders);
        const live = new LiveAuction(G, req, view, {
          cpu: (pid) => pid !== cur().id,
          anyPerson: true,
          speed: 1,
        });
        view.openBar([cur().id], (pid, act) => live.act(pid, act));
        sound.music('auction');
        const ans = await live.run();
        view.closeBar();
        await view.end(ans.winner, ans.price, 3000);
        sound.music(null);
      }),
      btn('Live auction (two players here)', async () => {
        // Two people on this device bid side by side; the others are CPUs.
        const sq = G.nodes.find((n) => n.t === 'shop')!;
        const bidders = G.players.map((q) => q.id);
        const here = [cur().id, (cur().id + 1) % G.players.length];
        const step = Math.max(K.auctionStepMin, Math.round(sq.value * K.auctionStep));
        const req = {
          kind: 'auction' as const,
          pid: cur().id,
          sq: sq.id,
          seller: -1,
          opening: sq.value,
          step,
          bidders,
        };
        const view = new AuctionView(hud, G, sq.id, -1, sq.value, step, bidders);
        const live = new LiveAuction(G, req, view, {
          cpu: (pid) => !here.includes(pid),
          anyPerson: true,
          speed: 1,
        });
        view.openBar(here, (pid, act) => live.act(pid, act));
        sound.music('auction');
        const ans = await live.run();
        view.closeBar();
        await view.end(ans.winner, ans.price, 3000);
        sound.music(null);
      }),
    );
    sub(
      s,
      'Info pages & stocks',
      toggle(
        'Stock system',
        ['Dynamic', 'Classic'],
        () => (G.stocks === 'classic' ? 1 : 0),
        (i) => {
          G.stocks = i ? 'classic' : 'dynamic';
          hud.toggleInfo('stocks');
        },
      ),
    );
    row(
      s,
      btn('Info: game page', () => hud.toggleInfo('game')),
      btn('Info: stocks page', () => hud.toggleInfo('stocks')),
      btn('Info: properties page', () => hud.toggleInfo('props')),
      btn('Stocks: teams game', () => {
        // Teammates side by side in turn order, as Team cards does, sharing their shares.
        G.mode = 'teams';
        G.sharedCash = true;
        G.order.forEach((id, i) => {
          const p = G.players[id];
          const lead = G.players[G.order[i - (i % 2)]];
          p.team = Math.floor(i / 2);
          p.color = lead.color;
          p.shares = [...lead.shares];
        });
        refresh();
        hud.toggleInfo('stocks');
      }),
      btn('Stocks: Partners', () => {
        // Teams in turn order, but each teammate keeps their own cash and shares (Partners).
        G.mode = 'teams';
        G.sharedCash = false;
        G.ownWallets = true;
        G.order.forEach((id, i) => {
          const p = G.players[id];
          p.team = Math.floor(i / 2);
          p.color = G.players[G.order[i - (i % 2)]].color;
        });
        refresh();
        hud.toggleInfo('stocks');
      }),
      btn('Shaken district', () => {
        G.stocks = 'dynamic';
        const m = market(G);
        m.cut[0] = Math.min(1 - K.confMin, m.cut[0] + 0.18);
        hud.toggleInfo('stocks');
      }),
      btn('Stocks lab', () => {
        location.hash = '#stocks-lab';
        location.reload();
      }),
    );
    sub(s, 'Results');
    row(
      s,
      btn('Results screen', () => {
        const R = cloneState(G);
        R.over = true;
        R.winner = ranking(R)[0].id;
        R.endReason = `Reached the ${R.target}G target`;
        showResults(hud, R, () => hud.modalLayer.lastElementChild?.remove());
      }),
      // Teams: three teams (a pair and two solo players) on the podium, with team stats.
      btn('Results screen (teams)', () => {
        const R = cloneState(G);
        R.over = true;
        R.mode = 'teams';
        R.sharedCash = true;
        R.sharedSuits = true;
        const [a, b, ...rest] = R.order.map((id) => R.players[id]);
        for (const [t, p] of [a, b, ...rest].entries()) p.team = Math.max(0, t - 1);
        // Teammates share one color, wallet and shares, and so one net worth each round.
        b.color = a.color;
        b.cash = a.cash;
        b.shares = a.shares.slice();
        for (const row of R.hist) row[b.id] = row[a.id];
        R.winner = a.id;
        R.endReason = `Reached the ${R.target}G team goal`;
        showResults(hud, R, () => hud.modalLayer.lastElementChild?.remove());
      }),
      btn('Results screen (one bankrupt)', () => {
        const R = cloneState(G);
        R.over = true;
        R.players[R.players.length - 1].bankrupt = true;
        R.winner = ranking(R)[0].id;
        R.endReason = `${R.players[R.players.length - 1].name} went bankrupt`;
        showResults(hud, R, () => hud.modalLayer.lastElementChild?.remove());
      }),
    );
    sub(
      s,
      'Lab tools',
      // The Lab's board: Town with portal links (square) or Twin Lakes (hex). Reloads the Lab.
      toggle(
        'Lab board',
        ['Square', 'Hex'],
        () => (labBoard() === 'portals' ? 0 : 1),
        (i) => {
          if ((labBoard() === 'portals' ? 0 : 1) === i) return;
          try {
            localStorage.setItem(LAB_BOARD_KEY, i ? 'hex' : 'square');
          } catch {
            // Storage blocked: stay on this board.
          }
          location.reload();
        },
      ),
    );
    row(
      s,
      btn('Play 4 more CPU turns', async () => {
        hud.tick('Playing 4 CPU turns...');
        const cpus = G.players.map((p) => p.cpu);
        await playSample(G, 4);
        G.players.forEach((p, i) => (p.cpu = cpus[i]));
        board.setState(G);
        setActive(G.order[G.turn]);
        hud.tick(`Now round ${G.round}.`);
      }),
      btn('New sample game', () => location.reload()),
    );
    s = addSection('builder', 'Board builder', 'Opens over the Lab, with a Back button.');
    row(
      s,
      // The board builder opened over the Lab in a few useful states.
      ...(
        [
          ['Board builder', null],
          ['Board builder: Town', null],
          ['Board viewer: Town', null],
          ['Board builder: Crossgate Gardens', null],
          ['Board builder: Prism Junction', null],
          ['Board builder: Return Ridge', null],
          ['Board builder: Problems', '.ed-info > button'],
          ['Board builder: Board settings', '.ed-info > button'],
          ['Board builder: Buildings', '.ed-tool-button[aria-label="Draw"]'],
          ['Board builder: Draw', '.ed-tool-button[aria-label="Draw"]'],
          ['Board builder: Districts', '.ed-tool[data-tool="districts"]'],
          ['Board builder: Move', '.ed-tool-button[aria-label="Move"]'],
          ['Board builder: Pan', '.ed-tool-button[aria-label="Pan"]'],
          ['Board builder: Links', '.ed-tool-button[aria-label="Links"]'],
          ['Board builder: Warps and portals', null],
        ] as const
      ).map(([label, press]) =>
        btn(label, () => {
          const holder = h('div', { class: 'lab-screen' });
          root.append(holder);
          const start =
            label === 'Board builder'
              ? null
              : label.endsWith('Warps and portals')
                ? (BUILT_IN_BOARDS.find((b) => b.squares.some((s) => s.t === 'warp')) ?? null)
                : (BUILT_IN_BOARDS.find((b) => label.endsWith(`: ${b.name}`)) ?? BUILT_IN_BOARDS[0]);
          const preview = label.endsWith('Problems') && start ? structuredClone(start) : start;
          if (label.endsWith('Problems') && preview) {
            const property = preview.squares.find((s) => s.t === 'shop');
            if (property) {
              property.t = 'venture';
              delete property.d;
            }
            const special = preview.squares.find((s) => s.t === 'venture' && s !== property);
            if (special) {
              special.t = 'warp';
              delete special.link;
            }
          }
          const close = openEditor(
            holder,
            preview,
            {
              onExit: () => holder.remove(),
              onPlay: () => {
                holder.remove();
                hud.tick('Board builder test play pressed.');
              },
            },
            { view: label.startsWith('Board viewer') },
          );
          if (label === 'Board builder: Districts')
            holder.querySelector<HTMLButtonElement>('.ed-tool-button[aria-label="Draw"]')?.click();
          if (press) holder.querySelector<HTMLButtonElement>(press)?.click();
          holder.append(
            h(
              'button',
              {
                class: 'btn small lab-back',
                onclick: () => {
                  close();
                  holder.remove();
                },
              },
              'Back to UI Lab',
            ),
          );
        }),
      ),
      btn('Open board editor', () => {
        location.hash = '#editor';
        location.reload();
      }),
    );
  }

  // Every use of the action bar in one place: each control runs the same scenario as its
  // control elsewhere in the Lab (so there is one copy of each), grouped by what the bar is doing.
  {
    const s = addSection(
      'allbar',
      'Every action bar use',
      'Each scenario that fills the action bar, plus the pop-ups that take it over.',
    );
    /** The Lab's own control with this label (outside this section), tapped for real. */
    const same = (label: string, as = label) =>
      btn(as, () => {
        const orig = [...body.querySelectorAll<HTMLButtonElement>('.lab-row > button')].find(
          (b) => b.textContent === label && !s.contains(b),
        );
        if (!orig) return hud.tick(`No control called "${label}".`);
        orig.click();
      });
    const group = (title: string, labels: string[]) => {
      sub(s, title);
      for (let i = 0; i < labels.length; i += 4) row(s, ...labels.slice(i, i + 4).map((l) => same(l)));
    };
    group('Turn & moving', [
      'Turn prompt',
      'Path choice (roll 4)',
      'Path choice (watching)',
      'Pick any square',
      'Roll and choose where to land',
      'Taxi / fly anywhere (no highlights)',
      'Cannon target',
      'Motel stop',
      'Team dice tray',
      'Team dice tray (teammate watching)',
      'Pass the device',
    ]);
    group('Shops', [
      'Buy prompt',
      'Circus upgrade',
      'Bid prompt',
      'Build',
      'Renovate',
      'Invest',
      'No shops to invest in',
      'Buyout (5x)',
      'Hostile takeover (venture card)',
      'Swap target',
      'Debt',
    ]);
    group('Stocks', [
      'Buy stock',
      'Buy stock (shaken district)',
      'Buy stock (10% off)',
      'Sell stock',
      'Sell stock (20% above)',
      'Gift shares (venture card)',
      'Bull market (venture card)',
      'Bear market (venture card)',
    ]);
    group('Trades & auctions', [
      'Propose trade',
      'Propose team trade',
      'Trade offer received',
      'Teammate trade offer',
      'Auction a property',
      'Live auction',
      'Live auction (two players here)',
    ]);
    group('Venture & arcade', [
      'Venture grid (play)',
      'Venture (CPU view)',
      'Lucky Reels',
      'Memory Blocks',
      'Coin Derby',
      'Lucky Wheel',
      'Treasure Split',
    ]);
    group('Status line', [
      'Status: last action',
      'Status: waiting on',
      'Status icons: play all',
      'Action lifecycle',
      'Turn handoff',
      'Repeated status text',
      'Action bar: too many choices',
      'Action bar resize test',
    ]);
    // Pop-ups that put their own bar (and tab) in place of the game's, and ones that leave it be.
    sub(s, 'Pop-ups over the bar');
    row(
      s,
      same('Info: player page'),
      same('Team page (teams mode)'),
      btn('Info: show a shop on the board', () => {
        const mine = G.nodes.find((q) => q.owner === cur().id) ?? G.nodes.find((q) => q.owner >= 0);
        if (!mine) return hud.tick('Nobody owns a shop yet.');
        if (hud.infoPage !== cur().id) hud.toggleInfo(cur().id);
        window.setTimeout(() => hud.findOnBoard(mine.id), 400);
      }),
      btn('Player page over a choice', async () => {
        const sq = G.nodes.find((q) => q.t === 'shop')!;
        const choice = hud.prompt(
          askFacts(`Buy this ${shortName(G, sq)}?`, [
            ['Rivals pay', fmt(feeIfOwned(G, sq.id, cur().id))],
            keepRow(cur(), sq.value),
          ]),
          [
            { label: 'Buy', sub: `Price ${fmt(sq.value)}`, value: true, main: true },
            { label: 'Pass', value: false, secondary: true },
          ],
          cur().color,
          'property',
        );
        window.setTimeout(() => hud.toggleInfo(cur().id), 700);
        result('Player page over a choice', await choice);
      }),
    );
    // The growing action bar only shows on small screens; this tries it on any screen.
    row(
      s,
      btn('Growing bar on any screen', () => {
        growTest.any = !growTest.any;
        hud.updateGrow();
        hud.tick(
          growTest.any ? 'Pop-ups now grow out of the bar on this screen.' : 'Back to the usual size rule.',
        );
      }),
    );
    row(s, same('Info: game page'), same('Info: stocks page'), same('Info: properties page'), same('Guide'));
    row(s, same('Game menu'), same('Game log'));
  }

  // A link to a section (from the dev menu) opens its tab.
  const linked = section ? LAB_TABS.find((t) => t.sections.includes(section)) : undefined;
  if (linked) tab = linked.id;
  // Each category shows how many controls it has; ones with recently changed controls get a dot.
  for (const b of rail.querySelectorAll<HTMLElement>('.lab-cat')) {
    const t = LAB_TABS.find((x) => x.id === b.dataset.tab)!;
    const secs = t.sections.map((id) => sections.get(id)).filter((x): x is HTMLElement => !!x);
    const n =
      t.id === 'new'
        ? body.querySelectorAll('.lab-row > [data-new], .lab-toggle[data-new]').length
        : secs.reduce((sum, x) => sum + x.querySelectorAll('.lab-row > button').length, 0);
    b.querySelector('.lab-cat-n')!.textContent = n ? String(n) : '';
    const hasNew = secs.some((x) => x.querySelector('[data-new]'));
    b.classList.toggle('has-new', hasNew || t.id === 'new');
  }
  filter();
  if (section) {
    const el = sections.get(section);
    if (el) {
      el.classList.add('flash');
      requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
    }
  }
}
