/**
 * Start-up and screen routing. Loads the art, checks for a newer build, then opens the screen the
 * address asks for (#ui-lab, #stocks-lab, #editor, an invite link) or the main menu, and wires
 * the screens together: menu -> setup -> game, hosting, joining, resuming and the board editor.
 */
import {
  K,
  cloneState,
  newGame,
  type BoardDef,
  type GameMode,
  type GameState,
  type MatchOptions,
} from '@aa/engine';
import { sound } from './audio';
import { boardForPlay, getBoard } from './boardstore';
import { HotSeat } from './host';
import { irisToGame } from './game-opening';
import { checkForUpdate } from './update';
import { installCoins } from './coins';
import { loadCoinArt } from './icons';
import { loadDieArt } from './dice-art';
import { keepFiles } from './keep-files';
import { keepViewportFull } from './viewport';
import { installScrollFades } from './ui/scroll-fade';
import type { GuestEvents, GuestRoom } from './net/guestroom';
import type { HostRoom } from './net/hostroom';
import { cleanCode, type StartInfo } from './net/protocol';
import { h } from './ui/dom';
import { keepName, resumeLobby, savedName } from './ui/online';
import { clearGuest, guestInGame, loadGuest, saveGuest, setGuestInGame, type SaveInfo } from './save';
import { freeCharacter, loadCharacters, shuffledCharacters } from './sprites';
import { loadMenuProps, loadProps } from './props';
import { installVersionChip } from './ui/devmenu';
import { IS_DEV_BUILD } from './build';
import type { EditorOptions } from './ui/editor';
import { openCollection } from './ui/collection';
import { mainMenu, type MenuOptions } from './ui/menu';
import { enterScreen, swapScreen } from './ui/screen-swap';
import { guestSetup, randomName, setupScreen } from './ui/start';
import { loadProfile } from './profile';
import './fonts.css';
import './style.css';

const app = document.getElementById('app')!;

/**
 * Settles once the board's art is here (see the bottom of this file). The menu opens before it;
 * every other screen waits for it.
 */
let artReady: Promise<void> = Promise.resolve();

function showStart(opts: MenuOptions = {}) {
  // Leaving the menu waits for the art, once (a second tap meanwhile does nothing more).
  let leaving = false;
  const leave = (go: () => void) => {
    if (leaving) return;
    leaving = true;
    void artReady.then(go);
  };
  const close = mainMenu(
    app,
    {
      onPlay(mode) {
        leave(() =>
          swapScreen(app, () => {
            close();
            showSetup(mode);
          }),
        );
      },
      onJoin(code, name) {
        leave(() => {
          close();
          void joinGame(code, name || loadProfile().name || savedName() || randomName());
        });
      },
      onContinue(save) {
        leave(() => {
          close();
          // Every saved game reopens as a room, so friends can join (or rejoin) before it resumes.
          void resumeOnline(save);
        });
      },
      onRejoin(g) {
        leave(() => {
          close();
          void joinGame(g.code, g.name);
        });
      },
      onCollection() {
        leave(() =>
          swapScreen(app, () => {
            close();
            showCollection();
          }),
        );
      },
    },
    undefined,
    opts,
  );
  enterScreen(app);
}

/**
 * Game setup. It opens a room with a join code straight away: if friends join, starting plays
 * online with them; if not, it is a game on this device and the room closes. `mode` was picked
 * after Play on the main menu (Normal or Teams).
 */
function showSetup(mode: GameMode) {
  let room: HostRoom | null = null;
  const close = setupScreen(
    app,
    {
      onStart(opts, online) {
        const departing = app.querySelector<HTMLElement>('.setup');
        close();
        // The circle wipe starts first, so the new game waits for it to open.
        irisToGame(departing);
        const G = newGame({ ...opts, ...(opts.board ? { board: boardForPlay(opts.board) } : {}) });
        if (online && room) startHosted(room, G);
        else play(G, showStart, true, true, opts.board);
      },
      onBack() {
        swapScreen(app, () => {
          close();
          showStart();
        });
      },
    },
    async () => {
      try {
        // The networking code loads when the setup screen opens, after the menu has shown.
        const { HostRoom } = await import('./net/hostroom');
        room = await HostRoom.open('Host', freeCharacter([]));
        return room;
      } catch {
        room = null;
        return null;
      }
    },
    mode,
  );
  enterScreen(app);
}

