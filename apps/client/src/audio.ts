/**
 * Sound effects and background music, synthesized with the Web Audio API (no audio files).
 *
 * The audio context is created at start-up and asks to start right away; browsers that only allow
 * audio after the player touches the page start it on the first pointer or key press, and music
 * asked for before then starts at that moment.
 * Volumes are saved per device.
 */

export type Sfx =
  | 'click'
  | 'roll'
  | 'hop'
  | 'step'
  | 'land'
  | 'coin'
  | 'pay'
  | 'coinGet'
  | 'coinSpend'
  | 'coinLose'
  | 'coinDrop'
  | 'buy'
  | 'buyout'
  | 'shopClose'
  | 'shopOpen'
  | 'shutterDown'
  | 'shutterUp'
  | 'stockBuy'
  | 'stockSell'
  | 'grow'
  | 'suit'
  | 'promote'
  | 'venture'
  | 'flip'
  | 'lineBonus'
  | 'dominate'
  | 'fullRow'
  | 'reelTick'
  | 'reelStop'
  | 'turn'
  | 'round'
  | 'warp'
  | 'bankrupt'
  | 'win'
  | 'deny'
  | 'tick'
  | 'tickUrgent'
  | 'gavel'
  | 'cannon'
  | 'honk'
  | 'whoosh'
  | 'gameStart'
  | 'join'
  | 'leave'
  | 'tradeDeal'
  | 'tradeTeam';

/**
 * Which money sounds play: `classic` (the default) keeps the original chiptune pair for money in
 * (`coin`) and money spent by choice (`pay`) and adds a matching one for money lost against the
 * player's will (`coinLose`); `clinks` is the set of metallic coin sounds tried before
 * (`coinGet`, `coinSpend`, `coinDrop`); `previous` is the original pair alone (`pay` for losses).
 */
const MONEY_SOUNDS: 'classic' | 'clinks' | 'previous' = 'classic';

/** The kind of money moment: coming in, spent by choice, or lost against the player's will. */
export type MoneyKind = 'get' | 'spend' | 'lose';

/** The sound for a money moment (see `MONEY_SOUNDS`). */
export function moneySfx(kind: MoneyKind): Sfx {
  if (MONEY_SOUNDS === 'clinks')
    return kind === 'get' ? 'coinGet' : kind === 'spend' ? 'coinSpend' : 'coinDrop';
  if (kind === 'get') return 'coin';
  if (kind === 'spend' || MONEY_SOUNDS === 'previous') return 'pay';
  return 'coinLose';
}

export const SFX_NAMES: Sfx[] = [
  'click',
  'roll',
  'hop',
  'step',
  'land',
  'coin',
  'pay',
  'coinGet',
  'coinSpend',
  'coinLose',
  'coinDrop',
  'buy',
  'buyout',
  'shopClose',
  'shopOpen',
  'shutterDown',
  'shutterUp',
  'stockBuy',
  'stockSell',
  'grow',
  'suit',
  'promote',
  'venture',
  'flip',
  'lineBonus',
  'dominate',
  'fullRow',
  'reelTick',
  'reelStop',
  'turn',
  'round',
  'warp',
  'bankrupt',
  'win',
  'deny',
  'tick',
  'tickUrgent',
  'gavel',
  'cannon',
  'honk',
  'whoosh',
  'gameStart',
  'join',
  'leave',
  'tradeDeal',
  'tradeTeam',
];

export type Track =
  | 'menu'
  | 'setup'
  | 'game'
  | 'urgent'
  | 'venture'
  | 'reels'
  | 'memory'
  | 'derby'
  | 'wheel'
  | 'treasure'
  | 'auction';
export const TRACK_NAMES: Record<Track, string> = {
  menu: 'Main Street (menu)',
  setup: 'Getting Ready (game setup)',
  game: 'Avenue Stroll (game)',
  urgent: 'Final Stretch (someone can win)',
  venture: 'Fortune Cards (venture board)',
  reels: 'Jackpot Jingle (Lucky Reels)',
  memory: 'Thinking Cap (Memory Blocks)',
  derby: 'Race Day (Coin Derby)',
  wheel: 'Spin to Win (Lucky Wheel)',
  treasure: 'Pirate Gold (Treasure Split)',
  auction: 'Going, Going... (auction)',
};

interface AudioPrefs {
  music: number;
  sfx: number;
  muted: boolean;
}

const KEY = 'adventure-avenue-audio';

function loadPrefs(): AudioPrefs {
  const d = { music: 0.5, sfx: 0.7, muted: false };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return d;
  }
}

/** Note name (e.g. "C4", "F#3", "Bb5") to frequency in Hz. */
function freq(note: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!m) return 440;
  const semis: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  const n = semis[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] - 4) * 12;
  return 440 * 2 ** (n / 12);
}

// ------------------------------------------------------------ music

/**
 * A song is a loop of bars. Each part line holds 8 steps per bar (eighth notes): a note name
 * plays, "-" holds the previous note, "." is a rest. Chords give the pad and bass their roots.
 */
/** Seconds the old and new songs overlap when the music changes. */
const CROSSFADE = 0.7;

/** One song looping: its fade gain, its track, the next step and when it plays. */
interface MusicPlayer {
  track: Track;
  out: GainNode;
  step: number;
  next: number;
  timer: number;
}

interface Song {
  bpm: number;
  chords: string[][];
  lead: string[];
  bass: string[];
  drums: string[];
}

