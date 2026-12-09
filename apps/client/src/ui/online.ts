/**
 * Online play helpers: the name a player joins with and the Continue game screen (reopening a saved game so friends can rejoin). Hosting and joining happen
 * in game setup (start.ts): Play opens a room, and players who join see the host's setup.
 */
import { PLAYER_COLORS } from '@aa/engine';
import type { HostRoom } from '../net/hostroom';
import { inviteURL } from '../net/protocol';
import { BUILT_IN, listBoards } from '../boardstore';
import {
  boardStage,
  lobbyRows,
  missingBoard,
  rulesPanel,
  setupFrame,
  setupHead,
  teamBar,
  teamMemory,
} from './start';
import { seatBar, type BarGroup, type BarSeat } from './seatbar';
import { clear, h } from './dom';

const NAME_KEY = 'adventure-avenue-online-name';

/** The name this device last joined a game with. */
export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function keepName(n: string) {
  try {
    localStorage.setItem(NAME_KEY, n);
  } catch {
    /* storage unavailable */
  }
}

export interface ResumeHandlers {
  onResume(): void;
  onBack(): void;
}

/**
 * Continuing a saved game. It looks like game setup (start.ts): the top bar with the room code
 * chip, the Board and Game Settings panels (locked: a saved game's settings can't change) and the
 * seat bar along the bottom, with **Resume** where setup has Ready. The room is open again and
 * friends rejoin with the code (and the same name); the host resumes when ready, and anyone not
 * back yet is played by a CPU. `round` is the round the game was saved in.
 */
export function resumeLobby(
  root: HTMLElement,
  room: Pick<HostRoom, 'code' | 'lobby' | 'onChange'>,
  oldCode: string,
  handlers: ResumeHandlers,
  round = 0,
) {
  const f = setupFrame();
  root.append(f.el);
  /** Teams mode: the seat bar's groups and slots, kept between redraws (see `teamBar`). */
  const teamMem = teamMemory();
  let copied = false;
  const share = async () => {
    const url = inviteURL(room.code);
    const text = `Join my Adventure Avenue game! Code: ${room.code}`;
    try {
      if (navigator.share && 'ontouchstart' in window)
        await navigator.share({ title: 'Adventure Avenue', text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        copied = true;
        draw();
      }
    } catch {
      /* cancelled */
    }
  };
  /** Friends who haven't come back yet. */
  const missing = () => room.lobby().seats.filter((x) => x.kind === 'remote' && !x.online).length;
  const draw = () => {
    const lobby = room.lobby();
    const away = missing();
    // The saved game keeps only the board's name: find it among the built-in and saved boards.
    const board =
      lobby.board ??
      BUILT_IN.find((b) => b.name === lobby.boardName) ??
      listBoards().find((b) => b.board.name === lobby.boardName)?.board;
    setupHead(
      f.top,
      () => handlers.onBack(),
      'Continue Game',
      h(
        'button',
        {
          class: 'su-code',
          title: 'Friends rejoin with this code and the same name as before. Tap to share the invite.',
          onclick: share,
        },
        h('small', null, 'Code'),
        h('b', null, room.code),
        h(
          'span',
          { class: 'su-code-act' },
          copied ? 'Copied!' : 'ontouchstart' in window ? 'Share' : 'Copy link',
        ),
      ),
      // The status line is in the seat bar, over Resume.
      null,
    );
    // The saved board and settings, as game setup shows them but locked.
    f.panels(
      h(
        'section',
        { class: 'setup-panel glass board-panel' },
        h(
          'div',
          { class: 'panel-head' },
          h('h3', null, 'Board'),
          round ? h('span', { class: 'su-round' }, `Saved in round ${round}`) : null,
        ),
        board ? boardStage(board, false) : missingBoard(lobby.boardName),
      ),
      rulesPanel({
        mode: lobby.mode ?? 'normal',
        rules: lobby.rules,
        target: lobby.target,
        roundCap: lobby.roundCap,
        plots: lobby.plots ?? 'few',
        stocks: lobby.stocks ?? 'dynamic',
        weightedDie: lobby.weightedDie,
        teamMoney: lobby.teamMoney,
      }),
    );
    const status = h(
      'span',
      { class: 'su-status', role: 'status' },
      away
        ? `${away} not back yet: a CPU plays for them until they join.`
        : !oldCode || room.code === oldCode
          ? 'Friends rejoin with the code and the same name.'
          : `The old code ${oldCode} was taken: friends use the new one.`,
    );
    clear(f.bar);
    f.bar.append(resumeBar(lobby, status, away));
  };
  /** The seat bar: everyone in the saved game (seats can't change), and Resume. */
  const resumeBar = (lobby: ReturnType<typeof room.lobby>, status: Node, away: number) => {
    const teams = lobby.mode === 'teams' ? lobby.seats.map((q, k) => q.team ?? k) : null;
    const rows = lobbyRows(lobby.seats, (x) => x.kind === 'host' || x.kind === 'local').map(
      ({ x, i, key }) => {
        const bot = x.kind === 'cpu' || x.kind === 'open';
        return {
          key,
          seat: i,
          bar: {
            key,
            look: x.look ?? null,
            name: x.name,
            level: bot ? (x.level ?? 'normal') : undefined,
            color: PLAYER_COLORS[(teams ? teams[i] : x.color) ?? i],
            tag: x.kind === 'host' ? 'You' : x.kind === 'local' ? 'Local' : bot ? '' : 'Joined',
            ready: x.kind === 'remote' && x.online,
            away: x.kind === 'remote' && !x.online,
          } as BarSeat,
        };
      },
    );
    const groups: BarGroup[] = teams
      ? // Only the saved game's teams: a continued game can't gain a team.
        teamBar(rows, teams, teamMem, () => ({ empty: true })).filter((g) => g.filled)
      : [{ slots: rows.map((r) => r.bar) }];
    const resume = h(
      'button',
      {
        class: 'btn sb-go main',
        title: away
          ? `Resume now: a CPU plays for the ${away} not back yet until they join.`
          : 'Resume the saved game',
        onclick: () => handlers.onResume(),
      },
      'Resume',
    );
    return seatBar(groups, resume, status);
  };
  const off = room.onChange(draw);
  draw();
  return () => {
    off();
    f.close();
  };
}