/**
 * The settings for a rematch of a finished game: the same players (names, characters, colors,
 * CPUs and their levels; their play styles are rolled again), board, rules, goal, plots and
 * stocks, with a new seed. Null when the board can't be found (a test play from the builder
 * passes it in).
 */
function rematchOptions(G: GameState, board?: BoardDef): MatchOptions | null {
  const def = board ?? getBoard(G.boardId);
  if (!def) return null;
  const teams = G.mode === 'teams';
  return {
    rules: G.rules,
    target: G.target,
    ...(teams ? { mode: 'teams' as const } : {}),
    roundCap: G.roundCap,
    plots: G.plots,
    stocks: G.stocks,
    ...(G.weightedDie ? { weightedDie: true } : {}),
    ...(G.ownWallets ? { teamMoney: 'own' as const } : {}),
    board: boardForPlay(def),
    seats: G.players.map((p) => ({
      name: p.name,
      cpu: p.cpu,
      ch: p.ch,
      color: p.color,
      ...(p.cpu ? { level: p.cpuLevel ?? 'normal' } : {}),
      ...(p.team != null ? { team: p.team } : {}),
    })),
  };
}

/** Run a hosted online game on this device. */
function startHosted(room: HostRoom, G: ReturnType<typeof newGame>) {
  room.begin(G, true);
  const game = new HotSeat(
    app,
    G,
    () => {
      room.leave();
      showStart();
    },
    true,
    room,
    true,
  );
  room.onNotice = (text) => game.hud.banner(text, '#ffd166', 3500);
  hostRematch(room, game);
  void game.start();
}

/**
 * The host's Play again: a new game with everyone still in the room, sent to them like the first
 * one (guests still on the results screen go straight into it; anyone who left is played by a
 * CPU until they rejoin with the code).
 */
function hostRematch(room: HostRoom, game: HotSeat) {
  game.onRematch = (G) => {
    const opts = rematchOptions(G);
    if (!opts) return;
    game.destroy();
    startHosted(room, newGame(opts));
  };
}

/** Reopen a saved online game: the same room code, and friends rejoin before the host resumes. */
async function resumeOnline(save: SaveInfo) {
  const wait = h('div', { class: 'net-wait' }, h('span', { class: 'spinner' }), 'Reopening the room...');
  app.append(wait);
  let room: HostRoom;
  try {
    const { HostRoom } = await import('./net/hostroom');
    room = await HostRoom.reopen(save);
  } catch (err) {
    wait.remove();
    if (save.online) {
      window.alert(`${(err as Error).message} The game is still saved; try Continue again.`);
      showStart();
    } else {
      // No connection: a game from one device simply continues on this device.
      play(cloneState(save.state));
    }
    return;
  }
  wait.remove();
  const close = resumeLobby(
    app,
    room,
    save.online?.code ?? '',
    {
      onResume() {
        close();
        room.begin(room.game!);
        const game = new HotSeat(
          app,
          room.game!,
          () => {
            room.leave();
            showStart();
          },
          true,
          room,
        );
        room.onNotice = (text) => game.hud.banner(text, '#ffd166', 3500);
        hostRematch(room, game);
        void game.start();
      },
      onBack() {
        close();
        room.leave();
        showStart();
      },
    },
    save.state.round,
  );
}

/**
 * Join the game hosted under `code`. Until the host starts, the player sees the host's setup
 * (locked) and can change only their name and character.
 */
