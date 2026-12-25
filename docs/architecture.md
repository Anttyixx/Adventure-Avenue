# Architecture: how Adventure Avenue works

How the code is put together and how data flows through it. The game rules themselves are in
`docs/spec.md`; where each file lives is in `docs/codemap.md`.

## The big picture

```
                 ┌──────────────────────────── apps/client (browser) ───────────────────────────┐
                 │                                                                               │
 main.ts ──────► │ menu / setup screens ──► HotSeat (host.ts) ──► BoardView (board.ts, canvas)   │
 (routing)       │                              │   ▲             Hud (ui/hud.ts, HTML overlays)  │
                 │                    decide()  │   │ emit()      dialogs / pickers (ui/*.ts)     │
                 │                              ▼   │                                           │
                 │                 ┌── packages/engine ─────────────┐                           │
                 │                 │ Game (engine.ts): turn flow    │                           │
                 │                 │ rules.ts, cards.ts, cpu.ts ... │                           │
                 │                 │ GameState: one plain object    │                           │
                 │                 └────────────────────────────────┘                           │
                 │ online: net/ (HostRoom / GuestRoom over PeerJS) shares every decision answer  │
                 └───────────────────────────────────────────────────────────────────────────────┘
```

There is no game server. Every device runs the engine itself; online play keeps the copies in
step by sharing the answers to decisions (see "Online play").

## The engine (`packages/engine`)

### State

The whole match is one serializable object, `GameState` (`types.ts`): settings (rules, target,
round cap, stock system), the board (`nodes`: one `Square` per board square, plus `districts`,
`groups`), the players (`Player`: cash, position, suits, shares, level, stats...), the stock
market (`factor`, `market`), the venture grid (`vg`), the log, net worth history (`hist`), and
the RNG state (`rng`). Nothing in it depends on rendering, so it can be saved, copied
(`cloneState`) and sent over the network as JSON.

`newGame(options)` (`setup.ts`) builds a fresh state from a `BoardDef` and `MatchOptions`: places
players at the bank, resolves district starting prices, picks vacant plots, rolls each
district's stock volatility, fixes each district's share-price offset (`shareOffsets`: starts run
4G-11G by shop value) and shuffles the venture deck.

### The turn flow (`engine.ts`)

`Game` runs the match as plain `async` code that reads like the rules:

```
run() → playTurn() repeatedly:
  turnStart → reopen the player's shops → preRoll (sell stock, trade, auction, renovate, or roll)
  → rollAndMove → move (step by step: passing squares collects suits, pays tolls, visits the bank)
  → land(square) → landShop / landPlot / bankVisit / venture / special squares
  → settleDebt (sell assets if cash < 0) → advance to the next player / round
```

Whenever a player must choose, the engine calls `await this.ask(request)`, which goes to
`io.decide(request)`. Whenever the state changes, it calls `await this.emit(event)`, which goes to
`io.emit(event)`. That is the whole interface (`GameIO`):

- **Decisions** (`decisions.ts`, `DecisionMap`): each kind has a request shape and an answer
  shape, e.g. `buyShop: [{ sq, price }, boolean]` or `path: [{ dests, steps }, number]`. The
  engine checks answers before using them (an invalid answer is treated as a safe default).
- **Events** (`events.ts`, `GameEvent`): `turnStart`, `roll`, `step`, `land`, `money`, `owner`,
  `value`, `suit`, `promote`, `venture`, `auctionBid`, `closed`, `gameOver`, `log`... The state
  is already updated when an event arrives; events exist so the client can animate the change.

**Shared team suits** (`G.sharedSuits`, new teams games): `giveSuit` / `giveWild` (`rules.ts`) set
both teammates' suits and wilds, and `promote` levels both up and pays `K.teamPromotion` of salary
once. Fee raises and closed shops are read team-wide through `feeBoost` / `shopsClosed`, and venture
cards show `cardText(G, card)` (their `teamText` in teams games).

**Shared team money** (`G.sharedCash`, new teams games): teammates' `cash` is one wallet, kept
equal on both. `applyPayments` (every money move) changes it through `rules.ts` `wallet`, and
`netWorth` counts it once with both teammates' property, so both have the team's net worth
(`teamWorth` / `goalWorth` read it). Teammates also share everything else: `rules.ts` `owns(G,
owner, pid)` says whether property counts as a player's (their own or, with `sharedCash`, their
teammate's), and `ownedSquares`, `ownedShops`, `ownedCount`, `dominated`, `expand` and `spendable`
use it, so districts, investing, auctions and debt sales cover the team's property. Shares are kept
equal on both teammates like cash (`giveShares`); `walletHead` picks one of them when adding up all
players' shares (`sharesHeld`, dividends). `validTrade` refuses trades between teammates (`canTradeWith`), except in Partners, where they may
also trade suits and Suit Yourself cards.
`settleDebt` asks the player whose turn it is, from all the team's assets.

**Partners teams** (`G.ownWallets`, the Team Style setting set to Partners; United is shared money, `MatchOptions.teamMoney`):
the older per-player path (no `sharedCash` / `sharedSuits`): each teammate has their own cash,
property, stock and suits, `teamWorth` adds both net worths up. The one team rule on top:
`rules.ts` `districtCounts(G, owner, pid)` counts a teammate's property in a district too, and
`ownedCount`, `dominated` and `expand` use it (not `owns`), so teammates dominate together while
only the buyer may invest. `engine.ts` `teammateStay` then offers `investFlow` on the player's own
shops. `sharedTeam(G)` picks "the team's" wording in logs; cards use `Card.ownText` through
`cardText`. `host.ts` `announceDominations` keys a team's district once and names both owners.

