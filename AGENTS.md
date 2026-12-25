# Adventure Avenue: guide for AI assistants

This file is for any AI coding assistant working on the project (ChatGPT/Codex, Claude, others).
`CLAUDE.md` loads this file, so both tools follow the same rules. Keep it current: when a rule
or a major piece of the code changes, update this file in the same commit.

Adventure Avenue is a Fortune Street-style board game for the browser: roll a die, move around a
branching town, buy and grow shops, trade district stocks, collect four suits for promotions, and
race to a target net worth, then get back to the bank. 2-5 players hot-seat on one device or
online (browser to browser), with CPU players filling empty seats.

## Read first

| File                               | What it gives you                                                                |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `AGENTS.md` (this file)            | How to work on the project: rules, workflow, conventions                         |
| `docs/architecture.md`             | How the pieces work together: engine, client, camera, HUD, online play, saves    |
| `docs/codemap.md`                  | Where everything lives: every file, its key functions, and a "where is X" index  |
| `docs/design.md`                   | How to design UI: deciding where things go, and a spec for every element         |
| `docs/spec.md`                     | The game's rules and interface in full detail (the source of truth for behavior) |
| `docs/planned.md`                  | Ideas planned for later (not built yet): check it before adding a feature        |
| `packages/engine/src/constants.ts` | Every balance number, each with a comment                                        |

When the spec and the code disagree, ask the owner which is right; then fix the other one.

## Workflow rules

- **Explain things simply.** The owner has limited coding experience. Use plain language and
  keep explanations short and easy to understand. Explain technical terms when needed, and
  save deeper technical detail for when the owner asks for it.