async function joinGame(code: string, name: string) {
  const wait = h('div', { class: 'net-wait' }, h('span', { class: 'spinner' }), `Joining ${code}...`);
  app.append(wait);
  let room: GuestRoom | null = null;
  let view: ReturnType<typeof guestSetup> | null = null;
  const closeView = () => {
    view?.close();
    view = null;
  };
  const events: GuestEvents = {
    lobby: () => view?.update(),
    start: (s) => {
      if (!room) return;
      const departing = app.querySelector<HTMLElement>('.setup');
      closeView();
      if (s.opening) irisToGame(departing);
      else departing?.remove();
      playGuest(room, s);
    },
    closed: (reason) => {
      closeView();
      clearGuest();
      showStart({ code, error: reason });
    },
    status: () => {},
    seat: () => {},
  };
  try {
    // The networking code loads only when someone plays online.
    const { GuestRoom } = await import('./net/guestroom');
    room = await GuestRoom.join(code, name, events);
  } catch (err) {
    wait.remove();
    const error = (err as Error).message;
    // A running game takes players back only under their player's name: ask for it.
    showStart({ code, error, askName: /name/i.test(error) ? name : undefined });
    return;
  }
  wait.remove();
  keepName(name);
  // Remembered so a reload, or the main menu later, can bring this player back in.
  saveGuest(code, name);
  // Rejoining a running game: the host sends the game right after the welcome.
  if (room.started) {
    playGuest(room, room.started);
    return;
  }
  view = guestSetup(app, room, {
    onBack() {
      closeView();
      clearGuest();
      showStart();
    },
  });
}

/** A guest's copy of the game; rebuilt from the host's turn snapshot on rejoin or resync. */
function playGuest(room: GuestRoom, first: StartInfo) {
  let game: HotSeat | null = null;
  let ended = false;
  setGuestInGame(true);
  const finish = () => {
    if (ended) return;
    ended = true;
    setGuestInGame(false);
    // A finished game can't be rejoined; one the host only paused (quit to save) can.
    if (game?.G.over) clearGuest();
    room.leave();
    game?.destroy();
    game = null;
    showStart();
  };
  const run = (s: StartInfo) => {
    game?.destroy();
    game = new HotSeat(
      app,
      cloneState(s.state),
      () => {
        game = null;
        finish();
      },
      false,
      room,
      s.opening === true,
    );
    game.seq = s.seq;
    void game.start();
  };
  room.on.start = run;
  room.on.closed = (reason) => {
    if (ended) return;
    game?.hud.banner(reason, '#e5484d', 4000);
    setTimeout(finish, 4000);
  };
  room.on.status = (text) => {
    if (text) game?.hud.banner(text, '#e5484d', 3000);
    else game?.hud.tick('Reconnected to the host.');
  };
  room.on.seat = (pid, online) => {
    const name = game?.G.players[pid]?.name ?? 'A player';
    game?.hud.tick(
      online
        ? `${name} reconnected.`
        : `${name} disconnected. A Hard CPU plays for them, in their style, for now.`,
    );
  };
  run(first);
}

function play(
  G: ReturnType<typeof newGame>,
  onExit = showStart,
  saving = true,
  opening = false,
  /** The board played on, for a rematch when it isn't in the collection (a builder test play). */
  board?: BoardDef,
) {
  const host = new HotSeat(app, G, onExit, saving, null, opening);
  // Play again: the same players, board and settings, straight into a new game.
  host.onRematch = (done) => {
    const opts = rematchOptions(done, board);
    if (!opts) return;
    host.destroy();
    play(newGame(opts), onExit, saving, true, board);
  };
  void host.start();
}

/** The board collection: back goes to the main menu; editing opens the board editor. */
function showCollection() {
  const close = openCollection(app, {
    onBack() {
      swapScreen(app, () => {
        close();
        showStart();
      });
    },
    onView(board) {
      close();
      showEditor(board, showCollection, { view: true });
    },
    onNew() {
      close();
      showEditor(null, showCollection);
    },
  });
  enterScreen(app);
}