**Teams mode** (`G.mode === 'teams'`, up to three teams of one or two, `Player.team` 0-2,
teammates sharing `Player.color`; setup picks teams by color, settled by `setup.ts` `teamColors`)
changes the turn flow in one place: in `playTurn`, the first of a pair (`G.order` holds each
team's players together) gets ready with `preRoll(p, { mate, last: false })` (its "roll" means
Ready), a `teamActive` event (`prep`) passes the turn to the teammate for their own
`preRoll(mate, { last: true })`, then `teamRoll` (a solo player just rolls): a `teamRoll` event per
teammate, then a `teamDice` decision for the teammate moving first (teammates swap places in
`G.order` at every new round, `rules.ts` `swapTeamLeads`; `newGame` puts a person teamed with a CPU
first in round 1, and `Hud.cardKey` keys team cards by the lowest id so they stay put) (it
carries each split's routes for both teammates, `TeamReach`, so the client can light both and
CPUs can score them), a `teamDice` event and a `teamActive` event back to the first. The
teammate's die waits in `Player.teamDie` and is
used by their own `rollAndMove` (a `roll` event with `team: true`). Everything else asks the
helpers in `rules.ts`: `allies` / `rivalOwned` (teammates' properties are free, no buyouts),
`goalWorth` (the team's net worth, for the win check and "can win"), and `bestPlayer` (the
winner when the game ends without reaching the goal). In normal games these give the same
answers as before. The client draws the dice over the teammates' heads (`BoardView.teamDice`,
`secondGlow` for the teammate's squares) and the picker's tray (`ui/teamdice.ts`).

Because the engine only waits on `decide` and `emit`, the same code runs CPU-only simulations
(`headless.ts`: every seat answered by `cpuDecide`, events dropped), unit tests (scripted
answers) and real games (answers from the UI or the network).

### Rules, numbers and content

- `rules.ts`: pure functions over the state, no decisions: fees (`shopFee`, `squareFee`), shop
  limits (`maxValue`, `investRoom`), stock prices (`stockPrice`, `districtWorth`, `shareBoost`,
  `sellOffCut`, `shareOffsets`), money (`netWorth`, `salary`, `spendable`, `canAfford`), ownership (`dominated`,
  `expand`) and the venture grid's line bonuses.
- `constants.ts`: every tunable number as `K` (with `K.cpu` for CPU behavior). Change balance
  here, not in the rules code. The Stocks lab can override the stock numbers live on a device.
- `cards.ts`: the venture deck as data; each card's `run(game, player)` uses the same `ask`,
  `pay`, `log` helpers as the engine.
- `arcade.ts`: the minigames. The engine decides every random outcome; the player only picks
  when to stop or what to back.
- `cpu.ts`: `cpuDecide(G, request)` answers any decision for a CPU. Each CPU has a level
  (`Player.cpuLevel`: easy, normal, hard, master; `CPU_SKILL` says what each knows how to do) and
  a play style (`Player.style`: risk, stocks, trader; rolled in `newGame` from the seed on a
  generator of its own). A person a CPU stands in for online (disconnected) is played at
  `STAND_IN_LEVEL` (hard) in a style read from their play (`standInStyle`). Choices go through a
  small `brain` (level + style): cash cushion
  (`cushion`, sized to `walletDanger` for hard/master: its own `dangerAhead`, and in teams its
  teammate's when they still move this turn, `mateToMove`), what a shop is worth to it (`ownValue`,
  `loseValue`), route values (`routeValue`, `walkDistance` for forward-only planning), stock
  picks (`stockAppeal`, `stockPick`), trades (`tradeIdea`, `answerTrade`), bids (`cpuBidLimit`)
  and buyouts (`buyoutPays`), motel check-ins (`motelStop`, comparing `reachable` stops). In teams
  a teammate is never a rival (`allies`, `isLeader`), and each teammate keeps its own brain.
  `packages/engine/scripts/tournament.ts` (levels, vs, teams, partners, ablate, try, ptry),
  `winners.ts` and `actions.ts` play CPU-only matches to tune it.
- `rng.ts`: a seeded generator whose state lives in `G.rng`. All randomness must use it.

### Boards

Boards are data (`BoardDef`): squares on a grid (`x`, `y`, type and district), edges
between them, districts and the bank. Built-in boards are text maps in `boards/maps.ts` (one
character per cell, legend at the top of the file), turned into `BoardDef`s by `fromMap`.
`boards/format.ts` defines the `.aaboard.json` file format and `validateBoard` (the rules a
board must meet to be playable), shared by the board editor and imports. Grids are `square` or
`hex` (pointy-top, odd rows shifted right); `apps/client/src/geometry.ts` places cells and draws
tile outlines for both. Which properties start as vacant plots is not fixed by the map: `newGame`
picks 0/1/2/3/4 uniformly shuffled properties per district from the plot setting
(`MatchOptions.plots`), using `G.rng`. No board-wide cap or legacy plot hints influence selection.
Validation requires exactly four properties per declared district, including rejecting empty ones.
The editor represents all properties as board `shop` tiles, strips legacy plot hints and previews
with `plots: none`; only a running game distinguishes shops from vacant plots.

## The client (`apps/client`)

### Screens and start-up (`main.ts`)

`main.ts` loads the sprites and property art, then routes by the address hash: `#ui-lab`,
`#stocks-lab`, `#editor`, an invite link (`?join=CODE`), or the main menu (`ui/menu.ts`). From
the menu: Play opens game setup (`ui/start.ts`, which also opens an online room), Join joins a
room, Continue resumes the saved game, and the board editor (`ui/editor.ts`).

### HotSeat: the bridge between engine and screen (`host.ts`)

`HotSeat` implements `GameIO` and owns one game screen: a `BoardView`, a `Hud` and the `Game`.

- **`decide(request)`**: works out who answers. A CPU: `cpuDecide`, then `showCpu` gives the
  choice a beat on screen so people can follow. A human on this device: `human(request)` shows
  the right prompt (action bar buttons via `hud.prompt`, a choice on the board via
  `board.setChoices`, or a dialog from `ui/modals.ts` / `ui/pick.ts` / `ui/games.ts`) and returns
  the answer. Several humans on one device get a "pass the device" screen between them. Online,
  `decideOnline` adds the network step (below).
- **Live auctions:** the engine asks one `auction` decision; `runAuction` answers it by running the
  live auction on screen (`ui/auction.ts` `LiveAuction`: bids and passes at any time, a 5-second
  clock, CPU bidders). Online only the host runs it: guests send `auctionAct` messages and draw
  the `auction` updates the host sends (`auctionOnline`), then everyone applies the host's answer.
- **Several decisions at once:** party games (`arcade.ts` `choices`) ask every player at the same
  time and wait with `Promise.all`, applying the answers in seat order. CPUs and players on other
  devices answer side by side; people on this device take turns with the one action bar
  (`oneAtATime` chains their prompts). Decision numbers (`seq`) are still handed out in request
  order, so every device numbers them the same, and answers are matched by number whatever order
  they arrive in.
- **`emit(event)`**: turns each event into animation and sound (tokens walking, coins flying,
  rings, banners, gates closing...) and waits the time in `timing.ts` so a turn is easy to follow.
  `refresh()` redraws the board and HUD from the state. After events it announces any stock
  price change (`announceStockMoves`).
- **Net worth on the cards** (`shownWorth`, set as `Hud.worthOf`): stock is counted from
  `stockShown`, not live prices. `trackStock` (in `refresh`) adds a share purchase at its cost
  (or takes a sale off at its proceeds) and values other share changes at the prices shown so
  far; `announceStockMoves` updates `prices[d]` and re-syncs only after each district's rise or
  fall has played. Rules, saves and online play still use the live `netWorth`.
- It also handles pausing (the menu), Fast CPU speed, saving at each turn start, and the game
  over sequence.

**Rematch.** `HotSeat.onRematch` is set by `main.ts` (`play` for games on one device,
`hostRematch` for hosted games): the results screen's Play again calls it with the finished
state, and `rematchOptions` rebuilds the match options from it (players, board from the
collection or the builder's test board, rules, goal, plots, stocks). Online, the host simply
`room.begin`s the new game: guests get a `start` message like the first game's.

**Your-turn alert.** `HotSeat.alertTurn` (online only): `turnStart` for a person on this device
buzzes (`navigator.vibrate`); a hidden tab's title blinks until `visibilitychange` shows it again.

**Fast CPU online.** The host's setting: `HostRoom.shareFast` sends `{ t: 'fast' }` and
`StartInfo.fast`; a guest's `HotSeat` follows `GuestRoom.hostFast` and hides its switch.

**Auto play.** `HotSeat.auto` holds the people on this device a bot is playing for (the game
menu's switch; `setAuto`). `decide` / `decideOnline` answer for them with `cpuDecide` (the Hard
stand-in in their own style) instead of asking, a guest's bot leaving `G.rng` untouched
(`autoAnswer`) since only the host's random numbers count; live auctions treat them as CPUs
(the host's `LiveAuction`, or timed bids sent by a guest).

### The board (`board.ts`)

`BoardView` draws everything on one `<canvas>`:

- **Ground:** `GROUND_SET` (`props.ts`) is `solid` by default: `paintGrass` / `paintLiveGrass`
  fill the visible world with one grass color and nothing below is built. With a game state,
  `paintSceneryOnGrass` adds `foliage.ts` `paintFoliage`: the visible stretch of a river path
  stroked live and foliage pieces planned per 800-unit chunk (cached per state), drawn from
  halved sprite copies (`spriteAt`) sized to the screen; pieces under 14px are skipped. With `textured`,
  `paintLiveGrass` draws the background described next from `ground.ts`: meadow and terrain baked
  into one cached 800-unit chunk per resolution level (96MiB LRU), so a frame paints one layer.
  At most one chunk is built per frame and none while the camera zooms (another level stands
  in; with none, the cheap 0.5 level is built), and `BoardView.warm` pre-builds chunks in idle
  time. Terrain decorations stay live on top (`paintTownFeatures`).
- **Background (textured):** `paintGrass` fills the inverse-camera rectangle with nonrepeating grass
  (`meadow.ts`). Default `SCENERY_SET = terrain` adds `town-terrain.ts` / `town-terrain-art.ts`:
  80-unit grass/water/paving material cells, board-aware clearance, shared contours and soft
  material masks. `terrain-v12/` supplies crisp cartoon lawn and cobblestone materials; water retains its v8 material,
  v8/v9 artwork remains intact and supplies foliage. `townBackgroundFeatures` places trees, flowers, reeds, rocks and lily pads, with
  benches only within 260 world units of a playable tile and planters within 300. No default
  hedge frame, activity clearings or decorative paths. Terrain caches use 800-unit world chunks at 0.5–2 pixels/world unit, selected from the current
  camera transform. Overscan grows with resolution; the LRU is bounded by 256 entries and 128MiB.
  Default decorations draw directly from their PNGs after terrain, with placement plans cached
  separately. Meadow caches also keep camera-dependent resolution levels, with a 128MiB budget
  across levels per source. Meadow patches vary their crops and horizontal flips only; no rotation
  or vertical mirroring is allowed for the active lawn artwork. Layout/canvas caches
  live outside game state and never consume engine randomness.
  `puzzle` retains `park-scenes.ts` / `park-scenes-art.ts` and v10 art; `connected` restores
  the earlier detailed terrain. `park` / `previous` retain older scenery. All PNGs remain.
  The builder omits scenery; `drawParkGround` adds verges below actual roads in games, leaving
  portal stems their normal width. Each verge pass joins road strokes with expanded `tileShape`
  pads so square corners and hex points retain a continuous ground margin. Square/hex Lab
  previews show the active scenery.
- **Static layer:** scenery and tiles are painted once into an offscreen cache
  (`renderStatic` → `paintBoard`). When `dirty` (state changed), `updateStatic` compares each
  square's `squareLook` (everything `drawSquare` reads, fees included) with the last paint and
  `repaintSquares` re-draws only changed squares: their `SQUARE_REACH` boxes are cleared on whole
  device pixels, clipped, and scenery plus every square reaching into them is painted again in
  the same order (`drawSquareClean` isolates each square's context state). More than a third of
  the squares changed, a new state (`setState`) or fonts loading (`redrawAll`) paint it all.
  The settled zoom may also need a sharper copy (never mid-zoom; `maxCacheScale` keeps it under
  16M pixels). `BoardView.warm` also pre-tints each player's tile, flag and shop sprites
  (`tintJobs`) in idle time, since `propCanvas` recolors pixel by pixel on first use. Property images come from `props.ts` (PNG art in `assets/props`, recolored to
  the owner's color) with vector fallbacks in `art.ts`.
- **Each frame:** camera update, the cached board, then ambient animation, closed-shop gates,
  greyed tiles, choice glows, routes, tokens (pixel characters from `sprites.ts`), direction
  arrows, pins, short-lived effects (`fx`: rings, coins, floating text) and the die (plus
  `savedDie`, a motel's saved spaces: `rollDie(..., saved)` pops it out of the motel, `countStep`
  counts it down before the new die, and `dieToMotel` sends the die into the motel at a check-in;
  the engine's `move(p, n, die)` saves only `min(left, die)` there).
- **Choices on the board:** `setChoices(ids, color, onPick, routes?, opts?)` makes squares glow
  and clickable; `clearChoices()` ends it. `highlight` lights squares without making them choices.
- **Camera:** follows the active player (`followPid`) at the player's own zoom (`zoomOut`, set by
  wheel, pinch, -/+ keys). Automatic views override it:
  - _Timed shows_ lock manual zoom (`zoomLocked`): `showHold` (shops closing), `lookAt` (a
    district's stock move, the winner), `peekWhole` (finding a property from a player's info page).
  - _Views waiting on the player_ allow manual zoom and give the player's zoom back when they
    end: `frameIds` (where a roll can reach; only on the roller's device), `fitIds` (set by
    `setChoices`), `overviewHold` (trades). Both `frameIds` and `fitIds` go through `autoFrame`:
    the bounding box of the player and the offered squares (plus a tile margin and room for pins),
    centred in the free area at the zoom that just fits it. The player's own zoom in that view
    (`autoZ`) ranges down to the full zoom-out, and past the frame the centre eases to the board's
    centre (fully there once the whole board fits).
  - `zoomMode` names the three modes for the zoom chip's border: `locked` (a timed show), `auto`
    (a view waiting on the player) or `free` (only the player's `zoomOut`). `onZoom(pct, mode)`
    reports both to the HUD.
  - `centerLeft` (set by `hud.updateInsets` with `.ab-left`, smaller screens): `focusArea` moves
    the camera's center to the middle of the space between the left edge and the player cards.
  - `freeRects` lists the free parts of the screen (from `insets`, plus `cardsTop` and
    `barRight`): left of the cards above the bar, the full width above both, and between a
    bottom-left bar and the cards. `bestView` frames a world box in whichever one fits it
    biggest (the roomier one on a near tie), centered there; `autoFrame`, `frameSquares`,
    `freeFit` and `wholeCenter` (the whole board's centre at a zoom) all use it.
  - While `frozen`, the camera holds too (`updateCamera` is skipped from the moment it freezes, the last frame included: a step towards the grown panel's room showed as a shake), so it moves on smoothly
    after the HUD unfreezes (e.g. the grown action bar finishing its shrink).
  - `insets` (set by `hud.updateInsets`) is the screen area covered by HUD panels, so framing
    keeps squares out from under them. They are where the panels rest, not where they are
    mid-animation: while the action panel shrinks back into the bar, the bar counts where it
    lands (`Hud.barRest`, with the tab's `restHeadroom`), and the toolbar and info chip count
    without their slide, so the camera aims straight for its final view.

Camera zooms stay smooth because background chunks follow `chunk-budget.ts`: chunks use half
resolution at a canvas scale of 0.5 or less and 2x only from 1.5, a live frame builds at most one new chunk
(an already-built chunk at the other resolution stands in until then), and the caches never drop
chunks drawn in the current frame (a whole-board view used to evict and rebuild chunks every frame).
`BoardView` also only re-renders its static board picture at a higher scale, never a lower one.

### The HUD (`ui/hud.ts`)

While any pop-up is up, `Hud.updateLock` (a MutationObserver on the HUD's layers) adds
`.hud.locked` and sets `board.locked`, so only the action bar and the toolbar's View board, Game
log, Music and Menu respond.

`Hud` owns every HTML overlay on the game screen, by name (see `CLAUDE.md`/`AGENTS.md` naming):
the info chip and Info button (top left; `toggleInfo` opens the info pop-ups from `ui/info.ts`), the toolbar (zoom chip, Game log, Music, Menu), the
action bar (`.prompt-center`: `prompt()` shows a question with buttons and returns a promise of
the choice; `status()` shows what is happening; `updateInsets()` moves it bottom left with
`.ab-left` when the window is too narrow to center it), the Game log button (in the toolbar) and the log panel it opens, the player cards
(bottom right; pointing at a card's character shows a small glance pop-up, `Hud.showGlance`, and clicking the character opens that player's info page, drawn by `ui/overview.ts`) with the
Stocks, Properties and layout chips under them, tooltips, banners,
and modals (`modal()` for any centered dialog). It re-renders from the state on `render(G)`.

**Action panel** (`Hud.updateGrow`): on small screens (`growScreen`) the pop-ups that offer
View board (`offerViewBoard`, which also hears them close, and `setPeek`) don't sit above the
bar: `.hud.grown` makes the action bar itself fill the screen (the action panel), its controls
along the bottom, the pop-up layer filling the room above them, the toolbar sliding away, and the
status chip (`StatusChip.grow`) keeping its tab on the panel's top edge with the View board
button (`.ab-view`) on its end. The change morphs like the status line ↔ action bar one:
`copyBar` snapshots the old content, `morphPanel` animates the bar's box (rect and corners) from
its old rect to its new one while `leaveCopy` waves the old content out and the new content,
pinned in `.panel-content` at its final place, waves in on `morphAsk`'s timing; growing,
the pop-up is clipped to the panel and `popInParts` pops its pieces (`outUnits`) in one by one once
the panel is 90% open, in the order its edges passed them (boxes that were split
up but draw a background, from `outUnits`' `boxes`, pop in just before their first piece) (the pop-up's own opening animations are finished first, and `updateInsets` runs
once the controls sit in `.panel-content`, counting their children, so the pieces are measured in
their final places). `.panel-morph` draws the bar like the panel while it resizes (no
blur or glow), and `morphAsk` stands down until the resize is done.
Growing is deferred a microtask after `offerViewBoard` (pop-ups draw their content after offering
View board), and `updateInsets` measures the panel's bottom row (`--ask-free`) from its visible
pieces only. Shrinking swaps the pop-up for a still copy (`ghostLayers`; the closing pop-up may already be
removed); a frame in, `applyGrow` switches the HUD out of the panel's layout and `morphPanel`
shrinks the panel at once, clipping the copy to it and fading its pieces as its edges reach them
(`popOutParts`). The tab holds its heading (`StatusChip.hold`) and the board stays
frozen (`closeFreeze`) until halfway through the shrink. `morphPanel` only finishes the bar's
finite animations before measuring (finishing its looping glow would throw).
Looking at the board from it, `syncPeekBar` shows a Back bar (`.peek-bar`) standing in for
the bar, and `setPeek` changes the bar's content before the panel shrinks into it. The
pop-up modules need no changes of their own: it is all the HUD, the chip and CSS. It is
rechecked whenever a pop-up offers or drops View board, on a peek and on every resize.

Hidden stack cards use CSS size containment and stretch within the front card's grid row;
status rows on hidden cards never change that row's height. Opened/popped cards retain their
natural height. `Hud.glide` samples current positions but uses explicit intended depth transforms
for destinations. Its generation guard prevents cancelled glides from clearing a newer glide's
transition lock. Reduced motion cancels prior animations before applying the final layout.

### Rides (jumps straight to a square)

The engine's `warp(p, to, how, other)` emits `{ type: 'warp', from, how, other }`: `how` names what
carried the player (`TravelKind`: warp, portal, cannon, taxi, balloon, swap/swapBack, card, home).
It changes nothing in the state, so online play and saves are unaffected. `HotSeat.emit` picks the
message and sound and calls `BoardView.travel`, which runs a per-ride animation: the token takes a
special pose (`Token.portal`: alpha, scale, spin; no disc or name plate) while its position moves,
and short-lived effects (`fx`, which may now start later than they are added) draw the beam,
vortex, smoke, taxi, balloon, trails or stars from `travel-art.ts`. A swap animates both players on
the first event; the second (`swapBack`) only snaps. `portalStep` adds sparks and a streak. The
taxi drives in a straight line from start to stop (over grass too), so it works on boards made of
separate pieces.

### Portal rendering and travel

`newGame` registers all portal endpoints independently of graph-neighbor deduplication. Runtime
portal records include optional `toSide`; this keeps parallel links paired correctly and remains
compatible with older saves. `portal-links.ts` resolves exact partner sides and allowed flow;
`portal-link-art.ts` draws shared directional feedback for the editor and portal-tap effects.
`portal-travel.ts` provides pure poses for `BoardView.portalStep`, which updates the die once,
animates for `TIMING.portalStep`, clears the transient token pose and resumes normal stepping.
`drawTokens` transforms only the traveling sprite and hides its name/base until arrival.
`drawPortalRing` composes a fixed v13 frame with tinted vortex layers, a pulse and orbit lights.
`drawPortals` passes continuous unwrapped time; reduced motion passes zero. The game and builder
share the renderer. `TRANSPORT_SET` in `props.ts` selects v13 portals or preserves earlier artwork. `WARP_SET`
selects the active v14 flat star independently; `drawSquare` gives it a ground-plane position
and top label. Uniform scaling keeps its width and height equal on both grids.

### Online play (`net/`)

Lockstep, no server: every device runs the same engine from the same starting state, and the
engine only branches on decision answers and the RNG. So:

1. The host (`HostRoom`) numbers every decision in order (`seq`).
2. The player who owns the decision answers it on their device (a guest sends it to the host,
   `ToHost.answer`); the host checks it came from the right seat. CPU seats, and players who
   dropped, are answered by the host with `cpuDecide`.
3. The host broadcasts each answer with the RNG state after it (`ToGuest.ans`); every copy
   applies it and plays on.
4. At each turn start the host sends a hash of its state; a guest whose copy drifted asks for a
   resync and replays from the turn's starting state (`StartInfo`).

Connections are WebRTC data channels through PeerJS (`peer.ts`; PeerJS's public server only
introduces the browsers; dev builds accept `?peer=host:port` to use a local PeerJS server for
testing). The room code maps to a peer id (`roomPeerId`). Guests that drop keep
retrying and rejoin mid-game. `NET_VERSION` must change whenever the engine's behavior changes,
so mismatched builds refuse to play together. `GameLink` (`link.ts`) is the interface `HotSeat`
uses, implemented by `HostRoom` and `GuestRoom`.

### Saves and settings

- `save.ts`: the game state is saved to `localStorage` at every turn start (and the room details
  for online games, so the host can reopen it). Continue on the main menu resumes it.
- Other `localStorage` keys (all prefixed `adventure-avenue-`): setup options, audio volumes,
  Fast CPU, saved player names, custom boards (`boardstore.ts`), the guest's rejoin info, Stocks
  lab settings, the last "What's new" seen.
- Reading `localStorage` is always wrapped in `try`/`catch` (private browsing can throw).

### Sound (`audio.ts`)

All sound is synthesized with the Web Audio API (no audio files): `sound.play('buy')` for an
effect (`Sfx` lists them), `sound.music('game')` for a looping track. Audio starts after the
first touch or key press, as browsers require. `currentTrack` and `TRACK_NAMES` supply the
live track title to `ui/soundpanel.ts`. `onChange` notifies settings, readiness and track changes,
including track selection before audio unlock. Shared controls synchronize while the game menu
is detached; `disposeSoundControls` releases their listeners when the HUD is destroyed. The
nonmodal sound pop-up handles positioning, dismissal, focus return and its own cleanup. The
HUD places its Music chip between Game log and Menu.

## Loading and speed

What keeps the game quick to load and smooth to play (measured with a throttled phone-size
browser: start-up went from 14.4 MB and 4.6 s to 4.4 MB and 1.7 s, and frames from 17 to 40+ a
second):

- **The board reaches the screen's bottom:** iPad and iPhone Safari can report a window height
  that stops above the curved bottom edge and tint the strip below. `BoardView.resize` makes the
  canvas taller by `screenBelow` (`viewport.ts`: the large viewport, `100lvh`, past the game's
  bottom, plus the bottom safe area), so the town is drawn down there; `h`, which the camera
  frames, stays the game's own height, so nothing the player needs sits in the strip.
- **Taps act at once:** `html, body` set `touch-action: manipulation`, so iPad Safari doesn't
  wait after each tap to see whether it is the start of a double-tap zoom. (Elements that set
  `touch-action: none`, such as the board, keep it.)
- **Only the art that is drawn is downloaded** (`props.ts`). `loadProps()` skips `LAZY_FILES`:
  the painted-ground sets (`terrain-v12`, `terrain-v8`, `terrain-details-v9`,
  `park-modules-v10`, `landscape-v4`, `scenery-v5`, `park-v6`) that `GROUND_SET = 'solid'` never
  draws, apart from the foliage pieces in `SOLID_GROUND_ART`. If anything asks for a skipped image
  (`propCanvas`), it is fetched then (`lateLoad`) and `onLateProp` listeners (the board) draw
  again with it; `loadAllProps()` fetches everything (the Lab's sprite gallery). When switching a
  look back on or using a new image from those sets on plain grass, add it to `SOLID_GROUND_ART`
  (or nothing: it self-heals, a moment late).
- **The menu opens before the rest of the art** (`main.ts`): it needs only the characters, the coin
  and the shops (`loadMenuProps`). Everything else downloads behind it (`artReady`), and leaving
  the menu waits for that. New art on the main menu must be added to `loadMenuProps`. Other first
  screens (labs, builder, going back into an online game) wait for everything.
- **The fonts come with the game** (`fonts.css`, `assets/fonts`): the same files Google Fonts serves,
  preloaded in `index.html`, so the first screen doesn't wait on another site.
- **Files are kept on the device** (`sw.js`, a service worker, started by `keep-files.ts`). GitHub
  Pages lets browsers trust a file for only ten minutes. Everything in `assets/` has a hash of its
  contents in its name, so a kept copy is never out of date and is used without asking. The page and
  `version.json` are never kept, so `update.ts` still finds new builds. `vite.config.ts` fills in
  each build's file list, which also clears out older builds' files; each deploy folder has its own
  cache. The dev server doesn't use it.
- **Images are only decoded at start-up.** Their pixels are read (`sourceOf`, `tintOf`) the first
  time an image is drawn recolored; images with nothing to recolor are copied straight to a
  canvas. This cut start-up work and memory (111 MB to 26 MB of heap).
- **Built images are lossless WebP** (`webpImages` in `vite.config.ts`, using `sharp`): the same
  pixels, about 40% smaller. Source PNGs are untouched and the dev server uses them as they are.
- **Rarely used screens load on demand:** the UI Lab, Stocks lab, board builder, What's new and
  the release notes (`changelog.ts`) are separate chunks, fetched with `import()` when opened.
  Keep them out of the main script: nothing the menu or a game needs may import them directly
  (the dev menu reads the Lab's sections from `ui/lab-sections.ts` for this reason). The build
  warns "dynamic import will not move module into another chunk" if one slips back in.
- **The board draws only as often as it needs to** (`BoardView.pace`). Every frame while anything
  moves (camera, characters, effects, the die, hovers: compared as a small text "scene" each
  frame) and for `IDLE_AFTER_MS` (600 ms) after; then 30 frames a second for the gentle
  time-based motion (cloud shadows, idle characters, pulsing choices). New animated state that
  must be smooth should either change something in that scene text or be added to it. While an
  arcade game covers the board, `BoardView.backdropMs` (set by `ArcadeStage`, 125 ms) caps the
  board at about 8 frames a second so the game's own animations get the device's time; a View
  board peek sets it back to 0. Avoid filters (drop shadows, blurs) on anything that spins or moves every
  frame: they are redrawn each frame. **Never put a full-screen `backdrop-filter` over content
  that keeps changing** (the board, floating player cards): the blur is redone every frame, and
  measured with the CPU slowed 4x it halved the arcade's frame rate (about 21 vs 50 frames a
  second). So while a pop-up's blurred wash is up (`.over-cards`, or `.wash-all`, which the arcade layer always has; which the phones' full-screen
  `.stock-layer.fill` also gets, or the growing action bar's `.ab-grow`), everything behind it is frozen: `Hud.updateLock` sets
  `BoardView.frozen` (the board draws one last frame, then nothing until unfrozen: its frame
  loop returns at once, without even measuring the window) and `.hud.frozen`
  (animations under the wash paused), so the blur is worked out once. The `.hud::after` strip
  under a spread action bar has no pop-up to freeze for, so it stays a plain wash. The arcade also
  pauses the player cards' idle animations (`.hud.arcade-open`), the grown panel pauses the
  hidden toolbar's loops, Coin Derby's racers move by `transform` on their own layers with the
  shadow drawn into the sprite (moving them by `left` under a `drop-shadow` filter repainted
  every lane each frame, and lagged on iPads), its stones fill without a fade, and Lucky Reels reuses one set of
  symbol images per slot, animating them with transforms only.
- **The board is two layers** (`board-gl.ts`). The still layer (grass, river, foliage, board picture)
  is drawn by the graphics card (WebGL 2) on its own canvas (`.board-back`); everything that moves is
  on the ordinary canvas above it (`BoardView.ctx`), which is see-through. While the camera is still
  the lower layer isn't drawn at all; while it moves, pictures already on the card are only put
  somewhere else. The board picture is kept in 256-unit patches: a square that changed repaints only
  its patches (`repaintAround`), and a sharper board fills in a few patches a frame
  (`repaintAll`, `BUDGET_MS`) instead of stopping the game. If the browser takes the card away
  (`webglcontextlost`), the plain canvas takes over until it is back.
- **Without a graphics card** (no WebGL 2, or one imitated by the processor: `createBoardGL` returns
  null) one canvas draws everything. `drawBackdrop` then keeps the still parts in a screen-sized
  picture while the camera stands still. Anything new that changes the still picture must clear
  `backdropFor` and tell `gl` (as `renderStatic` and `updateStatic` do).
- **The camera moves by time, not by frame** (`updateCamera`): the same speed at 30, 60 or 120 frames
  a second. Do the same for any new easing.
- **No live blurs over the board**: a `backdrop-filter` over the board is redone every time the board
  moves. HUD panels are nearly solid instead (end of `style.css`); only pop-ups over a frozen
  board blur. Endless animations change only `transform` and `opacity`.
- **Art in pop-ups**: `propIconURL` gives the image file itself when there is nothing to recolor.
  Recolored art a pop-up opens with is made while idle (`BoardView.warmUps`).
- **Measuring on a real device**: the dev menu's **Show speed** puts frames a second on the screen
  (`ui/speed-meter.ts`), and **Board drawing** switches the graphics card off to compare
  (`localStorage['aa-board-drawing']`: `canvas` or `webgl`, the latter also where it would be slow).
- **Slow devices get a less sharp board** (`BoardView.watchSpeed`): if over 60% of 120 busy
  frames take longer than 28 ms, the canvas drops from 3x to 2x pixels (then to 1.5x), never
  lower, and only on sharp screens.

The scripts used to measure this are not in the repo; the method: Playwright with CDP
`Emulation.setCPUThrottlingRate` 4, a 844x390 3x viewport, network totals from
`Network.loadingFinished`, frame times from `requestAnimationFrame`, hot spots from the CDP
`Profiler`.

## Build and deploy

- Vite builds `apps/client` into `apps/client/dist`. `vite.config.ts` injects `__BUILD__` (branch
  and commit) used by `build.ts` for the version chip and the update check (`update.ts` reloads
  the page when a newer build is live).
- GitHub Actions: `ci.yml` runs lint, typecheck, tests and build on every push.
  `pages.yml` deploys `dev` to `/dev/` and `main` to the site root on the `gh-pages` branch.
- GitHub Pages only serves files: no game server, no custom cache headers (ten minutes at most, which
  is why the service worker exists). Online play uses PeerJS's free public servers: one introduces the
  browsers, and shared relay (TURN) servers help when a network blocks direct connections. There is
  no promise they stay up.

## Recipes

- **New rule or balance change:** constants in `constants.ts`; logic in `engine.ts` / `rules.ts`;
  CPU handling in `cpu.ts`; a test in `packages/engine/test/`; spec; changelog; bump
  `NET_VERSION`.
- **New decision:** add it to `DecisionMap` (`decisions.ts`), ask it with `this.ask(...)` in the
  engine, answer it in `cpuDecide` (`cpu.ts`), in `HotSeat.human` (`host.ts`) and describe it in
  `ui/activity.ts`.
- **New event:** add it to `GameEvent` (`events.ts`), emit it from the engine, animate it in
  `HotSeat.emit` (`host.ts`).
- **New venture card:** add an entry to `CARDS` in `cards.ts` (mark stock cards `std` so the Easy
  deck leaves them out).
- **New UI element:** design it by `docs/design.md`, build it with `h()`, style it in `style.css`, add a UI Lab control and list
  it in a new `LAB_RECENT` entry (`ui/lab-recent.ts`).
- **New built-in board:** draw it as a text map in `boards/maps.ts`, add it to `BUILT_IN_BOARDS`
  in `boards/builtin.ts`; the board tests check it is valid.
- **New sound:** add the name to `Sfx` and `SFX_NAMES` and a `case` in `AudioEngine.play`
  (`audio.ts`).

### Action bar resizing

`Hud.askSize()` captures the visible size and synchronously releases any previous animation.
`morphAsk()` measures the destination once, holds its content in a temporary `.ask-content`
wrapper at that width and height, then animates the shell for 740ms. Measurements retain
fractional pixels. Prompt text uses a 220ms Web Animations clip-path reveal, started once per new message
after sizing begins. It does not move text or alter layout, survives reparenting without
restarting, and is skipped with reduced motion. The former CSS `rise` animation must not be
used here because reparenting restarts it. Identical status messages keep their existing nodes. Completion unwraps the
same nodes, preserving listeners and focus. The root/card ResizeObserver retargets the bar
when available space changes. A MutationObserver batches later text and form changes into one
resize per frame. Both observers are disconnected when the HUD is destroyed. Reduced motion
uses the natural layout immediately. UI Lab: “Action bar resize test”.

### Observer result and wait messages

`HotSeat` announces `land` using `squareName` and remembers the latest roll for movement
choices. `activity()` combines a matching roll and path decision; non-roll movement stays
explicit. `Hud.tick()` accepts a result hold duration. `status()` records the actual wait
immediately for the log, while the action bar holds the preceding result up to 2.5 seconds.
New results cancel old timers; movement/turn statuses bypass the hold, local prompts clear it,
and HUD destruction cancels it. This timer never blocks engine or network decisions.

`paymentActivity()` formats confirmed transaction results from money events. `HotSeat.emit`
publishes these before `beforePay`/money animation waits, using already committed engine state.
Buyouts have split payments, so the early message does not present one part as the total.
`Hud.finishPrompt()` clears the completed wait and its timer, including the log's waiting line.
The later engine log remains authoritative and adds full transaction details without extra log entries.
UI Lab: “Buy result timing” uses an isolated cloned game and an actual engine purchase.

### Board builder overview

`ui/editor.ts` (`openEditor`) edits a `BoardDef` on a full 32 × 20 grid drawn on its own canvas
with the game's painters (`paintBoard`, `paintSquare`, `drawTileGlow`, `drawRingBurst` from
`board.ts`). The screen is the game's HUD layout:

- **Info chip** (top left): name, save status, Board settings (with the problem-count badge).
- **Toolbar** (top right): zoom chip (tap: reset zoom and recenter), Undo, Save, Test play, Menu.
- **Tool rail** (left): Select, Move, Pan, Draw, Erase. Move drags a single tile from pointer down to release, using the shared selection preview and atomic placement; cancellation never mutates the board. Pan also works with right/middle-drag,
  Space+drag, two fingers and arrow keys; the camera eases (`pan`, `cameraPan`, `clampPan`).
- **Tiles pane** (right, only while placing): the game's tile art; the chosen one glows.
- **Side panels** (right): Board settings (grid, author, district cards with steppers, problems)
  and the selected tile's info (its problems, district, starting value, warp/portal links).
- **Action bar** (bottom): what the tool does or where the next property goes, plus Move / Erase
  for a selection (Erase keeps the bank). Morphs like the game's.
- **On the board:** selected tiles glow like game choices; placed tiles bounce inside a gold ring;
  tiles with problems carry red/yellow badges (`BoardIssue`s from `validateBoard`); a selected
  warp/portal shows its link line (`drawLink`).

The Blank tile (`SquareType` 'blank') is a builder placeholder: placeable, drawn as a dashed empty
tile, and an error in `validateBoard` until replaced, so it never reaches a game. The view chip
switches the cached board picture between `paintBoard` and `paintTileTypes` (part of
`boardImageKey`).

Draw places neutral properties; its Districts palette paints membership using `editor-districts.ts` `assignPropertyDistrict`. An optional `BoardSquareDef.districtOrder` retains assignment chronology; painting into a full district unassigns its oldest member. Warp/portal colors are automatic (`transport.ts`), every
edit is one undo step (`snapshot`), and `recompute` re-derives roads, the bank, transport links and
problems after each change. Questions use the game-style `ask()` pop-up.

### Board editor selection

`ui/editor.ts` keeps a set of selected square indices. Click or drag selects tiles; the action
bar moves or erases the group. Movement is a preview until placement, so Cancel does not mutate
the saved board. The base cache omits lifted tiles and their roads, then draws source outlines
and snapped tile art above it. `ui/editor-selection.ts` translates hex groups in axial coordinates,
checks bounds, replaces destination tiles, remaps indices and connects every adjacent tile.
A committed move or group erase takes one undo snapshot. Draw alone exposes the tile pane;
Board settings is in the top-left info bar. Single selection draws a separate right-side options
panel; the centered action bar switches to status styling whenever it has no controls.
`selectionAnchor` chooses the cell nearest the group's center; it never tries to warp the OS cursor.
`ensureEditorBank` seeds a missing bank and removes duplicate banks when opening an editing board.
Painting and erasing skip the bank; selection groups cannot replace an unselected bank and their
Erase action is hidden when they contain one. The Draw icon is a pencil.

### District starting prices

`property-values.ts` `districtStartingValues(board)` uses BFS over roads and warp links, then
resolves each district's distance-based default, optional `District.startingValue` override and
per-property prices. For four properties the result is average-30, average, average, average+30,
ranked by walking distance with coordinate/index tie breaks. Other group sizes keep the same
arithmetic mean. This runs before plot selection in `newGame` and is also the editor's preview.
Defaults are independent of overrides, so Reset simply deletes `startingValue`. Legacy tile
`base`/`autoBase` fields remain readable but no longer set new-game prices. Resumed game saves
already contain resolved base/value fields and keep them. New-game changes bump `NET_VERSION`.

### Editor districts and problems

`ui/editor-districts.ts` owns the twelve default colors/names, lazy `districtChoices` and `assignPropertyDistrict`. Draw adds neutral properties without creating a district. Draw → Districts chooses a color in the action bar and paints existing properties. A district is appended on first actual assignment; full colors remain selectable. Adding a fifth member unassigns the oldest, using optional `BoardSquareDef.districtOrder` (tile order for legacy members). This order survives saves, exports, imports, movement and Undo. The tile inspector offers No district and the same reassignment behavior. Validation still requires each property to belong to a district and each district to have exactly four properties.

`validateBoard` (`boards/format.ts`) returns `issues` besides the `errors`/`warnings` strings:
each `BoardIssue` has a level, the board-wide text, the squares it concerns, a per-tile text and a
badge mark. The editor groups them by square (`tileIssues`) to draw badges on the canvas, list a
selected tile's problems, count them on the Board settings button and link problem rows to tiles.

### Builder zoom and action-bar layout

`zoom.ts` keeps the game curve unchanged. The builder uses `EDITOR_ZOOM_MIN_OUT` (-one third
of the old range) and `editorZoomPercent` to extend 250%–100% to 300%–100%, adding ten 5% steps.
Its initial/reset view is 300%; cache resolution includes this closer limit.

`ui/editor.ts` captures the current shell rectangle, releases old locks, renders and measures the
new natural layout once, then sets `--ed-content-width/height` while the shell animates. The
morphing content overrides its parent-relative max-width and keeps its own final height, so no
intermediate shell size can rewrap it. New messages use the game's 220ms, 16-step clip-path
reveal. Unchanged prompt nodes are reused across inspector rebuilds so the reveal never restarts.
New options settle with transform and opacity.
Stage resize, font readiness and each district departure retarget this layout safely; completion
releases the locks. The game's `Hud.morphAsk` and its stepped reveal remain unchanged.

### Builder tile pane

The palette's fixed Tiles heading sits above `.ed-palette-list`, which scrolls category sections
with two-column art-only buttons. `PALETTE` groups properties, suits, specials and transport.
`drawPalette` crops the art closer and scales it to the column width, preserving list scrolling
and the focused tool across rebuilds. Tile-name tooltips and selection corner checks are absent;
accessible names/descriptions and a selected glow remain. The board hover overlay adds a tint
and scales its two contrast stroke widths inversely with camera scale to retain 6px/3px screen widths.

Portal links (`BoardDef.portalLinks`) are plain graph neighbors: `setup.ts` adds them to `nb`,
records each end on the square (`portals`: the other tile, this tile's side, and the portal's
kind), and a one-way link adds the entrance to the exit's `noGo`. `boards/portal-tiles.ts`
`convertPortalTiles` turns retired portal tiles into portal links for built-in, saved and imported
boards; saved games keep portal tiles, which still play as described next.

Portal tile traversal in `Game.destinations` inserts entry and exit into the route path while spending
only one road step. `Game.move` emits a step for entry and a warp for the exit, tracks remaining
steps separately from path length, and resumes walking with free direction. Arrival at the exit
does not retrigger a portal; bank passing/landing behavior follows remaining steps.

### Arcade decisions and reveals

`arcade.ts` owns the five-game rotation, set scoring, bets and seeded race/wheel outcomes.
`reels` asks one keep/reroll decision at a time; `arcadeChoice` collects each player's private
choice in turn order starting with the player who landed (the request carries that `order`)
through the normal host/guest decision protocol, and `arcadeRound` reveals everyone's choices
together (`rows[].choice`, derby `score`/`previous` in spaces). On the client, `ui/arcade.ts`
`ArcadeStage` is one board per game, opened by `HotSeat.stage(game)` on the first request (as a
spectator in `spectate`, or to choose in `human`) and closed after the final result
(`endArcade`); the action bar carries its prompts. No client animation decides anything.
The UI Lab launches the actual engine games through an isolated, non-saving HotSeat.

### PNG artwork selection

`props.ts` resolves legacy images and the layered `assets/tiles-v2` set by logical sprite key.
Layered files override matching legacy keys only when `ART_SET` is `layered`; existing paired
Checkpoint/Circus/Motel images stay mapped to their original files. `propCanvas` composites aligned
grey masks, and `drawStamp` renders full sprite frames for geometry and scenery. Base-only new
assets bypass blue detection. `ART_SOURCES` supplies source URLs to the Lab inspector. Canvas
fallbacks remain available for `classic` and initial loading. Artwork changes do not alter saves
or engine/network outcomes.

`props.ts` applies `properties-v3` overrides after the board-art mapping when `PROPERTY_SET` is
`painted` and `ART_SET` is `layered`. Choosing `previous` skips those overrides, preserving the
prior layered buildings and original paired art. No old image files are overwritten.

Online connections use PeerJS binary serialization, which chunks large snapshots. JSON serialization rejects messages above roughly 16KB and cannot carry saved-game snapshots reliably. Reopened rooms lock their seats but wait for Resume before sending start; lobby details are delivered first.

### Fresh-match presentation

`main.ts` explicitly marks only new setup launches for the opening; `HostRoom.begin(G, true)` forwards optional `StartInfo.opening` to guests. Saved resumes call `begin` without that flag, and `turnStart` snapshots omit it, so reconnect/resync never resets tokens to the bank. The field changes presentation only, with no engine actions or random draws.

`HotSeat` prepares a hidden HUD and `BoardView.prepareOpening` before any frame, then awaits `playOpening` before `Game.run`. `game-opening.ts` owns the pure staggered player pose, abortable phase delays, the setup-to-game circle wipe (`irisToGame`, which `main.ts` starts before creating the game so `playOpening` can await `curtainOpen`) and `orderRolls` (the turn-order dice: distinct faces, highest first, picked by a local xorshift seeded from `G.rng` without advancing it, so it is presentation only and needs no `NET_VERSION` bump). After the jumps `BoardView.rollOrder` hops the tokens into a row (`lineup`, which `snapTokens` respects while it lasts; `finishOpening` clears it) and shows each die over its player, then `Hud.introCards` brings the cards in as a list (opening a Stack like a tap, then `closeStack`). `BoardView.playOpening` uses a single cancellable animation frame loop for all bank jumps; `openingHidden` prevents token snapping/refreshes from exposing players early. A temporary bank camera ignores hidden HUD insets. Music is silenced at construction, and `gameStart` effects run independently until the final landing allows game music. HUD entrance uses additive translation; `finishOpening` restores normal token names/slots and camera behavior. `destroy` aborts phase waits and resolves any active token animation. The UI Lab can play the same sequence without running engine turns.

### Jackpot pots

`Square.pot` is optional serializable game state, initialized to zero only for new jackpot nodes; board definitions do not carry pots. `Game.passSquare` adds the fixed contribution before emitting its money event. `collectJackpot` clears the pot and credits the stopping player once, without `chargeFee` commissions/dividends. `warp` handles stopping Jackpot arrivals alongside immediate suit collection; its `passing` argument defers portal-through collection to `passSquare`. `land`’s arrival-handled flag prevents a second pickup after transport. The full square participates in `squareLook`, so pot changes invalidate the cached tile. `money.sq` identifies both contribution destinations and payout sources for HotSeat coin animation. Save JSON preserves pots; old saves default to zero.