const SONGS: Record<Track, Song> = {
  // Live auctions: a quick, tense tune in A minor with ticking hats, like a clock running down.
  auction: {
    bpm: 144,
    chords: [
      ['A3', 'C4', 'E4'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
      ['A3', 'C4', 'E4'],
      ['A3', 'C4', 'E4'],
      ['D3', 'F3', 'A3'],
      ['E3', 'G#3', 'B3'],
    ],
    lead: [
      'A4 . C5 . E5 . A5 .',
      'G5 . E5 . C5 . E5 .',
      'F5 . A5 . C6 - A5 .',
      'G5 . D5 . B4 . D5 .',
      'A4 . C5 . E5 . A5 .',
      'B5 . A5 . G5 . E5 .',
      'F5 . D5 . A4 . D5 F5',
      'E5 - G#5 - B5 - . .',
    ],
    bass: [
      'A2 . A2 . A2 . E2 .',
      'A2 . A2 . A2 . E2 .',
      'F2 . F2 . F2 . C3 .',
      'G2 . G2 . G2 . D3 .',
      'A2 . A2 . A2 . E2 .',
      'A2 . A2 . A2 . E2 .',
      'D2 . D2 . D2 . A2 .',
      'E2 . E2 . E2 . G#2 .',
    ],
    drums: ['k h h h s h h h', 'k h k h s h s h'],
  },
  // Relaxed theme for the menus.
  menu: {
    bpm: 92,
    chords: [
      ['F3', 'A3', 'C4'],
      ['D3', 'F3', 'A3'],
      ['Bb2', 'D3', 'F3'],
      ['C3', 'E3', 'G3'],
      ['F3', 'A3', 'C4'],
      ['D3', 'F3', 'A3'],
      ['G3', 'Bb3', 'D4'],
      ['C3', 'E3', 'G3'],
    ],
    lead: [
      'A4 - C5 - F5 - E5 -',
      'D5 - - - A4 - - -',
      'Bb4 - D5 - F5 - G5 F5',
      'E5 - - - C5 - - -',
      'A4 - C5 - F5 - A5 -',
      'G5 - F5 - D5 - - -',
      'D5 - Bb4 - G4 - Bb4 D5',
      'C5 - - - - - . .',
    ],
    bass: [
      'F2 . . F2 C3 . . .',
      'D2 . . D2 A2 . . .',
      'Bb1 . . Bb1 F2 . . .',
      'C2 . . C2 G2 . . .',
      'F2 . . F2 C3 . . .',
      'D2 . . D2 A2 . . .',
      'G2 . . G2 D3 . . .',
      'C2 . . C2 G2 . E2 .',
    ],
    drums: ['k . h . s . h .'],
  },
  // Game setup and lobbies: a light, eager "getting ready" tune, a step up from the menu's.
  setup: {
    bpm: 108,
    chords: [
      ['D3', 'F#3', 'A3'],
      ['B2', 'D3', 'F#3'],
      ['G3', 'B3', 'D4'],
      ['A3', 'C#4', 'E4'],
      ['D3', 'F#3', 'A3'],
      ['F#3', 'A3', 'C#4'],
      ['G3', 'B3', 'D4'],
      ['A3', 'C#4', 'E4'],
    ],
    lead: [
      'F#5 . A5 . D6 - A5 .',
      'B5 - A5 . F#5 . D5 .',
      'G5 . B5 . D6 . B5 G5',
      'A5 - - . E5 . C#5 .',
      'D5 . F#5 . A5 . D6 .',
      'C#6 - A5 . F#5 . C#6 .',
      'B5 . D6 . G5 . B5 .',
      'A5 - E5 - C#5 - . .',
    ],
    bass: [
      'D2 . D3 . A2 . D3 .',
      'B1 . B2 . F#2 . B2 .',
      'G2 . G2 . D3 . G2 .',
      'A2 . A2 . E2 . A2 .',
      'D2 . D3 . A2 . D3 .',
      'F#2 . F#2 . C#3 . F#2 .',
      'G2 . G2 . D3 . B2 .',
      'A2 . A2 . E2 . C#3 .',
    ],
    drums: ['k . h . s . h h', 'k . h k s . h .'],
  },
  // Bouncy town theme for the board.
  game: {
    bpm: 116,
    chords: [
      ['C4', 'E4', 'G4'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
      ['C4', 'E4', 'G4'],
      ['A3', 'C4', 'E4'],
      ['D4', 'F4', 'A4'],
      ['G3', 'B3', 'D4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
      ['E3', 'G3', 'B3'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
      ['C4', 'E4', 'G4'],
      ['C4', 'E4', 'G4'],
    ],
    lead: [
      'E5 . G5 . C6 - G5 .',
      'A5 . E5 . C5 - E5 .',
      'F5 . A5 . C6 - A5 .',
      'G5 - - . D5 . B4 .',
      'E5 . G5 . C6 - G5 .',
      'A5 . C6 . E6 - C6 .',
      'D6 . C6 . A5 . F5 .',
      'G5 - - - - . . .',
      'A5 . G5 . F5 . A5 .',
      'G5 . F5 . D5 . G5 .',
      'E5 . D5 . B4 . E5 .',
      'C5 - E5 - A5 - - .',
      'F5 . A5 . C6 . A5 .',
      'G5 . B5 . D6 . B5 .',
      'C6 - G5 - E5 - G5 -',
      'C6 - - - . . . .',
    ],
    bass: [
      'C3 . G2 . C3 . G2 .',
      'A2 . E2 . A2 . E2 .',
      'F2 . C3 . F2 . C3 .',
      'G2 . D3 . G2 . B2 .',
      'C3 . G2 . C3 . G2 .',
      'A2 . E2 . A2 . E2 .',
      'D3 . A2 . D3 . A2 .',
      'G2 . D3 . G2 . B2 .',
      'F2 . C3 . F2 . C3 .',
      'G2 . D3 . G2 . D3 .',
      'E2 . B2 . E2 . B2 .',
      'A2 . E2 . A2 . G2 .',
      'F2 . C3 . F2 . C3 .',
      'G2 . D3 . G2 . D3 .',
      'C3 . G2 . E2 . G2 .',
      'C3 . G2 . C3 . . .',
    ],
    drums: ['k . h k s . h h', 'k . h . s . h s'],
  },
  // Faster, minor-key theme once someone has enough net worth to win.
  urgent: {
    bpm: 148,
    chords: [
      ['A3', 'C4', 'E4'],
      ['A3', 'C4', 'E4'],
      ['F3', 'A3', 'C4'],
      ['G3', 'B3', 'D4'],
      ['A3', 'C4', 'E4'],
      ['A3', 'C4', 'E4'],
      ['D4', 'F4', 'A4'],
      ['E3', 'G#3', 'B3'],
    ],
    lead: [
      'A5 . E5 . A5 . C6 B5',
      'A5 . E5 . C5 . E5 .',
      'F5 . A5 . C6 . A5 .',
      'G5 . B5 . D6 - B5 .',
      'A5 . E5 . A5 . C6 B5',
      'A5 . C6 . E6 . C6 .',
      'D6 . C6 . A5 . F5 .',
      'E5 - G#5 - B5 - E6 -',
    ],
    bass: [
      'A2 A2 . A2 E2 . A2 .',
      'A2 A2 . A2 G2 . E2 .',
      'F2 F2 . F2 C3 . F2 .',
      'G2 G2 . G2 D3 . B2 .',
      'A2 A2 . A2 E2 . A2 .',
      'A2 A2 . A2 G2 . E2 .',
      'D2 D2 . D2 A2 . F2 .',
      'E2 E2 . E2 B2 . G#2 .',
    ],
    drums: ['k h s h k k s h', 'k h s h k s s s'],
  },
  // Venture board: an upbeat, sparkly "what will I get?" theme.
  venture: {
    bpm: 138,
    chords: [
      ['G3', 'B3', 'D4'],
      ['E3', 'G3', 'B3'],
      ['C4', 'E4', 'G4'],
      ['D4', 'F#4', 'A4'],
      ['G3', 'B3', 'D4'],
      ['B3', 'D#4', 'F#4'],
      ['C4', 'E4', 'G4'],
      ['D4', 'F#4', 'A4'],
    ],
    lead: [
      'D5 G5 B5 D6 B5 G5 B5 D6',
      'E5 . G5 B5 . G5 E5 .',
      'E5 G5 C6 E6 - C6 G5 .',
      'F#5 . A5 . D6 - C6 B5',
      'B5 . D6 . G6 - D6 .',
      'B5 D#6 F#6 - D#6 . B5 .',
      'C6 . E6 . G6 . E6 C6',
      'D6 - A5 - F#5 - D6 .',
    ],
    bass: [
      'G2 G2 . G2 D3 . G2 .',
      'E2 E2 . E2 B2 . E2 .',
      'C3 C3 . C3 G2 . C3 .',
      'D3 D3 . D3 A2 . F#2 .',
      'G2 G2 . G2 D3 . G2 .',
      'B2 B2 . B2 F#2 . B2 .',
      'C3 C3 . C3 G2 . E2 .',
      'D3 D3 . D3 A2 . D2 .',
    ],
    drums: ['k h s h k k s h', 'k h s h k h s s'],
  },
  // Lucky Reels: a bouncy casino jingle.
  reels: {
    bpm: 144,
    chords: [
      ['F3', 'A3', 'C4'],
      ['D3', 'F3', 'A3'],
      ['G3', 'Bb3', 'D4'],
      ['C3', 'E3', 'G3'],
      ['F3', 'A3', 'C4'],
      ['Bb2', 'D3', 'F3'],
      ['G3', 'B3', 'D4'],
      ['C3', 'E3', 'G3'],
    ],
    lead: [
      'C5 F5 A5 C6 A5 F5 C5 F5',
      'D5 F5 A5 D6 - . A5 .',
      'Bb4 D5 G5 Bb5 G5 D5 Bb4 D5',
      'C5 E5 G5 C6 - . G5 .',
      'A5 . A5 C6 A5 . F5 .',
      'Bb5 . F5 . D5 . F5 Bb5',
      'B5 . G5 . D6 . B5 .',
      'C6 - - . G5 . E5 .',
    ],
    bass: [
      'F2 . C3 . F2 . C3 .',
      'D2 . A2 . D2 . A2 .',
      'G2 . D3 . G2 . D3 .',
      'C2 . G2 . C2 . G2 .',
      'F2 . C3 . F2 . C3 .',
      'Bb1 . F2 . Bb1 . F2 .',
      'G2 . D3 . G2 . D3 .',
      'C2 . G2 . C3 . G2 .',
    ],
    drums: ['k h s h k h s h', 'k h s h k k s s'],
  },
  // Memory Blocks: calm and sparse, to think by.
  memory: {
    bpm: 92,
    chords: [
      ['E3', 'G3', 'B3'],
      ['C3', 'E3', 'G3'],
      ['A2', 'C3', 'E3'],
      ['B2', 'D#3', 'F#3'],
      ['E3', 'G3', 'B3'],
      ['C3', 'E3', 'G3'],
      ['D3', 'F#3', 'A3'],
      ['B2', 'D#3', 'F#3'],
    ],
    lead: [
      'B4 . . E5 . . G5 .',
      'E5 . . C5 . . G4 .',
      'A4 . . C5 . . E5 .',
      'F#5 - - . D#5 . B4 .',
      'G5 . . E5 . . B4 .',
      'C5 . . E5 . . G5 .',
      'A5 . . F#5 . . D5 .',
      'D#5 - - - . . . .',
    ],
    bass: [
      'E2 . . . . . . .',
      'C2 . . . . . . .',
      'A1 . . . . . . .',
      'B1 . . . . . . .',
      'E2 . . . . . . .',
      'C2 . . . . . . .',
      'D2 . . . . . . .',
      'B1 . . . . . . .',
    ],
    drums: ['. . h . . . h .', '. . h . . . h h'],
  },
  // Coin Derby: a galloping race theme.
  derby: {
    bpm: 156,
    chords: [
      ['G3', 'B3', 'D4'],
      ['G3', 'B3', 'D4'],
      ['C4', 'E4', 'G4'],
      ['D4', 'F#4', 'A4'],
      ['G3', 'B3', 'D4'],
      ['E3', 'G3', 'B3'],
      ['A3', 'C4', 'E4'],
      ['D4', 'F#4', 'A4'],
    ],
    lead: [
      'G5 . G5 G5 D5 . G5 .',
      'B5 . A5 . G5 . D5 .',
      'E5 . G5 . C6 . G5 .',
      'F#5 . A5 . D6 - - .',
      'G5 . G5 G5 B5 . D6 .',
      'E6 . D6 . B5 . G5 .',
      'A5 . C6 . E6 . C6 .',
      'D6 - F#5 - A5 - D6 .',
    ],
    bass: [
      'G2 G2 D3 . G2 G2 D3 .',
      'G2 G2 D3 . G2 G2 B2 .',
      'C3 C3 G2 . C3 C3 G2 .',
      'D3 D3 A2 . D3 D3 F#2 .',
      'G2 G2 D3 . G2 G2 D3 .',
      'E2 E2 B2 . E2 E2 B2 .',
      'A2 A2 E2 . A2 A2 E2 .',
      'D3 D3 A2 . D3 . F#2 .',
    ],
    drums: ['k h k h s h k h', 'k h k h s h s s'],
  },
  // Lucky Wheel: a showy game-show tune.
  wheel: {
    bpm: 134,
    chords: [
      ['Bb3', 'D4', 'F4'],
      ['G3', 'Bb3', 'D4'],
      ['Eb3', 'G3', 'Bb3'],
      ['F3', 'A3', 'C4'],
      ['Bb3', 'D4', 'F4'],
      ['G3', 'Bb3', 'D4'],
      ['C4', 'Eb4', 'G4'],
      ['F3', 'A3', 'C4'],
    ],
    lead: [
      'F5 - D5 . Bb4 . D5 F5',
      'G5 - D5 . Bb4 . G5 .',
      'Eb5 G5 Bb5 - G5 . Eb5 .',
      'F5 A5 C6 - A5 . F5 .',
      'Bb5 - F5 . D5 . F5 Bb5',
      'D6 - Bb5 . G5 . Bb5 .',
      'C6 . Bb5 . G5 . Eb5 .',
      'F5 - - - C5 . F5 .',
    ],
    bass: [
      'Bb1 . F2 . Bb1 . F2 .',
      'G1 . D2 . G1 . D2 .',
      'Eb2 . Bb2 . Eb2 . Bb2 .',
      'F2 . C3 . F2 . C3 .',
      'Bb1 . F2 . Bb1 . F2 .',
      'G1 . D2 . G1 . D2 .',
      'C2 . G2 . C2 . G2 .',
      'F2 . C3 . F2 . A2 .',
    ],
    drums: ['k h s h k h s h', 'k h s k k h s s'],
  },
  // Treasure Split: a swaying sea shanty.
  treasure: {
    bpm: 126,
    chords: [
      ['D3', 'F3', 'A3'],
      ['D3', 'F3', 'A3'],
      ['C3', 'E3', 'G3'],
      ['A2', 'C#3', 'E3'],
      ['D3', 'F3', 'A3'],
      ['Bb2', 'D3', 'F3'],
      ['C3', 'E3', 'G3'],
      ['A2', 'C#3', 'E3'],
    ],
    lead: [
      'A4 . D5 . D5 E5 F5 .',
      'E5 . D5 . A4 . D5 .',
      'G4 . C5 . C5 D5 E5 .',
      'C#5 - - . A4 . . .',
      'A4 . D5 . D5 E5 F5 .',
      'G5 . F5 . D5 . F5 .',
      'E5 . C5 . G4 . C5 .',
      'D5 - - - . . . .',
    ],
    bass: [
      'D2 . . A2 . . D2 .',
      'D2 . . A2 . . F2 .',
      'C2 . . G2 . . C2 .',
      'A1 . . E2 . . C#2 .',
      'D2 . . A2 . . D2 .',
      'Bb1 . . F2 . . Bb1 .',
      'C2 . . G2 . . C2 .',
      'A1 . . E2 . . A1 .',
    ],
    drums: ['k . h s . h k .', 'k . h s . h s s'],
  },
};

type Voice = 'lead' | 'bass' | 'pad';

/** A short silent 8 kHz mono WAV as a data URL. */
function silentWav(): string {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const v = new DataView(bytes.buffer);
  const text = (at: number, t: string) => [...t].forEach((c, i) => (bytes[at + i] = c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true); // 8-bit: silence is 128
  text(36, 'data');
  v.setUint32(40, samples, true);
  bytes.fill(128, 44);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

class AudioEngine {
  prefs = loadPrefs();
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;
  private track: Track | null = null;
  /**
   * The song playing: its own fade gain (into the music bus) and where its loop has got to. On a
   * change of track the old player keeps going while it fades out and the new one fades in.
   */
  private player: MusicPlayer | null = null;
  /** Last time each effect played, to keep fast CPU turns from stacking sounds. */
  private last = new Map<Sfx, number>();
  private listeners = new Set<() => void>();

  constructor() {
    // Phones only count some events as a user gesture that may start audio (a finger lifting,
    // a click), so listen to all of them and keep listening: iOS can also interrupt audio later
    // (a call, the lock screen) and it needs another tap to come back.
    const unlock = () => {
      this.ensure();
      this.playThroughSilentSwitch();
      const ctx = this.ctx;
      if (ctx && ctx.state !== 'running' && !document.hidden) {
        // Older Safari also wants a sound started inside the gesture before it unlocks.
        const kick = ctx.createBufferSource();
        kick.buffer = ctx.createBuffer(1, 1, 22050);
        kick.connect(ctx.destination);
        kick.start(0);
        void ctx.resume().catch(() => {});
      }
    };
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'])
      window.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        void this.ctx.suspend();
        this.silent?.pause();
      } else {
        void this.ctx.resume().catch(() => {});
        if (this.silent) void this.silent.play().catch(() => {});
      }
    });
    // Set up the sound right away and ask to start: browsers that allow sound before a tap (a
    // site the player has played before, or autoplay allowed in settings) start the menu music
    // as soon as the page loads. The others keep it paused until the first tap or key above.
    // Turned-off music stays silent either way (its volume is zero).
    this.ensure();
    void this.ctx?.resume().catch(() => {});
  }

  /** Looping silent clip that makes iOS treat the page as media playback (see below). */
  private silent: HTMLAudioElement | null = null;

  /**
   * iPhones mute Web Audio when the ring/silent switch is on. Asking for the "playback" audio
   * session (iOS 17+), or on older iOS playing a silent media clip, lets the game's sound play
   * like a video's would. Players can still turn it off with the Mute switch.
   */
  private playThroughSilentSwitch() {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      if (session.type !== 'playback') session.type = 'playback';
      return;
    }
    if (
      !/iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))
    )
      return;
    if (!this.silent) {
      this.silent = new Audio(silentWav());
      this.silent.loop = true;
      this.silent.setAttribute('playsinline', '');
    }
    if (this.silent.paused) void this.silent.play().catch(() => {});
  }

  /** True once the browser lets the game play sound. */
  get ready() {
    return this.ctx?.state === 'running';
  }

  /** Create the audio graph (at start-up; it stays paused until the browser allows sound). */
  private ensure() {
    if (this.ctx) return;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    ctx.onstatechange = () => this.listeners.forEach((f) => f());
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.sfxBus = ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    if (this.track) this.startLoop();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const m = this.prefs.muted ? 0 : 1;
    // Music sits well under the effects; squares keep the slider feeling even.
    this.musicBus.gain.setTargetAtTime(m * this.prefs.music ** 2 * 1.4, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(m * this.prefs.sfx ** 2 * 1.8, t, 0.05);
  }

  set(p: Partial<AudioPrefs>) {
    this.prefs = { ...this.prefs, ...p };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.prefs));
    } catch {
      /* storage unavailable */
    }
    this.applyVolumes();
    this.listeners.forEach((f) => f());
  }

  /** Called when settings, audio readiness or the current track change. */
  onChange(f: () => void) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  // ------------------------------------------------------------ building blocks

  private tone(
    bus: AudioNode,
    type: OscillatorType,
    f: number,
    at: number,
    dur: number,
    vol: number,
    opts: { to?: number; attack?: number; cutoff?: number; vibrato?: number; sustain?: boolean } = {},
  ) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f, at);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, at + dur);
    const g = ctx.createGain();
    const attack = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + attack);
    if (opts.sustain && dur > attack + 0.1) {
      // Held notes: ease down to a sustain level, then release at the end.
      g.gain.linearRampToValueAtTime(vol * 0.6, at + dur - 0.06);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    let out: AudioNode = osc;
    if (opts.cutoff) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = opts.cutoff;
      out.connect(lp);
      out = lp;
    }
    if (opts.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.5;
      depth.gain.value = opts.vibrato;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(at);
      lfo.stop(at + dur + 0.05);
    }
    out.connect(g).connect(bus);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  /**
   * One coin hitting something. A struck coin rings at several out-of-tune frequencies at once (a
   * metal disc's modes, roughly 1 : 1.59 : 2.14 : 2.65 : 3.16), each a touch detuned at random and
   * doubled slightly sharp so it shimmers, the higher ones dying sooner; a bright click of noise
   * marks the hit. `f` is the lowest ring (3-5 kHz for small change), `dur` how long it rings.
   */
  private clink(at: number, f: number, vol: number, dur: number) {
    const bus = this.sfxBus;
    const modes: [number, number, number][] = [
      // ratio, loudness, how long (share of dur)
      [1, 1, 1],
      [1.59, 0.7, 0.75],
      [2.14, 0.5, 0.55],
      [2.65, 0.35, 0.4],
      [3.16, 0.2, 0.3],
    ];
    for (const [ratio, loud, len] of modes) {
      const fr = f * ratio * (0.99 + Math.random() * 0.02);
      if (fr > 16000) continue;
      this.tone(bus, 'sine', fr, at, dur * len, vol * loud, { attack: 0.001 });
      // A twin a hair sharper on the low modes: the two beat together like a real ringing coin
      // (only there, to keep the many coins of a spill light on phones).
      if (ratio < 2)
        this.tone(bus, 'sine', fr * 1.006, at, dur * len * 0.8, vol * loud * 0.5, { attack: 0.001 });
    }
    this.hiss(bus, at, 0.008, vol * 0.9, 9000, 1.5);
  }

  private hiss(bus: AudioNode, at: number, dur: number, vol: number, band: number, q = 1, sweepTo?: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(band, at);
    if (sweepTo) bp.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(bp).connect(g).connect(bus);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.02);
  }

  private notes(list: string[], at: number, gap: number, type: OscillatorType, vol: number, len = gap * 1.6) {
    list.forEach((n, i) => this.tone(this.sfxBus, type, freq(n), at + i * gap, len, vol));
  }

  // ------------------------------------------------------------ effects

  play(name: Sfx) {
    this.ensure();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.prefs.muted || this.prefs.sfx === 0) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < 0.045) return;
    this.last.set(name, now);
    const t = now + 0.01;
    const bus = this.sfxBus;
    switch (name) {
      case 'click':
        this.tone(bus, 'square', 1320, t, 0.04, 0.08, { cutoff: 3000 });
        break;
      case 'roll':
        // Dice rattling in a cup, then a clack.
        for (let i = 0; i < 9; i++)
          this.hiss(bus, t + i * 0.055 + Math.random() * 0.02, 0.05, 0.5, 2200 + Math.random() * 1800, 6);
        this.tone(bus, 'triangle', 300, t + 0.55, 0.09, 0.4, { to: 160 });
        break;
      case 'hop':
        // Not played now (a test without it); kept to switch back.
        // A token leaving its square: a small, quiet lift (the step sounds when it lands).
        this.tone(bus, 'sine', 520, t, 0.06, 0.07, { to: 760 });
        break;
      case 'step':
        this.tone(bus, 'triangle', 620, t, 0.07, 0.22, { to: 480 });
        this.hiss(bus, t, 0.03, 0.12, 3500, 4);
        break;
      case 'land':
        this.tone(bus, 'triangle', 392, t, 0.12, 0.3);
        this.tone(bus, 'triangle', 523, t + 0.07, 0.16, 0.3);
        break;
      // Money in (`coin`), money spent (`pay`) and money lost (`coinLose`): see MONEY_SOUNDS.
      case 'coin':
        this.tone(bus, 'square', 988, t, 0.08, 0.16, { cutoff: 5000 });
        this.tone(bus, 'square', 1319, t + 0.07, 0.28, 0.16, { cutoff: 5000 });
        break;
      case 'pay':
        this.tone(bus, 'square', 784, t, 0.08, 0.13, { cutoff: 3000 });
        this.tone(bus, 'square', 523, t + 0.08, 0.22, 0.13, { cutoff: 2500 });
        break;
      case 'coinLose': {
        // Money lost against the player's will, in the same chiptune voice as `coin` and `pay`:
        // a sad three-note fall (E5, C5, then A4 sagging flat) as the coins burst out, then quick
        // little square blips of coins landing on the ground (timed with board.spillCoins).
        this.tone(bus, 'square', freq('E5'), t, 0.09, 0.13, { cutoff: 3000 });
        this.tone(bus, 'square', freq('C5'), t + 0.09, 0.09, 0.13, { cutoff: 2600 });
        this.tone(bus, 'square', freq('A4'), t + 0.18, 0.3, 0.13, { cutoff: 2200, to: freq('A4') * 0.9 });
        for (let i = 0; i < 5; i++) {
          const at = t + 0.34 + i * 0.05 + Math.random() * 0.02;
          this.tone(bus, 'square', 1568 + Math.random() * 600, at, 0.035, 0.06 - i * 0.008, { cutoff: 5000 });
        }
        break;
      }
      // The metallic coin set (`MONEY_SOUNDS = 'clinks'`), not played now.
      case 'coinGet':
        // Money coming in: coins clinking into your pile, each a little higher, the last ringing.
        this.clink(t, 3300, 0.07, 0.18);
        this.clink(t + 0.07, 3700, 0.07, 0.2);
        this.clink(t + 0.14, 4300, 0.075, 0.45);
        break;
      case 'coinSpend':
        // Spending by choice: a few coins counted out onto a counter, steady and tidy, the last
        // one settling with a short wobble.
        this.clink(t, 3600, 0.07, 0.14);
        this.clink(t + 0.075, 3400, 0.065, 0.14);
        this.clink(t + 0.15, 3750, 0.07, 0.3);
        this.clink(t + 0.22, 3500, 0.03, 0.06);
        this.clink(t + 0.255, 3500, 0.018, 0.05);
        break;
      case 'coinDrop': {
        // Money lost against the player's will: a handful of change bursting out of the player
        // with a jangle (coins knocking together), then each coin hitting the ground and
        // bouncing (gaps shrinking, quieter, a little lower than spending) as they land beside
        // the player, timed with board.spillCoins, and a last coin rattling flat.
        for (let i = 0; i < 9; i++)
          this.clink(t + i * 0.014 + Math.random() * 0.02, 3800 + Math.random() * 1800, 0.035, 0.09);
        for (let c = 0; c < 4; c++) {
          const f = 2900 + Math.random() * 900;
          let at = t + 0.3 + c * 0.05 + Math.random() * 0.03;
          let gap = 0.09 + Math.random() * 0.03;
          let v = 0.065;
          for (let b = 0; b < 4; b++) {
            this.clink(at, f, v, b === 0 ? 0.25 : 0.1);
            at += gap;
            gap *= 0.62;
            v *= 0.55;
          }
        }
        // The rattle of the last coin spinning down, faster and faster.
        for (let i = 0; i < 8; i++)
          this.clink(t + 0.62 + i * (0.05 - i * 0.005), 3100, 0.022 * (1 - i / 9), 0.04);
        break;
      }
      case 'buy':
        this.notes(['C5', 'E5', 'G5', 'C6'], t, 0.07, 'square', 0.13);
        this.tone(bus, 'triangle', freq('C6'), t + 0.28, 0.4, 0.2);
        break;
      case 'buyout':
        // Taking a rival's shop: a heavy brass stab, a rising run and a cash-register ring.
        for (const n of ['C3', 'G3', 'C4'])
          this.tone(bus, 'sawtooth', freq(n), t, 0.32, 0.11, { cutoff: 1600 });
        this.tone(bus, 'sine', 160, t, 0.25, 0.4, { to: 50 });
        this.notes(['C5', 'Eb5', 'G5', 'Bb5', 'C6'], t + 0.24, 0.055, 'square', 0.11);
        this.tone(bus, 'square', freq('G6'), t + 0.56, 0.1, 0.12, { cutoff: 6000 });
        this.tone(bus, 'square', freq('C7'), t + 0.64, 0.45, 0.12, { cutoff: 6000 });
        this.hiss(bus, t + 0.56, 0.25, 0.1, 7000, 3);
        break;
      case 'shopClose':
        // Not played now (each shutter has its own short sound, below); kept to switch back.
        // A metal shutter rattling down, then a low clunk and a sad two-note droop.
        for (let i = 0; i < 10; i++) this.hiss(bus, t + i * 0.035, 0.03, 0.22, 1800 - i * 90, 5);
        this.tone(bus, 'sawtooth', 420, t, 0.36, 0.06, { to: 140, cutoff: 1200 });
        this.tone(bus, 'sine', 110, t + 0.36, 0.22, 0.45, { to: 55 });
        this.tone(bus, 'triangle', freq('E4'), t + 0.42, 0.14, 0.14);
        this.tone(bus, 'triangle', freq('C4'), t + 0.56, 0.3, 0.14);
        break;
      case 'shopOpen':
        // Not played now (each shutter has its own short sound, below); kept to switch back.
        // The shutter rattling up, then a bright shop-door bell.
        for (let i = 0; i < 10; i++) this.hiss(bus, t + i * 0.032, 0.03, 0.18, 1000 + i * 120, 5);
        this.tone(bus, 'sawtooth', 160, t, 0.32, 0.05, { to: 480, cutoff: 1400 });
        this.tone(bus, 'sine', freq('E6'), t + 0.34, 0.5, 0.16);
        this.tone(bus, 'sine', freq('A6'), t + 0.42, 0.6, 0.14);
        this.tone(bus, 'triangle', freq('C6'), t + 0.34, 0.25, 0.08);
        break;
      case 'shutterDown':
      case 'shutterUp': {
        // One shop's shutter (about 0.25s): a quick quiet rattle and a soft clunk, falling when it
        // comes down and rising when it goes up. Many play in a row as a district closes, so each is
        // quiet, short and slightly detuned at random so they cascade instead of piling up.
        const down = name === 'shutterDown';
        const k = 0.92 + Math.random() * 0.16;
        for (let i = 0; i < 4; i++)
          this.hiss(bus, t + i * 0.035, 0.025, 0.09, (down ? 2200 - i * 260 : 1300 + i * 260) * k, 6);
        this.tone(bus, 'triangle', (down ? 520 : 300) * k, t, 0.14, 0.035, { to: (down ? 260 : 600) * k });
        if (down) this.tone(bus, 'sine', 150 * k, t + 0.15, 0.09, 0.16, { to: 80 * k });
        else this.tone(bus, 'square', 1500 * k, t + 0.15, 0.05, 0.03, { cutoff: 3500 });
        break;
      }
      case 'stockBuy':
        // Buying shares: a quick register "ka-" click, then a bright "ching" (about 0.3s).
        this.hiss(bus, t, 0.03, 0.18, 2500, 4);
        this.tone(bus, 'square', freq('A5'), t + 0.03, 0.05, 0.1, { cutoff: 4000 });
        this.tone(bus, 'square', freq('E6'), t + 0.08, 0.22, 0.1, { cutoff: 6000 });
        this.tone(bus, 'sine', freq('E7'), t + 0.08, 0.22, 0.06);
        break;
      case 'stockSell':
        // Selling shares: coins handed over: two quick falling clinks into a soft "ching".
        this.tone(bus, 'square', freq('B6'), t, 0.05, 0.09, { cutoff: 6000 });
        this.tone(bus, 'square', freq('G6'), t + 0.06, 0.05, 0.09, { cutoff: 6000 });
        this.tone(bus, 'triangle', freq('D6'), t + 0.12, 0.2, 0.14);
        this.hiss(bus, t + 0.12, 0.06, 0.08, 6000, 3);
        break;
      case 'grow':
        this.tone(bus, 'sine', 500, t, 0.45, 0.22, { to: 1500 });
        this.notes(['G5', 'B5', 'D6', 'G6'], t + 0.1, 0.06, 'triangle', 0.14);
        break;
      case 'suit':
        this.tone(bus, 'sine', freq('E6'), t, 0.6, 0.22);
        this.tone(bus, 'sine', freq('B6'), t + 0.08, 0.6, 0.14);
        this.tone(bus, 'triangle', freq('E7'), t + 0.16, 0.5, 0.06);
        break;
      case 'promote':
        this.notes(['C5', 'C5', 'C5', 'G5'], t, 0.11, 'square', 0.14, 0.12);
        this.tone(bus, 'square', freq('E5'), t + 0.44, 0.15, 0.14, { cutoff: 4000 });
        this.tone(bus, 'square', freq('C6'), t + 0.58, 0.7, 0.15, { cutoff: 4000, vibrato: 6 });
        this.tone(bus, 'triangle', freq('C4'), t + 0.58, 0.7, 0.25);
        this.tone(bus, 'triangle', freq('G4'), t + 0.58, 0.7, 0.18);
        break;
      case 'venture':
        for (let i = 0; i < 8; i++)
          this.tone(
            bus,
            'sine',
            freq(['C6', 'E6', 'G6', 'B6'][i % 4]) * (i >= 4 ? 2 : 1),
            t + i * 0.045,
            0.3,
            0.09,
          );
        this.hiss(bus, t, 0.5, 0.08, 6000, 2);
        break;
      case 'flip':
        // A card turning over: a quick paper swish and a soft click as it lands.
        this.hiss(bus, t, 0.16, 0.22, 1400, 1.2, 5200);
        this.tone(bus, 'triangle', freq('A5'), t + 0.1, 0.08, 0.16, { to: freq('E6') });
        this.tone(bus, 'square', 1800, t + 0.15, 0.03, 0.05, { cutoff: 3500 });
        break;
      case 'lineBonus':
        // A venture line: a quick rising arpeggio with a coin ring on top.
        this.notes(['C5', 'E5', 'G5', 'C6'], t, 0.07, 'square', 0.1, 0.12);
        this.tone(bus, 'sine', freq('E6'), t + 0.3, 0.5, 0.14);
        this.tone(bus, 'sine', freq('B6'), t + 0.36, 0.45, 0.08);
        break;
      case 'dominate':
        // A whole district: a brassy rising chord stack, then a held major chord with a shimmer.
        this.notes(['C4', 'G4', 'C5', 'E5', 'G5'], t, 0.09, 'sawtooth', 0.07, 0.2);
        for (const [n, v] of [
          ['C4', 0.2],
          ['E4', 0.16],
          ['G4', 0.16],
          ['C5', 0.12],
        ] as const)
          this.tone(bus, 'square', freq(n), t + 0.5, 0.9, v * 0.5, { cutoff: 2400 });
        this.tone(bus, 'triangle', freq('C3'), t + 0.5, 1, 0.3);
        this.tone(bus, 'sine', freq('C7'), t + 0.55, 0.7, 0.05, { vibrato: 8 });
        this.hiss(bus, t + 0.5, 0.8, 0.08, 7000, 2);
        break;
      case 'fullRow':
        // A full row of 8: a bright little fanfare.
        this.notes(['G4', 'C5', 'E5', 'G5', 'C6', 'E6'], t, 0.06, 'square', 0.11, 0.11);
        this.tone(bus, 'square', freq('G6'), t + 0.4, 0.6, 0.1, { cutoff: 4000, vibrato: 6 });
        this.tone(bus, 'triangle', freq('C4'), t + 0.4, 0.6, 0.25);
        this.tone(bus, 'triangle', freq('E4'), t + 0.4, 0.6, 0.18);
        this.hiss(bus, t + 0.4, 0.5, 0.1, 7000, 2);
        break;
      case 'reelTick':
        // Slot reels whirring past: a short, light tick.
        this.tone(bus, 'square', 1250, t, 0.025, 0.045, { cutoff: 2600 });
        this.hiss(bus, t, 0.03, 0.05, 3000, 2);
        break;
      case 'reelStop':
        // A reel landing: a soft clunk with a little ring.
        this.tone(bus, 'triangle', 240, t, 0.12, 0.3, { to: 110 });
        this.tone(bus, 'square', freq('E6'), t + 0.02, 0.09, 0.05, { cutoff: 3200 });
        break;
      case 'gameStart':
        // A soft rising sweep and a bright toy-town bell fanfare for the new board.
        this.hiss(bus, t, 0.42, 0.08, 450, 2, 3600);
        ['C5', 'E5', 'G5', 'C6'].forEach((note, i) => {
          this.tone(bus, 'sine', freq(note), t + i * 0.12, 0.65, 0.18);
          this.tone(bus, 'triangle', freq(note) * 2, t + i * 0.12, 0.28, 0.035);
        });
        this.tone(bus, 'sine', freq('C3'), t + 0.06, 0.65, 0.12);
        break;
      case 'tradeDeal':
        // An opponent accepts a trade: two firm "shake" thumps, then a bright deal-done chord and a
        // little register ring.
        this.tone(bus, 'sine', 170, t, 0.09, 0.4, { to: 90 });
        this.tone(bus, 'sine', 170, t + 0.13, 0.09, 0.4, { to: 90 });
        this.notes(['G4', 'C5', 'E5'], t + 0.28, 0.05, 'square', 0.12, 0.3);
        this.tone(bus, 'square', freq('G5'), t + 0.43, 0.32, 0.13, { cutoff: 4500 });
        this.tone(bus, 'square', freq('C7'), t + 0.5, 0.25, 0.06, { cutoff: 7000 });
        this.hiss(bus, t + 0.5, 0.12, 0.05, 7000, 3);
        break;
      case 'tradeTeam':
        // A teammate accepts: a warm, friendly "high five" clap and a soft rising chime.
        this.hiss(bus, t, 0.05, 0.28, 2500, 2);
        this.tone(bus, 'triangle', freq('E5'), t + 0.06, 0.14, 0.2);
        this.tone(bus, 'triangle', freq('A5'), t + 0.16, 0.14, 0.2);
        this.tone(bus, 'triangle', freq('C#6'), t + 0.26, 0.4, 0.2, { vibrato: 5 });
        this.tone(bus, 'sine', freq('E6'), t + 0.3, 0.35, 0.06);
        break;
      case 'join':
        // Someone takes a seat in game setup: a bright little pop up a fifth, with a sparkle.
        this.tone(bus, 'triangle', freq('C5'), t, 0.09, 0.22, { to: freq('E5') });
        this.tone(bus, 'triangle', freq('G5'), t + 0.08, 0.2, 0.22);
        this.tone(bus, 'sine', freq('G6'), t + 0.12, 0.18, 0.05);
        break;
      case 'leave':
        // Someone leaves their seat: the same voice falling away, softer.
        this.tone(bus, 'triangle', freq('G5'), t, 0.09, 0.18, { to: freq('E5') });
        this.tone(bus, 'triangle', freq('C5'), t + 0.08, 0.22, 0.16, { to: freq('C5') * 0.94 });
        break;
      case 'turn':
        this.tone(bus, 'sine', freq('G5'), t, 0.25, 0.2);
        this.tone(bus, 'sine', freq('C6'), t + 0.12, 0.4, 0.2);
        break;
      case 'round':
        this.tone(bus, 'triangle', freq('C5'), t, 0.5, 0.2);
        this.tone(bus, 'triangle', freq('G5'), t, 0.5, 0.12);
        break;
      case 'warp':
        this.tone(bus, 'sine', 300, t, 0.35, 0.22, { to: 1800 });
        this.hiss(bus, t, 0.35, 0.18, 800, 3, 6000);
        break;
      case 'bankrupt':
        ['G4', 'F#4', 'F4', 'E4'].forEach((n, i) =>
          this.tone(bus, 'sawtooth', freq(n), t + i * 0.3, i === 3 ? 0.9 : 0.3, 0.12, {
            cutoff: 1400,
            vibrato: i === 3 ? 8 : 0,
          }),
        );
        break;
      case 'win': {
        // A grand victory fanfare (about 5 s): a drum roll swell, two trumpet phrases over
        // marching chords, a big final chord with sparkling runs, and a long ring-out.
        const bar = 0.48;
        // Drum roll building up.
        for (let i = 0; i < 16; i++) this.hiss(bus, t + i * 0.055, 0.06, 0.05 + i * 0.012, 1800, 0.9);
        this.tone(bus, 'sine', 140, t + 0.88, 0.25, 0.5, { to: 50 });
        const s = t + 0.9;
        // Phrase 1 and 2: trumpet calls.
        const lead: [string, number, number][] = [
          ['G4', 0, 0.5],
          ['C5', 0.5, 0.5],
          ['E5', 1, 0.5],
          ['G5', 1.5, 1],
          ['E5', 2.5, 0.5],
          ['G5', 3, 1],
          ['A5', 4, 0.5],
          ['F5', 4.5, 0.5],
          ['A5', 5, 0.5],
          ['C6', 5.5, 1.5],
        ];
        for (const [n, at, len] of lead)
          this.tone(bus, 'square', freq(n), s + at * bar * 0.5, len * bar * 0.5 * 0.95, 0.12, {
            cutoff: 3800,
            vibrato: len > 0.9 ? 5 : 0,
          });
        // Marching chords and bass under the calls.
        const chords: [string[], number][] = [
          [['C4', 'E4', 'G4'], 0],
          [['C4', 'E4', 'G4'], 1],
          [['F3', 'A3', 'C4'], 2],
          [['G3', 'B3', 'D4'], 3],
        ];
        for (const [ns, at] of chords)
          for (const n of ns) this.tone(bus, 'triangle', freq(n), s + at * bar, bar * 0.9, 0.1);
        for (let i = 0; i < 8; i++) {
          this.tone(bus, 'sine', 150, s + i * bar * 0.5, 0.14, 0.4, { to: 50 });
          if (i % 2) this.hiss(bus, s + i * bar * 0.5, 0.1, 0.16, 1800, 0.8);
        }
        // The big finish: a held C major chord with a sparkling run on top and a cymbal.
        const f = s + 4 * bar;
        for (const [n, v] of [
          ['C3', 0.3],
          ['C4', 0.18],
          ['E4', 0.15],
          ['G4', 0.15],
          ['C5', 0.12],
        ] as const)
          this.tone(bus, n === 'C3' ? 'triangle' : 'square', freq(n), f, 2.4, v * (n === 'C3' ? 1 : 0.6), {
            cutoff: 3000,
          });
        this.tone(bus, 'square', freq('E6'), f, 2.2, 0.1, { cutoff: 4200, vibrato: 6 });
        this.notes(['C6', 'E6', 'G6', 'C7', 'G6', 'E6', 'G6', 'C7'], f + 0.1, 0.08, 'sine', 0.06, 0.2);
        this.hiss(bus, f, 2.2, 0.16, 7000, 1.5);
        this.tone(bus, 'sine', 120, f, 0.4, 0.6, { to: 40 });
        break;
      }
      case 'deny':
        this.tone(bus, 'square', 220, t, 0.12, 0.12, { cutoff: 1200 });
        this.tone(bus, 'square', 196, t + 0.12, 0.18, 0.12, { cutoff: 1200 });
        break;
      case 'tick':
        // The auction clock counting a second: a dry wood-block tick.
        this.tone(bus, 'triangle', 1700, t, 0.035, 0.16, { to: 1300 });
        this.hiss(bus, t, 0.02, 0.06, 4000, 2);
        break;
      case 'tickUrgent':
        // The last seconds: a brighter double beep.
        this.tone(bus, 'square', 1320, t, 0.06, 0.08, { cutoff: 3000 });
        this.tone(bus, 'square', 1760, t + 0.09, 0.07, 0.08, { cutoff: 3000 });
        break;
      case 'cannon':
        // The cannon going off: a deep thump and a burst of noise.
        this.tone(bus, 'sine', 120, t, 0.45, 0.7, { to: 35 });
        this.hiss(bus, t, 0.5, 0.35, 900, 0.7, 200);
        this.tone(bus, 'square', 300, t, 0.08, 0.12, { to: 80, cutoff: 1200 });
        break;
      case 'honk':
        // A taxi's cheerful two-note honk.
        this.tone(bus, 'square', 523, t, 0.12, 0.09, { cutoff: 1800 });
        this.tone(bus, 'square', 659, t, 0.12, 0.07, { cutoff: 1800 });
        this.tone(bus, 'square', 523, t + 0.16, 0.16, 0.09, { cutoff: 1800 });
        this.tone(bus, 'square', 659, t + 0.16, 0.16, 0.07, { cutoff: 1800 });
        break;
      case 'whoosh':
        // A soft rush of air (balloon lift-off, two players swapping).
        this.hiss(bus, t, 0.6, 0.18, 500, 1.2, 2400);
        this.tone(bus, 'sine', 260, t, 0.5, 0.08, { to: 520 });
        break;
      case 'gavel':
        // Sold (or no sale): the auctioneer's gavel knocks down on the block.
        this.tone(bus, 'sine', 210, t, 0.22, 0.55, { to: 80 });
        this.tone(bus, 'triangle', 700, t, 0.06, 0.22, { to: 350 });
        this.hiss(bus, t, 0.05, 0.2, 1400, 1);
        break;
    }
  }

  // ------------------------------------------------------------ music

  /**
   * Switch the background music (null = silence) with a quick cross-fade: the old song plays on
   * while it fades out and the new one fades in. Safe to call before audio is unlocked.
   */
  music(track: Track | null) {
    if (track === this.track) return;
    this.track = track;
    if (this.ctx) {
      const old = this.player;
      this.player = null;
      if (old) this.fadeOut(old);
      if (track) this.startLoop(old ? CROSSFADE : 0.05);
    }
    this.listeners.forEach((f) => f());
  }

  get currentTrack() {
    return this.track;
  }

  /** Fade a song out over the cross-fade, still playing it meanwhile, then stop it. */
  private fadeOut(p: MusicPlayer) {
    const t = this.ctx!.currentTime;
    const g = p.out.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + CROSSFADE);
    setTimeout(
      () => {
        clearInterval(p.timer);
        p.out.disconnect();
      },
      CROSSFADE * 1000 + 300,
    );
  }

  /** Start the current track on a fresh bar, fading in over `fadeIn` seconds. */
  private startLoop(fadeIn = 0.05) {
    const ctx = this.ctx;
    if (!ctx || !this.track) return;
    if (this.player) clearInterval(this.player.timer);
    const out = ctx.createGain();
    out.connect(this.musicBus);
    const t = ctx.currentTime;
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(1, t + fadeIn);
    const p: MusicPlayer = { track: this.track, out, step: 0, next: t + 0.05, timer: 0 };
    p.timer = window.setInterval(() => this.schedule(p), 40);
    this.player = p;
  }

  private schedule(p: MusicPlayer) {
    const ctx = this.ctx;
    if (!ctx) return;
    const song = SONGS[p.track];
    const stepDur = 60 / song.bpm / 2;
    const bars = song.chords.length;
    const parse = (line: string) => line.split(/\s+/);
    const bus = p.out;
    while (p.next < ctx.currentTime + 0.2) {
      const bar = Math.floor(p.step / 8) % bars;
      const s = p.step % 8;
      const at = p.next;
      const lead = parse(song.lead[bar % song.lead.length]);
      const bass = parse(song.bass[bar % song.bass.length]);
      const drums = parse(song.drums[bar % song.drums.length]);
      const hold = (parts: string[], i: number) => {
        let n = 1;
        while (i + n < parts.length && parts[i + n] === '-') n++;
        return n;
      };
      if (lead[s] && lead[s] !== '.' && lead[s] !== '-')
        this.voice(bus, 'lead', lead[s], at, hold(lead, s) * stepDur);
      if (bass[s] && bass[s] !== '.' && bass[s] !== '-')
        this.voice(bus, 'bass', bass[s], at, hold(bass, s) * stepDur);
      if (s === 0) for (const n of song.chords[bar]) this.voice(bus, 'pad', n, at, stepDur * 8);
      if (s === 4 && p.track !== 'menu' && p.track !== 'memory')
        for (const n of song.chords[bar]) this.voice(bus, 'pad', n, at, stepDur * 3);
      const d = drums[s];
      if (d === 'k') this.tone(bus, 'sine', 150, at, 0.16, 0.5, { to: 45 });
      if (d === 's') this.hiss(bus, at, 0.12, 0.22, 1800, 0.8);
      if (d === 'h') this.hiss(bus, at, 0.04, 0.12, 8000, 1.5);
      p.next += stepDur;
      p.step++;
    }
  }

  private voice(bus: AudioNode, v: Voice, note: string, at: number, dur: number) {
    const f = freq(note);
    if (v === 'lead') {
      this.tone(bus, 'square', f, at, Math.max(0.12, dur * 0.95), 0.07, {
        cutoff: 2600,
        attack: 0.01,
        vibrato: dur > 0.5 ? 4 : 0,
        sustain: true,
      });
      this.tone(bus, 'triangle', f * 2, at, Math.max(0.1, dur * 0.6), 0.03);
    } else if (v === 'bass') {
      this.tone(bus, 'triangle', f, at, Math.max(0.15, dur * 0.9), 0.3, { cutoff: 900, sustain: true });
    } else {
      this.tone(bus, 'sawtooth', f, at, dur, 0.022, { cutoff: 1100, attack: 0.08, sustain: true });
    }
  }
}

export const sound = new AudioEngine();
