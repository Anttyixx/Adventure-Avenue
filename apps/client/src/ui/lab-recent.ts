/**
 * UI Lab controls that were just added or changed, newest first: one entry per push that
 * touched them. The Lab's **New** tab lists them (and they glow wherever they are) until the
 * owner taps them, or until more than `LAB_NEW_PUSHES` pushes have gone by since the owner
 * first saw them in the Lab (`lab.ts` `newControls`), so a few pushes in a row don't hide
 * anything untested.
 *
 * With every push that changes the UI, add one entry at the top and leave older ones alone.
 * `at` is that push's commit count: `git rev-list --count HEAD` plus one, run before committing.
 * The count needs the full history: in a shallow clone (`git rev-parse --is-shallow-repository`
 * says true) run `git fetch --unshallow` first, or the number is far too low and nothing shows.
 * Labels are the controls' exact button text, or a toggle chip's label (`toggle` in `lab.ts`).
 * Entries more than `LAB_RECENT_WINDOW` commits old are ignored, so they can be trimmed freely.
 */
export const LAB_RECENT: { at: number; labels: string[] }[] = [
  {
    at: 593,
    labels: ['Info: stocks page', 'Buy stock', 'Sell stock'],
  },
  {
    at: 592,
    labels: ['Info: stocks page', 'Info: properties page', 'Buy stock', 'Sell stock'],
  },
  {
    at: 591,
    labels: ['Info: stocks page', 'Info: properties page'],
  },
  {
    at: 588,
    labels: ['Coin Derby'],
  },
  {
    at: 587,
    labels: ['Lucky Reels', 'Memory Blocks', 'Coin Derby', 'Lucky Wheel', 'Treasure Split'],
  },
  {
    at: 585,
    labels: ['Info: properties page', 'Info: stocks page'],
  },
  {
    at: 584,
    labels: ['Info: properties page'],
  },
  {
    at: 583,
    labels: ['Info: properties page'],
  },
  {
    at: 582,
    labels: ['Info: properties page', 'Guide', 'Character picker', "What's new", 'Results screen'],
  },
  {
    at: 581,
    labels: ['Info: properties page', 'Info: player page'],
  },
  {
    at: 580,
    labels: ['Info: properties page'],
  },
  {
    at: 579,
    labels: ['Info: properties page'],
  },
  {
    at: 576,
    labels: ['Info: player page', 'Info: stocks page'],
  },
  {
    at: 574,
    labels: ['Info: stocks page', 'Buy stock', 'Sell stock'],
  },
  {
    at: 572,
    labels: ['Info: stocks page', 'Buy stock', 'Info: player page'],
  },
  {
    at: 571,
    labels: ['Info: stocks page', 'Buy stock', 'Lucky Wheel', 'Venture grid (play)'],
  },
  {
    at: 570,
    labels: ['Info: stocks page', 'Buy stock', 'Lucky Wheel', 'Venture grid (play)'],
  },
  {
    at: 569,
    labels: ['Info: stocks page', 'Info: player page', 'Buy stock', 'Venture grid (play)'],
  },
  {
    at: 568,
    labels: ['Buy stock', 'Venture grid (play)', 'Info: stocks page', 'Path choice (roll 4)'],
  },
  {
    at: 567,
    labels: ['Info: stocks page', 'Info: player page', 'Buy stock', 'Venture grid (play)'],
  },
  {
    at: 566,
    labels: [
      'Info: stocks page',
      'Buy stock',
      'Venture grid (play)',
      'Lucky Wheel',
      'Growing bar on any screen',
    ],
  },
  {
    at: 565,
    labels: [
      'Info: stocks page',
      'Info: properties page',
      'Venture grid (play)',
      'Lucky Wheel',
      'Buy stock',
      'Growing bar on any screen',
    ],
  },
  {
    at: 564,
    labels: [
      'Info: stocks page',
      'Venture grid (play)',
      'Buy stock',
      'Lucky Wheel',
      'Info: properties page',
      'Growing bar on any screen',
    ],
  },
  {
    at: 563,
    labels: ['Venture grid (play)', 'Info: stocks page', 'Info: properties page', 'Lucky Wheel', 'Buy stock'],
  },
  {
    at: 562,
    labels: ['Build', 'Renovate'],
  },
  {
    at: 561,
    labels: ['Build', 'Renovate', 'Propose trade', 'Buy stock', 'Invest'],
  },
  {
    at: 560,
    labels: [
      'Card width: short names',
      'Card width: 12-letter names',
      'Longest name (10 letters)',
      'Team cards (Partners)',
      'Team cards (teams mode)',
    ],
  },
  {
    at: 559,
    labels: [
      'Info: stocks page',
      'Info: properties page',
      'Venture grid (play)',
      'Propose trade',
      'Auction a property',
      'Growing bar on any screen',
    ],
  },
  {
    at: 558,
    labels: [
      'Growing bar on any screen',
      'Venture grid (play)',
      'Lucky Wheel',
      'Info: player page',
      'Buy stock',
    ],
  },
  {
    at: 557,
    labels: [
      'Growing bar on any screen',
      'Lucky Wheel',
      'Coin Derby',
      'Lucky Reels',
      'Venture grid (play)',
      'Info: player page',
    ],
  },
  {
    at: 556,
    labels: [
      'Growing bar on any screen',
      'Buy stock',
      'Venture grid (play)',
      'Lucky Wheel',
      'Coin Derby',
      'Info: player page',
    ],
  },
  { at: 555, labels: ['Buy stock', 'Toggle Boon', 'Toggle Boom', 'Toggle raised fees'] },
  {
    at: 552,
    labels: [
      'Toggle Boon',
      'Toggle Boom',
      'Toggle raised fees',
      'Toggle Closed',
      'Motel saved movement',
      'Info: player page',
    ],
  },
  { at: 551, labels: ['Info: player page'] },
  {
    at: 550,
    labels: [
      'Gift shares (venture card)',
      'Status icon: crown',
      'Question tab: crown',
      'Trade offer received',
      'Propose trade',
      'Propose team trade',
      'Full trade cycle',
      'Full team trade cycle',
      'Debt',
      'Team dice tray',
      'Team dice tray (teammate watching)',
      'Info: player page',
      'Ride: taxi',
      'Taxi / fly anywhere (no highlights)',
      'tradeDeal',
      'tradeTeam',
    ],
  },
  { at: 549, labels: ['Lucky Reels', 'Memory Blocks', 'Coin Derby', 'Lucky Wheel', 'Treasure Split'] },
  { at: 547, labels: ['Team dice tray', 'Team dice tray (teammate watching)'] },
  { at: 546, labels: ['Stocks: Partners'] },
  {
    at: 545,
    labels: ['Invest'],
  },
  {
    at: 543,
    labels: ['Invest', 'Propose team trade', 'Stocks: teams game'],
  },
  {
    at: 542,
    labels: ['Lucky Wheel', 'Coin Derby'],
  },
  {
    at: 541,
    labels: [
      'Turn prompt',
      'Team dice tray',
      'Team dice tray (teammate watching)',
      'Build',
      'Renovate',
      'Coin Derby',
      'Debt',
      'Buyout (5x)',
      'Pass the device',
    ],
  },
  {
    at: 540,
    labels: ['Venture grid (play)', 'Lucky Reels', 'Coin Derby', 'Renovate', 'Debt', 'Swap target'],
  },
  {
    at: 539,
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
    at: 538,
    labels: ['Buyout (5x)', 'Trade offer received'],
  },
  {
    at: 537,
    labels: ['Build', 'Renovate', 'Team dice tray', 'Team dice tray (teammate watching)'],
  },
  {
    at: 536,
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
    at: 535,
    labels: ['Info: player page', 'Team page (teams mode)', 'Toggle Boon', 'Toggle Boom', 'Card glance'],
  },
  { at: 534, labels: ['Info: player page', 'Team page (teams mode)'] },
  {
    at: 533,
    labels: [
      'Info: show a shop on the board',
      'Player page over a choice',
      'Info: player page',
      'Team page (teams mode)',
    ],
  },
  {
    at: 532,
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
  { at: 531, labels: ['Venture grid (play)'] },
  { at: 530, labels: ['Venture grid (play)'] },
  { at: 529, labels: ['Venture grid (play)', 'Status icon: move', 'Status icons: play all'] },
  {
    at: 526,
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
    at: 525,
    labels: [
      'Action bar resize test',
      'Pick any square',
      'Build',
      'Gift shares (venture card)',
      'Turn prompt',
    ],
  },
  { at: 524, labels: ['Status icon: wait'] },
  { at: 523, labels: ['Status icon: wait'] },
  {
    at: 522,
    labels: ['Icons view', 'Card layout', 'Log style', 'Stock system', 'Lab board'],
  },
  {
    at: 521,
    labels: ['Status icon: move', 'Status icon: property', 'Status icon: suit', 'Status icons: play all'],
  },
  {
    at: 520,
    labels: ['Status icons: play all', 'Status icon: move', 'Question tab: move'],
  },
  {
    at: 516,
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
