/**
 * Pacing of a turn, in milliseconds. Tune these to make turns easier to follow or quicker.
 * Most things that happen get about a second to themselves so players can take them in.
 * The Fast CPU toggle multiplies everything by FAST_CPU_SPEED during CPU turns.
 */
export const TIMING = {
  /** A fresh match: setup fade, staggered bank jumps, settling, then the HUD entrance. */
  openingBoard: 500,
  openingJump: 650,
  openingStagger: 220,
  openingSettle: 180,
  openingHud: 520,
  openingHudStagger: 90,
  /**
   * Setup to game: a black screen closes in to a circle in the middle (`irisClose`), stays shut
   * a moment (`irisHold`) and opens again on the board (`irisOpen`).
   */
  irisClose: 600,
  irisHold: 220,
  irisOpen: 650,
  /**
   * Rolling for turn order after everyone jumps out of the bank: the dice tumble, each result is
   * shown and its place (1st, 2nd...) pops up, then a pause to read them.
   */
  /** The roll for turn order: players hop out of the crowd into a row (and back after). */
  orderLineup: 320,
  orderRoll: 1000,
  orderPlace: 260,
  orderRead: 900,
  /** The player cards then arrive one by one as a list (and fold into a stack after a moment). */
  orderCard: 420,
  orderCardStagger: 140,
  orderCardsRead: 650,
  /** Moving between menu screens: the old screen's parts shrink away, then the new ones pop up. */
  screenOut: 180,
  screenIn: 380,
  screenStagger: 40,
  /** A tile located from the game log stays highlighted for this long. */
  logFocus: 3000,
  /** Walking one square. */
  step: 420,
  /** Pull into a portal, disappear briefly, then launch onto the destination tile. */
  portalStep: 1100,
  /** How long a tapped character stays picked out (bigger, with its direction arrows). */
  playerLook: 3000,
  /** Pause after a destination is chosen, before the token starts walking. */
  afterChoice: 500,
  /** Flying to a square (the old shared ride; kept for reference). */
  warp: 750,
  /** Each ride straight to a square (`BoardView.travel`): warp beam, portal-tile vortex, cannon
   * shot, balloon float, swap flight and venture-card star trail. A taxi drives the roads at about
   * a quarter second a tile, between the two limits (faster on long rides). */
  travelWarp: 1150,
  travelPortal: 1050,
  travelCannon: 1150,
  travelTaxiMin: 950,
  travelTaxiMax: 4000,
  /** A taxi shrinking into a portal (and again popping out of its partner). */
  taxiPortal: 220,
  travelBalloon: 1900,
  travelSwap: 1050,
  travelCard: 1150,
  /** Die tumbling, then how long the result stays before moving. */
  dieRoll: 900,
  dieHold: 1000,
  /** The die shrinking beside the player after a roll, before they start walking. */
  dieShrink: 420,
  /** A motel's saved die popping out beside the new roll. */
  diePop: 650,
  /** The die flying into the motel at a check-in. */
  dieToMotel: 800,
  /** Teams mode: a die popping away from over a teammate's head, or back in beside it. */
  teamDiePop: 360,
  /** Pause after landing so players see where the token stopped. */
  land: 1000,
  /** Everyone gets reading time before the bar can return to low-priority activity. */
  actionResult: 1000,
  /** Shorter reading slots when several events arrive together; UI time is never CPU-scaled. */
  actionBurst: 800,
  /** Quiet buffer before returning to movement/waiting text. */
  actionIdleGrace: 1200,
  actionQueueLimit: 6,
  /**
   * The end of a turn, before the next player's turn starts: long enough to see the turn's last
   * log entry come in before the log, the player cards and the banner move on.
   */
  turnEnd: 1500,
  /** Extra time for a smooth camera handoff between players. */
  turnPanExtra: 1000,
  /** Camera glide: the previous ~0.6 seconds plus one extra second. */
  turnCamera: 1600,

  /** Start of a turn: banner time, and the pause before CPU / human turns continue. */
  turnBanner: 1300,
  turnStartCpu: 1200,
  turnStartHuman: 700,
  roundBanner: 1400,

  /** A beat after deciding to buy, before the coins fly to the bank. */
  beforePay: 500,
  /** Money moving, a square changing owner or value, a suit picked up. */
  money: 1000,
  owner: 1100,
  value: 1000,
  suit: 0,
  promote: 1800,
  /** A district's stock rising: the zoom to its squares (and back), then the banner and arrows. */
  stockZoom: 600,
  /** Tapping a portal: how long the camera shows it and where it leads before going back. */
  portalShow: 2000,
  stockRise: 1700,
  promoteBanner: 2200,
  bankrupt: 1600,
  bankruptBanner: 2400,
  /** Shops closing: the zoom out to the whole board (and back), each shutter, the gap between
   * shutters, and how long the closed board stays before zooming back. */
  closeZoom: 900,
  closeShutter: 450,
  closeStagger: 70,
  closeHold: 1000,
  /** Collapsed player cards: the old front card dropping down and rising in at the back. */
  cardCycle: 750,
  /** Player cards gathering into a stack (collapse) or fanning back out (expand). */
  cardStack: 504,
  /** The wait between one card and the next as they gather or fan out (a ripple). */
  cardStackStagger: 26,
  /** A game log turn opening out to full size (closing takes 80% of it). */
  logFull: 420,
  /** Banners (the round chip, whose turn it is) gliding up when the one above them leaves. */
  bannerShift: 360,
  /** A stack tapped open into a list: how long it stays open. */
  stackOpen: 3000,
  /** Smart stack: how long a card that changed stays out of the stack after its last change. */
  cardPop: 2800,
  /** The winner dancing under confetti before the results. */
  victory: 6500,
  gameOver: 900,

  /** CPU "thinking" beats: showing the route it picked, before rolling, before other choices. */
  cpuPath: 1100,
  cpuPreRoll: 800,
  cpuDecision: 1100,

  /** Venture card flip, and how long CPU results stay on screen before closing. */
  ventureFlip: 450,
  /** Between tiles of a bonus line flipping over one after another. */
  ventureLineStep: 140,
  /** How long the card stays up for the player who drew it before the board closes by itself. */
  ventureResult: 10000,
  cpuResult: 2300,
  memoryReveal: 600,
  arcadeRoll: 350,
  /** Read everyone’s locked-in bets before the wheel starts. */
  arcadeBets: 2000,
  arcadeWheel: 2800,
  arcadeRace: 1800,
  arcadeResult: 3500,

  /** A live auction ends this long after the last bid (or after it opens, with no bids). */
  auctionWindow: 5000,
  /**
   * Online, the host keeps taking bids this long after its clock runs out, for friends' bids still
   * on their way (their clock also runs a moment behind the host's).
   */
  auctionGrace: 1200,
  /** How long a CPU waits before bidding or passing in a live auction (a random time between). */
  auctionCpuMin: 700,
  auctionCpuMax: 2000,
} as const;

export const FAST_CPU_SPEED = 0.3;