- **Branches.** Work happens on `dev`. Only merge or push to `main` when the owner says the build
  is stable. Pushing `dev` deploys the preview to `/dev/` on GitHub Pages; pushing `main` deploys
  the site root. `ui-refresh` is a test branch for the UI redesign (made from `dev`); pushing it
  deploys to `/ui-refresh/` (https://anttyixx.github.io/Adventure-Avenue/ui-refresh/). It is merged
  into `dev` only when the owner says so. `teams` is the test branch for Teams mode (made from
  `dev`); pushing it deploys to `/teams/` (https://anttyixx.github.io/Adventure-Avenue/teams/),
  and it is merged into `dev` only when the owner says so. `team-money` was the test branch for
  teams sharing money, property and stock and getting ready together (deploys to `/team-money/`).
  `stock-layout` is the test branch for the stock screen's new layout (deploys to `/stock-layout/`).
  `teams-plus` is the test branch for more Teams changes (team pages, random teams, the new dice
  tray; deploys to `/teams-plus/`), merged into `dev` only when the owner says so.
  `board-carousel` is the test branch for game setup's vertical board carousel (deploys to
  `/board-carousel/`), merged into `dev` only when the owner says so.
  `action-bar` is the test branch for the action bar redesign (main button last, prices as a
  second line on buttons; deploys to `/action-bar/`), merged into `dev` only when the owner says so.
  `playtest` is the test branch for fixes found while playtesting (deploys to `/playtest/`),
  merged into `dev` only when the owner says so.
  `morph-bounce` is the test branch for a bouncier action bar / action panel morph, a solid panel
  background and a faster panel (deploys to `/morph-bounce/`), merged into `dev` only when the
  owner says so.
  `panel-close` is the test branch for the action panel closing over its pieces (deploys to
  `/panel-close/`), merged into `dev` only when the owner says so.
  `prop-groups` is the test branch for the properties pop-up showing each district as one panel
  holding its properties (deploys to `/prop-groups/`), merged into `dev` only when the owner says so.
  `ui-refresh`, `teams`, `setup-bar`, `team-money`, `stock-layout`, `teams-plus`, `board-carousel`, `action-bar`, `morph-bounce`, `panel-close` and `prop-groups` are already merged into `dev`. A new test branch is made from `dev` and added to the branch list
  in `.github/workflows/pages.yml` so it deploys to its own folder.
- **End every reply that changes something with the playable link** for the branch updated, and
  say which build it is (the short commit hash, shown in the game's version chip):
  - `dev`: https://anttyixx.github.io/Adventure-Avenue/dev/ (e.g. "dev build `bbca06e`")
  - `main`: https://anttyixx.github.io/Adventure-Avenue/
  - a test branch: https://anttyixx.github.io/Adventure-Avenue/<branch>/
- **Versions.** `VERSION` in `apps/client/src/build.ts` is the version released on `main` (now
  0.2). `dev` shows the next version (v0.3) plus its build. When the owner says to push to
  `main`, bump `VERSION` to the version being released.
- **For every change players will notice:**
  1. Add an entry at the top of `apps/client/src/changelog.ts` (shown in "What's new" on the main
     menu): biggest changes as `features`, small ones as `extras`. What's new merges each day's
     entries into one container, so: give every entry at least one feature (write the biggest
     small change up as one if need be), fold changes to the same thing into one line, and keep
     `extras` to about four short phrases (see the comment at the top of `changelog.ts`).
  2. Update `docs/spec.md` so it describes the new behavior.
  3. UI changes: design and build them by `docs/design.md`: first choose the container and
     controls with its section 2 ("How to make design decisions"), then follow the element's
     spec in section 5, and go through its checklist. Add a control for any new UI element to the UI Lab (`apps/client/src/ui/lab.ts`),
     and list the controls touched by the change as a new entry at the top of `LAB_RECENT` in
     `apps/client/src/ui/lab-recent.ts` (`at` = `git rev-list --count HEAD` + 1, run before
     committing, in a clone with full history: run `git fetch --unshallow` first if
     `git rev-parse --is-shallow-repository` says true, or the count is too low and the New tab
     shows nothing; leave older entries alone). They shake and glow so the owner can find them, and
     the Lab's **New** tab shows them until the owner taps them or 5 pushes after they were first
     seen, so several pushes in a row hide nothing untested. A new Lab section goes in one of the
     tabs in `LAB_TABS`; group a tab's controls under sub-headers (`sub`), and show view switches
     as toggle chips (`toggle`) in their sub-header, not as buttons.
- **Engine changes that alter what happens in a game** (rules, decisions, randomness) must bump
  `NET_VERSION` in `apps/client/src/net/protocol.ts`, so players on different builds are not put
  in the same online game.
- **Before committing:** `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` must
  all pass. Format with Prettier (`npm run format`, or `npx prettier --write <files>`).
- **Check UI changes in a browser** (see "Testing" below), on a desktop size and a phone size
  (phones play in landscape; portrait shows a "rotate your phone" screen).
- **Commits:** a one-line summary of what changed for the player, then a short body. Never commit
  screenshots or scratch files into the repo.

## Rules for the code

- **The engine (`packages/engine`) is UI-free and deterministic.** It never touches the DOM,
  timers or sockets. All randomness goes through `G.rng` (`rng.ts`), never `Math.random`, or
  online games fall out of step. Every tunable number lives in `src/constants.ts` as `K` (CPU
  behavior under `K.cpu`, which `cpu.ts` calls `C`; each CPU difficulty's skills are in
  `CPU_SKILL` in `cpu.ts`, tuned with `npm run tournament`).
- **The engine talks to the outside only through `GameIO`:** `decide(request)` when a player
  must choose (see `decisions.ts`), `emit(event)` after every state change (see `events.ts`).
  Add a new choice by adding it to `DecisionMap`, answering it in the CPU (`cpu.ts`), in the
  client (`host.ts` `human()`), and in `ui/activity.ts` (the "X is ..." status text).
- **Arcade games:** `arcade.ts` owns five-slot reel rolls, party-game choices and payouts. `ui/arcade.ts` (`ArcadeStage`) shows them like the venture board: a board in the middle of the screen with prompts and results in the action bar; all randomness stays in the engine. Party choices use sequential `arcadeChoice` decisions and a shared `arcadeRound` reveal, so hot-seat and online share the same flow. The arcade layer always blurs and freezes everything behind it (`.wash-all`; `Hud.updateLock` sets `BoardView.frozen`), and offers View board on the toolbar only (`offerViewBoard`'s `chip` `'toolbar'`: never on the grown panel's tab).
- **Venture card numbers** in `packages/engine/src/cards.ts` are permanent reference numbers.
  Keep existing numbers when reordering cards; give new cards unused numbers. The Guide reads
  the same card data, and numbers are shown only on flipped panels.
- **The game state (`GameState`, `types.ts`) is one plain serializable object.** Saves and online
  play copy it as JSON, so no classes, Maps or functions in it. Old saves must keep loading: new
  fields are optional, with a fallback where they are read.
- **The client (`apps/client`) is plain TypeScript and DOM, no framework.** Elements are built
  with `h(tag, attrs, ...children)` from `ui/dom.ts`; money is written with `fmt(n)` ("1,200G",
  turned into a coin icon on screen by `coins.ts`). Styles are in one file, `src/style.css`,
  grouped by feature with a comment above each group.
- **Keep it light** (see "Loading and speed" in `docs/architecture.md`): the UI Lab, Stocks lab,
  board builder and release notes load on demand with `import()`, so never import them from code
  the menu or a game uses; art the default look doesn't draw is not downloaded at start-up
  (`LAZY_FILES` in `props.ts`); built images ship as lossless WebP (source art stays PNG); the
  board draws 30 frames a second while nothing moves (`BoardView.pace`). The menu opens before the
  rest of the art, so new art on it goes in `loadMenuProps` (`props.ts`); a change to the board's
  still picture must clear `BoardView.backdropFor` and repaint `BoardView.gl` (the still layer,
  `board-gl.ts`, drawn by the graphics card under the canvas with everything that moves). Never put
  a `backdrop-filter` over the live board, and move things by time, not by frame.
- **Scroll areas in pop-ups and the action panel fade at their top and bottom** (`ui/scroll-fade.ts`):
  give every new one the `scroll-fade` class (or add it to `SCROLLERS`), and scroll an inner part,
  never the pop-up box itself.
- **UI look and feel follows `docs/design.md`.** Use its color tokens, fonts, button variants,
  surfaces and motion patterns; copy the nearest existing element instead of inventing a new
  style. If a change sets a new pattern (a new kind of element, color meaning or animation), add
  it to `docs/design.md` in the same commit.
- **Match the surrounding code:** its naming, comment density and idiom. Comments explain why or
  what a piece is for, in plain English; doc comments (`/** */`) on exported functions and on
  non-obvious fields.
- **Player-facing text:** short, plain, friendly; money as "1,200G"; no jargon.

## Names the owner uses for things

Requests refer to parts of the game by these names:

- **Game screen (HUD, `apps/client/src/ui/hud.ts`):**
  - **info chip** (`.info-chip`): top left; game name, goal (and round), and the **Room** button
    online.
  - **Info button** (`.info-btn`): at the right end of the info chip; it opens the **Game info
    pop-up** (`ui/info.ts`).
  - **Stocks chip** and **Properties chip** (`.cards-chip`): below the player cards; they open the
    **stock market pop-up** and the **properties pop-up** (also `ui/info.ts`). Beside them, the
    **layout chip** (`.cards-mode-chip`, an icon) shows the cards' layout (List or Stack) and
    switches to the other on a tap.
  - **pop-up lock:** while any pop-up is up, only the action bar and the toolbar's View board,
    Game log, Music and Menu buttons work (`Hud.updateLock`, `.hud.locked`, `board.locked`). The
    stack may expand on mouse hover for reading only (pop-up hover uses HUD pointer coordinates
    through backdrops); card/chip clicks stay locked. Never raise cards above pop-ups.
  - **toolbar:** top right; the **zoom chip** (`.zoom-chip`, shows the zoom; tap to reset and
    recenter), the **View board** chip (pops in left of the zoom chip while a pop-up is up and
    turns into **Back**), the **Game log** button (opens the **game log** panel in the top right,
    under the toolbar and above the player cards), the **Music** chip (current track and audio
    controls, `ui/soundpanel.ts`) and the **Menu** button.
  - **game menu** (the Menu button's centered pop-up; it pauses games on this device): **Guide**
    (`ui/guide.ts`, a centered pop-up with tabs: rules, squares and cards), **Auto play** (a CPU
    plays for you; one switch per person on this device), **Fast CPU**, **Full screen** (where the
    browser allows it), **Quit game** (the game is saved at the start of each turn) and **Resume**.
    Sound lives only in the Music chip.
  - **action bar** (`.prompt-center`): the current player's options at the bottom, or the
    **status line** when no options are up; it morphs between the two. On small screens it
    morphs on into the **action panel** (status line → action bar → action panel; `Hud.updateGrow`,
    `.hud.grown`): while a pop-up that offers View board is up, the bar itself grows to fill the
    screen with the pop-up above its controls, the toolbar slides away and **View board** rides on
    the end of the bar's tab (not for the stock market and properties pop-ups: `offerViewBoard`'s
    `chip` false; their View on a property peeks with `setPeek(true, note)`); looking at the board, the bar says so and holds Back
    (`Hud.syncPeekBar`). It morphs like the status line does: the old content waves out, the bar
    resizes (`morphPanel`), the new content waves in and the pop-up's pieces pop in one by one once the panel is 90% open (`popInParts`);
    shrinking, the panel closes over a still copy of the pop-up (`ghostLayers`), its pieces fading
    as the edges reach them (`popOutParts`), with the tab keeping its heading (`StatusChip.hold`), the board stays frozen until halfway
    (`closeFreeze`) and the bar's content waves in after. Growing waits for the
    pop-up to draw (`offerViewBoard` defers it), so never measure the panel before that. `ui/status-messages.ts` gives new action phases priority over old results, protects brief in-phase overlays and debounces idle activity; actual choices interrupt stale announcements.
  - **player cards** (`.pcard`): bottom right, shown as a **List** or a **Stack** (the stack also
    keeps an internal saved `smart` mode). All cards share one width: what the longest name
    needs (`Hud.fitCardWidth`), between `--cards-min` and `--cards-max`; only names may vary in
    size on a card, so keep every other part fixed. Pointing at a card's character shows the **player glance** (`.pc-glance`, `Hud.showGlance`: their effects at a glance); clicking the character opens that player's page (drawn by
    `ui/overview.ts`), with a button per player in the action bar. Hidden stack cards use size
    containment and stretch to the front card’s row; their extra status content must not size the
    stack. `Hud.glide` uses a generation guard and intended depth transforms so interrupted
    animations settle correctly; never remove that guard.
- **Game log:** in Teams, teammates' back-to-back turns share one card: always key cards with
  `ui/log.ts` `turnKey` / `liveTurnKey` (never a plain `${round}:${turn}`); `logView` adds the
  "The turn passes to ..." line. `LogLine.id/parent/sq/action` and `GameState.logSeq` are optional for old saves. `Game.logArrival` makes landing roots; later actions nest until the next roll/arrival. Preserve real tile IDs for clickable history. `BoardView.focusLogTile` only changes the temporary view.
- **Teams mode:** `G.mode = 'teams'` (optional, old saves: normal), up to 3 teams of 1 or 2
  (`Player.team` 0-2; up to six players, `maxSeats(mode)`); teammates share `Player.color`, and a team is chosen in setup by its color
  (`SeatConfig.team`, settled by `setup.ts` `teamColors`; the seat's team chip uses
  `nextTeamColor`). Teammates take turns together: both get ready first (`preRoll`'s `team`:
  both tap Ready to roll, with a `teamActive` event between), then `Game.teamRoll` rolls both dice
  and the teammate moving first picks one (`teamDice`); teammates swap who moves first every round
  (`rules.ts` `swapTeamLeads`, so `G.order` changes: never key anything on a team's first player
  in `G.order`); the teammate's die waits in `Player.teamDie`. New teams games share suits and
  levels (`G.sharedSuits`: change suits only through `giveSuit` / `giveWild`; a team promotion
  pays `K.teamPromotion` of salary). Fee raises and closed shops count team-wide (`feeBoost`,
  `shopsClosed`, never `owner.boost` / `isClosed(owner)` for an owner's shops); cards show team
  wording through `cardText(G, card)` (`Card.teamText`).
  New teams games share money (`G.sharedCash`: one wallet kept equal on both teammates through
  `rules.ts` `wallet`, one net worth, `K.teamStartCash` 3,000G); every money move goes through
  `applyPayments`, so never change `cash` directly. They share property and stock too: use
  `owns(G, owner, pid)` (never `owner === p.id`) for "is it mine?", and `giveShares` to change
  shares (kept equal on both). Teammates never trade with each other (except in Partners: the separate Team trade option, `canTeamTrade` / `canTradeWith`, with suits and Suit Yourself cards too, before the roll). With the **Team Style: Partners** setting (United, the default, shares everything) (`G.ownWallets`, `MatchOptions.teamMoney`) teammates keep
  their own cash, property, stock and suits (no `sharedCash` / `sharedSuits`); only districts count
  the team (`districtCounts`), and landing on a teammate's shop offers investing in your own.
  Solo players roll normally and need the same goal. Use
  `rules.ts` `allies` / `rivalOwned` for "is this a rival?" and `goalWorth` for the goal (never
  plain `netWorth >= target`). The mode is picked after Play on the main menu (`menu.ts`
  `pickMode`), then `setupScreen(..., mode)` opens in it, its seat bar grouping slots by team; the host taps a character to pick
  a player up and a slot to move or swap them, joined players tap a slot on another team (full
  teams refuse them, with `barChip`), so teams never pass two players. Online, guests send `{ t: 'team' }` and the host settles every
  seat's `LobbySeat.team`. The tray is `ui/teamdice.ts`, the dice over heads `BoardView.teamDice`.
  Player cards are one per team (`Hud.cardKey`: the teammate with the lowest id); the card
  draws the teammate moving first in the team's turn big (`Hud.cardLead`, `teamSide`; members in
  id order so nothing swaps places) and lights the acting teammate's name, with the team's net
  worth and rank. "Until your next turn" effects (closed shops, breaks, fee raises, commission)
  are the team's: they reset together at the start of the team's turn (`rules.ts` `turnMates`;
  commission via `teamBoon`). Venture line bonuses count both teammates' panels (`teamPanels`). Info pages are one per team too (`Hud.infoKey`,
  `playerOverview` draws the team page). `G.target` is the team goal itself (setup's "Team Goal";
  `teamTarget` only suggests a first value), and `MatchOptions.randomTeams` deals players into the
  teams in `newGame` (own seeded generator). While a CPU or a friend online picks the team's die,
  a teammate on this device watches the tray (`watchTeamDice`, `HotSeat.watchDice`; online the
  picker's selection travels as `teamSel` messages).
  The `teams` branch is the test branch for it (deploys to `/teams/`).
- **Motel:** `Player.motelMoves` is optional saved movement added once to the next real roll; `roll.bonus` keeps the die face separate from the movement total. Check-in ends movement directly, bypassing normal landing investment/buyout.
- **District drawing:** Draw places unassigned properties. Its Buildings → Districts mode paints existing properties with an action-bar color; all twelve colors stay available. `assignPropertyDistrict` removes the oldest member from a full district and assigns the new tile. Persist optional `BoardSquareDef.districtOrder` across editor saves/exports/moves. Unassigned properties block play.
- **New-game entrance:** Only ready-up launches pass the opening flag to `HotSeat` / `StartInfo`. From setup a circle wipe (`irisToGame`) closes over the setup screen and opens on the bank. It hides the HUD/tokens before the first frame, plays `gameStart`, then staggers bank jumps, then everyone rolls for turn order (`orderRolls`, presentation only: never draw from `G.rng`), then the cards arrive as a list (`Hud.introCards`, folding into a stack if set) with the HUD entrance. Menu screens change with `ui/screen-swap.ts` (parts shrink away, new ones pop up). `game-opening.ts`, `BoardView.prepareOpening/playOpening/finishOpening`, and `TIMING.opening*` own this presentation. Never replay on saved resumes or resyncs; cancellation must release pending work and prevent late music/turns. The game menu has no duplicate Sound controls; use the toolbar Music chip.
- **Gain/Lose tiles:** `gain`/`loss` (map `+`/`-`) are in Draw → Specials. Stop to receive/pay `K.cashTile` (10G) public cash; passing does nothing. `Game.cashTile` runs from normal landing or a stopping warp; preserve `arrivalHandled` to avoid double charges and `passing` to skip portal-through arrivals. Fixed-color base-only art: `money-v23/`. Log money sub-actions and use shared payment activity; bots count only stopping rewards/costs.
- **Jackpot tile:** `jackpot` (map glyph `F`), in Draw → Buildings, has optional `Square.pot` (old saves default to zero). A passer pays `K.jackpotPass` (10G) into that tile; any stopping arrival collects the whole pot and clears it, without a pass charge. No owner, commissions or dividends. Portal-through movement defers pickup and pays the pass contribution instead. Money events carry `sq`; payouts animate from that tile to the player. Fixed-color art: `jackpot-v21/`.
- **Random suit tile:** `randomSuit` (map glyph `J`) awards exactly one seeded random missing suit through `collectSuit`, including passing and transport arrivals. With all four held it awards nothing. Landing draws a venture card, like a fixed suit; preserve the arrival flag to avoid double pickup. Builder category: Suits; art: fixed-color `symbols-v22/random-suit-base.png` (four suits and shuffle arrows).
- **Suit arrivals:** `Game.warp` collects destination suits for every transported player, including swapBack. Its callers pass `suitCollected` when continuing into pass/land handling, so change-suit tiles rotate once.
- **Portal links:** `newGame` must register endpoint metadata even when a graph edge already exists. Keep `toSide` paired correctly, with a fallback for older saves. `portal-links.ts`, `portal-link-art.ts` and `portal-travel.ts` share direction and travel feedback; `TIMING.portalStep` controls its duration.
- **Board** (`apps/client/src/board.ts`):
  - **tiles/squares**, **districts** (color groups of shops), **vacant plots** (empty properties
    that get a building).
  - **background:** `GROUND_SET = 'solid'` (`props.ts`, default) fills plain grass for speed,
    with a river and foliage from `foliage.ts` drawn as small live pieces (keep it cheap: no
    full-screen layers);
    `textured` restores the painted ground below, baked into chunks by `ground.ts` for live views.
    Textured mode: `paintGrass` paints nonrepeating grass plus varied cartoon grass/water/paving cells (`SCENERY_SET = terrain`). `town-terrain.ts` joins material cells and `townBackgroundFeatures` adds mainly foliage, with occasional benches/planters near the board; `town-terrain-art.ts` blends edges and caches world chunks at the current camera pixel scale (0.5–2px/world unit); decoration PNGs draw separately at native resolution. `terrain-v12/` contains the active crisp cartoon materials, with previous textures preserved. Meadow caches also follow camera pixel scale. Lawn blades and clovers must stay upright: vary crops / horizontal flips only, never rotate patches or vertically mirror the lawn texture. Match board tile art, keep geometry/portal mouths clear, and hide scenery in the builder. Default scenery has no hedge frames, dioramas or decorative walk network. `puzzle` and `connected` preserve the earlier experiments; `park` and `previous` preserve older scenery. Keep all earlier assets.
  - **auto zoom / camera:** see "Camera" in `docs/architecture.md`.
- **Board builder** (or board editor, `ui/editor.ts`, `#editor`): the full-screen builder with the
  left icon toolbar (Select, Move, Pan, Draw, Erase, Links), the Tiles pane (with the Blank placeholder
  tile), the **view chip** (Normal / Tile types), Board settings, tile info panel, the portal panel and
  warps/portals. How it works in detail: "Board builder overview" in `docs/architecture.md`.
- **Game setup** (`ui/start.ts`): **Back** and the room-code chip (friends join with it; "Offline ·
  Try again" when online play can't connect) at the top left, Sound at the top right, the
  **Board** picker (‹ › through the boards) and the **Game Settings** panel (Rule Set: Standard /
  Easy; Stocks: Dynamic / Classic; Winning Goal digit picker; Vacant Plots), then the seat bar.
- **Seat bar** (game setup's players, `ui/seatbar.ts`, `.seat-bar`): a fixed-size bar along the
  bottom with a slot per seat (`.sb-slot`; name plate over the character, like on the board; bots
  show their difficulty and get a random name at start), dashed + slots for free seats
  (`.sb-slot.empty`; tapping one opens a small menu, `.sb-menu`: **Add a bot** / **Add a player**
  on this device) and the device's **Ready** button (`.sb-go`) at the right end, which readies
  everyone on this device; a ✓ (`.sb-ready`) marks ready players. Tapping a name opens the **edit
  pop-up** (`ui/seatedit.ts`: name or difficulty, color, character, Remove). In Teams the slots
  are grouped by team.
- **Menus and tools:**
  - **main menu** (`ui/menu.ts`): the **Play** card in the middle (`.menu-play-go`; its **Have a
    code?** box joins a friend's game), which opens the **mode picker** (`.mode-card`: Normal or
    Teams) and then game setup; at the top right the **player card** button (`.menu-card`: this
    device's name and character), **Sound** and **Menu** (`.menu-more`). The main menu's Menu
    pop-up holds **What's new** (`changelog.ts`, `ui/whatsnew.ts`; a "New" badge while unread),
    **Board collection** and **Credits**. Typing a code turns Play into **Join**; **Continue**
    (resume the saved game) or **Rejoin** (back into an online game) shows when there is one.
  - **board collection** (`ui/collection.ts`: view, add, hide and remove boards), **board viewer**
    (the board builder opened read-only from the collection, with an Edit button).
  - **version chip:** bottom right of the main menu only (version, build and date); holding it
    1.5 s on test builds opens the **dev menu** (`ui/devmenu.ts`).
  - **UI Lab** (`#ui-lab`), **Stocks lab** (`#stocks-lab`), **board editor** (`#editor`).
- **Stocks:** two systems chosen in game setup (`G.stocks`): `dynamic` (default) and `classic`
  (for old saves). See "Stock market" in the spec.
- **Arcade art:** `arcade-v19/` supplies all five arcade games plus `location-pin`. Only chests and pins use tint masks. `ARCADE_ART_SET` / `PIN_ART_SET` restore the earlier CSS/SVG/canvas art independently. Keep wheel sectors and numbers in code; retain player sprites as Coin Derby racers.
- **Board art:** property base/tint PNGs live in `apps/client/src/assets/properties-v3/`, other
  board art in `assets/tiles-v2/`, mapped in `props.ts` (`ART_SET`, `ART_SOURCES`). Balloon travel
  uses `balloon-v18/` base/tint PNGs through `travel-art.ts`; keep the original canvas balloon as a
  fallback. The previous property set and original Checkpoint/Circus/Motel pairs remain
  unchanged in `assets/tiles-v2/` and `assets/props/`; `PROPERTY_SET` selects the property set. Base-only sprites never auto-recolor blue pixels. New recolorable sprites
  require an aligned grey `-tint.png`. `transport-v13/` preserves the crystal warp and supplies the portal frame / two vortex pairs
  (`TRANSPORT_SET`). `symbols-v22/` supplies the active painted flat four-point floor pad (`warp-v14/` preserves the earlier pad) (`WARP_SET`), with
  equal height/width, equal arms, no pedestal, and uniform scaling in both grids.
  `symbols-v22/` cleans the three-coin Boom burst; `boom-v17/` preserves the earlier whole burst (the original's spikes were cut at the image edge;
  `SYMBOL_ART_SET = previous` restores v17; `BOOM_SET = previous` restores the original). `boon-v16/` supplies the green Boon burst with a 30% smaller plain coin (`BOON_SET`); v15 and the original
  standalone coin remain preserved. Closed shops use the drawn gate by default; `CLOSED_SET = 'sprite'` restores the preserved painted PNG. Portal frames stay fixed; vortex
  phase must stay continuous and freeze with reduced motion. Keep legacy assets and canvas fallbacks for rollback.

- **Status icons:** `status-icons-v24/` holds the glossy white painted icons for each `IconKind` (256px source PNGs, with the 72px copies in `small/` that the game loads), drawn by `ui/log.ts` `kindIcon` for the status chip (the game log's turn cards hide them and show a dot in the kind's color). Base-only (no tint). `ICON_SET = 'previous'` restores the vector line icons; keep both.
- **Shared symbol art:** `symbols-v22/` overrides suits (blue/red/yellow/green), Random Suit (freestanding shuffle), Suit Yourself (purple/gold star card), Warp (flat equal-sized four-point base/tint), and cleaned Boom (three coins). HUD icons share board mappings via `ART_SOURCES`; Boon reuses v16. `SYMBOL_ART_SET = previous` restores earlier mappings/vectors; preserve old assets.

## Commands

```bash
npm install
npm run dev          # client dev server at http://localhost:5173
npm test             # engine unit tests + a 1,000-match CPU simulation
npm run lint
npm run typecheck
npm run format       # Prettier on everything
npm run build        # production build to apps/client/dist
npm run preview      # serve the build (http://localhost:4173)
npm run sim -- 500   # CPU-only balance simulation (average match length, etc.)
npm run tournament -- levels 1000   # CPU difficulties against each other (also: vs, teams, partners, ablate, try, ptry)
npm run tournament:winners -- 500   # what winning CPUs do differently (income, spending, holdings)
```

## Testing

- **Engine:** Vitest tests in `packages/engine/test/` (`helpers.ts` has `makeGame()` with a small
  test board and scripted answers). Add a test for every rule change or rule bug fix.
- **UI Lab:** `/#ui-lab` (or the dev menu: hold the version chip on the main menu for 1.5 seconds).
  It builds a sample game and has a button for every UI element, in a pop-up that the version chip
  in the top left opens and closes (Board effects buttons hide it and zoom in on the target player
  while their effect plays, then bring it back). Scripts can preset `localStorage['aa-lab-open']`
  (`'0'` closed, `'1'` open) and `localStorage['aa-lab-tab']` (e.g. `'new'` for the New tab). `/#stocks-lab` compares the
  stock systems; `/#editor` is the board editor.
- **Browser automation:** Playwright works against `npm run preview`. Dev builds expose the
  running game as `window.__aaGame` (the `HotSeat`: `.G` state, `.board`, `.hud`, `.game`), so a
  script can set up a situation directly. Game settings (not players) can be preset with
  `localStorage['adventure-avenue-options']` (e.g. `{"target":4000,"rules":"easy"}`) and
  `localStorage['adventure-avenue-fast'] = '1'` speeds up CPU turns. Start a game from the main
  menu with `.menu-play-go`, then pick the mode (`.mode-card.normal` or `.mode-card.teams`). Setup
  starts with only the host: tap a free slot (`button.sb-slot.empty`), then **Add a bot** or **Add
  a player** in `.sb-menu` (e.g. `.sb-menu button:has-text("bot")`), and tap **Ready**
  (`.sb-go`, one button for everyone on the device); the game starts when everyone is ready. Wait
  for `window.__aaGame` before reading the game. Use `{ force: true }` on clicks while the screen
  animates. A leftover `vite preview` can hold port 4173 and serve the wrong folder: stop it
  first if the page 404s.

## Project layout (short version; full map in `docs/codemap.md`)

```
packages/engine/      rules engine (TypeScript, no DOM)
  src/engine.ts       Game class: the whole turn flow
  src/rules.ts        pure formulas: fees, stock prices, net worth, salary...
  src/constants.ts    every balance number
  src/cards.ts        venture cards, src/arcade.ts minigames, src/cpu.ts CPU players
  src/boards/         built-in boards as text maps + the custom board format
  test/               Vitest tests
apps/client/          Vite + TypeScript browser client
  src/main.ts         start-up and screen routing (menu, setup, game, editor, labs)
  src/host.ts         HotSeat: runs the engine, answers decisions, animates events
  src/board.ts        BoardView: the canvas board, camera, tokens and effects
  src/ui/hud.ts       Hud: every overlay on the game screen
  src/ui/*.ts         menus, dialogs, pickers, labs, editor
  src/net/            online play (PeerJS, lockstep)
docs/                 spec.md, architecture.md, codemap.md, design.md
```
