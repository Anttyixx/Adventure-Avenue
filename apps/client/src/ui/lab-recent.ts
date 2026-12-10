/**
 * UI Lab controls that were just added or changed, newest first: one entry per push that
 * touched them. The Lab's **New** tab lists them (and they glow wherever they are) until the
 * owner taps them, or until more than `LAB_NEW_PUSHES` pushes have gone by since the owner
 * first saw them in the Lab (`lab.ts` `newControls`), so a few pushes in a row don't hide
 * anything untested.
 *
 * With every push that changes the UI, add one entry at the top and leave older ones alone.
 * `at` is that push's commit count: `git rev-list --count HEAD` plus one, run before committing.
 * Labels are the controls' exact button text, or a toggle chip's label (`toggle` in `lab.ts`).
 * Entries more than `LAB_RECENT_WINDOW` commits old are ignored, so they can be trimmed freely.
 */
export const LAB_RECENT: { at: number; labels: string[] }[] = [
  {
    at: 262,
    labels: ['Venture grid (play)', 'Lucky Reels', 'Coin Derby', 'Renovate', 'Debt', 'Swap target'],
  },
  {
    at: 261,
    labels: [
      'Buy prompt',
      'Buyout (5x)',
      'Hostile takeover (venture card)',
      'Buy stock',
      'Sell stock',
      'Build',
      'Renovate',
      'Team dice tray',
      'Invest',
      'Path choice (roll 4)',
      'Pick any square',
      'Turn prompt',
    ],
  },
  {
    at: 260,
    labels: ['Buyout (5x)', 'Trade offer received'],
  },
  {
    at: 259,
    labels: ['Build', 'Renovate', 'Team dice tray', 'Team dice tray (teammate watching)'],
  },
  {
    at: 258,
    labels: [
      'Turn prompt',
      'Buy prompt',
      'Circus upgrade',
      'Bid prompt',
      'Motel stop',
      'Build',
      'Buyout (5x)',
      'Debt',
      'Buy stock',
      'Sell stock',
      'Gift shares (venture card)',
      'Propose trade',
      'Trade offer received',
      'Auction a property',
      'Live auction',
      'Lucky Reels',
      'Coin Derby',
      'Lucky Wheel',
      'Taxi / fly anywhere (no highlights)',
      'Cannon target',
    ],
  },
  {
    at: 257,
    labels: ['Info: player page', 'Team page (teams mode)', 'Toggle Boon', 'Toggle Boom', 'Card glance'],
  },
  { at: 256, labels: ['Info: player page', 'Team page (teams mode)'] },
  {
    at: 255,
    labels: [
      'Info: show a shop on the board',
      'Player page over a choice',
      'Info: player page',
      'Team page (teams mode)',
    ],
  },
  {
    at: 254,
    labels: [
      'Auction a property',
      'Live auction',
      'Live auction (two players here)',
      'Propose trade',
      'Trade offer received',
      'Renovate',
      'Invest',
      'Info: player page',
      'Lucky Reels',
      'Lucky Wheel',
    ],
  },
  { at: 253, labels: ['Venture grid (play)'] },
  { at: 252, labels: ['Venture grid (play)'] },
  { at: 251, labels: ['Venture grid (play)', 'Status icon: move', 'Status icons: play all'] },
  {
    at: 248,
    labels: [
      'Path choice (roll 4)',
      'Pick any square',
      'Turn prompt',
      'Status icon: property',
      'Status icon: suit',
      'Action bar resize test',
    ],
  },
  {
    at: 247,
    labels: [
      'Action bar resize test',
      'Pick any square',
      'Build',
      'Gift shares (venture card)',
      'Turn prompt',
    ],
  },
  { at: 246, labels: ['Status icon: wait'] },
  { at: 245, labels: ['Status icon: wait'] },
  {
    at: 244,
    labels: ['Icons view', 'Card layout', 'Log style', 'Stock system', 'Lab board'],
  },
  {
    at: 243,
    labels: ['Status icon: move', 'Status icon: property', 'Status icon: suit', 'Status icons: play all'],
  },
  {
    at: 242,
    labels: ['Status icons: play all', 'Status icon: move', 'Question tab: move'],
  },
  {
    at: 238,
    labels: [
      'Turn prompt',
      'Team turn prompt (first teammate)',
      'Buy prompt',
      'Status: last action',
      'Status: waiting on',
    ],
  },
];

/** A new control stops being new this many pushes after the owner first saw it in the Lab. */
export const LAB_NEW_PUSHES = 5;
/** Entries older than this many commits are never shown as new. */
export const LAB_RECENT_WINDOW = 40;