/**
 * The board builder (its viewer with `opts.view`); leaving it goes `back` (the main menu, or the
 * collection it came from).
 */
function showEditor(board: BoardDef | null, back: () => void = showStart, opts: EditorOptions = {}) {
  sound.music('menu');
  history.replaceState(null, '', '#editor');
  // The builder is a big part of the code that most games never open: it loads when asked for.
  void import('./ui/editor').then(({ openEditor }) =>
    openEditor(
      app,
      board,
      {
        onExit() {
          history.replaceState(null, '', location.pathname + location.search);
          back();
        },
        onPlay(b, savedJSON) {
          // Test play: one human against three CPUs, then back to the builder, still editing.
          const chars = shuffledCharacters(4);
          const seats = ['You', 'Rosa', 'Milo', 'Juno'].map((name, i) => ({
            name,
            cpu: i > 0,
            ch: chars[i],
          }));
          play(
            newGame({
              rules: 'standard',
              target: K.defaultTarget,
              roundCap: 0,
              seats,
              board: boardForPlay(b),
            }),
            () => showEditor(b, back, { savedJSON }),
            false,
            false,
            b,
          );
        },
      },
      opts,
    ),
  );
}

void checkForUpdate();
installCoins();
keepViewportFull();
installScrollFades();
installVersionChip();
// Dev builds can play with the Stocks lab's settings (see the lab).
/** Dev builds can play games with the Stocks lab's settings (the lab loads only when they are on). */
async function liveStockSettings() {
  try {
    if (!IS_DEV_BUILD || localStorage.getItem('adventure-avenue-stocks-lab-live') !== '1') return;
  } catch {
    return;
  }
  (await import('./ui/stockslab')).applyLiveStockSettings();
}
// A soft click for every button press.
document.addEventListener(
  'click',
  (e) => {
    const b = (e.target as HTMLElement).closest?.('button');
    if (b && !b.disabled) sound.play('click');
  },
  true,
);
function route() {
  const lab = location.hash.match(/^#ui-lab(?:\/(\w+))?/);
  const joinCode = new URLSearchParams(location.search).get('join');
  // The labs are dev tools: they load only when their address is opened.
  const openLab = (tab?: string) => void import('./ui/lab').then((m) => m.openLab(app, tab));
  if (location.hash.startsWith('#arcade-lab')) openLab('arcade');
  else if (lab) openLab(lab[1]);
  else if (location.hash.startsWith('#stocks-lab'))
    void import('./ui/stockslab').then((m) =>
      m.openStocksLab(app, () => {
        location.hash = '';
        location.reload();
      }),
    );
  else if (location.hash.startsWith('#editor')) showEditor(null);
  else if (guestInGame() && loadGuest() && (!joinCode || cleanCode(joinCode) === loadGuest()!.code)) {
    // This tab was in an online game as a guest: reloading goes straight back in.
    const g = loadGuest()!;
    void joinGame(g.code, g.name);
  } else if (joinCode) {
    // An invite link: the menu with the code in the Join box, then tidy the address bar.
    const q = new URLSearchParams(location.search);
    q.delete('join');
    history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
    showStart({ code: joinCode });
  } else showStart();
}

// The menu draws the characters, the shops and the coin, so only those load before it opens; the
// rest of the art follows behind it. Any other first screen (a lab, the builder, going back into
// an online game) waits for everything.
const menuFirst =
  !/^#(ui-lab|arcade-lab|stocks-lab|editor)/.test(location.hash) && !(guestInGame() && loadGuest());
const menuArt = Promise.all([loadCharacters(), loadMenuProps(), loadCoinArt(), liveStockSettings()]);
artReady = menuArt
  .catch((err) => console.error(err))
  .then(() => Promise.all([loadProps(), loadDieArt()]))
  .then(
    () => undefined,
    (err) => console.error(err),
  );
// Once the downloads are done, so keeping the files never competes with them.
void artReady.then(keepFiles);
void (menuFirst ? menuArt.catch(() => undefined) : artReady).then(route);
