# Adventure Avenue: Game Spec & Build Hand-off

_Transcribed from "Fortune Street Remake: Game Spec & Build Hand-off" (Oct 22, 2026, @Anthony).
"Adventure Avenue" is the game's name; currency is still "G" (open question)._

## Overview

This spec describes every system in the test build, how each one works, and how it interacts with
the others.

**The game:** 2 to 5 players (any seats not taken by humans are CPUs) roll one die, move around a branching town
board, buy and grow shops, trade district stocks, collect four suits for promotions, and race to
reach a target net worth and then the bank. It follows the rules of Fortune Street (Wii, 2011) with
original characters, an HD board and UI, and pixel-art character sprites.

**The prototype:** a single self-contained HTML file (the "Fortune Street Test Build" artifact). It
is the reference implementation: when this spec and the prototype disagree, treat this spec as the
intent and the prototype as a working example. Multiplayer in the prototype is local hot-seat only.

**How to use this spec:**

- Port the rules into a pure, UI-free rules engine first (Game state through Debt). Every formula
  and constant is collected in Balance constants.
- Rebuild the client (Phaser or canvas + HTML UI) following Interface and art.
- Add the server and online play using Online multiplayer plan.
- Follow Build plan for the order of work.

## Architecture

There is no game server: every device runs the shared rules engine, and the client only draws.
Full details in `docs/architecture.md`; where each file lives is in `docs/codemap.md`.

- `packages/engine` (shared): game state, board data, constants, every formula; the turn flow,
  which raises decision requests and emits events; seeded RNG, CPU decision rules, unit tests
  and simulations.
- `apps/client` (GitHub Pages): the board (HD tiles and pixel sprites on a canvas) and the HTML
  interface. It runs the engine, answers decisions from the UI or the CPU rules and animates the
  events. Online games connect browsers directly (WebRTC through PeerJS) and keep every copy of
  the engine in lockstep by sharing decision answers (see "Online multiplayer").
- `apps/server`: not used; see its README for when one would be worth adding.

The engine never touches the DOM or sockets. The `Game` class raises decisions through
`GameIO.decide(request)` and announces changes through `GameIO.emit(event)`; the client's
`HotSeat` answers decisions (UI, CPU, or the network) and renders events.

**Porting from the prototype:** its turn flow was written as async functions that await a human
or CPU decision (`ask`, `modalChoose`, `stockModal`...). In the engine each await became a
decision request that carries the options; all rendering, floating text, coins and log text stay
in the client.

## Game state

The whole match is one serializable object; every rule reads and writes it, and nothing in it
depends on rendering.

### Match

| Field                    | Type                                           | Meaning                                                                |
| ------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------- |
| `rules`                  | `"standard" \| "easy"`                         | Rule set                                                               |
| `target`                 | number                                         | Net worth needed to win (1,000 to 90,000G, in 1,000G steps)            |
| `roundCap`               | number                                         | 0 = no limit, else 15 / 20 / 30                                        |
| `round`, `turn`, `order` | number, number, playerId[]                     | Round counter, index into `order`, random turn order                   |
| `nodes`                  | Square[]                                       | The board graph                                                        |
| `groups`                 | squareId[][]                                   | Districts (Standard) or rows (Easy); each square has a group index `g` |
| `factor`                 | number[7]                                      | Per-district stock price multiplier (starts 1.0)                       |
| `changeSuit`             | 0-3                                            | Suit currently offered by the change-of-suit square                    |
| `vg`                     | `{cards: cardId[64], owner: playerId\|-1[64]}` | Venture panel grid                                                     |
| `hist`                   | number[][]                                     | Net worth of every player at the start and end of each round           |
| `log`                    | `{text, color}[]`                              | Event log, newest first                                                |
| `over`, `winner`         | bool, player                                   | End state                                                              |

### Square (`nodes[i]`)

| Field             | Meaning                                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `x`, `y`    | Index and grid position (12 x 7 grid)                                                                                                                                |
| `t`               | Type: `shop`, `plot`, `bank`, `venture`, `spade`/`heart`/`diamond`/`club`, `change`, `roll`, `break`, `boon`, `boom`, `broker`, `portal`, `arcade`, `cannon`, `warp` |
| `nb`              | Neighbor square ids (the graph edges)                                                                                                                                |
| `d`               | District index 0-6 (shops and plots)                                                                                                                                 |
| `g`               | Group index used for expansion and domination                                                                                                                        |
| `base`, `value`   | Starting value and current value. Plots: value = money spent on the building                                                                                         |
| `owner`           | Player id or -1                                                                                                                                                      |
| `b`, `lv`, `toll` | Plots only: building key, circus tier 0-3, current checkpoint toll                                                                                                   |

### Player

| Field                                      | Meaning                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| `id`, `slot`, `name`, `ch`, `color`, `cpu` | Identity; `ch` = character id (e.g. `farmer`; see Characters)                  |
| `cash`, `level`                            | Ready cash (can go negative mid-turn) and promotion level, starting at 1       |
| `suits`, `wild`                            | Four booleans and a count of Suit Yourself cards                               |
| `shares`                                   | number[7]: shares held per district                                            |
| `node`, `prev`                             | Current square and the square they came from (-1 = may move any direction)     |
| `onBreak`, `closed`, `boon`, `boost`       | Temporary effects that last until the player's next turn                       |
| `bankrupt`, `stats`                        | Out of the game; totals for fees earned/paid, salary, dividends and commission |

**Derived values** (never stored): net worth, fee, max value, stock price, salary.

## Turn flow

Every turn runs the same loop: act, roll, move, land, settle, hand over.

1. **Turn starts:** clear break, boon, boost; save game.
2. **Before rolling:** sell stock, trade, auction, renovate, then roll. The action bar lists them
   from right to left as Roll (the gold button), Sell stock, Trade, Renovate, Auction.
3. **Roll the die:** 1 to 7 (`K.dieSides`), rolled by the engine. The 7 face is a six with an extra
   pip in the middle. Dice share a softly beveled ivory face with live pips in rolls, movement counters and the Teams tray. With the **Weighted Die** setting (`G.weightedDie`, game setup) the rolls to
   move (including both teammates' dice in a teams turn) use `K.weightedDie` weights 1, 1, 1, 1,
   1, 0.8, 0.6: 1-5 about 15.6% each, 6 about 12.5%, 7 about 9.4% (a fair die is 14.3% each).
   Venture card rolls always use the fair die. Older saves roll fair.
4. **Step one square:** at a fork pick a path; passing collects suits, visits the bank, pays
   checkpoint tolls. Repeat while steps are left.
5. **Land on a square:** shop, plot, bank, venture, arcade, special square.
6. **Settle debt:** sell stock or property, or trade with another player; bankrupt if nothing is left.
7. **End checks:** bankruptcy or round limit ends the match.
8. **Next player:** skip bankrupt; new round after the last seat.

Passing the bank only matters when the player can level up (promotion, then a stock purchase), or
when they arrive already at the target, which ends the game immediately.
Landing effects can start a new roll (roll-on, some venture cards), which re-enters the loop at
"Roll the die" with a chain depth limit of 3. Debt is checked only after all landing effects finish.

**Effects that run outside the active player's turn:** fees and tolls paid to owners, dividends and
commissions paid by the bank, Coin Derby prizes, Home pulling everyone to one square, trade answers
and auction bids. In the online build these are the moments other players need to see or answer
something.

## Board and movement

The default board (Town) is a graph of 50 squares: a 38-square outer ring plus a 12-square middle
road through the bank that joins the left and right sides, creating two forks.

**Layout (14 columns x 7 rows, x,y):**

- Corners: spade (0,0), heart (13,0), club (0,6), diamond (13,6). Bank at (7,3), on the middle road.
- Stockbroker (7,0), the square farthest from the bank along the roads; Boon (13,2) and Boom (0,5)
  on opposite sides.
- 32 properties in 8 districts of 4. Which start as vacant plots depends on the plot setting.

Store boards as data (square list with type, position, district, neighbors) so new boards need no
code changes.

**Custom boards (added Oct 2026).** Players build boards in the in-game board editor, save them
in the browser, and export/import them as `.aaboard.json` files (format tag
`adventure-avenue-board`, version 1: name, author, grid size, districts, squares and
connections, plus `oneWay`: [from, to] pairs for one-way roads, and `portalLinks`: {a, b, sa, sb,
oneWay} for portal links; both missing in older files). Squares in neighboring cells connect
automatically; the builder's **Links** tool removes a link, adds it back or makes it one way, and
adds **portal links** (see Board viewer). A **one-way road** is the normal sandy road with a darker
arrow painted on it, in the gap between the two tiles, pointing the way players may go.

A **portal link** joins a side of one tile to a side of another tile anywhere on the board,
without taking a tile space. Each end is a **portal**: a ring beside the tile's side, at the end
of a short road. Players can't stop on a portal; they step through it as if the two tiles were
neighbors (one step, and it counts as the way they came, so no turning back through it). There
are three kinds:

- **Two-way**: players go in and come out there. A two-way portal links to one other two-way
  portal.
- **Entrance**: players can only go in there. An entrance leads to one exit.
- **Exit**: players only come out there. Several entrances may lead to one exit.

Every kind uses a chunky ivory-and-gold circular frame with inset gems in its link color.
Inside, two colored vortex layers counter-rotate, gently breathe and show three orbiting lights.
The frame stays fixed so it remains aligned with the approach road. The outer vortex turns once
per 4.2 seconds; its inner layer turns the opposite way, 1.3 times faster. Phase stays continuous
across turns, without resetting at the end of a revolution. Reduced motion and still board
pictures freeze the vortex, pulse and lights. The way a one-way portal works is
shown on its short road, with the same painted arrow as a one-way road: pointing into the ring at
an entrance, out of it toward the tile at an exit.

**Portal pop-up and tap.** Hovering a portal shows a pop-up like a tile's: its title ("Portal",
"Entrance portal" or "Exit portal", over a stripe in the portal's color), what it does and where
it leads ("Step through to come out next to Harbor Shop, and back the same way."; an exit names
the tiles its entrances are next to), and a muted line "Tap it to see where it leads." Tapping
(or clicking) a portal shows that pop-up too, and the camera frames the portal's tile and the
tiles of every portal it links to for 2 seconds, then goes back to the zoom it had (and the
pop-up goes away). Meanwhile the portal and the portals it links to flash together three times:
each ring lights up white and a glow in its color spreads out (the tiles get no effect).

Portal endpoints are registered even when their two tiles already have a road connection or
another portal link. Neighbor lists stay unique; each portal retains its own source/destination
side. Old saves without the destination-side field use the previous first-matching fallback.
The portal frame is 48 world units across (formerly 40), matching the 44-unit approach road;
hit targets grow to match. Portal approach paths keep their normal road width rather than the
wide decorative ground verge. Canvas fallback rings grow proportionally.
Selected links in the builder and portal-tap feedback in games show directional arcs. One-way
flow always runs entrance to exit, including when the exit is selected. Two-way links have
separate opposing curved lanes. Moving dots have tails and fixed chevrons retain direction with
reduced motion.
A portal step takes 1,100ms at normal speed (slowed from 720ms so it can be followed) (ordinary steps: 420ms): the character accelerates
into the entrance while shrinking, disappears briefly, then grows and hops out of the exact
paired exit onto its target tile. Name/base markers hide during transit; entrance/exit rings
pulse locally. The remaining-steps die updates once, movement continues with unused steps,
and reduced motion places the character directly at the exit tile without distortion.

Rings share a color per group (a pair, or an exit and all its entrances): purple, cyan, pink,
amber, green, blue, in board order. The token walks into one ring and comes out of the other; the
route preview's dotted line does the same, and the direction arrow points out through the
portal's side. Scenery never grows on the cell a portal opens onto. Portal links don't join
Easy-rule rows.

**Portal tiles are retired.** Boards (built-in, saved and imported) turn their portal tiles into
portal links: a portal at a dead end is removed and the link goes on the side of the tile that
led to it; a portal in the middle of a road becomes a venture square with the link on its first
free side; a portal that led to the bank links to a free side of the bank. Saved games keep
their portal tiles and still play them. Every tile with links needs a way in and a way out (a
tile whose one-way links all lead in, or all lead out, is a problem to fix), every portal must
face an empty cell, a side holds one two-way portal, one entrance, or one exit (with any number
of entrances), and an entrance can't lead to two exits. A board is playable only if it has exactly one bank, every suit (or a change-of-suit
square), at least one district, exactly 4 properties in every declared district, a valid starting
average for each district, every warp and portal linked (to a partner of its kind or the bank), at most five pairs of each kind, and every square reachable from the bank (by road or
warp). Grids range from 4 x 4 to 32 x 20 (up to 320
squares). Each board uses a square grid (4 neighbors per cell) or a hex grid (pointy-top
hexagons, odd rows shifted half a cell right, 6 neighbors per cell); the file stores it as
`layout`, and files without one are square.

The builder opens a maximum-size 32 × 20 grid with a bank near the center.
The bank is provided automatically, including for older incomplete boards, and cannot be
erased or overwritten. It can be selected and moved; selections containing it have no Erase
action. The erase tool skips it and groups cannot be placed over an unselected bank.
The bank is not offered in the Draw palette. New templates, remixes and reopened
boards also have the full editing grid. Saved boards and exports keep that editing space.
Starting a game (including test play) trims unused outer rows and columns from a copy;
interior gaps, connections, warp partners and hex geometry stay intact.
Trees, ponds, flower beds and other decorative scenery stay hidden in the builder so the
editing grid is clear. Roads and playable tiles remain visible. Decorations appear automatically
when a game or test play starts; they do not affect game rules.
The editor uses the normal game screen's full-screen board and floating HUD: the board name and
save status sit in an info chip at top left; the zoom chip, Undo, Test play, Menu and Done sit at top right
(see Board viewer for Done and saving).
The board fills the entire canvas behind the HUD, with no space reserved beside or below it.
The hovered cell has a tinted fill and two contrasting outlines: a dark outer stroke (6 screen
pixels) and a bright inner stroke (3 screen pixels), gold normally and red while erasing. Their
screen size stays constant at every zoom.
**Ground.** By default (`GROUND_SET = 'solid'` in `props.ts`) the ground around and under the board
is one plain grass color (`#97c26a`) in games, the builder and still pictures: one fill per frame
and nothing to build while zooming. Cloud shadows still drift over it. In games and still
pictures (not the builder) `foliage.ts` adds light scenery on it: a winding river (74 units wide,
grass-green banks, a few broken white ripples) running top to bottom about 430 units beside the
board, on a side chosen from the board's id, with reeds and rocks on its banks and lily pads on
it; and foliage on an 80-unit grid: trees, apple trees and shrubs in clumps of woods, scattered
flowers, shrubs, rocks, saplings and mushrooms elsewhere. Nothing grows within 125 units of a
tile center or portal opening (trees 155); density rises from sparse beside the board to full
650 units out. Placement is fixed by board coordinates (no engine randomness). Pieces smaller
than 14 screen pixels are left out when zoomed far out, and each piece draws from a copy of its
picture halved down close to its size on screen. `GROUND_SET = 'textured'`
restores the painted landscape described next; live views then draw it from ground chunks cached
by `ground.ts` (meadow and terrain baked together), with its decorations drawn live on top.
The textured landscape uses varied cartoon grass, turquoise pond water and warm paving textures,
matching the rounded board-tile style: clean lawn tufts, flowing water highlights and chunky
rounded cobblestones. Adjacent material cells share one surface, with softened
banks and transitions rather than visible individual tile borders. These background materials
fill irregular areas around both square and hex boards; nonrepeating grass continues beneath
and beyond them.
Decoration is light and mostly foliage: rounded trees, occasional fruit trees, flower patches,
reeds, rocks and lily pads. A few benches sit within 260 world units of the nearest playable
tile, with occasional planters near paving within 300 units. There are no default hedge frames,
park dioramas, gazebos, fountains, picnic scenes or decorative walk networks. Preserve open space
so the playable tiles remain the focus. Decorations use the same colorful cartoon theme as
the board and have no isolated tile rims, opaque floor pads or labels.
Terrain and props stay clear of playable tiles, real roads and portal openings. Their placement
stays fixed while panning and uses no engine randomness. The builder hides decorative terrain,
props and verges. Earlier scenery assets and implementations remain available for rollback.
Grass, leaves and clovers stay upright: vary crops and horizontal flips, never rotate patches
or mirror them vertically. The lawn material itself also preserves the source orientation.
Terrain and meadow caches follow the camera's pixel scale (0.5–2 pixels per world unit) instead
of enlarging a small background bitmap. Decorative PNGs render separately at their own native
sprite resolution, with cached placement data. Material boundaries keep a narrow soft blend
(grass 8, paving 6, water 3 world units; water bank 7), while foliage and furnishings stay crisp.
The UI Lab's square/hex landscape previews show the active background at both zoom scales.
The warm path beneath the board follows each tile's square or hex footprint, leaving an even
margin around corners, points, bends and dead ends; round road caps must not cut this margin off.
Portal approach roads retain their normal width.
Grass is a separate background beneath tiles and scenery. Both builder and games fill the
entire visible camera area, including outside the board, at every zoom and screen size. The
landscape is anchored in board coordinates and scales with the tiles; there is no finite
background border or texture seam where the board layer ends.
**Panning.** The view can be moved around the grid: drag with the Pan tool (the four-arrow icon
in the left toolbar), drag with the middle or right mouse button or with Space held (any tool),
drag with two fingers on touch screens (the spread still zooms), or press the arrow keys to glide
a few tiles. The view eases there like the zoom does, and it can't wander so far that the grid
leaves the screen. Opening, importing or starting a board centers the view on its tiles.
Tapping the zoom chip resets the zoom to 300% and centers the view on the tiles again (the grid's
middle when it is empty).
Zoom keeps whatever point is in the middle of the screen in the middle. The existing 250% view
uses the game's sizing: 1.65 × screen fit (2.2 × on small screens). The 100% whole-board limit
uses the space left by the HUD with a 3% margin. The builder extends the same geometric curve
beyond 250% to a new 300% close limit; every scale from 250% down to 100% is unchanged.
It opens and resets at 300%. Wheel, pinch and - / + still use 5% steps, with forty steps from
300% to 100%. Game zoom is unchanged. Camera scale eases with the game's 0.12 factor, or
changes immediately with reduced motion. Pinching does not place tiles;
board picking uses the current camera transform at every zoom. Form typing keeps its normal keys.
An icon-only toolbar is centered vertically 10px from the left edge: Select, Move, Pan, Draw and Erase.
The Move tool directly picks up one tile on pointer down and snaps its preview to the grid while dragged. Releasing places it in one undoable operation, preserving tile data and links; occupied destination tiles are replaced, but the bank cannot be overwritten. The bank itself can be dragged. Escape, pointer cancellation, a two-finger pinch, or a drop outside the grid cancels without editing. Clicking without moving adds no undo entry. Select’s existing Move action still supports moving a selected group by clicking to place. Mouse/pen dragging and one-finger touch dragging share these rules.

Hovering or focusing an icon shows its name; the active tool has a gold fill and inset
outline. Buttons have accessible names and work with keyboard and touch. Erase removes squares.
Board settings is in the top-left info bar.
The builder has one Property tile instead of separate Shop and Vacant plot choices. The saved
board records property locations and districts, not which start vacant. The editor preview and
board thumbnails always show property tiles, and editing an old board discards its plot hints.
Draw uses a pencil icon. Only Draw shows the tile pane on the right, styled like the side panels
(gold top edge, a Tiles title with a one-line hint, small uppercase group names). Its head stays at
the top while the list scrolls. The chosen tile uses the board’s animated gold tint, pulsing white outline and expanding rings without shifting its artwork. Tiles appear as art-only buttons in two columns, without individual
card backgrounds, borders or captions. The enlarged art fills each column; no tile-name popup or selection checkmark is shown.
Accessible button names and hints remain available. Selection uses a glow, with scroll position
and keyboard focus kept after picking a tile.
The categories are Buildings (Property, Districts, Jackpot), Suits (Spade, Heart, Diamond, Club, Change suit, Random suit),
Specials (Gain 10G, Lose 10G, Venture, Roll-on, Take-a-break, Boon, Boom, Stockbroker, Arcade, Price Up, Swap), and Transport
(Warp, Cannon, Taxi).
Choosing a tile keeps Draw active; clicking or dragging on the board places it. Returning to
Draw remembers the last chosen tile. The pane is hidden for every other tool and board settings.
**Draw properties, then paint districts.** New property tiles have no district and use a neutral border. Properties can be drawn even when all twelve districts are full. Select Districts in the Buildings palette to paint existing properties: the action bar shows all twelve rounded district-color squares, centered, with a selected outline and accessible name/count. Choose a color, then click or drag across properties. Empty cells and non-property tiles are ignored. A color creates its district only on the first actual assignment. Full colors stay visible and selected; painting a fifth property unassigns the oldest member, without erasing any property, keeping at most four members. Already-painted members are no-ops and do not become newest. Older boards use tile order until explicit assignment history exists; `BoardSquareDef.districtOrder` preserves assignment age through saves, exports, imports and movement. Undo restores both the new assignment and the displaced member in one step (one per drag stroke). The tile inspector offers No district and uses the same rollover behavior when recoloring. Unassigned properties and incomplete districts remain validation problems that must be fixed before play.

Select clicks one tile or drags a selection rectangle around multiple tiles. Selected tiles glow
the way a game shows its choices (a gold tint, a pulsing white outline glowing gold, and, for up to
six tiles, white rings spreading out), and the bottom action bar offers Move and Erase. One selected tile opens a
nonmodal tile info panel on the right with the tile name as its heading, a smaller column/row subtitle and a Close button,
including a labeled district selector and a separate starting-value row for properties. It hides when selection changes to a
group or movement begins. It displays the resolved starting value without a per-tile value editor.
Starting values are configured per district in Board settings. Each district has a compact
starting-average stepper (minus, value, plus; hold to repeat, in 10G steps) and, once changed, a
"Use auto" link; unset averages use a default based on the district's mean shortest
walking distance from the bank (warps count as a step). Default averages scale from 100G for the
nearest district to 500G for the farthest, rounded to 10G. When all district distances tie, or a district is unreachable, its default is 100G.
"Use auto" removes the override and follows the current distance-based default again.
Within a four-property district, two properties start exactly at the average, the closest starts
30G below it and the farthest 30G above it. Distance ties use row, column, then square index for a
stable result. Incomplete editing previews keep the average with only their nearest/farthest properties offset,
but districts with any count other than four cannot be played. Starting averages range from
80G to 1,970G, keeping all property values within 50G–2,000G. This policy applies to new games on
all boards and replaces both per-property price overrides and the old near-bank discount. Old
game saves retain their already-resolved values; legacy board price fields are readable but are
not used to price new games. District overrides survive saves and board-file round trips.
Erase deletes the selection in one undoable action. If the bank is part of it, everything else
is erased and the bank stays (the action bar says so); Erase is only missing when the bank is the
only thing selected.

**Blank tiles.** The Tiles pane starts with a LAYOUT group holding the **Blank** tile: a
placeholder for laying a board out before deciding what each tile is. It draws as an empty tile
with a dashed outline and a faint "?", joins roads like any tile, saves with the board, and is
replaced by placing any other tile on it. A board with blank tiles can't be played: each carries
a red "?" problem badge ("Blank: choose what it becomes.") and Board settings lists "Choose what
the blank tile becomes before playing" (`validateBoard`).

**View chip.** The builder's toolbar starts with a view chip: **View: Normal** (the board as it
will look in a game) or **View: Tile types** (gold outline), remembered on the device. The tile
type view draws every tile as a solid color for its kind, with no pictures: gold for properties,
coral for suits (and Change of suit), lavender for specials (the bank included), teal for
transport (warp, cannon, taxi; portals too) and grey for blanks; properties get a thick border
in their district's color with a thin white ring inside it. Roads, portal rings, badges, choices
and the hover outline stay as in the normal view. A glass key of the colors sits under the info
chip while it is on (`paintTileTypes`, `TILE_TYPE_COLORS` in `board.ts`).

**Placing and erasing feedback.** A placed tile bounces up slightly and settles while a gold ring
with sparkles grows from it (the game's purchase ring); an erased tile leaves a red ring. The
chosen tile in the Tiles pane glows like a game choice (pulsing white outline in a gold glow,
white rings spreading out). Reduced motion keeps the outlines still and skips the rings.

**Problem badges.** Every tile with a problem shows a round badge in its top-right corner: red if
the board can't be played until it's fixed, yellow for a warning (the game still works, e.g. a
dead end or only one district). The badge shows the number of properties its district is missing
("2"), otherwise "!". Selecting the tile lists its problems at the top of the tile info panel,
worst first. The Board settings button carries the board's problem count (red: errors; yellow:
only warnings), and Board settings lists every problem, errors first; a problem tied to tiles can
be clicked to select its first tile and glide the view to it. Board-wide problems (missing suits,
too few properties, no venture squares) appear only there.
Move hides the canvas cursor and lifts the selection as a group, anchored at its middle
(within grid snapping) rather than its first tile. Browsers cannot reposition the system cursor;
the group instead centers under the pointer as it moves. Outlines remain at its original
cells while the tile art follows the pointer and snaps to the grid. A click (or tap) places the
group. Destination tiles underneath the group are erased and replaced; selected tiles may overlap
their own old cells. Tile properties are kept and adjacent tiles automatically connect. Hex-grid movement
preserves the group's geometry across odd/even rows. The entire group must fit inside the grid;
out-of-bounds previews have red outlines and cannot be placed. Cancel or Escape abandons the move
without changing the board. Undo restores the full move, including any replaced tiles.
Menu holds New board, My boards, Import, Export and Back to main menu, each a row with a one-line
description (Back to main menu set apart below the others). New board shows every template and
built-in copy as a card with a picture of the board. My boards lists saved boards with a picture
trimmed to the tiles, the name, tile count and save date (the board being edited is outlined),
and Open, Export and a delete icon. Questions (discarding unsaved changes, deleting a district or
a saved board, switching the grid) use the game's own pop-up with Cancel and a gold (or red, for
deleting) answer button, not the browser's dialog. Escape closes the top pop-up only.

**Board settings** (the button in the info chip, which turns gold while open) opens a side panel
on the right, like the tile info panel: a Board section (Square/Hex grid as pill buttons, Made by),
a Districts section (one card per district: a round color swatch that opens the color picker, the
name, a property count chip that turns green at 4/4, a delete icon and the starting-average
stepper; then "+ Add district"), and a Problems / Ready to play section listing what must be
fixed. The action bar shows "Board settings" with the number of problems left. Close, Escape or
the Board settings button closes it.
The bottom action bar uses the game's glass styling and a 740ms shell width/height morph.
Before the morph, its contents are laid out at the destination width and height; those sizes are
held independently of the shell, without a max-width clamp, until it finishes. Text never changes
line wrapping at intermediate widths or snaps into place at the end. New text uses the game's 220ms, 16-step clip-path typing reveal without changing its layout;
new options fade and settle over 220ms. Unchanged messages keep their original reveal timeline. Interrupted changes, window resizing, font readiness and district removals
retarget the destination after releasing the old fixed layout. Reduced motion uses natural size
immediately with no entrance animation. It floats at the bottom, centered on the entire window at
every screen size, and adapts to placement,
selection, erasing or board settings. Its width fits the current text and options, up to the
window margins. With no options it uses the collapsed status line; it expands only for controls
(such as Move/Erase, Cancel, a placement district picker or board settings). Single-tile details
are in the right-side panel.
Save, export and validation feedback appears in the action bar.

**Built-in boards.** Every built-in board has the bank in the middle of the map, exactly 4
properties in each district. The original seven boards have 8 districts and 32 properties, with
Stockbroker squares toward their outer roads and Boon and Boom apart. Town (square, 14 x 7, 50 squares: a ring with
the bank on the middle road), Harbor (square, 15 x 9, 61: a ring split by two piers joined by the
quay with the bank), Crossroads City (square, 13 x 9, 57: a ring cut into quarters by two avenues
crossing at the bank), Twin Lakes (hex, 14 x 11, 50: two lakes with Main Street and the bank
between them), Coral Isle (hex, 17 x 8, 52: an island coast with roads over the hills), Sky Islands
(square, 20 x 11, 66: a town ring with two floating islands) and Lagoon (square, 19 x 11, 63: a
tall lagoon town with an island on each side). The two island boards have detached areas reached
only by warp: a warp square on the main board sends you to an island, and every warp square on an
island sends you back. Each island has all four suits and one or two districts. Each board can be
copied into the editor to remix.

Three portal boards extend the built-in selection (their portals are two-way portal links):

- **Crossgate Gardens** (square, 13 × 13, 8 districts / 32 properties): four courtyard rings
  around a central bank promenade. Each half-courtyard holds one district. The courtyard corners
  are venture squares, and four portal links join distant corners through their outer sides,
  letting the same roll continue into another quarter. Inward roads offer a route home.
- **Prism Junction** (hex): four hexagonal petals, eight districts / 32 properties and four
  portal links between their outer rims. Inner spokes lead back to the bank.
- **Return Ridge** (square): four winding dead-end branches, twelve districts / 48 properties on a 23 × 13 grid, including districts above and below the bank.
  Special tiles use different orders on each branch and varied distances from the bank, rather
  than mirrored placements. Only four venture squares remain; other relief stops include suits, arcades, stockbrokers,
  Boon, Boom and Take-a-break tiles. There are no change-of-suit tiles and exactly eight Roll-on tiles, four of which replace Boon tiles. Only six Boon tiles remain.
  Each branch ends at a suit tile with a portal on its far side, linked to a tile one road step
  from the bank. The links are two-way, so the tile near the bank also offers a shortcut out to
  its branch tip.

Crossgate Gardens and Prism Junction alternate properties with non-property relief stops.
Return Ridge groups each district into two touching pairs, separated by relief tiles, so all
four never form a continuous run. All four properties of a district are within six walking
steps of one another without crossing a different district or using a portal. Ordinary roads
connect the complete board; portals are shortcuts. All three can be remixed in the builder.

**Movement rules:**

1. Roll one die (1-7). The server or rules engine rolls, never the client.
2. After the roll, the engine lists every square the player could stop on: it walks every route of
   exactly that many steps, where each step goes to a neighbor other than `prev` (no turning back),
   never the wrong way down a one-way road. At a dead end the player turns around (if the road
   back allows it).
3. Those destination squares glow in the player's color and the player taps one (or uses the
   matching button in the action bar). Hovering or focusing a destination previews the route as a
   numbered dotted line. If two routes reach the same square, the engine takes the better one: it
   collects new suits, passes the bank when a promotion is ready, and avoids rival checkpoints. The
   token then walks the route step by step. Passing effects still fire on the way: suits are
   collected, the bank visit runs when passed, and checkpoint tolls are paid. A dashed outline
   marks the target while walking. The CPU scores each destination by distance to its goal (see CPU
   players), suits picked up on the route, buying chances and rival fees. Venture "move 2 more"
   uses the same picker.
4. `prev` is reset to -1 (free direction) when a player stops on the bank or is warped (venture
   zoom, cannon, balloon, portal, Home).
5. Each step records `prev = node; node = next`.

**Pass vs land:**

| Effect                          | Passing                                                       | Landing                                                  |
| ------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| Suit squares and change-of-suit | Collect suit                                                  | Collect suit, then a venture card (suit squares only)    |
| Jackpot                         | Passing player pays 10G into this tile’s pot                  | Collect the entire pot and reset to zero; no pass charge |
| Random suit                     | Collect one random missing suit; nothing if all four are held | Same, then draw a venture card                           |
| Bank                            | Promotion check, win check, buy stock                         | Same, plus free direction next turn                      |
| Rival's checkpoint              | Pay toll                                                      | Pay toll                                                 |
| Everything else                 | Nothing                                                       | Square's effect                                          |

Roll-on chains are capped at a depth of 3 so a turn always ends.

## Shops, districts and rows

Shops are the main source of income: rivals who land on yours pay a fee, and owning more of a group
raises both fees and shop values.

**Districts** (Standard rules use these as groups; both rule sets use them for colors and stock):

| District    | Squares (x,y)            | Base values           | Vacant plot (Standard) |
| ----------- | ------------------------ | --------------------- | ---------------------- |
| Brick Row   | 1,0 · 2,0 · 3,0 · 0,1    | 160 / 180 / 200 / 220 | 2,0                    |
| Bay Market  | 6,0 · 7,0 · 8,0 · 9,0    | 200 / 220 / 240 / 260 | 7,0                    |
| Greenway    | 11,1 · 11,2 · 10,3       | 240 / 260 / 280       | none                   |
| Gold Street | 11,4 · 11,5 · 10,6 · 9,6 | 280 / 300 / 320 / 340 | 11,5                   |
| Lilac Lane  | 5,6 · 4,6 · 3,6 · 2,6    | 180 / 200 / 220 / 240 | 4,6                    |
| Tide Walk   | 0,5 · 0,4 · 1,3 · 2,3    | 220 / 240 / 260 / 280 | 0,4                    |
| Plaza       | 4,3 · 5,3 · 6,3          | 320 / 340 / 360       | none                   |

**Starting property prices:** every new game resolves district averages from the current bank
and roads, unless the district has an explicit starting average. Closest and farthest properties
receive the -30G/+30G adjustments described in the builder section above. There is no additional
near-bank percentage discount. The table above records legacy prototype map values; current
starting values are generated from district averages.

**Rows** (Easy rules): groups are runs of shop squares that are directly connected, broken by any
non-shop square. They are computed from the graph at game start; a row of 1 can never expand.

**Buying.** Landing on an unowned shop offers it at its value. Buying converts cash into an asset of
the same value, so net worth does not change.

**Fee** charged to a rival who lands on an owned, open shop (rounded up to 5G):

```
fee = value x 0.18 x M[k] x (1.3 if dominated) x boost
```

k = squares the owner holds in that group (capped at 4), M = [0, 1, 1.2, 1.45, 1.7] (owning all 4 of a district: x1.7 x 1.3 = x2.21); boost = 1.3
while a Price Hike card is active.

**Expansion.** When a player gets a 2nd or later square in a group (by buying, building, trading,
auctions or buyouts), each of their shops in that group gains 7.5% of its base value. Owning every
square in a group (domination, needs 2 or more squares) adds 20% of base instead. Vacant plots count
as squares in their district, so domination requires building on the plot.

**Investing.** Landing on your own shop lets you invest up to 999G, as long as cash plus what the
player's stock and property would sell for (the debt-sale value) covers it. Going below 0G is
settled at the end of the turn like any debt; the invest window shows cash after and says so.
Investing raises value one-for-one, which raises the fee, the salary bonus and the district stock
price. Cap: max value = base x (1 + k), x 1.5 if dominated. When none of the player's shops can
take more (all at their cap, or they own only vacant-plot buildings), nothing is asked: the game
says "Rosa has no shops to invest in." (or "has no money to invest" when nothing can pay for it).
The tab asks "Invest in one of your shops?" ("Invest in your shop?" with one) and the bar says
"Pick a shop you would like to invest in." ("Pick your shop to invest in it.") while the shops that can grow glow on the board,
with a Don't invest button. Picking a shop opens a small pop-up over the board (like the stock
market's): the shop's picture, name and "Can grow to" its cap; two big cards, "Fee a rival pays
now" and "After investing" (the fee); rows for the shop's value, the district's stock price, the salary and
your cash, each now → after; and a one-line note ("Your net worth stays the same: the cash
becomes shop value.", or a warning when cash would go below 0G). The tab asks "Invest in Brick Row
shop?" and the action bar holds the amount, set with the same digit picker as stocks (arrows over
each digit, 0 and Max), with Invest (the amount under it) stacked over Back.

**Buyouts.** After paying a fee at a rival's shop, 3-Star Shop or other vacant-plot building (or
visiting it, for an Estate Agency), the visitor may buy it for 5x value. The owner receives 3x value; the bank keeps 2x. Ownership transfers and expansion runs for
the buyer.

**Closed shops.** If the owner is on a break (Take-a-break, Estate Agency or a venture card), their
shops and buildings charge nothing until the owner's next turn starts (in Teams: the whole team's shops, until the team's next turn starts). They can still be **bought
out**: landing on one charges no fee (and a building does nothing) but offers the 5x buyout as
usual, and the closed owner still receives their 3x. Shops are open or closed with their owner, so
a bought-out shop goes with its buyer: if the buyer's shops are open, its gate rolls up and it
opens at once; if the buyer's shops are closed too, it stays closed (an open shop bought by a
closed player has its gate come down).

## Vacant plots (Standard rules)

Every valid district has exactly four properties. Game creation uses the **Vacant plots** setting
to choose that many random vacant plots independently in each district:

| Setting | Vacant plots per district | Shops per district |
| ------- | ------------------------- | ------------------ |
| None    | 0                         | 4                  |
| A few   | 1                         | 3                  |
| Some    | 2                         | 2                  |
| A lot   | 3                         | 1                  |
| All     | 4                         | 0                  |

Selection uses the seeded game RNG, so every device gets the same result. There is no board-wide
plot cap and legacy map plot hints do not affect the choice. Easy rules always make all properties
shops. Existing game saves keep their already-chosen plots.
Each building can be built at most 3 times, except with All, which has no building limit. The
first player to stop on a plot may build one of seven buildings; each has an effect on rivals and
a different one for its owner. Built plots show only the building's art on the tile (no name).
The build (and renovate) bar shows how many more of each building can still go up on the board
as three little dots above each building's picture, one per building the board allows, filled
in gold for each that can still be built (red outlines when none are left). The question sits top
left with Build and Skip side by side in the top right, and the building cards (all the same
size, with room around everything inside them) run across the bar below;
the Guide's Buildings tab says the same during a game ("2 left to build").

| Building      | Cost   | When a rival lands                                                                                                                         | When the owner lands                                                                  | Fee label on board |
| ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------ |
| Checkpoint    | 200G   | Pays the toll (also when passing). Toll starts at 20G and rises 10G every time it is paid, and when the owner passes it (they pay nothing) | Invest in any of your shops                                                           | Current toll       |
| Circus        | 200G   | Pays the show fee: 100G (tier 0)                                                                                                           | Upgrade to 500 / 1,000 / 2,000G for 300 / 600 / 1,200G                                | Show fee           |
| Balloonport   | 200G   | Pays 150G                                                                                                                                  | Fly to any square; that square's landing effect applies (bank counts as a bank visit) | 150G               |
| Tax Office    | 200G   | Pays the owner 10% of the rival's own net worth                                                                                            | Bank pays the owner 5% of their net worth                                             | 10%                |
| Motel         | 200G   | Pays 100G (`K.motelFee`). Passing players may check in and save unused movement (see below)                                                | Invest in any of your shops                                                           | 100G               |
| Estate Agency | 200G   | Rival takes a break: their shops close until their next turn                                                                               | Buy any unowned shop at its value                                                     | Break              |
| 3-Star Shop   | 1,000G | Pays a shop fee on a 1,000G base, with district multipliers; buyouts allowed                                                               | Invest in any of your shops                                                           | Fee                |

**Rules shared by all buildings:**

- The plot's value (counted in net worth) equals what was spent on the current building, including
  circus upgrades.
- Only the 3-Star Shop counts as a shop for expansion bonuses, salary and stock price. Every built
  plot counts toward district ownership and domination.
- **Checkpoint arrival:** stopping on a checkpoint skips the landing pause, then shows toll payment and the increase together without payment/value pauses. Any following buyout or investment choice keeps its normal decision timing.
- Fixed fees (checkpoint, circus, balloonport, motel) are multiplied by the owner's fee boost (Price
  hike card, Price Up square). All building fees pay dividends and commissions like shop fees.
- **Motel fee:** 100G base, independent of cash held; normal fee boosts still apply to rival fees. The tile, tooltip and lists show that fixed fee.
- **Checking in:** only players passing with spaces left may choose **Check in** or **Keep moving**. Check-in ends this move and turn (after any debt is settled), pays the lodging fee once, and saves the unused spaces in `Player.motelMoves`. Rivals pay the owner; owners pay 100G to the bank. Closed motels do not offer check-in. No investment or buyout choice follows a check-in.
- **Two dice:** at a check-in the die beside the player turns to the spaces saved and flies into the motel (the action bar says "Rosa checked in and saved 2 spaces."). On the next roll the saved die pops out of the motel and lands beside the new die, so no die ever shows more than 7. Walking uses the saved die first (the left one, it counts down and pops away at 0), then the new die (the right one).
- **Checking in again:** only this turn's die can be saved. If the player checks in at a motel while saved spaces are still left, the motel keeps what is left of the new die (`min(spaces left, die)`) and the rest of the old saved die is lost: it puffs away on screen.
- **Next roll:** add saved spaces to the next die roll, then clear them. A roll of 5 with 2 saved spaces moves 7; the new die still shows 5 and the action bar shows the addition, both in the roll result and when picking where to go ("You rolled 5 + 2 saved = 7 spaces." over "Pick where to stop."). Saved movement survives save/load and online reconnection. A player card shows a mini die (the board's die, showing 2) at the character's bottom right while waiting. Checking in also allows departure in any direction next turn.
- **Normal landing:** never asks about check-in and saves no spaces. A rival pays the normal fee; an owner may invest as before. Passing without checking in is free.
- **CPUs:** check in with at least 2 spaces to carry and 600G cash remaining after lodging, regardless of who owns the motel.
- **The Home is retired:** the Motel took its place in the build list. Games saved with a Home
  keep it working as before (rivals pay 60G x the owner's level; the owner calls everyone home).
- Closed owners (on a break) charge nothing and their Estate Agency does not trigger.
- **Renovate** (before rolling): swap a building for any other for the new building's cost + 150G.
  Value resets to the new cost; circus tier and checkpoint toll reset. The tab says "Renovate a
  building" and the bar says "Tap a building you want to renovate."; then the building picker asks
  "Renovate your X into what?", and its details panel adds the cost's breakdown for the building
  picked ("Price 200G + Swap 150G = 350G").
- **Selling:** a plot sold to the bank in debt returns to vacant (no auction). Plots can be traded
  and voluntarily auctioned like shops.
- In Easy rules, plot squares are ordinary shops.

## Stock market (Standard rules)

Each of the 7 districts has one stock whose price tracks the average value of its shops, so anyone
can profit from (or sabotage) a district they don't own. Game setup picks one of two systems
(`MatchOptions.stocks`, stored as `G.stocks`): **Dynamic** (the default for new games) or
**Classic**. Saves from before the option count as Classic. All tunable numbers are in
`constants.ts`; the formulas are in `rules.ts` (`stockPriceExact`, `shareTradeValue`,
`confidence`, `market`).

The average covers shops and 3-Star Shops in the district (not other buildings). `factor` starts at
1.0 per district and stays between 0.4 and 4.

**Classic:**

```
price_d = max(1, round(average shop value_d x 0.04 x factor_d))
```

Trades pay the listed price per share. Buying 10+ shares multiplies the factor by 1.1; selling 10+
multiplies it by 0.9.

**Dynamic:**

```
price_d = max(3, (average base value_d x 0.04 + average growth_d x 0.02) x factor_d x confidence_d x boost_d - offset_d)
boost_d = 1 + 0.00085 x held_d x vol_d
```

- **Starting prices:** at the start of a game each district gets a fixed whole-number `offset_d`
  (`G.market.offset`, `shareOffsets`) that brings its starting price into a 4G-11G range: the
  district with the cheapest shops (lowest starting worth) starts at 4G, the most expensive at 11G,
  and the others in between in line with their shops' average value
  (`target = 4 + 7 x (worth - cheapest) / (priciest - cheapest)`, `offset = round(worth - target)`,
  so a start can be up to half a gold off). The offset never changes during the game and sits
  outside the multipliers: buying, sell-offs and Bull/Bear cards move the price by the same gold
  as they would without it, so pricier districts swing more in percent. A district below its target
  gets a negative offset (a small addition). When all districts are worth the same, all start at
  4G; districts without shops have no offset. Saves without offsets keep their old prices.
- **Lowest price:** no Dynamic share price goes below 3G (`K.sharePriceMin`), whatever sell-offs and
  cards do. Classic stocks keep their 1G floor.

- A shop's growth is its value above its base value (investing, ownership bonuses, venture cards
  and arcade prizes; negative when a shop shrinks). Growth counts at half the base-value rate
  (2%): a 50% rise in average shop value raises the underlying share price by 25%, before the other
  multipliers (`districtWorth`); every 100G of average growth adds 2G. (Earlier rates: 0.03, then 0.025.) A plot's base is the cost of what was built on it.
  The lower rate also softens losses from shrinking shops. Existing Dynamic saves use the new rate
  when loaded, so developed districts reprice immediately; Classic stocks are unchanged.
- `held_d` is the total shares everyone holds in the district. The price rises in a straight line:
  every 100 shares add 8.5% at volatility 1 (+0.85 for a 10G stock), with no cap. Trades never
  touch the factor.
- `vol_d` is the district's volatility, rolled evenly at game start between 1 and 1.882, so
  every 100 shares add 8.5% (calmest) to 16% (wildest): +0.85 to +1.6 for a 10G stock. Players are never shown a district's
  volatility (the Stocks lab dev tool still labels it Calm, Normal or Wild, `volMood`).
- A trade costs (or pays) a whole number of gold per share (`shareTradePrice`): the average of
  the price before and after it, rounded, and never under the listed price when buying or over it
  when selling. Small trades go at the listed price (10 shares at a listed 20G cost exactly 200G);
  a very big one costs a coin or so more per share, so buying 99 shares at once costs about the
  same as buying them in steps. Deals (10% off, 20% above) apply to that total, rounded up when
  buying and down when selling (`shareTradeTotal`). The stock pop-up's "Price per share" shows
  this price for the number of shares picked.
- **Sell-off:** when 75+ shares of a district are sold in one turn (by anyone, in any number of
  sales), its price is dented by 12%; each further 75 shares add 0.8x the previous step, scaled
  smoothly (`sellOffCut`: 100 shares -15.4%, 150 -21.6%, 200 -26.9%, 300 -35.4%; capped
  at -50%). Dents stack across turns down to -50% at most (`K.confMin`). The seller is
  paid before the dent lands (the average of the price before and after their shares left). Every
  share bought there repairs 0.1% (100 shares = 10%), and every 100G invested in its shops repairs
  1% (`G.market.cut`). Saves from before this rule count each old dent as 5%.
- A shaken district (a sell-off cut its price) shows a small red falling-chart icon right after its
  name in the stock table; its tooltip says how many shares bought (or how much invested) repair
  it. Every district name keeps the icon's space, so names line up either way.

| Action   | Where / when                                                                               | Classic                     | Dynamic                        |
| -------- | ------------------------------------------------------------------------------------------ | --------------------------- | ------------------------------ |
| Buy      | Landing on the bank, or passing it with a promotion; Stockbroker; some venture cards       | Up to 99 shares; 10+: x 1.1 | Up to 99 shares; repairs dents |
| Sell     | Before rolling; when in debt (any number of shares from any districts); stock venture card | 10+ shares: x 0.9           | 75+ in a turn: sell-off dent   |
| Dividend | Whenever anyone pays a fee or toll in district d                                           | floor(fee x shares / 250)   | Same                           |

**What moves prices:** investing, expansion, domination, venture cards that grow or shrink shops,
Memory Blocks prizes, building a 3-Star Shop, and big trades (Classic factor; Dynamic shares held
and sell-offs). Shares count toward net worth at the current price, so a price drop can push a
leader below the target. The default goal is 10,000G.

**Stocks lab** (dev builds, `#stocks-lab`, `ui/stockslab.ts`): edit every stock constant live
(saved per browser; "Use in games on this device" applies them to games after a reload, and online
every player needs the same values), a price curve for both systems, a trading sandbox running both
systems side by side, and a CPU simulation over every built-in board.

**Interactions:** stocks are the only asset that is liquid before rolling, so they are the first
thing sold in debt. Buying into a rival's district and then selling 10+ shares as they near the
target is the signature sabotage move from the original. Easy rules hide the market and remove stock
venture cards.

**Stock screen (buy and sell):** like the venture board, the stock market opens in a pop-up in the
middle of the screen (over the board, which stays visible around it) and the choice sits in the
action bar: a summary card, the share counter and Buy/Sell with Skip (or Cancel). The card's
heading just says "Buy Brick Row shares" (or Sell); under it two groups split by a thin line. The
market group: the market price and the player's shares, each now and after. The payment group:
the **price per share** (what the player pays or gets for each share: the market price with any
discount or premium, in gold; it stays the same while they change the count) and their cash now
and after. At a discount (10% off) or premium (20% above) a green chip in the card's top right
corner names the deal, and the price per share row shows the market's price crossed out with the
player's own price in green with a soft pulsing glow. The share counter has no 0 button and no "shares" label; Max sits right
beside it. Then the gold button says how many, with the total under it ("Buy 10 shares" / "Total
100G"; selling: "Sell 10 shares" / "You get 120G"), stacked over Skip (or Cancel) of the same width.
The card bars read "Take 20 shares" / "Free" and "Pick Gold Street" / "Price +20%" (a lone button
like "Take 20 shares" keeps a normal, slightly bigger button size instead of filling the bar). Gift shares' heading just says "Get Brick Row shares"; it shows the market price and the shares
held, then "Price per share: Free". Picking a
district in the table or on the mini map plays the click sound.

**Action panel (small screens):** on phones, small tablets and small windows (540px tall or
less, or under 1100px wide and under 700px tall), a pop-up that pairs a view with the action bar
(the stock market, the venture board, the arcade games, a player's page, and the Stocks and
Properties pop-ups from the chips under the player cards) doesn't sit above a small bar. Instead the action bar **grows** out of its place into the **action panel**, one frame over the whole screen (8px
from the edges, the board blurred and still behind it): the pop-up's view fills the top, the bar's
own controls run along the bottom (what the deal or bet says on the left, the buttons on the
right, with no separate bar drawn: the frame is one pop-up), and the bar's tab sits on the frame's
top edge. The views spread out to use the room: Coin Derby's lanes run the frame's width, Lucky
Wheel's wheel and bet buttons are bigger, Lucky Reels shows its prize list beside the reels, the
venture board is as tall as the frame, and a player's page fills it with Close at the bottom right
beside the player tabs. The toolbar and the info chip slide up out
of the way while it is grown. **View board** is a chip on the end of the tab: tapping it
shrinks the frame back into the bar, the pop-up goes, and the toolbar slides back (zoom working)
while the player looks at the board. Back stays in the action bar, not the toolbar: the bar says
"Looking at the board" with a line on what is hidden ("The venture card is hidden while you look
around."), and a gold **Back to card** / **Back to game** / **Back to info** button beside it
(the stock market's bar has its own **Back to stocks**); Back grows the bar again. The bar itself
resizes into the panel and back, the same way the status line turns into the action bar: its old
text and buttons wave out, the bar grows (or shrinks), then the new ones wave in and the pop-up's
parts pop in one after another. Shrinking back, the pop-up's parts pop out of the still panel
first, then the panel shrinks into the bar and its new text waves in. The player
cards never show over the grown frame. The Stocks and Properties pop-ups grown this way have a line
about the page and **Close** along the bottom and the page's name on the tab, but no **View
board** (the player opened them and can simply close them). **View** on a property picked in the
properties pop-up shrinks the frame back into the bar the same way, the bar naming the property
and its owner with **Back to properties**, and the board showing that property. The board behind the frame is washed navy (no
blur, so growing and shrinking stay smooth on tablets) and holds still while the frame grows and
shrinks; the camera's move to the whole board starts once the frame is small. When the
pop-up closes, the frame shrinks back into the bar. The arcade games grow (up to 1.8 times) to fill
the frame. Bigger screens (laptops, 1024x768 tablets and up) keep the pop-up and the bar apart, as
below. Choices made on the board (trades, auctions, renovating) keep the small bar.

**View board chip:** whenever a pop-up is on screen (the stock market, the venture board, an
arcade game, the info pop-up), a **View board** chip pops in at the top right, just left of the
zoom chip, and pulses with a gold glow to catch the eye (a steady glow with reduced motion). Tapping
it hides the pop-up and the camera shows the whole board (auto zoom, so the player can still
zoom); the pop-up plays its closing animation as it goes, the action bar morphs to its new
content, and the chip morphs (its width easing, the words cross-fading) into a gold **Back**, and tapping it again brings the pop-up back as it
was, with its opening animation. On a phone's action panel the arcade games offer no View board
(the game is all there is to look at); bigger screens still show the chip. While an arcade game is
up, the whole screen behind it (board and player cards) blurs under a light wash and stands still,
with the game and the action bar sharp above it. While the stock market is hidden the action bar says "Looking at the board" with a gold
**Back to stocks** button too. The chip goes away when the pop-up closes. The bar has the same padding on all
four sides (12px; 8px on phones). The venture cards that pick a
district (Gift shares, Bull and Bear market) work the same, with one button naming the district.
Picking a district on the map or in the table updates the bar. The pop-up puts the mini map (drawn
larger) in the top left, the selected district's **shop list** under it, and the district table down
the right side, its rows stretched to the same height. The shop list has one row per shop in the
district: its picture (the same art as on the board, buildings and an empty plot's vacant-plot
art included, in the owner's color; shops with the owner's initial), the owner's name ("For sale" or
"Vacant plot" otherwise, with the building's name under it), then its value, fee and max. capital
(how much more can be invested); the owner's rows are tinted in their color with a strip of it on
the left. Every row is the same height, and the list keeps room for the biggest district's shops,
so it is the same size whichever district is shown. When the list is narrow it leaves out the names (the picture still shows who owns each
shop), then, narrower still, the max. capital. Upright screens (tablets, narrow windows) stack the
map, the shop list and the table. In the table the Price heading is just the
word (no coin), in larger gold text; the price column is kept narrow and each player's shares
column is at least 46px wide. In **Teams** the table has one column per team instead of one per
player, headed by both teammates' faces side by side in the team's color, with the team's shares
(a solo player keeps a column of their own). In **Partners** each player keeps a column of their own
(they hold their own stock), but teammates' columns sit side by side, their headers joined into one
tab in the team's color. The column of the player looking (the one buying or
selling, or, when just viewing, this device's player online or whoever's turn it is on one device)
has a soft glow around it in their color (their team's in Teams) that slowly pulses brighter and
dimmer; it stays in the thin gaps around the column, so it never covers anything, and it holds
still for players who turn motion down. **It never scrolls.** It sits between the toolbar and the action bar,
lined up with the action bar: centered on the screen when the bar is centered, on the left when
the bar sits bottom left. Centered, it is no wider than leaves the same gap to the player cards on
both sides; when it is too big for its room it shrinks to fit, and when it would have to shrink a
lot it spreads over the player cards instead, with the screen blurred behind it.
**Small screens** (phones, windows 760px wide or less): the pop-up fills the room between the
toolbar (so **View board** stays in reach) and the action bar, over the player cards, and the board
behind it is blurred so the focus is on the pop-up (the toolbar and the action bar stay on top and
usable). While a pop-up blurs the screen, everything behind it stands still (the board stops
drawing, the player cards' animations pause), so the blur costs almost nothing: a blur over the
moving board had to be redone every frame and made games lag.
It keeps the same layout: the shop list and the district table side by side (both a little
tighter), and the mini map above the shop list, drawn as big as the room left allows; when less
than about 70px are left (buying or selling on a phone) the map is left out rather than cut off.
Upright screens also show the title. The table shows as many districts as fit; moving
the selection past the last one shown shifts the list by one, and past the end of the list it
carries on from the first district (and the other way going up), so the list loops. The counter
is smaller and the "shares you hold" line is left out. The pop-up's panels:

- **Mini map** of the whole board. Squares in that district are filled with the district color. An
  owned square gets a ring in the owner's color plus their initial; no ring means it's for sale; a
  dashed square is a vacant plot. The bank is marked G, and each player's current square shows a dot
  in their color. Hovering a square shows its name, owner and value.
- **Holdings table:** one row per player with squares owned in the district, shares held, the value
  of those shares at the current price, and a bar showing their share of all stock held there.
  Players with nothing there are dimmed.
- No note under the table (the stock market pop-up has none either).

## Suits, bank and promotion

Collecting all four suits and then reaching the bank is the game's lap counter and its steady
paycheck.

- **Collecting:** entering a suit square (passing or landing) gives that suit if you don't have it. On a final step, the pickup starts immediately with no landing pause.
  When passing, the token does not stop: the suit pops up above it as it walks on.
  The change-of-suit square gives its current suit and then rotates spade -> heart -> diamond ->
  club. Every transport arrival collects the suit at the destination: cannon, taxi, balloon, warp, portal, card and both players moved by a swap. A taxi drives straight over and collects no suits on the way (its stops are properties and the bank, so it collects none). The pickup follows the travel animation immediately. Change-suit tiles rotate once per arrival, even when a landing effect also follows.
- **Suit Yourself cards:** a wild card for any one missing suit. Gained from venture cards, Lucky
  Reels and Memory Blocks. Promotion consumes one wild per missing suit.
- **Bank visit** (pass or land), in this order: win check (net worth already at the target when
  arriving; a promotion on this visit can't win it, the player must come back) -> promotion if 4
  suits (counting wilds) -> stock purchase (Standard; only when landing or after a promotion) ->
  free direction next turn if landed.

**Arcade and location art:** all five arcade games use the painted `arcade-v19/` PNG set: five reel symbols, memory-card back/front frame and prize icons, closed/open treasure chests, wheel rim/hub and pointer, a betting chip, coin pile and Coin Derby finish flag. Existing character sprites remain the racers. Numbers, odds and wheel sectors stay live UI so art cannot change or contradict an outcome. Blue chest straps and the map pin have aligned grey tint layers; other icons use fixed-color bases. Location pins keep the existing bounce and reduced-motion behavior on choices and focused properties, and also mark tiles found through the log. `ARCADE_ART_SET` and `PIN_ART_SET` independently restore the original art with `previous`; existing PNGs and CSS/vector fallbacks are preserved. Wheel numbers sit at 28% of the wheel diameter from the center, with slightly bold white text, a subtle dark outline, and counter-rotation that keeps them upright during and after a spin. Numbers have no circle or background. The wedge under the pointer glows as the wheel spins; the winning wedge and number stay lit after the spin. Once everyone locks in, reveal each player’s portrait, color and wager inside their chosen bet container for two seconds before spinning. Keep these markers visible during the spin, then update the same markers to their gain or loss after it stops. Player names and original bets remain in accessible labels/tooltips; skipped players are named in the subtitle. There is no separate row of bets under the wheel. Landscape phones use compact markers and a flexible betting panel so up to five wagers on one choice remain readable. At viewport widths of at least 1100px and heights of at least 700px, grow the wheel smoothly from 200px to at most 250px (25% larger); retain the 160px phone wheel. Memory cards reserve an inset text area, split shop effects onto two lines, and use dark, bold live text. On landscape phones, five cards above four centered cards fit two rows without shrinking the labels; the wheel grows to 160px with 14px numbers.

**Active-player building labels:** Tax Offices show the actual amount the active player would pay (10% of their net worth), or receive when the owner lands (5% net worth). Estate Agencies show “Buy” on the owner’s turn and “Break” for other players. Amounts refresh when the active player or their net worth changes, including the board cache and tile tooltip. Shop arrival text uses its district/name without a price, and the Buy/Pass action bar omits the price row (the board and tile info retain it).

**Promotion** clears all suits, adds 1 level and pays:

```
salary = 600 + 250 x level + floor(0.15 x total shop value)
```

"level" is the level before promotion; "shop value" counts shops and 3-Star Shops only. The "sudden
promotion" venture card pays the same salary anywhere on the board but discards suits without using
wilds.

**Interactions:** salary grows with shop value, so investing pays twice. Level also scales Home fees
and every arcade prize. The salary is the main way net worth grows from outside the players'
economy, so its numbers set match length (see Balance constants).

## Venture cards

Landing on a Venture square, or stopping exactly on a suit square, opens the 8 x 8 venture grid; the
player flips one face-down panel and resolves its card. The board container stays centered and
stationary, with rounded square tiles and no header or OK button in its container. It is as big as
the room between the toolbar and the action bar allows, so its tiles are easy to tap: up to 660px
wide on monitors (about 72% of the window height, never reaching the player cards). When the action
bar sits in the bottom left corner (phones), the board sits on the left above it too and fills the
height between the toolbar and the action bar. The room kept for the action bar is what it needs
once it grows to show the card drawn (at least 116px, 94px on short screens), so the board is
placed and sized for that from the start and does not move or shrink when the card appears. It does not
dim the background or block interaction with the action bar. As the tile flips, the action bar
shows the card's title and description, for everyone, with nothing else shown in between. Pointing at a face-down tile lifts it with a glow in the player's color around it and along its inner edge, and the player's own flipped tiles (a teammate's too) pulse, growing a little with a white ring and a glow in their color, so they can spot them at a glance. The player who drew the card sees it with a greyed-out OK as the tile flips; the OK turns on once any bonus line has played, so the bar changes only once. The picked tile flips with a card-flip sound. If it makes a
bonus line, the line's tiles flip over again one after another, starting next to the picked tile
and spreading along the line, each with the flip sound; then a gold "Line of 5! +50G" burst rises
from the picked tile with a jingle (a full row of 8 says "Full row!" with a bigger fanfare). There
is no separate bonus prompt, and the bonus is paid (and logged with the card) only once the board
closes. The player who drew the card gets an OK button and closes the board
when they have read it (or it closes by itself after 10 seconds); everyone else sees the card
without a button and the board stays up until then (the engine waits on a `ventureRead`
decision, so online players stay in step). A CPU closes its card after a short reading pause.
On short screens the board shrinks to leave space for the action bar.

- **Card numbers:** each card has a permanent number (0.5–20), shared across Standard and Easy.
  Flipped panels show the card number in the player’s color; face-down panels hide it. The
  result heading includes the same number. Guide → Venture cards lists all numbers, titles
  and effects, including clearly marked Standard-only cards. Numbering is independent of the
  randomly assigned panel position and persists when reopening the board or loading a save.
- **Grid:** 64 panels, each pre-assigned a random card from the deck for the current rule set. While choosing, hovering an available face-down panel gives it a glow in the choosing player’s color, rather than a fixed purple. Flipped/disabled panels do not get this hover highlight. A
  flipped panel takes the player's color. When every panel is flipped, the grid resets.
- **Line bonus:** after flipping, count each straight line (row, column and both diagonals) of the
  player's color through that panel. Every line of 4 to 7 pays 10G per panel; a full line of 8
  pays 200G. The lines light up on the grid. In Teams, panels either teammate flipped are the
  team's (`teamPanels`), so they make lines together.
- **Hidden information:** in the online build the server must hold the card assignments and reveal
  only the flipped one.
- **Deck:** 30 cards; 7 marked Standard-only (stock cards) are excluded in Easy rules. Cards are data
  (title, text, effect function) so more can be added.

| Family            | Cards in the prototype                                                                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Movement          | Roll again and move · Move 2 more squares · Zoom to the bank · Zoom to any square (landing effect applies)                                                                                                 |
| Cash              | 50 x die from the bank · 40 x die from the leader · Lose 10% of cash · Give everyone 30G · Half a salary · Give 10% of cash to last place (nothing if the drawer is already last) · 30G per property owned |
| Shop value        | Your shops +10% · One random shop of yours +40% · A random district's shops +15%                                                                                                                           |
| Fees              | Everyone's shops close, then roll again · Odd roll: your shops close / even: everyone else's · Your fees +30% until next turn · 50% commission until next turn                                             |
| Suits             | Free heart (100G if held) · Suit Yourself card · Sudden promotion                                                                                                                                          |
| Property deals    | Invest in any of your shops now · Forced buyout of any rival shop at 5x                                                                                                                                    |
| Stocks (Standard) | 20 free shares · District price +20% · District price -20% · 10% dividend · 2G tax per share · Buy at 10% off · Sell at 20% above                                                                          |

**Interactions:** venture cards touch almost every system: movement can chain into another landing
(and another venture), value changes move stock prices and salary, closures switch off fees and
commissions, and leader-targeting cards act as catch-up.

## Special squares

Every non-property square has one landing effect; temporary effects last until the affected
player's next turn begins.

| Square           | Landing effect                                                                                                                                                                                                                       | Interacts with                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Roll-on          | Roll again and keep moving (max chain depth 3)                                                                                                                                                                                       | Can reach another venture, bank or roll-on                       |
| Take-a-break     | Your shops and buildings close: rivals pay nothing there                                                                                                                                                                             | Fees, tolls, dividends and commissions from your squares stop    |
| Boon             | 20% commission: the bank pays you 20% of every fee anyone else pays                                                                                                                                                                  | Stacks with nothing; the higher rate wins                        |
| Boom             | Same, at 50%                                                                                                                                                                                                                         | Same as Boon                                                     |
| Stockbroker      | Buy stock (Standard). Becomes a Venture square in Easy rules                                                                                                                                                                         | Stock market                                                     |
| Portal (retired) | Only in saved games: stepping on it jumps to its partner portal or the bank, then keep moving                                                                                                                                        | Boards now use portal links instead (see Custom boards)          |
| Warp             | Stopping on it jumps to its partner warp or the bank; arrival does not teleport again                                                                                                                                                | Up to five pairs (auto colors) plus any number to the bank       |
| Cannon           | Pick another player and warp to their square. Suits, Jackpot and bank still apply there; nothing else does                                                                                                                           | Suits, Jackpot, bank, promotion, win                             |
| Price Up         | Your fees are 10% higher until your next turn (`K.hike`, multiplies any other boost)                                                                                                                                                 | Shop and building fees you charge                                |
| Taxi             | Pick any property someone owns (any player's) or the bank and ride straight there; nothing happens on arrival (no fee, no offer; the bank counts as passing it). With no owned property, it goes straight to the bank without asking | Ride straight, no landing effect                                 |
| Swap             | Pick another player and trade places. You pick up a suit or visit the bank where you arrive                                                                                                                                          | Suits, bank, promotion, win                                      |
| Arcade           | Play one random minigame (see Arcade minigames)                                                                                                                                                                                      | Cash, shop values, wild suit cards, stock                        |
| Venture          | Venture grid                                                                                                                                                                                                                         | See Venture cards                                                |
| Random suit      | Gives exactly one randomly chosen missing suit on passing or arrival by any transport; no suit, cash or wild card if all four are held. Stopping also draws a venture card, even with all four suits.                                | Promotion; seeded randomness; never awards twice for one arrival |
| Change-of-suit   | Gives the current suit, then rotates                                                                                                                                                                                                 | Promotion                                                        |

**Turn-start reset:** when a player's turn starts, their `onBreak`, `closed`, `boon` and `boost` are
cleared. This is what makes "until your next turn" effects expire. In Teams a team's two turns are
one **team turn**: when the team's turn starts (the teammate moving first), both teammates' effects
are cleared together (`turnMates`), and the teammate moving second clears nothing. So shops closed
by either teammate stay closed until the team's next turn, not one player's.

## Arcade minigames

Landing on an arcade chooses one of the five games at random, but never one already played since
every game was last played: each game is played once before any repeats, and a new round of games
never starts with the game that ended the last one (`G.arcadePlayed`). Lucky Reels and Memory
Blocks are solo games; Coin Derby, Lucky Wheel and Treasure Split include every non-bankrupt
player. Party choices are made by **everyone at the same time**: each player picks privately and
locks it in (Coin Derby: tapping Sprint or Grab locks that choice in, with no separate Lock in
button; each shows its spaces under its name, and neither is gold; Lucky Wheel and Treasure Split:
pick on the board, then the main button: the wheel's reads "Bet on Red" with "Bet 20G" under it,
after Skip). In Lucky Reels, Take coins (the prize under it) comes before Reroll. Portraits over the game show who is still choosing and who has
locked in (a green check); the round starts once everyone has locked in, and the choices are
revealed together. A player who locks in sees "Rosa locked in! Waiting for Milo, Kai…". Players
sharing one device take turns (passing the device between them); players on other devices and
CPUs choose alongside. CPUs choose for their own seats and for disconnected guests. The engine
asks every player at once and applies the answers in seat order (the player who landed first),
so every copy of the game agrees.

| Game           | How it plays                                                                                                                                                                                                                                                                                                                                      | Prizes                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lucky Reels    | Five slots, five equally likely symbols (7, coin, star, diamond, clover). One roll plus up to two rerolls. Tap slots to keep them between rolls (only the others spin); take the prize early at any time. Keeping all five takes the prize.                                                                                                       | Best set only, times the player's level: pair 10G, two pairs 15G, three matching 30G, five different 50G, full house 50G, four matching 80G, five matching 200G. |
| Memory Blocks  | Nine cards are dealt face up for 1.9 seconds, flip face down, and the player picks one. The prize takes effect after the game closes, so its coins or shop value changes play on the board.                                                                                                                                                       | Two "Shops +10%", two Gold (60G x level), one wild card, two "Shops -5%", two 20G.                                                                               |
| Coin Derby     | Everyone races down a 15-space track over three legs. Each leg, every racer secretly picks Grab coins (left button: move 1-3 spaces and take 25G) or Sprint (right: move 3-5 spaces). Racers stop at the finish flag. The pop-up shows the leg ("Leg 2 of 3" with three pips) centered at the top; the bar says "Furthest after leg 3 wins 100G." | Everyone keeps the coins they grabbed. The racer furthest along after leg 3 wins 100G x their level (tied leaders each win it).                                  |
| Lucky Wheel    | One optional bet per player, in 10G steps, up to 100G and their cash. Twelve equally likely numbers; odd are red, even are blue. Bet on a color or a group of four (1-4, 5-8, 9-12), or skip.                                                                                                                                                     | A winning color bet wins 1x the bet; a winning group bet wins 2x. A losing bet loses the bet. No debt, no level multiplier.                                      |
| Treasure Split | Two rounds. Each player secretly picks the 60G, 100G or 150G chest. Coins found are tallied each round and all handed out after the last round.                                                                                                                                                                                                   | Each chest is shared equally by everyone who picked it (rounded down).                                                                                           |

**On screen:** like the venture board, each game sits on a board in the middle of the screen and
the action bar carries its instructions, choices and results (each step's heading, like "Rosa:
place a bet?" or "One pair · 10G", in the tab; what to do in the bar). While a game is up the
board behind it draws only about 8 times a second, so slower devices keep the game smooth (View
board brings it back to full speed); the board stays up from the first
choice to the last result (Lucky Reels keeps its slots between rolls; on a roll every slot not kept spins, flicking through the symbols, and they stop one after another from left to right). The party games show a row
of everyone's portraits that ticks off who has chosen. Lucky Reels shows the prize ladder with the
current set highlighted; at the end only the slots in the set light up. Memory Blocks cards deal in,
flip face up, then flip face down (nothing on a face shows through), and after the pick the chosen
card flips first, then the rest. Coin Derby shows a lane per racer counted in spaces (start line to
finish flag), runners hop space by space with a "+4" or "+25G" badge, and coins add up at the end of
each lane. Lucky Wheel shows the wheel beside the bet board (pick a bet, set the amount in the action
bar, which says only "Up to 100G."): Red and Blue are big tiles in their own color, the three
groups smaller tiles with their four numbers, each with its payout as a gold badge (×1, ×2), and a
"2 of 4 bets in" counter is centered at the top of the board; after the spin the winning bets light up and each bet shows its player and what it won or
lost. Treasure Split shows three chests (bigger chests hold more); after the reveal they open with
the choosers' portraits and the share each gets. Results move on by themselves (sooner with Fast
CPU when only CPUs played) or with Continue.

The Arcade Lab in the UI Lab launches each real engine game with one human and CPU opponents in
isolated sample state. It never overwrites the saved match.

## Trading and auctions

Before rolling, a human player can trade with any other player or auction one of their properties;
these are the main tools for completing districts.

### Trades

1. Proposer picks a partner first. The board then pulls back so every square fits in the space the
   player cards and action bar leave free; everything but the two players' properties is dimmed.
   The action bar shows the deal: a row for each side with the chosen properties as chips and a
   cash amount beside its heading (minus/plus in 50G steps, or typed). The tab names the trade
   ("Trade with Kai", "Counter-offer to Kai", "Trade offer from Milo"; watchers: "Milo offers Kai a
   trade"). The compact two-column offer sits beside its action buttons. Received offers use “You get” and “You give”; brighter headings, gold cash chips and slightly larger phone text improve readability. Tapping a property on the board adds or removes
   it ("Give"/"Get" labels on the board, each bordered in the owner's color); tapping a chip removes it.
2. Validation: at least one item, and neither side offers more cash than they hold.
3. The partner sees the same zoomed-out board and an action bar listing both sides, with the offered
   squares marked ("You get" / "You give"), and accepts,
   declines, or sends back different terms (a counter-offer edited the same way). Up to 3
   counter-offers go back and forth; then the last receiver can only accept or decline.
   Everyone else sees the terms being considered (both sides' properties and cash in the action
   bar, the properties labelled on the board, and who is deciding) without buttons. The log does
   not list each counter-offer: while it goes on it shows who is deciding, and it ends with one
   line, "Milo accepted Rosa's trade." or "Milo declined Rosa's trade."
4. Ownership and cash swap atomically, and acceptance is announced; the board plays every ownership-change animation before any domination celebration. Expansion runs for both players in every group that changed hands.

CPU acceptance rule: value each property at value x (1 + 0.35 x squares the CPU already owns in that
group, excluding the square itself when giving it away). Accept if what it receives >= 1.15 x what
it gives + 20G and it can afford its cash side. CPUs never propose trades in the prototype.

**The trade bar.** Both sides sit side by side (you on the left) with a two-arrow icon between
them; each side is a card edged in its player's color with their face, "You give" / "Kai gives"
and what the side is worth (cash plus property values), a cash stepper (−/+ in 50G steps, hold to
repeat), then the chosen properties as chips (picture, short name, value; tap one to take it out)
or a dashed "Tap your shops on the board" hint. At the right end a small heading ("Trade", "Team
trade", "Counter-offer", "Kai's offer") sits over the buttons, all in one row with the main one
last: Propose (or Send) with a smaller Cancel under it, or Counter, then Accept with what the deal
is worth to you under it ("You gain +200G", or "You lose 50G") stacked over a red Decline of the
same width (a little apart, so their glows don't touch). Offers show cash and properties as chips (a side with no properties shows no property row); team offers show the suit row (read-only).

**Team trade (Partners only).** In Teams with Team Style: Partners (`G.ownWallets`), a player may
also trade with their own teammate, during the team's get-ready step before the roll. It is its own
button, **Team trade**, next to Trade (which lists only rivals), so it is easy to spot; it goes
straight to the teammate. The sides read "You send" / "Kai sends" and the main button is Send.
Besides properties and cash, a team trade can send or ask for **suits** and **Suit Yourself
cards**: under each side's name all four suits are shown, bare like on the player cards and spread evenly across the side. A suit
the player doesn't hold is an empty outline; one the other teammate already has is grey and can't
be picked; tapping any other suit puts it in the deal (it lifts with a white glow). If the player
has Suit Yourself cards, the card sits left of the suits (which close up a little): the first tap
adds one card, each tap after that one more, and a tap once all are in takes them all back out. A
white number on the card's bottom-right corner shows how many are in the deal (none: no number).
Suits and cards can't be traded with rivals, or between United teammates (they share everything).
`canTradeWith` in `rules.ts` decides who can trade; the pre-roll decision's `canTrade` counts only rivals and `canTeamTrade` the teammate. A CPU teammate accepts unless the trade would
leave it with less than `K.cpu.mateKeep` (200G) cash, and never counters a teammate. Hard and Master
CPUs (`CpuSkill.partnerPlay`) also offer team trades for nothing back before rolling, at most one
a turn: when the teammate could land on a fee bigger than their cash this turn, the shortfall plus
50G (at least 50G) from what the CPU can spare; otherwise, when the teammate is one suit (or Suit
Yourself card) from a full set and the CPU holds two or fewer, the missing suit or a Suit Yourself
card (`K.cpu.gift*`).

### Auctions

- **Voluntary:** the owner's properties light up on the board, each labeled with its value (tab:
  "Pick a property to auction"; bar: "Tap one of your properties on the board."). Tapping one
  asks "Auction your Bay Market shop?" in the bar with its value, the opening bid and who gets the
  winning bid, with **Auction it** and Cancel; tapping another switches to it. Opening bid = its value; the winning bid is
  paid to the seller.
- **Debt sale:** when a player sells a shop to the bank in debt, the bank pays them 75% of value,
  then auctions the shop to everyone else. Opening bid = 75% of value; the winning bid goes to the
  bank.
- **Live bidding:** there are no turns. Every bidder can bid or pass at any moment. A bid is always
  the next step up: the opening bid first, then + 10% of value (minimum 10G) over the high bid.
  The high bidder can't pass (their bid stands); a player who passes is out. A bidder who can't
  pay the next bid counts as out ("Too pricey"). Paying means cash plus what selling all their
  stock and property to the bank would raise (`spendable`, the same test as buying a shop), so a
  bid may go past a player's cash. A winner left below 0G sells right away (the usual debt
  choice) unless it is their turn, in which case they sell at the end of the turn as after any
  purchase. Players already below 0G can't bid, and a player selling a shop to the bank can't bid
  on that shop. The auction ends:
  - 5 seconds (`TIMING.auctionWindow`) after the last bid: the high bidder wins. There is one
    clock for everyone: every bid, by anyone, fills it back to 5 seconds for all bidders still in
    (passing does not). Online, when a friend on another device is bidding, the host keeps taking
    bids for 1.2 seconds more after its clock runs out (`TIMING.auctionGrace`): a friend's bid
    takes a moment to reach the host and their clock runs a moment behind. A bid in that time
    counts and fills the clock again; a pass doesn't reopen it. Only an auction among CPUs alone shortens it with Fast CPU speed;
  - 5 seconds after it opens with no bids: the property returns to the bank, unowned, with no money paid to the seller;
  - as soon as the only bidder left has already placed a bid: they win at that bid. A sole eligible player who has not bid can still bid, pass or let the clock expire.
- **Screen:** everything is in the action bar; there is no pop-up. The tab says what is up for
  auction ("Auction: Kai's Bay Market shop", "your" for the seller on their own device). The bar
  shows who leads ("Kai leads with 340G", "You lead..." for the one bidder on this device, or the
  opening bid; it pops and a coin chimes on each new bid), a countdown bar with the seconds left
  ("Sold in 3s", or "No sale in 3s unless someone bids"; gold, turning red for the last 2 seconds;
  every bid fills it again) and a small chip per bidder (In, Leading, Passed, Too pricey). Each
  player on this device gets **Pass** and then **Bid** (with "Your bid 374G" under it) on the right (a row each, with their name,
  when several share the device; "You lead" while they lead). The lot glows on the board in the
  leader's color with the bid to beat over it. The result ("Sold!" or "No sale" in the tab) shows
  with Continue.
- **Who runs it:** the engine asks one `auction` decision and gets the winner and price back,
  checking that the winner was a bidder and can pay at least the opening bid. The screen runs the
  live auction: on one device it takes bids from everyone there; online the host runs it, guests
  send their bids and passes to the host (`auctionAct`) and draw the state it sends back
  (`auction`), and the host shares the result like any other answer. Without a screen (tests, the
  CPU simulation) it is settled as an ascending auction: the highest CPU limit wins, one step
  above the runner-up's limit.
- **CPU bids:** a CPU bids (after 0.7-2 seconds) while the next bid is <= value x 1.25 (x 1.6 if
  it already owns a square in that group) and it keeps 200G in cash; otherwise it passes.
- The winner gets the property and expansion runs.

## Debt, bankruptcy and ending the game

Cash may go negative during a turn; it is only settled at the end of the active player's own turn,
and a match ends on the first win, bankruptcy or round limit. Players may buy a shop, build on a
plot or buy out a rival even without the cash on hand, as long as their cash plus what their
stock and property would raise in a debt sale covers the price; the prompt warns how short they
are, and they sell at the end of the turn. (CPUs only buy with cash on hand.)

**Ready to win.** When a player's net worth reaches the target, everyone gets a banner ("back to
the bank to win"), their card shows "Can win!", and the music switches to a faster, more urgent
track until no one is above the target.

**Debt settlement** (end of the active player's turn, while cash < 0):

1. List sellable assets: shares (any number from any districts, at market price, through the
   stock screen) and each shop or built plot (bank pays 75% of value).
2. Human picks one sale at a time, or proposes a trade (`debt` decision `{ trade }`) to a player
   not yet asked during this debt (each player is asked once per debt; `DebtRequest.trade` lists
   who is left). The other side answers as with any trade (accept, decline or counter); then the
   debt is checked again. The CPU never trades in debt: it sells stock first (a whole district at a
   time), then the cheapest property.
   The prompt shows what you owe in a pulsing red box and the ways out as equal buttons (Trade,
   Sell stock, Sell property); the 75% sale value is said on the Sell a property step.
3. Sold shops go to a debt auction (winning bid to the bank). Sold plots become vacant again.
4. Repeat until cash >= 0. With nothing left to sell, the player goes bankrupt.

Other players who were pushed negative by someone else's action (a venture card, for example)
settle at the end of their own next turn.

**Bankruptcy:** the player is out; all their squares become unowned (plots revert to vacant) and
their shares vanish. The game ends immediately and the richest remaining player wins.

**End conditions:**

| Condition      | Check point                                                 | Winner                             |
| -------------- | ----------------------------------------------------------- | ---------------------------------- |
| Target reached | Arriving at the bank (passing or landing), before promotion | That player                        |
| Bankruptcy     | When a player can't cover debt                              | Highest net worth among the others |
| Round limit    | When the round counter passes the limit                     | Highest net worth                  |

**Rematch.** At the bottom of the results screen, beside a ghost **Back to start**, a gold
**Play again** starts a new game straight away with the same players (names, characters, colors,
bots and their difficulty; bots' play styles are rolled again), board, rules, goal, vacant plots
and stocks, and a fresh shuffle, with the usual opening. Online, only the host has it: the new
game goes to everyone still in the room (guests on the results screen go straight in; anyone who
left is played by a CPU until they rejoin with the code), and guests see "Stay here: the host can
start a rematch." beside their Back to start. A builder test play rematches on the same board.

**Passing the turn.** When a turn ends there is a short pause (1.5 seconds) so its last log entry can come in and be read; only then does the turn pass: the game log moves on to the new turn, the player cards swap, and the turn banner shows, all at once.

**Turn banner.** When a turn starts, a pill near the top of the screen says "Rosa's turn" in a
ring of the player's color, with their character standing inside it at the left and hopping up into place. A new
round has no banner of its own (it still plays its sound).

**Your-turn alert (online).** When a player's turn starts their phone gives a short double buzz
(where the browser allows it), and while the game's tab is in the background its title blinks
"Your turn! · Adventure Avenue" (or "Your move!" for a choice out of turn: a trade offered to
them, an auction they can bid in, an arcade pick) until they come back to it. Games on one device
don't do this, and players on Auto play aren't alerted.

**Results screen:** a pop-up that nearly fills the screen (up to 1600px wide). At the top,
centered: "Rosa wins!" and why, then a **podium** with the top three (2nd, 1st, 3rd from left to
right; gold, silver and bronze steps topped with the player's color, the step's number on it).
Each stands on their step with a medal (a gold, silver or bronze disc with the place number on a
red and blue strap), their name in their color and their net worth. The steps rise one after
another (3rd first), then each player drops in (no motion with reduced motion). Everyone else
gets a **participation ribbon** chip under the podium: a teal rosette, their place ("4th", or
"Out" for bankrupt players), portrait, name and net worth. Finishing order is the winner first,
then by net worth, then bankrupt players.

Under that are panels: **Net worth by round**, **Stats** and the **Stock market** (the same view
as the stocks pop-up, Standard rules only). On a screen 1100px or wider (a computer) the chart runs
across the top (200px tall) with the stats table and the stock market side by side under it
(without stocks the table is centered on its own); narrower screens stack them in that order,
chart first.

**Teams** (`resultSides` in `ui/results.ts`): everything goes by **team** instead of by player.
The title names the winning team ("Blue Team wins!") with "Milo & Juno are the champions!" under
the reason; the podium holds the top three teams, the teammates standing side by side on their
step, with the team's name, the teammates' names small under it and the team's net worth. Ribbons,
the chart (one line per team, the key naming teams) and the stats table (one column per team: both
faces, the team's name and its players) are per team too. Team stats: net worth, highest net
worth, cash and stocks are the team's own (a shared wallet counted once); fees, salary, dividends,
commission, spending, properties, shops bought, buyouts, venture cards and squares walked add
both teammates up; level and biggest fee take the higher; districts count those either teammate
dominates. A team with a bankrupt player is "Out".

On a screen at least 800px tall the podium stays put and the panels scroll under it; on shorter
screens the whole pop-up scrolls. "Net worth by round" is a line chart that fills its panel, with
round numbers, the goal as a dashed gold line, the winner's line thicker, and a key of names.

The **Stats** table is drawn like the stock market's table: each player's column is a strip of
their color (tinted cells with side borders in their color, every other row a little stronger)
under a tab in their color with their portrait, name and place; stat names sit on the left in
shaded cells; section names (Wealth, Income...) are gold capitals in the label column with the
color strips carrying on beside them. Wealth starts with a **Made of** row: each player's net
worth ring (the player page's ring without its key: cash, properties and, with stocks, stock; the
biggest part's share in the middle, each part's amount on hover), and the Cash, Property and
Stocks rows under it have a dot in that part's color as their key. The players are columns in
finishing order, in sections:
Wealth (net worth, highest net worth, cash, property, stocks), Income (fees collected, biggest
fee, salary, dividends, commission, stock sales), Spending (fees paid, invested in shops, stock
bought) and On the board (level, properties owned, districts dominated, shops bought, buyouts,
venture cards, squares walked). The best number in a row is a gold cell with a star (the lowest
for fees paid; none when everyone is level); stock rows only show with Standard rules, and optional rows
(biggest fee, dividends, commission, stock trades, investing, buyouts, dominations) are left out
when every player has 0. The newer stats are tracked during play (`Stats` in `types.ts`, read
with `stat()` so older saves show 0). The save is cleared.

## Rule sets and match options

All options are chosen on the game setup screen; the rule set only changes how the board is built at game
start, so every other system checks one flag (`rules`).

|                                       | Standard                                     | Easy                      |
| ------------------------------------- | -------------------------------------------- | ------------------------- |
| Groups for expansion                  | 7 color districts                            | Rows of connected shops   |
| Vacant plots                          | Set per game (None to All), 7 building types | Plots are ordinary shops  |
| Stock market, dividends, market panel | Yes                                          | Hidden and off            |
| Stockbroker square                    | Buy stock                                    | Becomes a Venture square  |
| Venture deck                          | All 30 cards                                 | 23 cards (no stock cards) |
| Lucky Reels "three stocks"            | 10 shares                                    | 150G                      |

**Main menu:** the title screen has the title on top and, under it, **Play**: the one big gold
button (it breathes gently and a shine sweeps across it now and then), which opens game setup (with a join code for friends). A "Have a code?" field sits on its
right side; typing in it never presses the button. Once all four letters are in, the button turns
blue and reads **Join** ("Join game KQZD"); pressing it (or Enter in the field) joins that game.
When rejoining a running game needs the player's name there, or joining failed, a slim strip under
the button holds the name field and the reason. **Continue** (only with a saved game) is a smaller
green row centered under it (narrower and shorter than Play) showing the round, board and how long ago it was saved, with a colored dot per
player. Behind it the title scene stays lively but calm: soft rays turn slowly around the sun as
it glows, clouds drift and the title floats (none of this with reduced motion).
**Rejoin** is a small chip in the top left corner ("Rejoin KQZD, as Milo, 5 min ago") while
this device has an online game to go back to. In the top right corner sit the **player card**
button (the same shape as Sound and Menu: the card's whole character on the left, its name on the
right; the first time the game opens it gets a random friendly name and character, saved until
changed), the **Sound** button and, to
its right, **Menu**. The **player card** (`profile.ts`, kept on this device) is the name and
character this device plays as: its button opens a pop-up with the character on its colored spot
(tap it to open the character picker) beside a name box (up to 12 characters, the same characters
removed as in setup), and a line on how it's used. Changes save as they are made; Done, Escape or
a click outside closes it. Game setup seats the host with the card's name and character, and
joining a game uses its name (unless one was typed for a rejoin) and asks the host for its
character: if someone in that game already has it, the player gets a random free one, and can
still change it before the game starts. Changing the name or character in a game's setup doesn't
change the card. **Menu**: a pop-up in the middle of the screen with
**What's new**, **Board collection** and **Credits**, each a row with a line saying what it is (Close,
Escape or a click outside closes it). Menu carries a red "New" badge until the latest update has
been read on this device, and What's new shows a "New" tag in the pop-up. **Credits** lists everyone whose
work the game uses (art, fonts, libraries; data in `apps/client/src/credits.ts`), one card each with
what was used, the license and links to their pages.

**What's new** (main menu, Menu; `ui/whatsnew.ts`): the release notes in a pop-up (up to 760px
wide) that scrolls, **a container per day**, newest first: every update with the same date goes
into one, so a day of many small pushes reads as one update. The newest day starts open with a
gold "Latest" badge; older days start folded (tap the header to open). Each day shows:

- **Header:** the date, how many changes, and the day's update titles under it (the first three
  and "+N more" on a busy day, all of them in the tooltip).
- **Headline:** the day's first brand-new feature (else its first big change) as a large card with
  its kind tag, a Lilita title and a sentence or two.
- **Big changes by kind:** a container each for New (green), Improved (blue), Rules (gold), Online
  (purple) and Fixes (coral), with a colored top edge, the kind and a count; each change is a row
  with its title and a short line. A container shows four and hides the rest behind "Show N more".
  The containers sit side by side when there is room.
- **Smaller changes:** one list in two columns (a bold title and its detail for updates that were
  only small changes), repeats dropped, the first six shown and the rest behind "Show N more".
  A day with no big changes at all lifts its two biggest small ones up to cards.

**Board collection** (main menu, Menu): every board the player has, the built-in ones and their
own (saved on this device), over the title scene. A top bar holds **Back** (to the main menu) and
the "Board Collection" title in the top left, and **Add a board** (import an `.aaboard.json`
file; hidden on very narrow screens), **New board** (opens the board builder on a blank board)
and **Sound** in the top right. The boards are cards in a grid that scrolls: the board's picture
in a green frame (tapping it views the board), its name with a "Built-in" or "My board" tag
("Needs fixing" when it can't be played yet), a muted line with its shape,
squares and districts, and two chips at the bottom, **View** and **Remove**. An **eye button** in
the card's top right hides the board from game setup or shows it again: a hidden board stays in
the collection with a grey border, a greyed-out picture and a crossed-out eye; a shown board has
a gold border and a gold eye. At least one board must stay shown. **Remove** (asks first)
deletes one of the player's own boards from this device; built-in boards can't be removed (the
chip is faded). The cards show every change on their own; only problems (a file that can't be
read, no room to save, hiding the last shown board) open a small pop-up with OK.

**Board viewer.** View opens the board in the board builder with the editing turned off: only the
board (drag, scroll or pinch to look around), the info chip ("Board viewer" and the name), and
the zoom chip, a gold **Edit** and **Back** at top right. **Edit** turns on every builder tool
and panel; the top right becomes Undo, Test play, Menu and a gold **Done**. Done with changes asks
**Save** (over the player's own board), **Save as** (a new board in the collection, under a name
the player picks, "Harbor (2)" by default) or **Don't save** (the changes are dropped); then it
goes back to the viewer. Built-in boards can't be saved over, so they only offer Save as and
Don't save. Menu also has Save and Save as, and Back asks the same question when there are
unsaved changes. Leaving returns to the collection. Opening a board (to view or edit) moves its tiles to the middle of the
builder's grid; boards are trimmed to their tiles when played, so this changes nothing in games.

**Links tool** (the chain icon, last in the builder's tool rail): every pair of neighboring
tiles shows a badge between them: green with a two-headed arrow (linked both ways), a navy badge
with a gold arrow (one way), or red with a cross (link removed; the road is gone). Tapping a badge
cycles it: both ways, one way, the other way, removed, both ways again. Every free tile side
(facing an empty cell, without a portal) shows a **faint portal** (a see-through purple disc with
a dashed white ring and swirls). Tap one to start a portal link (it turns gold), then tap a faint
portal on another tile to make a two-way link, or an exit portal to add another entrance to it.
Tapping elsewhere or Escape cancels. Tapping an existing portal (with Links or Select) selects it:
a gold ring around it, gold link lines to the portals it joins, and the **portal panel** on the
right: its place and side, **Kind** (Two-way / Entrance / Exit pills; kinds that can't apply are
faded with the reason on hover: an exit with more than one entrance can't become two-way or an
entrance), **Leads to** / **Comes from** with a row per linked portal (tap to select that one),
and **Remove portal**. Changing one end's kind changes the other end to match (an entrance's other
end becomes its exit). Placing a tile on the cell a portal opens onto breaks that portal link.
Dragging elsewhere moves the view; Undo undoes link changes too. Links follow their tiles when a
group is moved (each end of a portal link follows its own tile); erasing a tile removes its
portal links. The Tiles pane no longer has a Portal tile.

**Game setup options.** Over the title scene, a **top bar** that never scrolls runs across the
screen: **Back** (to the main menu, as tall as Sound) and the "New Game" title in the top left
corner with the join code chip right of the title, and **Sound** (the same button as on the main
menu) in the top right corner. The **seat bar** runs along the bottom, centered, like the game's
action bar. Under the top bar: the **Board** panel on the left and the **Game Settings** panel on
the right, the same width and height, centered across and up and down in the room above the seat
bar.

**Fitting the window.** The whole screen scales with the window: the top bar, the panels and the
player cards grow together on bigger windows (normal size at 1366 x 768 sideways or 820 x 1180
upright, up to twice that on big monitors; never smaller than normal, as phones have their own
compact sizes). Then the panels take whichever of three layouts fits, so nothing ever scrolls:

| Window                      | Examples                       | Layout                                        |
| --------------------------- | ------------------------------ | --------------------------------------------- |
| Sideways, room for both     | 1366 x 768, 1920 x 1080, 4K    | Side by side, centered, scaled up on big ones |
| Sideways, not enough room   | phones, 1024 x 768, 1280 x 720 | One at a time with the chips                  |
| Upright, both fit in height | tablets, tall windows          | Board on top of Game Settings                 |
| Upright, too short for both | very short upright windows     | One at a time with the chips                  |

One at a time: two chips under the "New Game" title, **Board** and **Game Settings** (gold when
chosen), pick the panel; it fills the room from the chips to the bottom of the screen and from the
left edge to the player cards, so both panels are the same size. Board shows first; the choice
stays while the screen is open. Upright windows span the panels across the room left of the
player cards, scaling them and everything in them down when that room is narrower than they need
(on a phone held upright they get very small). On very narrow windows the title is smaller and
Sound shows only its icon. Joined and continued games work the same way. Panel shadows fade out
softly at every size (nothing clips them). Headings capitalize every word. There is no Start button (see **Ready up**).

- **Seat bar:** the players, in a glass bar of a fixed size along the bottom of the screen (it
  never grows or shrinks): a **slot** per seat, in seat order (turn order), then the **Ready**
  button at the right end with a short status line over it ("Tap Ready to start", "Waiting for
  Ada, Pip", "Everyone's ready! Starting in 3...", or why the game can't start). A player stands in
  their slot with their **name plate** above them, as over a player on the board (their color, a
  white rim; the name is shown plainly, and when this player may edit that seat **tapping the
  name** opens the edit pop-up and the name underlines on hover), and under
  them "You", "Local" (another player on the host's device), "Joined" or "Away"; a green tick
  shows they are ready. The character has a slight dark glow around it (no shadow under the feet)
  so it stands off the bar. A **bot's plate says "Bot"**, and its **difficulty** ("Normal") sits
  under it in the level's color (Easy green, Normal blue, Hard orange, Master purple); bots are
  given a random name nobody has when the game starts. **Free seats** are dashed
  slots with a **+** (a clear white dash) (5 in a normal game, 6 in a teams game). A player who arrives pops into their
  slot.
- **Adding (the host):** tapping a free slot's + opens a small menu centered above it, floating gently while open: **Add a bot** (a computer
  player) or **Add a player** (plays on this device), each with an icon and a short line under it.
  Someone taking a seat plays a short rising "join" sound and someone leaving a falling "leave"
  sound (bots, local players and friends alike; not when the screen first opens or a friend
  renames). A friend who joins takes the first free seat; joined players see free
  slots dashed, without a +.

- **Board:** the Board panel on the left (Game Settings on the right, on phones too) holds a
  vertical carousel of the built-in boards followed by the player's saved boards, looping from
  the last board back to the first. The chosen board's picture sits in the middle with the boards
  before and after it peeking out, smaller and faded, above and below; its name is under the
  carousel ("My board" for a saved one, a red "Needs fixing" tag for one with problems). The
  picture's frame is always the same size whichever board shows, as big as the panel allows, so
  the panels never change size from board to board. Tapping a board above or below, swiping up
  or down, scrolling the mouse wheel (one board per scroll) or the arrow keys (up and left go
  back, down and right go on) move it: the column slides while the new board grows into the
  middle. Beside it a thin upright line shows where in the list the board is: a gold bar (one
  board's share of the line) slides along it, so any number of boards fits; tapping the line
  jumps there.

**Board pictures** (game setup, the board collection, the builder's saved boards; `ui/thumb.ts`):
a schematic of the board on grass with its roads, not the tiles' full art, but marked so each
tile can be told apart. Properties are light tiles with a thick outline in their district's
color (dashed for a vacant plot, grey and dashed with no district yet). The bank is a gold tile
with a **B**; venture squares are purple with a white **?**; suits show ♠ ♥ ♦ ♣ in their colors
(blue, red, amber, green) on a light tile; Change suit a ↻ on grey; Random suit four colored dots;
Jackpot a gold coin; Gain 10G a white + on blue and Lose 10G a − on red; Roll on two die pips;
Take a break a Z; Boon and Boom a % on green and on pink; Stock broker a green ▲; Arcade an A;
Warp a blue four-point star; Portal a purple ring; Taxi a T on yellow; Cannon a C; Swap an S;
Price Up a ↑ on orange; builder blanks a dashed outline. On tiles too small to read (very big
boards in small pictures) the marks are left out and only the colors show. There are no board tool chips here: boards
are added, removed, hidden and edited in the board collection (main menu, Menu); hidden boards
are not offered here. The Board and Game Settings
headings are large.

- **Players:** setup starts with only the host ("You"); bots and other players on this device are
  added with the +, and friends join with the code (the board and settings are remembered from
  the last game, the players are not). Every seat keeps its name and character as others come and
  go.
- **Editing a player:** tapping a name plate (or the character under it) opens the **edit pop-up**
  for that seat: the host can edit their own player, other players on their device and bots; a
  joined friend edits their own player (on their device). It has the **name** (players; a box, up
  to 12 characters, kept when the pop-up closes; the pop-up never starts in it, so phones and
  tablets don't pop the keyboard up until the name is tapped), or the **difficulty** (bots: Easy, Normal, Hard,
  Master pills; a new bot starts at the level last picked, remembered as `botLevel`), then the
  **color** row (normal games; in teams games the team sets it), then the **characters**, all
  changed on the spot (the bar follows), and along the bottom **Remove player** / **Remove bot**
  (not for the host's own player). Done, Escape or tapping outside closes it. For a friend who
  joined, the host's tap on their name opens a small menu instead: Remove. In normal games tapping
  the character opens the edit pop-up too; in teams games the character is for moving players
  (below).
- **Ready up:** instead of a Start button, each device has one **Ready** button at the right end
  of the seat bar: on the host's device it says every player there is ready; a friend taps their
  own on their device. It turns green ("✓ Ready"); tapping it again takes it back. Bots are always
  ready. When everyone is ready the game starts: straight away when there is only one person,
  otherwise after a 3-second countdown that anyone can stop by taking their Ready back. Changing
  the board or a setting un-readies everyone, so nobody starts a game they didn't see; a friend who
  joins arrives not ready. If a game is saved, the host's Ready button says (on hover) that
  starting replaces it.
- **Join code:** setup opens a room straight away and always shows its code as a chip in the top
  bar (tap it to copy or share the invite; "Getting a code..." while opening, "Offline · Try again"
  without a connection). A friend who joins takes a free seat; when every seat is full they replace the last
  bot (a full game with no bots turns them away). Starting with nobody joined plays on this device (the room
  closes); with friends joined it is an online game. Without a connection there is no code and
  the game is played on this device.
- **Target net worth:** 5,000G by default; arrows on each digit set any amount in 1,000G steps from
  1,000G to 90,000G (like the share picker); no Min or Max buttons.
- **Game settings** are a list of cards, one setting per card and one card per row: Team Style (teams games only; **United**, the default: the team shares all its resources, or
  **Partners**: each teammate keeps their own, see "Partners" under Teams mode), Rule Set, Winning Goal (Team Goal), Weighted Die (Off / On, default Off: 6 and 7 a
  little rarer to roll for movement), Stocks and Vacant Plots (the last two with the Standard rules
  only). The game info pop-up lists the die (Fair or Weighted) and, in teams games, the team style (United or Partners). Each card has the setting's name, one short sentence on what it does, what
  the current choice means on its own line, and its control (choice pills, the goal's digits or
  the plots' stepper): beside the text where the panel is wide enough, under it otherwise. When the cards
  don't fit, the list scrolls inside the panel beside a slim scroll line like the board
  carousel's (a gold bar on a faint track: drag it or tap the track); the line hides when
  everything fits, and the list keeps its place when a setting changes.
- **Vacant Plots:** the amount (None, A few, Some, A lot, All) in the game's stepper: − for fewer,
  - for more (− is off at None, + at All). Joined players see it with both buttons off.
- **Round limit:** no longer offered: games have no round limit (older saved options with one are
  ignored; saved games keep theirs).
- **Characters:** each seat starts with a different random character and a name. The edit pop-up
  lists all nine characters; ones other humans have are greyed out with their name, so no two
  players share one (a bot holding the picked one switches to a free one; a bot can't take one
  another seat has).
- **Colors:** there are six player colors, one more than the most players, so players can swap.
  The edit pop-up has a row of the six colors above the characters: tapping a free one makes it
  that player's color at once (the plate follows); colors other humans have are faded with a
  slash and their name in the tooltip. A bot's color can be picked too (from colors no one else
  has); a bot gives its color up to a person who picks it, and bots without a pick take the first
  free ones in seat order (`seatColors`). A new player on the host's
  device gets the first color no human has. Online, a friend picks theirs the same way (`color`
  message; the host refuses a color another human has) and the host sends every seat's color in
  the lobby. Colors cannot change once the game starts. Characters cannot change once the game
  starts. **Names** start as before (the host's seat uses the main menu's player card name and
  character; a friend joins with the name on their player card or typed in the join box; other
  players on the host's device and bots get a suggested name), and **can be changed in game
  setup** in the edit pop-up's name box (Enter, tapping elsewhere or closing keeps it; an empty
  box keeps the old one; once the keyboard closes the screen settles back to its full height). Names are up to **12 characters**. Renaming in setup doesn't change the player card.
  The host cleans every name (the same rules as the player card). **Long names:** when a name is too
  long for its space (a seat slot or a player card), the end of it fades a little and the name
  slides slowly to its end and back, pausing at each end, so both parts can be read (it stays still,
  faded, with reduced motion).

In-game, the Menu button (top right) opens the menu as a pop-up in the middle of the screen, over
everything; a game on this device pauses while it is open (online games carry on). It has a gold
ring. Its header reads "Game paused" beside a pulsing pause mark ("Menu", with no mark, online),
with "Round 3 · Rosa's turn" (a dot in the player's color) under it, and a round × button. Below
are rows, each with a colored icon, a name and a short line saying what it does: Guide, Auto play,
a Fast CPU switch (speeds up CPU turns and animations; online it is the host's setting for
everyone: the host's switch changes it on every device and guests have no switch), Full screen and
a red Quit game ("Saved at the start of each turn"). A gold highlight slides to the row under the
pointer or keyboard focus, the rows slide in one after another when it opens, and a big gold
**Resume** button with a passing shine sits at the bottom. Quit asks for confirmation in a dialog over the menu before returning to the main
menu (no question once the game is over).

**Auto play.** Under Guide the menu has an **Auto play** switch for each person playing on this
device (a row with a switch, "A CPU plays for you"; with several people here, one each, "Auto
play (Rosa)"). While
it is on, a bot plays that person's turns and answers everything asked of them (routes, purchases,
trades offered to them, auction bids, arcade picks) until they turn it off. It is the same bot
that covers a disconnected player: Hard, in a style read from how they have played (see
Disconnects). It takes over from the person's next choice: a choice already on screen is still
theirs to make. Their player card shows an "Auto play" tag, the status line says when it starts
and stops, its row in the menu says "A CPU is playing for you", and Fast CPU speed hurries its
turns too.
It works in games on one device and online (each device switches it for its own players; the
other players just see the choices arrive). It is not saved: a game continued later starts with
it off.

## Teams mode

**Choosing the mode.** Pressing **Play** on the main menu first opens a **New game** pop-up with
two picture cards: **Normal** ("Everyone for themselves. 2 to 5 players.") and **Teams** ("Up to
3 teams of 1 or 2. Share your money and a goal."); Cancel, Escape or tapping outside closes it.
Game setup then opens in that mode, so its screen differs by mode: a teams game is titled "New
Teams Game" (joined players see "Joined Teams Game"), its settings start with **Team Style** (United /
Partners), its goal reads "Team Goal", and the seat bar groups its slots by team. There is no
random-teams setting (`MatchOptions.randomTeams` stays in the engine, unused by setup). The host
has a **Random Teams** button over Ready (in place of the status line, which stays for screen readers):
it deals everyone into new teams right away (the players drop into their new teams one by one,
each team lighting up as a player lands), keeping each team's size and making the teammates
differ from before where they can, and everyone (joined friends too) must tap Ready again, so
nobody starts with teams they didn't see. Tap it again for another deal. A normal game shows none of these. To change mode, go Back and press Play again.

A team is the players who share a **team color**: at most **2 players** on a team and at most
**3 teams**, so a team may also be one player on their own (2 to 6 players in all: teams games
take a sixth player, normal games stay at 5). In a teams game the seat bar's slots come in **three
groups of two**, one per team, all the same width, each outlined in its team's color. A team with
nobody on it yet is only outlined (in the color it will have); when the first player or bot
joins, its background fills in with its color (a short glow). Tapping the + in a team's group adds
the bot or player to that team, **in the slot tapped**: players already there never move to make
room. If the first slot empties, the other player moves into it. Teams keep their group (and
color) even while empty, so a player who changes team moves into the other group; when swapping,
the two players trade slots, and moving to a free slot puts them in that slot. **Changing team (the host):** tapping any player's **character** (theirs, a bot's, a friend's who joined)
picks them up: their slot is outlined in gold ("Moving"), every slot they can go to gets a gold
dashed outline with what a tap does, and the Ready button's place shows "Tap a slot to move Rosa"
with **Cancel**. Tapping a free slot on another team moves them there ("Move here"); tapping a
player on a team with room moves them onto that team ("Join"); tapping a player on a **full team**
swaps the two players ("Swap"); tapping their teammate swaps their two slots. Tapping the picked
player again, Cancel or Escape puts them down. The host's free-slot menu also offers **Move me
here** (and "Move Theo here" for other players on the host's device) when they are on another
team. **Changing team (a friend who joined):** tapping a free slot on another team ("Move here")
or a player on a team with room moves them to that team, into that slot. They **cannot move to a
full team**: tapping a player on one makes a red chip pop up above the bar for 3 seconds: "That
team is full. Only the host can move you to a full team." The host checks this too, so no team
ever has more than 2. Friends who join take the first
team with room, in seat order, or start a new team in their own color. In teams games the edit
pop-up offers characters only (the team sets the color). The game needs at least 2 teams: with
everyone on one team, setup says "Teams needs at least 2 teams: tap a player's character, then a
slot in another team".
Joined players see the mode (locked) along with everyone's team. In the game, **teammates share their team's color** everywhere (player cards,
name plates, owned squares).

**Team cards.** The player cards (bottom right) are **one card per team**, in the place of the
team's first player in turn order (a solo player keeps a card of their own, with a "Solo" chip).
A team card shows both teammates' characters side by side, always in the same order (by player
id): the teammate who **moves first in the team's turn** is full size and the other is smaller and
a little faded. It stays that way through the team's whole turn; teammates swap who moves first
as a new round starts, and then one character grows as the other shrinks (a short springy
motion). The card is named after the team's color ("Red Team"), with both teammates' names in
small text under it ("Rosa & Milo", always in the same order); the name of the teammate acting
right now is brighter and bold (neither, when it's not the team's turn). The rest of the card is
about the big teammate: their level, Boon or Boom, suits, tags and cash. The goal bar, the net worth and its place (1st, 2nd...)
are the **team's** (both teammates added up; teams rank against each other). Tapping either
character opens that teammate's page; in a stack, the active team's card is in front.
**Partners** team cards (each teammate keeps their own things) show **a row per teammate** in
place of the name rows, laid out like a normal card's top row: their level and name on the left
with their own cash beside it, their suits (and Suit Yourself cards) on the right. The acting
teammate's row is full strength and the other a little dimmer (both full outside the team's
turn); a name too long for its room slides back and forth. The team's name ("Red Team") sits at
the bottom left, in the cash's usual place, with the team's net worth and rank at the bottom
right. The card is about the same height as a United team's.

**Goal.** The goal picked in setup ("Team Goal") is every team's goal. Teams games remember their
own goal apart from normal games' (the first time, it starts at `K.teamGoal`, 1.8, times the
normal goal, rounded to 1,000G). Every team has the same goal, including a team of one (a solo
player gets no help: they must reach the whole team goal alone).

**Shared money.** Teammates share one wallet: a team starts with `K.teamStartCash` (3,000G, a solo
player too), and everything either teammate earns or pays (fees, salary, dividends, purchases,
cards) comes into or out of the same cash. Money passing between teammates changes nothing.
They also share **one net worth**: the team's cash, counted once, plus the team's property and
stock. Both teammates' player pages show it, and its ring shows the team's cash, property and
stock.

**Partners** (the **Team Style** setting set to **Partners**; the default, **United**, is the shared play described in the rest of this section: `MatchOptions.teamMoney = 'own'`,
`G.ownWallets`). Teams play much like a normal game: each teammate has their **own cash** (the
normal `K.startCash`; a team of one starts with `K.ownSoloCash`, 4,000G, to make up for having no
teammate), their own shops and plots, their own stock (the stock market pop-up gives each teammate their own column, side by side with their teammate's), suits and level (promotions pay a full
salary to that player). None of "Shared money", "Shared suits and levels" or "Shared property and
stock" below applies. What stays the team's: teammates move together (both roll, the first mover
picks a die) and never pay fees to each other (they may trade before the roll, including suits and Suit Yourself cards: see "Teammate trades"; cash sent to a teammate flies straight to them with the coins-in sound, never the red loss and its spilled coins); the goal counts **both teammates' net
worth added up**, and either wins for the team at the bank; "until the next turn" effects still
end together at the start of the team's turn; venture line bonuses count both teammates' panels; a
bankrupt player's team loses. **Districts:** properties are bought and owned by a player; a team
**controls** a property when one of its players owns it. It shows the team's color (teammates
share it), the owner collects its fees, and only
they may invest in, renovate or auction it, but every property either teammate owns in a district
counts toward that district for both (`districtCounts` in `rules.ts`): district counts, fees, max
values and expansion, so teammates holding a district between them **dominate** it together (the
banner names both: "Rosa and Milo dominate the Docks!"). **Landing on a teammate's property** is
free ("stayed free at Milo's place"), and then the player may invest in **their own** shops (never
the teammate's), as on their own shop. A teammate's **Balloonport, Estate Agency or Home** works for
the player as if it were their own (a balloon ride, buying an empty shop, calling everyone home);
the Tax Office rebate and circus upgrades stay the owner's. Cards that name the other teams use
own-money wording (`Card.ownText`, e.g. "Give every player on the other teams 30G."). Fee raises are
each player's own, but **closed shops are the team's**: a closure or break on either teammate
closes every shop the team controls (`shopsClosed` checks both teammates).

**Shared effects.** "Until your next turn" effects are the team's: closed shops and breaks close
every shop the team shares, a fee raise covers them all (the highest raise on the team counts, and
Price Up builds on it), and a team earns **one** commission from Boon, Boom or Big commission, the
strongest either teammate holds (`teamBoon`). They all end together when the team's next turn
starts (see Turn-start reset). Player pages, the glance and log lines say "until the team's next
turn".

**Shared suits and levels.** Teammates also share their suits (`G.sharedSuits`, new teams games):
a suit or Suit Yourself card either teammate collects is the team's, so both hold it. When either
teammate reaches the bank with all four, **the team** is promoted: both teammates go up a level
together and their suits clear, but the promotion pays only `K.teamPromotion` (60%) of a normal
salary, once, into the shared wallet ("Rosa's team was promoted to level 2 and earned 360G.").
Teams games saved before this keep each player's own suits and levels.

**Shared property and stock.** Teammates own everything together, like one player. A shop or
plot either teammate buys counts as both of theirs (`owns` in `rules.ts`; the board still shows
who bought it): district counts, max values, fees and expansion count the whole team's shops in a
district, so two teammates holding a district between them dominate it. Either teammate may invest
in, renovate or auction any of the team's properties, and their salary counts all the team's shops.
Shares are the team's too: both teammates hold the same shares (`giveShares` changes both), either
may sell them, dividends from the team's own fees are not paid, and shares are counted once
everywhere (prices, net worth). Teammates never trade with each other (they are not offered as
trade partners), and they sit out each other's auctions. If the team's cash goes below zero, the
teammate whose turn it is chooses what to sell from all of the team's stock and property. Teams
games saved before shared money (`G.sharedCash` missing) keep each player's own cash, property and
stock, and their team net worth is both players' added up. When it reaches the team goal, either teammate wins for the team by getting to the bank
(passing or landing). The
info chip reads "Team goal", the player cards' bars and "Can win!" glow follow the team's net
worth (team cards show the team's net worth and the featured teammate's cash), and the "back to the bank"
banner names the team ("Rosa & Milo have 18,000G! Back to the bank to win!"). Round limit: the
team with the most net worth wins. A bankrupt player's team loses (the richest of the other teams
wins).

**Turn banner.** A team's turn starts with a banner naming the team, not a player ("Red Team's
turn", with both teammates' characters). The second teammate's turn in the same team turn has no
banner of its own. A solo player's banner keeps their name ("Wren's turn").

**Turn order.** Teammates take their turns together, one team after another (the order of the
teams is random and stays the same all game). Within each team, the teammates **swap who moves
first every round** (`swapTeamLeads`, at each new round); in the first round the order is random,
except that a person teamed with a CPU moves first. A solo player takes a normal turn and rolls
one die (no team roll).

**Getting ready.** Nobody rolls until both teammates are ready. The first teammate to move starts
the team's turn with the usual options (sell stock, trade, auction, renovate), but the action bar
says "Rosa, your turn. Milo is next." and the main button is
**Ready to roll** (the log: "Rosa is ready to roll."). The turn then passes to their teammate: the
camera moves to them and their team card features them (no banner: the log shows who is acting).
They get the same options, with "Milo, your turn. Rosa is ready." and the
same **Ready to roll** button (the log: "Milo is ready to roll."); once they tap it, both dice
roll. While a CPU or a friend gets ready the status line says "Milo is getting ready to roll...".
The teammate does not get ready again on their own turn.

**The team roll.** Once both are ready the turn passes back to the teammate moving first, who is
the team's **picker**. Both dice roll: the
first teammate's die tumbles over their head, then their teammate's over theirs. Both dice then pop
out (a quick swell, then shrinking away) and pop into the picker's action bar. The picker
chooses which die they take, and their teammate gets the other. As the teammates swap who moves
first every round, they also take turns picking (a person teamed with a CPU picks in the first
round, the CPU in the second, and so on).
Equal dice skip the choice ("Rosa and Milo both move 3."). The dice tray (action bar) has the
title "Rosa, pick your die" in its tab and one row: "Milo gets the other one.", the two dice and Go, drawn like the dice
rolled on the board but smaller, each on its own (no box or names), floating gently; the selected
die grows a little bigger than the other (a die being pointed at only nudges a little) and glows with a slow gold pulse. It starts on the die the picker rolled. When the picker is a CPU
or a friend on another device, their teammate sees the same dice in their own action bar (tab "Rosa is
picking a die"), with the picker's current selection glowing and lit on the board (online it
follows the picker's taps as they make them); only the picker chooses. Tapping a die selects it
and lights the board for it (pointing at a die changes nothing on the board): where the picker could stop
and where the teammate could stop are told apart by **face pins**. The squares of the teammate
looking at the tray (the picker, or the teammate watching) glow with gold pulsing rings, each under
a big bobbing pin holding their whole character with a gold "You" tag above it; the other teammate's squares get
a soft outline in the team color (no rings) and a small, still white pin with that teammate's whole character
(when both could stop on one square, the two pins stand side by side). When nobody on this device is
on the team, the picker's squares get the big pins without the "You" tag. Under each die a small tag
says who takes it with the current pick: the picker the selected die, the teammate the other ("You"
in gold for the one looking, the other's name in white), and it updates as the selection changes. The
camera frames both teammates and every square either could reach. Only **Go** confirms (tapping
the selected die again does nothing). Both dice pop out of the action bar and pop back in beside the head of
the teammate holding each one (when a CPU picks, the dice pop off the board and back in the same
way); each teammate's die then sits right of their head (when teammates stand close together or share a square, their dice spread apart side by side,
each away from the other, so they never overlap, even while tumbling). Each
teammate moves with their die on their own turn: it becomes the steps-left counter with no new
tumble ("Rosa moves 6."), and saved motel spaces are still added to it. Roll-on squares and
"roll again" cards roll a new die for just that player. A die handed out but not yet used is
saved with the game (`Player.teamDie`) and shows again after resuming. The log reads "Rosa
rolled a 6.", "Milo rolled a 2.", "Rosa took the 6; Milo gets the 2." and "Milo moves with the 2."

**Teammates' properties.** Landing on a teammate's shop or plot works as landing on your own:
no fee and no buyout offer; a shop (or Checkpoint, 3-Star Shop or Motel) lets you invest in any of
the team's shops, and other buildings give their owner's effect (Circus upgrade, balloon ride, Tax
Office rebate...). In teams games saved before shared money it costs nothing and does nothing
("Rosa stayed free at Milo's place."). Passing a teammate's checkpoint is free and raises its toll, as for the owner.
Checking in at a teammate's motel costs only the small check-in fee. The Forced buyout card only
offers rivals' properties, and "Tax the leader" takes from the richest player on the other team.

**CPUs** pick the split that gives the pair the best moves (each teammate's best route, as that
teammate would score it), count a teammate's properties as free, aim stock dumps and blocking at
the other team, and head for the bank when their team has reached the goal.

**Cards that change shop values** (Hot spot, District festival, the Memory game's prizes and so
on): the camera flies to the shops first (`value` event `look`), the value rise (or drop) plays
on them there, then the camera comes back. On an owned shop the floating label shows how much its
**fee** changed ("▲ +15G"); an unowned shop shows the change in its value.

**Venture cards for teams.** Cards that act on a player's money, shops, fees or suits act on the
whole team, and in teams games the card shows team wording (`Card.teamText`, `cardText`): Party
time gives every other team 30G (once per team); Charity gives 10% of your cash to the team in
last place; Odd or Even closes your team's shops (odd) or every other team's (even); Price hike
raises your team's fees; Free heart, Suit Yourself and Sudden promotion are the team's. Raised fees
and closed shops count for the whole team's shops until both teammates' effects run out
(`feeBoost`, `shopsClosed`), so a teammate's break also closes the team's shops.

Everything else (cards, trades with the other teams) works as in a normal
game, per player, with the money, property, stock and suits shared by the team. Teams games change the decisions online, so they need the same build on every
device (`NET_VERSION`).

## CPU players

Every CPU has a **difficulty** (Easy, Normal, Hard or Master, picked per bot in game setup) and a
**play style** rolled at the start of the game. The difficulty sets what the CPU knows how to do
and how well it judges it (`CPU_SKILL` in `cpu.ts`); the style tilts its choices so no two CPUs
play quite alike. Old saves (no difficulty) play as Normal with a middle-of-the-road style; a
person a CPU stands in for online (while disconnected) is played at Hard in a style read from how
they played (see Disconnects under Online play).

**Play style** (`Player.style`, three numbers from 0 to 1, rolled from the game's seed on a
generator of its own, so it never changes the game's other randomness):

- **risk:** a careful CPU keeps a cash cushion up to 1.5x its level's, a bold one as little as
  half; bold CPUs also bet bigger in Lucky Wheel and sprint more in Coin Derby;
- **stocks:** a stock-minded CPU puts more of its spare cash into shares (and a little less into
  investing); a shop-minded one the other way round;
- **trader:** how often it looks for a trade before rolling.

The player page shows a CPU's difficulty ("Master CPU", in the level's color) and its style in
words: Careful / Steady / Bold, then shopkeeper, all-rounder, investor or (keen traders) dealer.

**What each difficulty does:**

| Skill                                                                  | Easy                                                                                                  | Normal                                                                        | Hard                                                                                                                                                                                                                                                                                                                                   | Master                                                                            |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Careless choices (random route, missed purchase, random venture panel) | 30%                                                                                                   | 8%                                                                            | 3%                                                                                                                                                                                                                                                                                                                                     | never                                                                             |
| Routes                                                                 | suits first, money barely counts                                                                      | suits, then fees and purchases at half weight                                 | measures the way to the next suit as it must walk it (no turning back, one-way roads, portals); fees, purchases and investing weighed fully                                                                                                                                                                                            | the same, and paying the leader counts extra                                      |
| Cash cushion                                                           | 120G                                                                                                  | 300G                                                                          | sized to the biggest fee within one roll (80%), at least 125G                                                                                                                                                                                                                                                                          | the same, at least 100G                                                           |
| Counts shares as spare cash                                            | no                                                                                                    | no                                                                            | 30%                                                                                                                                                                                                                                                                                                                                    | 85%                                                                               |
| Buying shops                                                           | when it keeps its cushion (carelessly skips some)                                                     | when it keeps its cushion, or always in a group it has                        | lowers its cushion for a shop that earns well (district count, domination)                                                                                                                                                                                                                                                             | the same, and counts blocking a rival's domination                                |
| Building on a plot                                                     | weighted pick                                                                                         | weighted pick                                                                 | 3-Star Shop when it can, else Circus, Checkpoint, Tax Office... (Tax Office first late in the game)                                                                                                                                                                                                                                    | the same                                                                          |
| Investing                                                              | 35% of the time, 35% of spare cash, in the roomiest shop                                              | 75%, 60%                                                                      | 95%, 75%, where 1G earns most (fee multiplier, its own shares' rise)                                                                                                                                                                                                                                                                   | always, all of its spare cash, and past its cash when its shares cover it         |
| Buying shares                                                          | 35% of visits, 30% of spare cash, often a random district                                             | 80%, 50%, best-looking district                                               | always, 60%, its own districts and holdings first, dividends weighed over the game                                                                                                                                                                                                                                                     | always, 90%                                                                       |
| Selling shares before rolling                                          | only to crash a rival (stock dump, below)                                                             | the same                                                                      | also to cover a fee it can't pay within one roll (never enough to set off a sell-off)                                                                                                                                                                                                                                                  | the same                                                                          |
| Buyouts                                                                | whenever it can (and sometimes on a whim)                                                             | with a shop in the group, keeping 600G                                        | only when what the shop will earn beats the 4x value it costs                                                                                                                                                                                                                                                                          | the same, plus taking a shop from the leader                                      |
| Auction bids                                                           | value x 1.25 (x 1.6 with a shop in the group), keeping 200G                                           | the same x 1.2                                                                | what the shop is worth to it (value + 60% of its earnings), up to its spare cash and shares                                                                                                                                                                                                                                            | the same x 1.1, plus blocking a domination                                        |
| Trades                                                                 | never                                                                                                 | rarely offers one; accepts on shop values                                     | offers to buy a rival's lone shop in a group where it has 2+ (gold or a swap), counter-offers close deals, accepts on what shops earn                                                                                                                                                                                                  | the same, never pays the leader, and charges for handing anyone a domination      |
| Renovating, auctioning                                                 | never                                                                                                 | never                                                                         | turns idle buildings into 3-Star Shops; auctions a lone shop when cash is short and nothing else can be sold                                                                                                                                                                                                                           | the same                                                                          |
| Special squares                                                        | jackpots, Gain/Loss and tolls on its route; motels by a fixed rule (2+ spaces to save, cash to spare) | the same                                                                      | also counts the suits Change and Random Suit squares hand out on the way, checks in at a motel only when that beats where the rest of its move could take it (dodging a big fee, rolling on to a full jackpot; careful styles lean to stopping), takes a taxi to the bank when it is due there, else to the stop nearest its next suit | the same                                                                          |
| Teams                                                                  | treats a teammate's shops and shares as its own; never bids against or trades with a teammate         | also checks the shared wallet can pay both teammates' fees when picking a die | also keeps cash for the fees its teammate could still land on this turn                                                                                                                                                                                                                                                                | also hands a teammate a better spot when swapping places, and a rival a worse one |
| Arcade                                                                 | random picks, 20G bets                                                                                | the same                                                                      | bets by style, sprints when the bonus is worth it, spreads Treasure Split picks                                                                                                                                                                                                                                                        | the same                                                                          |

Before rolling, CPUs from Normal up get the same choices as people (sell stock, trade, auction,
renovate). A CPU offers at most one trade and holds at most one auction a turn, and takes at most
a few actions in all, so it never repeats a refused offer.

**Teams:** every bot keeps its own difficulty and play style; a teammate is never a rival (its
fees, dominations and holdings are the team's own), and the leader to block is the leading team.
When a bot picks the team's die it scores each teammate's moves as that teammate would.

**Venture panels:** the CPU flips the free panel that completes a line of 4+ if it can, otherwise
the one that joins the most of its own panels in a row (squared run lengths in each direction, only
where an unbroken stretch of 4+ is still possible), random among equals.

**Venture card choices:** Gift shares picks the district it would buy stock in; Bull market picks
its biggest holding (or its own district); Bear market picks the district where rivals hold the
most stock value (counting its own holdings against it; a Master counts the leader's double).

**Stock dumps:** before rolling, a CPU sells all its shares of one district (75+) when a rival who
is ahead of it has reached 85% of the goal and holds 500G+ of stock there, picking the district
where that rival holds the most, to crash the price with a sell-off.

**Debt:** shares first (Hard and Master sell just what they need, short of a sell-off), then the
property it will miss least (the cheapest, for Easy and Normal).

**Tuning (`npm run tournament`):** CPU-only matches on every built-in board (Standard rules,
dynamic stocks, 10,000G goal, seats rotated). With one CPU of each level, out of 2,000 matches:
Master wins 48%, Hard 34%, Normal 16%, Easy 2%. Two against two: Master beats Hard 59-41, Hard
beats Normal 73-27, Normal beats Easy 89-11. Every style wins 24-28% of Master-only matches.
What mattered most for a Master (win share lost with the skill turned off, two Masters against
two without it): owning shares (-15 points), care (30% careless choices: -28), investing (-8),
careful buyouts (-6), counting shares as spare cash (-4.5), planning the walk to the next suit
(-4), investing past its cash on its shares (-3.6), smart investing (-3.4), the danger-sized
cushion (-4) and acting before rolling (-3). Trading, blocking rivals and the finer share picks
made little difference. In Master-only games the winner ends with about 30% more salary, 50%
more fees, 60% more dividends and 57% more stock value than the others, and pays 25% less in
fees: promotions (suits) drive the economy, shares and investing build the lead.

## Interface and art

**Loading and speed.** The game downloads only the art the current look draws (about 4 MB to
start, as lossless WebP) and loads the dev tools, the board builder and the release notes when
they are opened. The board draws every frame while anything moves and 30 frames a second while
the scene is still; a device that can't keep up gets a less sharp board (3x pixels down to 2x,
then 1.5x) instead of a choppy one. Details: "Loading and speed" in `docs/architecture.md`.

**Board and HUD (Oct 2026).** The board is centered on the whole screen; the toolbar, player cards
and options panel float over it. Grass continues seamlessly past the board edge. Every property
tile has a solid border in its district's color; an owned tile is filled with its owner's color
(unowned tiles stay white, with plain grey buildings so they never look like a player's). Tokens stand on a base in the player's color with their name above; the active
player is drawn larger. Money everywhere ends in a small painted gold coin with a darker G stamped in it instead of "G": money amounts, board prices and the coins that fly between players, shops and the bank all use the same picture. A shop whose
value changes swells with a green "+" or red "-" label. Property choices (investing, trades,
auctions, renovations, debt sales, buyout and agency cards, the cannon) are made by tapping the
board; the rest of the board dims. **Buying a shop from a venture card** (Hostile takeover: a
rival's shop for 5x its value; Estate Agency: an unowned shop at its value): the action bar never
lists the shops. The tab says what to pick ("Pick a rival's shop to buy out.", "Pick an unowned shop to
buy.") and the bar "Each shop shows its price on the board." with only **Skip**; tapping a lit shop
marks it (spreading rings) and the tab asks "Buy out Ivy's Bay Market?" (Estate Agency: "Buy Bay
Market?") with the same facts as landing (shop value, what the owner gets and what you keep; or
what rivals would pay and what you keep), **Skip** and **Buy out** in red (Estate Agency: **Buy**
in gold), the price under it. Tapping another shop
switches to it; Buy buys the marked one. Online games show a "Room ABCD" button above the player cards. A player holding all four suits has
glowing suits on their card. Arcade games and venture picks open for everyone, so other players
watch them being played; their result screen closes by itself or with Close.

**Chips under the player cards.** One row of glass chips sits just below the player cards,
against the right edge: **Stocks** (Standard rules only) opens the stock market pop-up,
**Properties** opens the properties pop-up (each chip turns gold while its pop-up is open; tapping
it again closes it), and the **layout chip** shows the cards' layout now as an icon only (its name
is in its tooltip): **List** (three bars) or **Stack** (three overlapping cards).
The chips have a 2px border. Tapping the layout chip switches to the other layout. The choice is remembered on
that device (older folded, stack and smart preferences keep the same stacked layout).

- **List:** every player card, one above the other.
- **Stack:** the cards fold into a stack: only the active player's card shows in full, with
  the other players' cards stacked behind it in turn order (the next player just behind, the
  player who just went at the back), each peeking out a little higher as a strip in that player's
  color. When the turn passes, the front card drops down out of the way, slips behind the stack and
  rises into its place at the back, while the next player's card moves forward. When another player's **cash or net worth** changes on someone
  else's turn (they get paid, pay, their shops or shares change value), their card rises out of
  the stack into a list above it. Once it has arrived, the numbers count to their new values and
  the money chip beside the card shows what they gained or lost. About 3 seconds after its last
  change it slides back into the stack. Other changes (suits, level) don't lift a card, and the
  active player's card never rises out. Several cards can be out at once, in turn order. A card
  rising out never knocks the old front card out of line as it drops to the back.

Hidden cards take the front card's height while stacked; extra status rows on a hidden card
must not change the stack's size or expose a larger panel. Opening/popping restores each card's
natural full height. Interrupted glides use the current layout's final pose, and only the latest
glide may restore normal CSS transitions after it finishes.

**Opening a stack** (the same gliding motion as switching layouts, one card just after another): in Stack, tapping a card doesn't open the player's info; tapping or
clicking the stack opens it into a list for 3 seconds, then it folds back. With a mouse, resting
on the stack opens it until the mouse moves off the cards. While it is open, tapping a player's
card opens their info. The chosen layout doesn't change. The chips stay fixed below the cards as the cards open, fold, or rise out of a stack.

Switching between List and a stack is animated: the cards glide together into the stack (or fan
back out to their places) one just after another; the active player's card glides straight to its slightly-out active spot as part of that motion (it never snaps out afterward); cards rising out of a stack and going
back glide the same way.

One rule decides every asset: only the player character sprites are pixel art. Everything else,
including the board, the interface, suits, wild cards, coins and effects, is HD (PNG sprites for static board art and shared player-card symbols, live vectors for the remaining UI and effects). _(Changed
by the owner on Oct 23, 2026; the original spec drew suits, coins and wild cards as pixel art.)_

**Board (HD canvas).** Logical size 1300 x 800 with 100-unit squares, scaled to the container and to
devicePixelRatio. The static board (roads, pond, fountain, flower beds, trees, every square)
is drawn into a cached offscreen canvas. When state changes, only the squares that look different
are redrawn (each square's look is compared: owner, value, building, fee...); events that change
no square's look redraw nothing, and a full redraw happens only when many squares change at once.
Each player's tile, flag and shop colors are prepared in idle time at the start of a game. Each
frame draws the ground, that cache, then highlights, sprites, coins, floating text and the die. The cache gets
sharper as the camera zooms in (up to 3x, capped at 16 million pixels for big boards), but only
once the zoom has settled, never in the middle of it.

- Property art is painted PNGs (`apps/client/src/assets/tiles-v2/` plus preserved paired art in `assets/props/`, drawn by `props.ts`): five
  shop designs by value (cottage, house, storefront, townhouse, tower), three 3-Star Shop designs
  (boutique, department store, grand mall), the circus at each of its four levels, and the
  checkpoint, balloonport, tax office, home and estate agency. Their explicit grey tint masks recolor windows, doors,
  awnings and signs: grey when unowned, the owner's color when owned, with the
  owner's initial badge.
- Shops: district-colored border, filled with the owner's color when owned, shop art, value
  label (unowned) or the fee as plain dark text and a pennant in the owner's color (owned). Closed
  shops get a dark overlay.
- Plots: vacant-land PNG and "VACANT" when empty; a building PNG plus its fee when built.
- Hex tiles narrow to a point at the bottom, so their icon and text sit about 10px higher, in the
  full-width middle of the tile, so nothing is cut off by the edges.
- While an owner's fees are raised (Price Up square, Price hike card; until their next turn), each
  property whose fee goes up (shops, 3-Star Shops and buildings that charge a fee; not a Tax
  Office or Estate Agency) shows a small green up arrow after its fee on the board, and its
  tooltip's fee row gets a green "▲ Increased" chip.
- Hover (or tap) any square for a tooltip: owner, value, fee, max value, buyout price, group
  ownership, district stock price.

**Characters (pixel).** Nine townsfolk from Franuka's "Medieval townsfolk" pack (CC BY 4.0,
credited in Credits): Farmer, Fisherman, Blacksmith, Merchant, Alchemist, Barmaid, Bartender, Red
Cap and Blue Cap (`apps/client/src/sprites.ts`, sheets in `apps/client/src/assets/townsfolk/`).
Each has an idle and a walk sheet of 32 x 48 frames, 4 frames per row and one row per facing (down,
left, right, up). On the board they play the walk cycle facing the way they move and the idle cycle
facing the viewer at rest, drawn with smoothing off on a base disc in the player's color, with a
soft dark shadow in the sprite's own shape all round them to lift them off the tiles. Portraits
(log, lobby, tooltips) show the first idle frame down to the hips, head near the middle,
with no frame or background and only the bottom fifth fading out (never over a head); on player cards the place (1st, 2nd...) sits
before the name so it never covers the character.

**Motion.** Tokens tween between squares (260 ms, eased, with a hop) and step through walk frames
every 120 ms (idle frames every 260 ms). The active player has a bobbing pixel arrow; after a roll the die shrinks to sit beside their head and flips to the new number of steps left on each step (each flip along a different axis from the last: sideways, up and over, or a diagonal), popping away when they arrive. Each character has a name plate just above their head. When a human on this device rolls, the camera zooms out to frame them and every square the roll could take them to (and the routes there) in the space the HUD leaves free (the info pop-up may cover it), until they start walking. Painted coins fly from
payer to payee; floating text shows money changes. Money spent by choice (buying, investing,
building, stocks, bids, a Motel check-in) flies straight to where it goes. Money lost against the
player's will (shop fees, venture cards, arcade losses, Lose and Jackpot tiles, stock tax) bursts
out of the player instead: the coins pop out, land in a scatter on the ground beside them, rest a
moment, then fly one by one to whoever gets the money, whose "+" appears as they arrive (a plain
flight with reduced motion). `LOSS_COINS` in `host.ts` switches back to the straight flight.

**Action bar.** The current player's options (and most yes/no questions: buying a shop, a buyout,
upgrading a circus, selling a property in debt, bidding) appear in the action bar: one rounded
container centered at the bottom of the screen edge to edge, as wide and as tall as its content
(up to a width that leaves a gap to the player cards on either side), with the same 26px corners
in both modes and clear space around everything inside it.
The question sits on the left and the buttons on the right, on every screen size, all side by
side in one row with **the main (gold) button always last, at the right end** (Pass then Buy; the
turn's other options then a bigger **Roll** with a die). Nothing divides the parts of the bar. A
button with a price shows it as a smaller second line under its name: Buy / "Price 391G", Buy out /
"Price", Upgrade and Build / "Cost", Bid / "Your bid", Check in / "Fee", Auction it / "Starts at",
Sell it / "You get". The main button is bigger than the options beside it, which are a little
smaller. The one detail worth knowing sits in small text right beside the buttons ("Ends your
turn. +3 spaces on your next roll"); buying and buying out list short facts there instead, one per
line: "Rivals pay 85G" and "You keep 1,200G" (red when it is more than your cash) for a shop;
"Shop value", "Milo gets" and "You keep" for a buyout. A buyout's main button is red instead of
gold, as a warning (it costs 5x the shop's value), and its price line is white. In debt, a red "In debt" box comes first and the two ways out are equal plain buttons
(neither gold): **Sell property** ("Pick on the board": the bar then asks to tap a property, with
Back) and **Sell stock** (what all your stock is worth under it); tapping a lit property works at
once too. Only when the buttons don't fit beside the question (they
would wrap, or the question would be cut short or squeezed) do they move underneath it; and only if
even that doesn't fit beside the player cards does the bar spread over them, darkening the bottom of
the screen behind it (the last resort). The bar has a border in the deciding player's
color that glows softly while it waits; the main button is a flat gold button with a soft gold glow and a light
sweeping across it.
The status line is a pill that starts with the **status chip**: a round chip in the current
player's color holding a glossy white animated icon for what is happening (a walking die for moving, a
flipping coin for money, a popping house for property, and so on); the player's name stays in the
sentence, in their color. "is moving..." ends in three bouncing dots. When a question comes, the
chip lifts up out of the bar (rising a little past its spot, then settling), grows, and becomes a
tab on the bar's top-left corner holding the icon and the question ("It's your turn.",
"Buy this Bay Market shop?"); the facts and buttons stay in the bar, side by side, and the bar is
at least as wide as the tab. When the question is answered the tab shrinks back into the status
line along the same path as the bar's resize. When someone wins, the chip shows a gold crown
(used only for the win). The tab always holds the question's heading
(the building picker's question, "Buy stock" or "Gift shares" over the stock bars, "Trade" while
watching a trade); a long one wraps onto a second line. When one question replaces another, the
tab glides to its new size. A line with no options at all is not a question: it reads like the status line, with the chip as
a round icon at its start. When it tells the player to do something after an event, the tab still
pops up holding the event ("You rolled 4.") and the bar holds the instruction ("Pick where to
stop."). Prompts call the player "you", not their name ("It's your turn."). On the
status line the chip stays inside the bar and slides along as the line grows. The popping house
lands exactly where it took off. The moving die gives a few small shakes, then one full spin, then
rests a moment. A pop-up that shows its own options in the action bar (a player's info page, or a
property shown on the board from it) takes over the tab too: it says "Player info" ("Team info",
"Shown on the board") instead of what the game is doing, and goes back when the pop-up closes.
The main button floats gently up and down while it
waits. When the bar's content changes, the old words lift away letter by letter and the
new ones bounce in like a little wave, once the bar has made room for them. Questions stay short ("Buy this Bay
Market shop?", "Buy out Milo's Bay Market shop at 5x?") and the numbers that go with them (price,
cash after, your cash, value, high bid...) show as chips under the question, most important first. It slides up when a question is asked and back down once it
is answered, and is hidden otherwise. Building and renovating use a building picker in the bar: the question sits in the bar's tab, the seven same-size cards (picture, name, price) fill a grid four across on the left, and a details panel on the right shows the hovered or tapped card's name, cost and what it does for rivals and for you in a gently floating box, with Skip and Build (gold) under it. Before a pick the box shows a short hint, centered and split evenly over its lines; the bar never resizes while choosing. Tapping selects a card (gold ring). Building takes Build or a second tap on the selected card, so one stray tap never builds. Buildings you can't build are greyed out and the panel says why (all 3 already built, or can't afford). Phones show the cards as picture and price only. Trades
use the bar too (see Trades), and so do stock amounts (the market in a pop-up above the bar). Choices
with more to them (investing amounts, auctions) open their own windows.

**Square symbols.** Boon and Boom squares show a symbol instead of a name and percent: Boon a
green disc with an up arrow (20% commission), Boom a pink starburst with a double up arrow (50%).
Special squares (everything that isn't a shop or a vacant plot: the bank, venture, suits, roll on,
break, stocks, arcade, cannon, taxi, swap, warp, Boon, Boom...) carry **no name** on the tile: just
their picture, centered and a little bigger (hex tiles at 90%). The name is in the tile's pop-up.
Pictures are centered by their visible part (`drawPropCentered`). The Boom picture's starburst
used to be cut off at its left and right points in the image itself; `boom-v17/` redraws its
outline whole (`BOOM_SET = previous` restores the original, which is kept).

**Rides.** Every jump straight to a square has its own animation and sound (`BoardView.travel`;
the engine's warp event says what carried the player, which changes nothing in the game):

In Partners teams the owner chip names the player who owns the shop, with the team that
controls it on a line under it ("Red Team controls it", a dot in the team's color).

- **Warp:** the player spins and stretches up into a beam of light in the warp's color, crosses
  unseen, and beams down at the other end (also the Home building's call).
- **Portal tile:** the player spirals down into a swirling vortex and spins back out of the other.
- **Cannon:** a blast of smoke and a boom, a high tumbling arc with a smoke trail (higher the
  further it goes), and a puff of dust on landing.
- **Taxi:** a honk, then the taxi (with the rider's color on its roof light) drives them in a
  straight line to the stop (across the grass too, so boards in separate pieces work), kicking up
  dust, and honks again as they climb out. About a quarter second a tile, faster on long rides so
  the drive stays under 4 seconds.
- **Balloon:** a whoosh, and the player rises under a hot-air balloon in their color, drifts The ride uses a painted base/tint PNG in `balloon-v18/`: cream panels and wicker stay fixed, canopy panels take the rider’s color. The basket rim stays at the rider’s waist; the original canvas drawing remains a loading fallback. Boarding uses a 5% larger basket: the player steps in over the first 18% of the ride, shrinking to 62% size, then hops out and returns to full size during the final 18%, after landing. Reduced motion skips the ride.
  over swaying, and settles down.
- **Swap:** both players fly at once, curving past each other on opposite sides, each leaving a
  trail of dots in their color.
- **Venture card** (Zoom to the bank, Zoom anywhere): lifted on a trail of gold stars, with a
  burst of stars as they leave and land.
- **Portal links** keep their pull-in / pop-out, now with sparks swirling into the entrance, a
  streak of light racing along the link to the exit, and sparks bursting out of it.
  Timings are in `timing.ts` (`travel*`); reduced motion jumps straight there.

**Tooltips.** Hovering (or tapping) a square shows a tooltip. Its head has a small picture of the
tile as it looks on the board, the square's name (without the price: "Brick Row shop") and, for
properties, the owner (a pill in their color with their portrait) or a muted "For sale". Then:

- **Shop for sale:** one big gold **Price** (its value: the two are always the same then).
- **Owned shop or 3-Star Shop:** a big gold **Fee** ("Fee · shops closed", struck through, while
  the owner is on a break), then lines for Value, Max value and Buyout (5x).
- **Other buildings:** the active-player Tax Office fee or payout, motel fee, and Estate Agency effect (Buy or Break).
  Each also shows Value and a sentence explaining its effect.
- Standard rules add the district's **Stock** price ("19G a share"); every property ends with the
  district strip (its name, a dot per property in its owner's color, "Dominated").
- **Every other square** says in a sentence what it does (bank, venture, suits, roll on, break,
  Boon, Boom, stockbroker, arcade, cannon...; text in `squareInfo`, `apps/client/src/names.ts`);
  a Change of Suit square also says which suit it offers now.

**Promotion dance.** A player who levels up does a little dance on the spot: they spin through
their four facings with small hops while the confetti falls.

**Highlighted squares.** Squares a player can pick (or that a choice would affect) get a tint in the
player's color, a white outline that pulses with a glow in that color, and white rings that keep
spreading out from them and fading, so the eye goes straight to them; everything else dims.

**Shops closing.** When a player's shops close (break square, Estate Agency, the Holiday and Odd or
even venture cards; the engine emits `closed`), the camera pulls back to the whole board, each of
their shops' gates rolls down in turn, then the camera returns to the player's zoom. The gates stay
down (a drawn rolling gate filling the tile inside its border, with a red CLOSED sign; the
painted `closed` sprite is kept and comes back with `CLOSED_SET = 'sprite'` in `props.ts`) until the owner's next turn starts; the
engine then emits `opened` and the gates roll back up one after another in the background: the
camera does not move and play carries straight on (timings `close*` in `timing.ts`). Each gate
takes 450ms to move, and the next shop's gate starts 70ms after the one before (`closeStagger`), so
a long row of shops closes quickly. Every gate plays its own short sound as it starts to move
(`shutterDown`: a quick quiet rattle and a soft clunk; `shutterUp`: a rising rattle and a tiny
click), slightly detuned at random so a run of them cascades. The older one-off sounds for the
whole closing (`shopClose`, `shopOpen`) are kept in `audio.ts` but no longer played.

**Pacing.** Most events get about a second to themselves (landing, money, ownership and value
changes, suits), and a turn ends with a one-second pause before the next player's turn. When the
active player changes, tokens ease to their new sizes (the active one larger, the rest smaller).

**Small animations** (all turned off when the system asks for reduced motion):

| Where           | Animation                                                                                                                                     | Trigger                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Board (ambient) | Drifting cloud shadows, pond shimmer, fountain ripples and spray, a glint across the bank coin every few seconds                              | Always                                                    |
| Closed squares  | A rolling gate inside the tile border with a CLOSED sign; it rolls down (and back up when the owner's turn starts) with a board overview      | Owner on a break                                          |
| Characters      | Idle animation, offset per player                                                                                                             | Standing still                                            |
| Square          | Gold ring that grows and fades, plus 8 pixel sparkles                                                                                         | Bought, built, bought out, traded, auctioned, or expanded |
| Square          | White ring pulse                                                                                                                              | Landing, or arriving by warp                              |
| Player          | Pixel confetti burst                                                                                                                          | Promotion                                                 |
| Die             | Squash-and-bounce on the result                                                                                                               | Roll ends                                                 |
| Player cards    | Net worth and cash count up or down to the new value, tinted green or red while changing; the active card's glow breathes                     | Any money change                                          |
| Interface       | Prompts and status lines rise in, dialogs ease in, venture and Memory Blocks panels flip, revealed cards pop, main buttons give a small nudge | New prompt, dialog or reveal                              |

**Phones (small screens).** On short screens (500px tall or less) and narrow ones the game
screen packs everything so nothing overlaps: the toolbar stays on one row with short labels
(**Log**, **☰**), the info chip drops the game's name when space is tight, and the player cards are the same cards as on a computer (same rows, sizes and spacing),
scaled down as a whole to 72%; a name that doesn't fit slides back and forth. If five cards still would reach the toolbar, they shrink to fit
(`hud.ts` `fitCards`). Arcade games and the live auction shrink as a whole to fit the room
between the toolbar and the action bar instead of cutting off or scrolling (`modals.ts`
`fitInLayer`), and game boards always leave room for the action bar however tall it is. In game
setup on a phone held sideways, the map and the settings sit side by side and fit on screen
together above the seat bar (smaller buttons, no hint lines, the map picture sized to the room;
on narrow phones the settings are one column), and the seat bar is smaller (still a fixed size)
with smaller characters and plates.

**Nothing is ever cut off.** When the action bar's options don't fit beside the player cards
(even moved to the bottom left), the bar spreads over the player cards, keeping its place
(centered, or from the bottom left corner): the question goes above the choices, which wrap onto
more lines instead of scrolling, and a soft dark wash fades in from the bottom of the screen to a
little above the bar (fading out at its top edge), so the cards under it read as background
while the rest of the board stays sharp. A pop-up (the stock market, the auction, the venture
board, an arcade game, the info pop-up) never moves to dodge the cards: when, lined up with the
action bar, it covers them, the whole screen behind it blurs under a light navy wash and stands
still (the toolbar and the action bar stay on top and usable). As soon as things fit again, the
blur goes away and the board moves again.

**Layout.** Scrolling panels hide their scrollbars (they still scroll). The board fills the whole game screen edge to edge, and everything else floats over it
as dark glass overlays. Top right: the zoom chip, the Game log button and the Menu button (the menu
also shows the round and whose turn it is). **Guide** (`ui/guide.ts`, in the Menu, under Resume; the
menu closes as it opens) opens a pop-up in the middle
of the screen (up to 900px wide) with a tab per topic. It reopens on the last tab read; Easy rules
show How to play, Arcade games and Venture cards.

- **How to play:** chips along the top (they stay put while the page scrolls) jump to each part:
  numbered steps 1 Goal, 2 Move, 3 Buy, 4 Fees, 5 Districts (Rows in Easy rules), 6 Invest,
  7 Suits, 8 Stocks (Standard rules only), then Special squares and Good to know. Each step is a
  container with a small **animated example** on the left (a patch of board drawn with the game's
  own art, looping every 6 seconds) and a numbered title with two or three short lines on the
  right: the goal (the net worth bar fills, "Goal reached!", a walk to the bank, "You win!"); roll
  and move (the die tumbles to a 4, four hops, the landing square glows); buy (a coin goes into an
  empty grey shop, which turns red: "Yours!"); fees (a rival hops onto your shop, pays, and the
  coins fly to you); districts (four shops turn yours one by one while the fee multiplier climbs
  ×1, ×1.2, ×1.45, then ×2.21 "whole district!" with the shops glowing); invest (coins drop in,
  the shop grows a size, its value rises: "Fees up!"); suits (the four suits fill in, a walk to the
  bank, "Level up! +Salary" and the suits clear); stocks (a price line climbs, and a fee in the
  district pays a dividend). Examples only play while on screen and start over each time one
  scrolls into view; with reduced motion each holds a single telling frame. **Special squares**:
  four groups (Good luck, Getting around, Watch out, Suits), a row per square with its picture,
  name and one line. **Good to know**: before you roll, running out of money (numbered), and the
  controls (keys shown as keycaps).
- **Stocks:** a three-step flow (1 Buy → 2 Earn → 3 Sell), a worked dividend example
  ("200G × 50 shares ÷ 250 = 40G for you"), what moves the price in two columns (▲ Goes up in
  green, ▼ Goes down in red; the classic rules for classic-stock games) and Good to know boxes.
- **Vacant plots:** three key facts (first to stop builds there; 3 of each building per board;
  150G + the new price to renovate), then a card per building: picture, name and price, then
  "Rivals stop" (red label) and "You stop" (green label) rows, the circus upgrade prices, and in a
  game how many are left to build.
- **Arcade games:** a card per game with a Solo / Everyone plays tag, numbered how-to steps and a
  gold Prize box (Lucky Reels lists its prizes), and an Everyone plays note.
- **Venture cards:** filter chips (All, Movement, Cash, Shop value, Fees, Suits, Property deals,
  Stocks) over the cards grouped under a heading per group with its count. Each card has its fixed
  number in a purple badge, its title and effect, and a Standard rules tag where it applies. The
  group comes from each card's `kind` in `cards.ts` (Guide only, no effect on play). Top left: the **info chip**, with the game's name, the goal (target net worth), online a Room
  button that shows the room code, and at its end the **Info** button (an "i" in a white outlined circle
  and the word Info; gold while open), which opens the **Game info pop-up** (see below). The board name and the
  round are on the Game info pop-up instead. Bottom center: the **action bar** (on
  narrow windows such as phones in landscape, where a centered bar would have less than 520px
  between the screen edge and the player cards, it sits in the bottom left corner instead and uses
  all the width up to the cards; this depends only on the window, not on what the bar shows; a centered bar whose options (or
  building picker) would not fit moves bottom left too, and stays there for as long as the window
  keeps that size: it never hops back to the center because the next question happens to fit, and
  only a new window size looks again). The pop-ups over the board (the stock market, auctions, the
  venture board, arcade games and the info pop-up) always line up with the bar: centered on the
  screen when it is centered, and on the left when it sits bottom left, between the bar and the
  toolbar, using all the room up to the player cards. On phones the auction pop-up is compact (a smaller lot
  row, the high bid on one line, small bidder chips) so the bidders always fit. While the game waits on
  nobody here, it is the status line: one line saying what is going on now: what the game is waiting
  on a player to do ("Blue is buying stocks...", "Blue is deciding which space to go to...", see
  `ui/activity.ts`; turn handoffs have their own message, and rolling/walking are active phases) or else the last thing that happened, with the log icon for
  that kind of action and player names in their colors. A wait stays until the next action or wait replaces it. For observers (CPU or remote turns),
  a roll and destination choice are combined: “Rosa rolled a 5 and is deciding where to move...”.
  Card movement without a matching roll describes the number of spaces without claiming a die roll.
  Landing announces the named space. Completed actions and landings remain in the action bar
  for one second within their action; generic waiting is deferred for 1.2 seconds of quiet. A newer result, actual
  movement or a new turn replaces stale text immediately. The game does not pause for this timer;
  the game log shows the pending decision immediately. Local players receive their interactive choices immediately. Resolving a local prompt removes
  its pending waiting message from both the action bar and log; the bar is never left blank: it
  morphs straight to the next message, or to "Rosa's turn..." if none has arrived yet. Confirmed purchases, buyouts,
  construction, renovations, investments, circus upgrades, stock trades and fees announce their
  result at the committed money event, before animation delays. Results are not announced as
  successful merely because a button was pressed; the engine must first confirm the action. Landing announcements are presentation-only, not extra saved log entries. When a player on this device has a choice to make, the bar morphs (eases its width and
  height, over 740ms) into their options, and morphs back to the status line once they answer. During a resize,
  text keeps its destination layout so it does not repeatedly wrap. New messages use a 220ms stepped reveal without sliding or changing their layout. Buttons
  are usable immediately and screen readers receive the complete message. Reduced motion skips
  the text reveal. Reparenting during resizing never restarts the reveal; repeated identical status messages reuse the same content, and size measurements
  retain fractional pixels to avoid a small text shift at the end of a resize. Rapid updates start from the
  bar's visible size, and changes to screen size or player-card space retarget the resize. Reduced
  motion skips the size animation. The UI Lab's “Action bar resize test” exercises short, long and
  interrupted prompts. In the toolbar, between the
  zoom chip and Music chip: the **Game log** button (gold while the log is open). It opens the game log
  (turn by turn, oldest to newest, scrolled so the current turn sits at the top, earlier turns folded, with scrollable history) as a glass panel in
  the top right, just under the toolbar and above the player cards, as wide as the cards; it pops in
  from the top right. On short phone screens the open panel may run down over the player cards so
  enough lines show. The current turn's card ends with a waiting
  line while the game waits, and the action that answers it fades in in its place. **Skipped
  choices are logged too** (a line each, also shown on the status line): "Rosa passed on buying a
  shop for 320G.", "Rosa passed on buying out Milo's shop for 1,600G.", "Rosa passed on buying
  stock.", "Rosa passed on selling stock.", "Rosa chose not to invest.", "Rosa passed on building on
  the vacant plot.", "Rosa passed on the 200G circus upgrade.", "Rosa passed on buying a shop."
  (Estate Agency), "Rosa passed on the hostile takeover.". Every roll and landing/transport arrival is recorded. Landings are parent entries; purchases, fees and follow-up actions appear indented beneath the landing that caused them, until the next roll or arrival. **Venture cards** always take two levels: the card's entry just names it ("Rosa drew Holiday."; tapping it opens a pop-up with the card's number, title and text), and what the card actually did is indented beneath it in its own words, without repeating the card's text ("Everyone's shops close until their next turn.", "Rosa gave everyone 30G.", "Rosa has no shops, so nothing happens."). Every card logs at least one such line. A card that moves the player starts a new roll or landing entry of its own, as usual. A line bonus is logged beneath the card too. Each purchase keeps its amount and target tile. Tile-linked entries are keyboard-accessible buttons; selecting one outlines the tile in gold and focuses the camera for 3 seconds, then returns to the game view. This changes only the view, never the player's movement choices. Older saves keep flat text entries where tile IDs are unavailable. Turns run oldest to newest, with the newest at the bottom of the list, and the log scrolls so the turn being played sits at the top of the panel (earlier turns are above it, a scroll away). That turn is open, and new entries grow its box downward; every earlier turn is folded to just its header (character, name, round, how many events, and a chevron), and tapping a header opens or folds that turn. When a new turn starts, its box grows in below the last one, which folds away, and the log glides so the new turn sits at the top. The log has no panel: its turns float over the board and stack like the player cards, with the turn being played in front and the three before it peeking out above it as strips in their players' colors. A new turn slides in at the front while the last one drops back into the stack. To read earlier turns, scroll over the log (or swipe on it on a phone, or tap the strips): the stack opens into a column, from the earliest turn scrolled to (at the top) down to the turn being played, in a fixed area on the right (the room above the player cards; over them on phones). Turns that run past the bottom of the area fade out. The older turns stay stacked behind the top one, and each step back brings the next one out of that stack: it opens out from its strip into a whole turn at the top while the others shift down to make room;; scrolling the other way comes back. Every turn's header shows its number in the whole game ("Turn 27"). A moment after the pointer leaves the log, and when a new turn starts, it goes back to the turn being played. The log panel is only as tall as the current turn: it grows down as entries arrive and shrinks when a new turn starts. A waiting line is only made where an entry will be logged: what the player is being asked ("Rosa is deciding what to do..." at the start of a turn, whether the player is a person or a CPU, here or online; "Rosa is deciding where to move..."), then, once they choose, what they are doing about it ("Rosa is moving...", "Rosa is building...", "Rosa is buying the shop..."). Once made, a waiting line is never taken away mid-turn: an entry always takes its place. Waiting lines come only from a real question or action, never a guess, so the game always knows whether the next entry goes on the main line or a branch before the line appears; if nothing is known yet, no waiting line is shown. A new turn starts with just its header. The waiting line always sits where the next entry will go: after a landing, on that landing's branch (follow-ups such as buying, building or a card go there), unless it waits on moving or rolling, which go on the main line. When the action happens, the waiting line turns into it in place, then the line reaches down and the new waiting line appears at its end. New entries come in over nearly a second, their dot popping in with a little burst; the waiting line moves on almost at once so the log stays current. Once the turn is over (nothing left to do and every event resolved), the waiting line shrinks away; the turn passes at least a second after its last entry. The log never covers the player cards, on any screen: when the turn being played is taller than the room above them, its header stays and its entries keep the newest in view (older ones fade out at the top); with very little room (a phone with the cards listed) the turn turns compact (a slimmer header, tighter lines, the strips tucked away) so its last few actions still show. A turn whose entries are cut off this way gets a **full-size button** in its header, left of "Turn N" (it shows only while entries are cut off): tapping it pulls that turn out of the stack to fill the right side of the screen, from under the toolbar to the bottom (over the player cards), as one tall card whose entries scroll (it grows out of its place in the stack down to its full size, and settles back into the stack when closed; it opens at the newest; scrolling the mouse wheel or swiping scrolls it instead of browsing turns). New entries keep arriving in it, and if it is the turn being played, the next turn takes its place when the turn passes. The same button (arrows pointing in) goes back to the stack. The waiting line (who the game is waiting on) stays in place until the entry it stands for arrives: a new waiting message changes its text in place (the old text fades as the new one appears), and when the action happens, its dot pops in over the waiting dot and its text replaces the waiting message. Other new entries grow into place and fade in gently, their dot growing in and their text uncovering smoothly; several arriving together follow one another; everything below moves along smoothly. With reduced motion they just appear. After the game ends, the last turn stays open. Each turn is a box in that player's colors with their character, name and round at the top (in Teams, teammates' turns share **one box per team**: both characters and the team's name, "Red Team", at the top; when the first teammate's turn ends, a "The turn passes to Ada." entry starts the second teammate's part, and the box stays open; a team's box counts as one turn in the "Turn 27" numbers); its lines hang off a timeline as colored dots (a diamond marks an entry you can tap to see its tile or card), and the box of the turn being played glows and floats gently. The log's Close button, the Game log button again or Escape closes it. Bottom right: the player cards stacked vertically in turn order (online, each device

**Player card width.** Every player and team card is the same width: the width the card with the
most to show needs, between a minimum and a maximum (computers 252-336px, phones 236-312px, before
the cards' scaling). Everything on a card has a fixed size and place except the names, so short
names make all the cards narrower and longer names make them all wider. A name too long even for
the maximum slides back and forth in its room (as names do elsewhere) instead of pushing the suits
onto a second line. The width is worked out again whenever the cards change (a new name, bigger
cash) and once the game's fonts have loaded.
turns the order round so its own player's card is at the bottom; turns still go top to bottom) (net worth, cash, level,
suits and progress bar); they are always shown. Player cards show the character's whole sprite
(trimmed to its drawn pixels, no fade). Every card has a border in its player's color all the
way round, with that color fading in from behind the character. The card of the player whose
turn it is slides out a little, floats gently and has a soft gold glow. When something changes,
the goal bar glides to its new length with a light sweep, a new suit pops in, a changed rank
bumps and the cash flashes green or red as it counts.

**Info pop-ups** (`ui/info.ts`). They have rounded corners and an even border: in the player's
color on a player's page, a thin glass line on the others. They rise in with a little bounce, their
parts appearing one after another. A player's page shows their net worth in the middle of a ring
split into cash, properties and stock (it draws itself in as the page opens), the three parts as
rows with how many properties and shares, then three quick facts: how far to the goal, which suits
they hold, and how far they lead the next player (or trail the leader).
**Info pop-ups** (`ui/info.ts`). Four kinds of pop-up show what a player may want to look up:
**Game info** (the Info button), the **stock market** (the Stocks chip), the **properties** (the
Properties chip) and a **player's page** (their player card). They sit in the middle of the screen like the stock market (up to
1,000px wide, kept clear of the player cards; Game info and the stock market take the height they
need, while every player page shares one fixed height (400px, enough for its columns; the whole free
area on phones; when three columns fit side by side a long property list scrolls inside its own
column, with no scroll bar), so
flipping between players never makes it jump; pages scroll inside when they need more room; it does not dim the board). **Back** sits in its top
right corner. Game info, the stock market and the properties are separate pop-ups that leave the
**action bar** as it is, still showing what is happening in the game (and any choice waiting), and
they have no View board chip, since they can simply be closed. On a player's page a stand-in action
bar covers the real one, holding a button per player (portrait and name, with 2px borders;
portraits only on phones) to flip between players; when a property is shown on the board from any
of them, the stand-in bar holds its note and **Back to info**. Tapping another of the four buttons is not possible while one is open (see the
pop-up lock below), but the standings on Game info open a player's page.
**Teams:** the player pages are **team pages**, one per team (tapping either teammate's character
on a team card opens it): both teammates' characters side by side, the team's name ("Red Team")
with both teammates under it (CPUs with their level), the team's level, suits, place among the
teams and net worth, and everything the team owns together; the stand-in bar has a button per
team (both faces and the team's name), and the board greys everything but the team's properties.
The **properties pop-up** has a chip per team (both faces, the team's name, what the team owns
and its value; tapping it picks out both teammates' properties), and a property found from it
says "Owned by Red Team". The **tile info** pop-up of an owned property names the owning team
with both teammates' faces, and on a teammate's turn says "Your team's: Milo stops here free.".
Anything the game shows in the real bar meanwhile (a status, or a choice waiting for this player)
is there again when the pop-up closes. The pop-up opens and closes with the pop-up motion (rise
and fade in; sink and fade out); the stand-in bar morphs out of the real bar's size with its tabs
fading in, and on closing morphs back to it before handing over. Switching pages pops the old page's parts out (each
section shrinks and fades, one after another), then the pop-up morphs to the new page's height,
then the new page's parts pop in one by one (growing from 82% with a slight overshoot); the top
edge's color fades to the new page's. On a player page the columns keep at least 26px between
them and sections 16px apart, and whatever sits in the top right corner (the shares or
properties heading, or the player's name on narrow screens) stays clear of **Close** (a filled button with a soft halo in the pop-up's color around it). A
player's or team's page scrolls right up to the pop-up's top and bottom edges and fades out there,
so its parts slide in and out smoothly instead of being cut at a solid band. On player pages the toolbar's View board chip works too. Any of these pop-ups covers
any stock market, venture board or arcade game that is up while open. Escape or Close
closes it. It updates live as the game goes on.

**Pop-up lock.** While any pop-up is on the screen (the info pop-ups, the stock market or venture
board during a choice, an arcade game, a dialog or the Menu), only these still work: the action bar's
buttons, the View board chip (when it is shown), Game log, the Music chip and Menu. When the stock
market or properties pop-up leaves the game's own options in the action bar (big screens), picking
one of them closes the pop-up, as the game moves on. The info chip
and its Info and Room buttons, the zoom chip, the player cards (no taps; mouse hover can still expand the stack, except behind a dark tint) and the chips under them, and the board (no tile or portal info on hover or tap, no wheel or
pinch zoom) do nothing until the pop-up closes. Squares glowing for a choice can still be tapped.
While View board has the pop-up out of the way, the screen is unlocked. When the screen behind a
pop-up is darkened (a dialog's backdrop, an arcade game, or a pop-up spread over the player cards),
nothing behind the tint reacts at all: no taps, no hover effects on the board or the player cards.

- **Game:** how to win (the goal, back to the bank, the round limit if any) and who leads; this
  game's facts (board, rules, stock system, round, whose turn, properties owned, venture panels
  flipped), in slightly larger text; and the **standings** in a narrow column: a card per player
  by place, built like the player cards on the game screen (sprite, level, name, suits, the bar
  toward the goal, cash, place and net worth); tapping one opens that player's page.
- **Properties:** a rounded chip per player pinned at the top (it never scrolls away; what scrolls
  under it fades out at its edge): portrait, name and "6 properties · worth 2,610G", bordered in
  their color (all on one row on phones). Tapping a chip picks that player: their properties glow
  in their color and everything else fades back (tap again for everyone). Under the chips, every
  property of the board (owned or not), as many districts to a row as fit. Each district is one
  panel styled like a player card (an even border in its color all the way round and a light
  wash of that color inside), just big enough for what is in it, with its name and how many of
  its squares are owned, then its four properties side by side inside it (no box or line around
  each property). Owned properties show the property's art in its owner's color, the owner's
  sprite at the art's bottom right (a little over it, with a soft glow in their color), and its
  rent and value; unowned ones are dimmed, in grey, and say "For sale" with their price (a
  vacant plot shows the vacant plot art, the same size as the shops, over "For sale" and a dash
  with a coin). Pointing at a property makes its art glow.
  While the pop-up is open the action bar belongs to it (its tab says "Property info"): a short
  line about the page and **Close** at the right. On big screens the pop-up sits a little higher,
  leaving the bar room to grow. Tapping a property picks it (its art glows gold) and the action
  bar grows to show it: its picture, name, kind and owner, its district and how many of its
  squares are owned, its rent, value (or price) and how high its value can go, with **Back**
  (lets it go) and **View** (the pop-up steps aside and the board shows that property, with
  Back to properties). Tapping it again also lets it go.
- **Stocks:** the stock market view (mini map, shop list, district table), as on the buy/sell
  screen, filling a set height (600px at most; the whole room on small screens, where it spreads
  over the player cards) and never scrolling: the map takes the room the shop list leaves and the
  table shows the districts that fit. Picking a district plays the click sound.
- **A player** (`ui/overview.ts`): every property the player does not own is greyed out on the
  board while it is open, and the page has a 5px top edge in their color. Its columns (stacked
  on narrow screens, with more room from the screen edges on phones): (1) the whole sprite, name,
  level, rank and suits, with the **net worth** big on the right of the head (a hidden status
  effect, Boon, Boom or raised fees, shows as the player card's soft glow and rising sparkles in their color round the sprite, both
  teammates on a team page); under the head, a tile per **effect** on them now (`ui/effects.ts`
  `playerEffects`, the same list as the player glance: Bankrupt, Boon/Boom, raised fees, closed
  shops, saved motel spaces (each teammate's, named), promotion ready), each with its icon on a
  tint of its tone (green good, red bad, gold Boom), a short name ("Boom 50%") and what it does
  ("Earns 50% of every fee"), and a small clock after the name when it lasts until the next turn
  (the words on hover); no tiles when nothing is going on; under that
  the bar toward the goal (hovering or focusing it pops up "5,000G to go · 28% of the 7,000G goal",
  or "Reached the 7,000G goal: back to the bank to win!"); under the bar a quiet line with how much
  is still **to go** on the left ("5,000G to go", or a gold "Goal reached: get to the bank!") and
  what the **next promotion pays** on the right (`promotionPay`: a salary at the current level; in
  Teams `K.teamPromotion` of it); the **net worth breakdown** (an unfilled ring split into Cash,
  Properties and Stock, the hovered or biggest part's share in its middle, with a legend of values
  and shares beside it, or under it when the page is narrow; nothing on the page overlaps) and, once the game is over,
  **net worth over the game** (a line per round with the goal dashed; hover for each round's value;
  the fees, salary, dividends and commission totals are on the end-of-game results screen); (2) **properties** (no total beside the heading) as one list going down, by district: each row
  has the building's picture on the left and, on the right of it, what it is (the shop's look or
  the building), its district (a dot in the district's color, which also runs down the row's left
  edge), its rent (the fee a rival pays, struck through while closed) and its value; clicking a row finds it (from any info page): the pop-up steps aside, the board shows the
  whole map (auto zoom; when the player zooms, the view centers on that property) with every other
  tile greyed out and white rings spreading from it, and the action bar morphs into the property's
  name, its owner and a gold **Back to info** button, which brings the pop-up back (picking
  another page or closing the pop-up also ends it); (3) **shares** (the stock screen's table for this player: each district's name, price, the shares
  they hold and their value, districts with none dimmed, totals at the bottom).

**Turn moments.** Before the roll, sliding arrows on the board point from the player's square to
each square their first step can reach; they go away as soon as the die is rolled (the squares
the roll can reach show the way from then on). **Looking at a player:** pointing the mouse at a
player's character on the board, or at their player card, picks them out: their character grows
(bigger than the active player's), is drawn on top of everyone, and shows their own direction
arrows (not while they are walking or riding). Pointing at a character shows no tile pop-up
unless that tile is a choice to pick. On touch screens (no pointer), **tapping a character** picks
them out the same way for 3 seconds (`TIMING.playerLook`); tapping a glowing choice square still
picks it, and tapping a card's character still opens the player's page (first tap shows its glance). A token that stops part-way through a walk (a pop-up or a
choice on the way) stands still until it walks on. After a roll with only one way to go, the die
first shrinks to sit beside the player, then they start walking (with a choice of where to go, the
choice comes up straight away). Whenever a district's stock price moves, for any reason
(investments, stock deals, venture cards, value changes), the camera frames that district's
squares right away (mid-walk too: the walk pauses for it; an investment first shows the shop's own
value rising), a banner like the turn banner gives the old and new price, and arrows rise from the
squares (green, going up) or sink over them (red, going down). The player cards' net worth
follows the prices as shown: buying or selling shares counts them at exactly what was paid, so
net worth does not move on the trade itself, and a price move (including the one a purchase
causes) changes shareholders' net worth only once its rise or fall has played
(`HotSeat.shownWorth`). Property choices (e.g. selling
to pay a debt) are framed in the space the HUD leaves free, so none sit under the action bar. When a player comes to own a whole district
(a domination), once the action that caused it is over (a purchase, trade, auction...) the camera
frames the district, a banner says "Rosa dominates Downtown!", gold rings with sparkles burst from
each of its squares and a brassy fanfare plays. When the game is won, the camera closes in on the
winner, who dances under falling confetti and bursting fireworks to a grand (about 5 second)
victory fanfare, before the results appear.

**Camera.** The camera always follows the active player, centered on screen and zoomed in (250%:
1.65x the zoom that fits a 12 x 7 board on screen, 2.2x on small screens, so squares are the same
size on every board however big it is), eased smoothly as they move; it keeps the
player in the middle of the screen even at the board edge (grass continues past it). The mouse wheel, a pinch, or the - and + keys zoom out to show more of the map (a chip at
the start of the top-right toolbar shows the zoom: 250% fully in on the player, about 135% for the whole board, 100%
fully out (`ZOOM_MAX_OUT`), in 5% steps per wheel notch or key press (`ZOOM_STEP`); tapping it zooms back in);
from 250% to 200% the player stays centered, between 200% and 150% the camera moves from the player to the board's center (`ZOOM_BLEND`),
and from 150% down to 100% the board is placed in the **free part of the screen where it can be
biggest** (never under the toolbar, player cards or action bar) with room to spare (`ZOOM_OUT_EXTRA`: 25% further out than fitting the screen). While a choice is open (or a
roll shows where it can go), the camera frames the player and every square offered: it centres on
the middle of them all, in the free part of the screen where they can be biggest, and zooms until they reach its edges with
a small margin round each tile and room above for the choice pins (`BoardView.autoFrame`; never
closer than the usual close zoom, and not limited by the player's own earlier zoom). The player
may still zoom: in, around that centre, or out as far as the normal fully-zoomed-out view; zooming
out past the frame glides the centre to the board's centre, reaching it once the whole board fits. The game-over view shows the whole board.
**Free parts of the screen** (`BoardView.freeRects`): left of the player cards and above the action
bar; the full width above both the cards and the bar (roomy when the cards are a Stack); and, with
the bar bottom left, between the bar and the cards down to the bottom. Whole-board views (trades,
auctions, View board, fully zoomed out) and framed views use the one where the board (or the
squares) can be biggest, centered in it; when two fit about the same (within 5%), the roomier one,
so the board isn't pushed to one side. So a tall trade bar no longer shrinks the board: it moves
up into the space above the bar and cards.
**Smaller screens** (the same windows where the action bar moves to the bottom left, e.g. phones
in landscape): the followed player is centered between the left edge of the window and the left
edge of the player cards.
When almost every square is a choice (the Balloonport flying anywhere, the zoom card, a Taxi
on a board where most properties are owned), nothing is dimmed, lit or pinned: the player taps any square, and only the square under
the pointer glows (lighting the whole board hid it and could slow the game down).

**Zoom modes.** The camera is always in one of three modes, shown by the zoom chip's border:

- **Free zoom** (grey border): the player's own zoom. Only the player changes it; the game never does.
- **Auto zoom** (blue border): the game frames part of the board for the player (see "Views that
  wait on the player" below), and the player can still zoom in and out.
- **Locked zoom** (red border): the game is showing something (see "Shows" below) and only the
  game moves the zoom; the wheel, pinch, keys and the chip do nothing.

When the game is done with an auto or locked view, the camera goes back to free zoom by itself.
(`BoardView.zoomMode`; the chip's `data-mode`.)

**Automatic zoom.** Two kinds:

- _Shows_ play for a few seconds and go back by themselves: shops closing, a stock
  price move, finding a property from a player's info page, the winner's dance. They play on every
  screen, and the zoom is locked (wheel, pinch, keys and the chip do nothing) until they end.
- _Views that wait on the player_: the squares a roll can reach, a choice on the board, a trade.
  They play only on the screen of the player deciding. While another player (a CPU or someone on
  another device) chooses where to move, everyone else sees the squares they could land on glow
  where the camera already is; once they pick, the chosen route lights up and they walk it. The player can zoom them freely (the view keeps its
  center); when the choice ends (the player starts walking, picks, or the trade closes) the camera
  goes back to the zoom they had before, and the chip returns a view to its own zoom. The die and on-board pop-ups are
  drawn at screen size so they stay readable at any zoom. Taps on the board are converted through the
  camera so square picking works at any zoom.

Phone held sideways: the same overlays in compact form. Phone held upright: a "turn your phone
sideways" screen with a "Play upright anyway" option, which moves the cards into a 2-column block
under the action bar and frames the board in the gap above. Full screen uses the browser Fullscreen
API where available.

- **Scoreboard:** portrait; level chip and full name on the top row, with the wild count and four suit
  icons at its top right (they drop below a very long name; collected suits in their own color:
  spades blue, hearts red, diamonds yellow, clubs green; missing ones faint grey; a full set hops
  until the player levels up); a player who has reached the target gets a pulsing golden glow on
  their net worth and portrait instead of a tag; a hidden status effect on the player (Boon or
  Boom, raised fees: things nothing else on the screen shows; closed shops show on the board, saved
  motel spaces as the mini die, a promotion as the hopping suits) shows as a soft glow and sparkles
  in their color rising around the character: they only say something is on them (the tooltip lists
  what; on a team card around both teammates, for an effect on either); motel spaces saved for
  the next roll show as a mini copy of the board's die (pips, a red 1) at the character's bottom right (one per
  teammate on a team card); status tags (Bankrupt, Auto play). Raised fees and closed shops show on
  the board, not on the card; a progress bar toward the target
  net worth in the player's color (its tooltip: "5,000G to go · 28% of the 7,000G goal"); along the bottom, cash on the left
  with a coin in front of it and net worth on the right with the player's place (1st, 2nd...) in
  front of it; no "Cash"/"Net" labels.
  Cards are 10% larger on computer screens.
- **Player glance:** pointing at the character on a player card (either one on a team card) opens a
  small pop-up beside the card (above it if there is no room on the left): the player's face, name
  and "Lv 3 · Player" (bots: "Hard bot · Investor"), then a line per effect they have right now
  (Bankrupt; Boon or Boom with its commission until their next turn; fees raised; shops closed;
  motel spaces saved for the next roll, with the mini die; all four suits; Auto play), or "No
  effects right now", and "Click to view more info" at the bottom. **Clicking the character opens
  the player's page**; clicking elsewhere on the card does nothing (in a stack, clicking the stack
  still opens it). On touch screens the first tap on a character shows the glance ("Tap again to
  view more info") and a second tap opens the page; tapping anywhere else hides it. The glance hides
  while a pop-up is up or the cards are stacked. On a **team card** either character shows the
  **team's glance**: both faces, the team's name ("Red Team") and "Rosa & Milo", then a box per
  teammate (face, name, level and "Player" or the bot's difficulty and style, and their own effects
  or "No effects right now"; the one pointed at is tinted in the team color), and "Click a
  character to view more info" (touch: "Tap again to view Rosa's info"). Clicking a character opens
  that teammate's page. When the turn passes between teammates, their characters grow and shrink
  smoothly (0.45s, springy).
- **Action bar:** the current prompt and its buttons. Enter or Space presses the main button.
- **Pop-ups with the action bar:** buy stock and sell stock (the market in the middle, the
  summary card and share counter in the bar), the venture grid and the arcade games.
- **Modals:** invest, venture grid, minigames, auction,
  debt, results. In hot-seat, prompts meant for another player show "Pass the device to...".

**Type and color.** Lilita One for headings and numbers, Atkinson Hyperlegible for body text,
Pixelify Sans only for pixel-themed labels. A dark navy UI shell around a bright daytime board.
Player colors: red, blue, green, purple, orange and magenta (players take them in that order
unless they pick one in game setup); district colors are vivid and easy to tell apart.

## Sound and music

All audio is synthesized in the browser with the Web Audio API (`apps/client/src/audio.ts`); there
are no audio files. The audio is set up as soon as the page loads and asks to start right away,
so the menu music plays on load wherever the browser allows sound before a tap (for example a site
the player has played before, or autoplay allowed in the browser's settings); turned-off music
stays silent. Browsers that block it start audio on the first tap or key press (phones only count
a finished tap, so the client listens for
`touchend`/`click` too, and keeps listening in case iOS interrupts audio later). On iPhone the
page asks for the "playback" audio session (or plays a silent looping clip on older iOS) so the
ring/silent switch does not mute the game; the in-game Mute switch still does.

- **Music:** looping chiptune tracks: a relaxed one for the main menu and board editor, a light,
  eager "getting ready" one for game setup and the online lobbies (joining, continuing a game), a
  bouncier one during games (a faster, urgent one once someone can win), a curious, twinkly one
  while the venture board is up, and one per arcade game: a casino jingle (Lucky Reels), a calm,
  sparse tune to think by (Memory Blocks), a galloping race theme (Coin Derby), a game-show tune
  (Lucky Wheel) and a sea shanty (Treasure Split), plus a quick, tense A-minor tune with ticking
  hats for live auctions ("Going, Going..."), from the moment the auction opens until its result
  closes. The board music (or the scene that was up before) comes back when they close.
  Every change of track cross-fades: the old song plays on while it fades out over 0.7 seconds
  as the new one fades in. The music stops for the winning fanfare at the end of a game.
- **Effects:** the auction clock ticks once per second as it counts down (a dry wood-block tick;
  a brighter double beep for the last 2 seconds; no tick when a bid fills it back up) and a gavel
  knocks when the auction ends, sold or not; an accepted trade plays a deal sound: a punchy
  "deal done" thump and bright arpeggio with a cash ring when it is between rivals (`tradeDeal`),
  a warm clap and gentle rising chime when it is between teammates (`tradeTeam`); a domination fanfare, venture line and full-row jingles, button clicks, dice roll, each step (a soft tap as the token touches each square; the lift-off "hop" sound is switched off for now and kept in `audio.ts`), landing, money (the classic chiptune pair for money coming in, a rising two-note chime, and money spent by choice, a falling two-note blip, plus a matching one for money lost against the player's will: a sad three-note fall as the coins spill out, then little blips of coins landing beside the player; a player receiving lost money hears the money-in chime as the coins reach them; `MONEY_SOUNDS` in `audio.ts` also keeps the metallic coin-clink set tried before), buying a
  shop, buying stock (a short register click and "ching"), selling stock (two quick falling coin clinks into a soft "ching"), buying out a rival's property (a brass stab, a rising run and a cash-register ring), a shop's value going up, collecting a suit, promotion, venture cards, a card flipping over (a paper swish and a click), slot reels ticking as they spin and clunking as each stops, warps, the start of a
  human player's turn, a new round, bankruptcy and the win fanfare.
- **Settings:** Sound buttons on the main menu, setup and collection open a compact navy-glass
  Music & sound pop-up. The game toolbar order is zoom, Game log, Music, Menu (with View board
  first when offered). Music uses a note icon; phones keep just the icon with an accessible name.
  The pop-up shows the live current track title and scene, plus a subtle level animation only
  while audible. Muted, zero-volume, audio-not-started and no-track states are explicit. It has
  gold-filled Music and Effects sliders with percentages and a Mute all sound / Unmute sound
  button. Adjusting a slider unmutes audio; changing Effects previews the money-in sound. Controls
  stay synchronized across chips. The in-game menu has no duplicate Sound section; use the toolbar’s Music button.
  The chip highlights while open. Close, Escape, a second chip click or clicking outside closes
  the pop-up; Close/Escape restores focus to its chip. It stays inside the viewport after resizing,
  scrolls internally on very short screens and supports keyboard/touch. Reduced motion disables
  the entrance and level animation. Settings remain saved per device; opening it does not pause
  gameplay. Audio pauses while the tab is hidden.

## Save and resume

The prototype saves a snapshot at the start of every turn, so a match can always be resumed from the
last turn boundary.

- **What is saved:** rules, target, round limit, round, turn index, turn order, stock factors,
  change-of-suit index, venture grid, the last 30 log lines, net worth history, every square's
  `[owner, value, building, circus tier, toll]`, and each player's persistent fields (identity,
  character, cash, level, suits, wilds, shares, position, `prev`, bankrupt, stats). Saves from
  before characters were picked get a different townsfolk character per player on load.
- **Not saved:** temporary effects (break, closed, boon, boost) because they reset at the start of
  the saved turn anyway; sprites and portraits, which are drawn from the character id.
- **Where:** browser localStorage. The main menu's Continue button resumes it (and is hidden
  when there is none). The save is deleted when a match ends.
- **Resume:** rebuild the board for the saved rule set, apply the square and player data, then start
  the main loop at the saved turn.

**For the GitHub build:** keep the same turn-boundary snapshot, but store it on the server per room
(database or Redis). It doubles as the reconnect mechanism and as a replay/debug log if every action
is also recorded.

## Online multiplayer

**Approach (built, Oct 2026): one player hosts in their browser.** No game server and no running
costs: the site stays on GitHub Pages, browsers connect directly to each other with WebRTC through
PeerJS (its free public server only introduces the browsers), and the host's browser is the
authority. Code: `apps/client/src/net/` (protocol, PeerJS wrapper, host and guest rooms) and
`apps/client/src/ui/online.ts` (screens).

**Rooms:** Play on the main menu opens game setup and a room with a 4-letter join code (letters
without I/L/O). Friends type the code in Join on the main menu, or open an invite link
(`?join=CODE`, which fills in the code). A joiner takes a free seat after the people already in (before the bots), or the
last bot's seat when all 5 are full, with their last name on this device (or a random one) and a random character nobody
has; the host can remove them. Joined players see the host's setup with every setting shown but
locked, and can change only their own name and character (the host refuses a character someone
has). Bots keep the characters shown for them, swapped for a free one if a player took it. A running game takes a
player back only under their player's name: a device that isn't recognised is asked for it in
the Join box.

**Lockstep play:** every device runs its own copy of the rules engine from the same starting
state. The engine only waits on decisions, so the host numbers each decision in order and
broadcasts every answer together with the RNG state after it; each copy then plays out the same
game and animates it locally (no state is streamed). The host answers CPU and its own seats,
waits for a guest's answer to that guest's decisions (and ignores answers from the wrong seat),
then broadcasts it. Guests answer their own seat and use the host's broadcast answer. A guest
copy that falls behind speeds up its animations to catch up.

**Staying in step:** at every turn start the host sends a hash of its state; a guest whose copy
differs asks to resync, and the host sends the state at the start of the current turn plus the
answers since, which the guest replays.

**Disconnects:** a guest who drops is played by a **Hard** CPU until they come back, in a play
style read from how they have played (`standInStyle` in `cpu.ts`): bold if they keep little of
their net worth as cash, careful if they keep a lot; keen on shares if much of what they spent
went on shares rather than shops and investing; a trader if they have offered trades often. In
the first rounds (little to go on) the style stays near the middle, fully their own by round 6.
Everyone sees "Rosa disconnected. A Hard CPU plays for them, in their style, ..."; rejoining with the
same code on the same device (a per-device token) gives them their seat back and replays the
current turn. Guests retry the connection for about two minutes. If the host leaves, the game
ends for everyone; the host's device keeps the save, which also remembers the room code and who
played from which device. Continue on the host's main menu reopens the same room code (a new one
if it was taken) and shows who is back; friends rejoin with the code and the same name (or from
the same device), and the host resumes. Anyone not back yet is played by a CPU until they join. A game that was only ever played on
one device can go online the same way: Continue always reopens a room, every human seat starts on
the host's device, and a friend who joins (before the host resumes) with that player's exact name
takes the seat over, before or after the host resumes. Without a connection, such a game simply
continues on the device.

**Continue game screen.** It looks like game setup: the top bar (Back, "Continue Game", the code
chip that shares or copies the invite, Sound), the **Board** and **Game Settings** panels, and the
seat bar along the bottom. The board and settings can't be changed: the Board panel shows the
saved board's picture and name (or "No picture of this board" if this device doesn't have it)
with "Saved in round N" in its corner, and Game Settings shows the chosen settings locked, like a
friend sees them in setup. The seat bar has a slot per player (empty seats aren't shown; in Teams
the slots are grouped by team): "You", "Local", "Joined" (with a ✓ once back online) or the bot's
difficulty; players who haven't rejoined are faded and marked "Away". Beside the slots a line says
how friends rejoin, or how many are not back yet (a CPU plays for them until they join), and the
gold **Resume** button sits where Ready is in game setup.

Reopened online games keep guests on Continue Game until the host presses Resume; no Ready, rename or character controls are shown there. The host then sends the same saved turn to all connected guests before play starts. Reopened local games designate the first human as host, so Resume is always available.

**Coming back as a guest:** each device remembers the room and name it last joined (for 3 days,
cleared when that game ends). Reloading the page during a game rejoins straight away; on a later
visit the main menu shows "Rejoin online game". A guest who rejoins mid-turn replays the turn
without being asked again for decisions they already made.

**Not done yet:** turn timer (auctions have a bid timer), chat/emotes, a relay (TURN) server for networks that block direct
connections, and letting guests answer trades and auction bids while it is not their turn without
waiting for their copy to catch up.

## Feature interactions

Most systems meet in four shared quantities: cash, shop value, group ownership and stock price.

| System                 | Cash                                                                  | Shop value                 | Ownership / groups                    | Stock price                        | Movement                     | Suits / promotion                      |
| ---------------------- | --------------------------------------------------------------------- | -------------------------- | ------------------------------------- | ---------------------------------- | ---------------------------- | -------------------------------------- |
| Buying shops           | Spent                                                                 |                            | +1 square; may expand or dominate     | Rises if expansion                 |                              |                                        |
| Fees                   | Moved payer to owner; dividends and commissions paid by bank          |                            |                                       |                                    |                              |                                        |
| Investing              | Spent                                                                 | Rises                      |                                       | Rises                              |                              | Raises next salary                     |
| Expansion / domination |                                                                       | Rises (7.5% / 20% of base) |                                       | Rises                              |                              | Raises next salary                     |
| Buyouts                | 5x paid, 3x to owner                                                  |                            | Transfers; expansion for buyer        | Rises if expansion                 |                              |                                        |
| Vacant plots           | Build cost; building fees                                             | 3-Star Shop only           | Counts toward district and domination | 3-Star Shop only                   | Balloon, Home move players   |                                        |
| Stocks                 | Spent or earned                                                       |                            |                                       | 10+ trades move factor             |                              |                                        |
| Suits and bank         | Salary                                                                |                            |                                       |                                    | Bank sets free direction     | Promotion                              |
| Venture cards          | Many                                                                  | Many                       | Forced buyout                         | Many                               | Roll again, zoom, +2 squares | Free suit, wild card, sudden promotion |
| Special squares        | Boon / Boom commission                                                |                            |                                       |                                    | Roll-on, cannon, portals     | Cannon collects suits                  |
| Arcade                 | Prizes                                                                | Memory Blocks +10% / -5%   |                                       | Via shop value; Reels gives shares |                              | Wild cards                             |
| Trades and auctions    | Moved between players                                                 |                            | Transfers; expansion for receivers    | Rises if expansion                 |                              |                                        |
| Breaks and closures    | Stops fees, tolls, dividends and commissions from the owner's squares |                            |                                       |                                    |                              |                                        |
| Debt                   | Raised by selling                                                     |                            | Squares released and auctioned        | Stock sales drop factor            |                              |                                        |

**Order-sensitive spots to keep in the rebuild:**

- Promotion is checked before the win check on a bank visit, so a salary can push a player over the
  target on the same visit.
- Fees are computed after any boost or closure, then dividends and commissions are paid on the fee
  actually paid.
- Expansion runs after ownership changes, so stock price and salary see the new values right away.
- Debt is settled only at the end of the active player's own turn.

## Balance constants

Every tunable number lives in one object; it is `packages/engine/src/constants.ts` so playtests can
tune it without touching rules code.

| Key                                       | Value                                                   | Used by                                      |
| ----------------------------------------- | ------------------------------------------------------- | -------------------------------------------- |
| `startCash`                               | 2,000G                                                  | New players                                  |
| Target net worth                          | 5,000G default; 1,000-90,000G in 1,000G steps           | Win condition                                |
| `feeRate`                                 | 0.18                                                    | Shop fee                                     |
| `mult`                                    | [0, 1, 1.2, 1.45, 1.7] by squares owned in group        | Shop fee                                     |
| `domFee`, `domMax`                        | 1.3, 1.5                                                | Fee and max value when dominating            |
| `expand`, `expandDom`                     | 7.5%, 20% of base                                       | Expansion bonus                              |
| `investCap`                               | 999G per visit                                          | Investing                                    |
| Max value                                 | base x (1 + k) (x 1.5 dominated)                        | Investing                                    |
| `buyoutX`, `buyoutOwnerX`                 | 5x, 3x                                                  | Buyouts                                      |
| `salaryBase`, `salaryLevel`, `salaryShop` | 600, 250, 15%                                           | Promotion salary                             |
| `stockRate`                               | 0.04                                                    | Stock price                                  |
| `divDivisor`                              | 250                                                     | Dividend = fee x shares / 250                |
| `bigTrade`, `tradeUp`, `tradeDown`        | 10 shares, x 1.1, x 0.9                                 | Stock price factor (clamped 0.4 to 4)        |
| `maxBuy`                                  | 99 shares                                               | Per purchase                                 |
| `debtSale`                                | 75%                                                     | Bank price in debt; debt auction opening bid |
| `boon`, `boom`                            | 20%, 50%                                                | Commission                                   |
| `plotCost`, `star3Cost`, `renovate`       | 200G, 1,000G, +150G                                     | Vacant plots                                 |
| `toll0`, `tollStep`                       | 20G, +10G                                               | Checkpoint                                   |
| `circus`, `circusUp`                      | 100 / 500 / 1,000 / 2,000G; upgrades 300 / 600 / 1,200G | Circus                                       |
| `balloonFee`, `homeFee`                   | 150G, 60G x level                                       | Balloonport, Home                            |
| `taxRate`, `taxOwner`                     | 10%, 5% of net worth                                    | Tax Office                                   |
| Line bonus                                | 10G x length for 4-7, 200G for 8                        | Venture grid                                 |
| Arcade prizes                             | see Arcade minigames                                    | Arcade                                       |
| Auction step                              | 10% of value (min 10G)                                  | Auctions                                     |

**Playtest data from the prototype** (CPU-heavy automated matches, 5,000G target): Standard ended in
round 17 and Easy in round 19, with winners at level 3. The estimate is 25 to 40 minutes for 4 human
players; confirm with real playtests. Salary and target are the two main dials for match length.

## Build plan

Build the rules engine first and test it headlessly, then put the client on top, then the server;
each milestone ends with something playable.

1. **Repo and tooling.** Monorepo with `packages/engine`, `apps/client`, `apps/server`; TypeScript,
   Vite, Vitest, ESLint, Prettier; GitHub Actions running tests on every push. Commit the prototype
   HTML under `reference/` as the behavior reference.
   - Done when: CI is green on an empty test.
2. **Rules engine.** Port game state, board data, every formula and constant, and the turn flow as a
   state machine that emits "decision needed" requests and events instead of awaiting UI. Use a
   seeded RNG.
   - Done when: unit tests cover fees, expansion, max value, stock price, dividends, salary,
     promotion with wilds, line bonus, debt and bankruptcy, and a CPU-only simulation of 1,000
     matches finishes with no errors and logs average match length.
3. **Local client.** Phaser (or canvas) board renderer with the HD/pixel rules, HTML/CSS UI for the
   scoreboard, action bar and modals, hot-seat play against the local engine. Match the prototype's
   start screen and options.
   - Done when: a full hot-seat match plays end to end in the browser.
4. **Server and rooms.** Node + Socket.IO on Fly.io, room codes, seat claim, the engine running
   server-side, intents and events from Online multiplayer plan, CPUs for empty seats.
   - Done when: 4 browsers finish a match together and the client holds no authoritative state.
5. **Resilience.** Turn timer with safe defaults, reconnect with session tokens, snapshots per turn
   (and an action log for replays), rate limits and input validation.
   - Done when: killing a browser mid-turn and rejoining resumes the seat.
6. **Content and art.** Player characters done (townsfolk, 4 directions); HD
   tile art per board theme, sound and music, the results screen, a second board defined purely as
   data.
7. **Balance and polish.** Use the simulation from step 2 to tune salary, target and fees so
   4-player matches land at 30-45 minutes; add a smarter CPU tier; accessibility pass (keyboard,
   contrast, reduced motion).

## Open questions and known differences

These are deliberate simplifications or guesses in the prototype; decide each before or during the
rebuild.

**Differences from the original Fortune Street:**

- **Numbers are tuned, not copied.** Fee rates, salary (original is about 250 + 150 x level + 10% of
  shops), stock pricing, the buyout split and the dividend formula are approximations chosen for
  shorter matches.
- **Expansion** adds a flat share of base value; the original recalculates value, price and max
  capital from a table.
- **Easy rules** use computed rows; the original also limits rows by board design.
- **Debt sales** pay the seller 75% from the bank and then auction to the bank; check this matches
  the intended feel.
- **Venture deck** has 30 cards versus 128 in the original; the grid assigns cards randomly per
  panel.
- **Minigames** are original designs (Reels, Memory Blocks, Coin Derby), not copies of the original
  four.
- **Board gimmicks** not built: switch squares, lifts, one-way alleys, Boon/Boom stacking rules.
- **Bankruptcy limit** is fixed at 1; the original lets custom games choose 2 or last player
  standing.

**Open questions:**

- [ ] Should characters stay cosmetic, or get optional perks behind a lobby toggle?
- [ ] Keep a 4-seat maximum, or allow 2-6?
- [ ] Should off-turn players be able to sell stock at any time (more interactive) or only before
      their own roll (original)?
- [ ] Turn timer length, and whether it applies in private rooms with friends.
- [ ] Board size: keep 44 squares, or offer small and large boards with different targets?
- [x] Name for the game: **Adventure Avenue**. Currency name still open (currently "G").

### Game setup layout

See "Game setup options": a fixed top bar (Back, title, join code chip, Sound) over the board
selector and the game settings (scrolling only on small screens, no scroll bar), and the seat bar
along the bottom. Joined guests see the same screen with the host's board and settings locked and
the same seat bar, where they tap their own name plate to edit their player and the Ready button
to say they are ready.

### Warps and portals

Portal tiles are retired (boards turn them into portal links, see Custom boards); this section
still describes how they play in saved games. Warps (four-pointed stars) and portals (round
swirls) work the same way except for what sets them off:

- **A warp** sends a player who **stops** on it (passing over one does nothing).
- **A portal** sends a player who **steps** on it during a walk, including on the last step. The
  jump costs no step: they keep moving from where it leads with any steps left, in a free
  direction. Route choices include the jump; arriving on the exit portal doesn't jump again.

Each tile links to **one** place: another tile of the same kind (the two become a **pair**, both
ways) or **the bank** (one way; any number of warps and portals may lead to the bank). Arriving at
the bank counts as a visit: a passing visit if steps are left, a stop if not.

**Colors are automatic.** A new warp or portal is placed **grey and unlinked**. When it is linked
to a partner, the pair gets the first of five colors (purple, cyan, orange, pink, green) that no
other pair of its kind uses; tiles linked to the bank turn **gold**. So there are at most five
warp pairs and five portal pairs, plus any number of bank links. Every tile must be linked before
the board can be played.

**Linking in the builder.** Selecting one warp or portal shows where it leads in the tile info
panel (with a dot in its color) and Link / Change link and Unlink buttons. Link starts a board
picker (the action bar says to click a tile or the bank; Escape cancels): click another tile of
the same kind or the bank. A tile only ever has one link, so if the picked tile already had a
partner, that old partner becomes unlinked (grey). Unlink leaves both tiles of the pair unlinked.
Every change is one Undo step. With all five colors of a kind in use, a new pair is refused with
a hint to unlink one or link to the bank.

**The link line.** Only the selected tile shows its link: a gentle arc whose bend sits at the
middle of the line, at right angles to it (always on the upper side), drawn in the link's color
over a dark outline. Glowing dots with short tails travel along it toward the destination, which
pulses as each one arrives; the source has a small ring. Reduced motion shows the dots still.

Legacy backstreets in stored boards, files and saved games become portals; older boards that
stored mutual links without colors get colors automatically. Lagoon's odd warp leads to the bank.

Problem entries in Board settings and tile info share inset cards with 14px body text, 1.45 line
height, clear spacing, a colored side edge and a plain severity label (Needs fixing or Worth
checking). Tile-related settings entries are full-width buttons with a View tile position hint.
Click, Enter or Space closes settings, selects the first valid affected tile, centers the camera
on it and opens tile info. Board-wide entries remain readable, noninteractive cards. Tile info
uses the shorter tile-specific wording where available.

### Action-bar message pacing

The bar follows actual action phases: turn handoff, rolling, roll result, movement, teleport,
landing, payment, promotion, stock changes, minigames, auction bids/results, closing/reopening and game over. Starting a
new phase immediately discards messages queued for the previous phase; text never claims a
previous action is still happening. The last action stays during the end-turn pause; Passing the turn to [name] appears when the
camera glide begins. The first turn says [name]’s turn. CPU pre-roll does not insert
a fleeting deciding message before an automatic roll.

The die result appears as soon as it settles and remains for about one second while the token
stays still (Fast CPU scales this gameplay pause). For CPU rolls with a route choice, the
existing 1.1-second route preview supplies that beat; do not stack another die hold before it. The first walking step immediately shows moving.
Suit pickups and fees during movement overlay it for one second, regardless of repeated steps,
then return to moving. Same-action bursts use 0.8-second slots with at most six pending events;
the full history stays in the log. New actions supersede those overlays immediately. These text
reading slots are not Fast CPU-scaled. Identical current/pending text does not replay.

Generic waiting/deciding is a fallback, deferred for 1.2 seconds of quiet. Its quiet buffer and
an event’s one-second reading slot overlap rather than adding together. If another action starts
before that timer expires, the waiting message never appears. Actual player-choice prompts
remain immediate and discard stale announcements. Payment summaries announce once; detailed
log entries remain in history. Accepted trades announce before ownership/payment effects.

At normal speed the end-of-turn pause is 1 second, followed by a smooth 1.6-second camera glide
(previously about 0.6). The existing human/CPU introductory pauses remain 0.7/1.2 seconds, with
one additional second allowed for the glide on handoffs. The extra handoff does not apply to the
first turn or repeated turns by the same player. Fast CPU scales gameplay pacing as before;
reduced motion snaps the camera. Purchase/construction/buyout/renovation pre-payment pauses
are 0.5 seconds. Suit tiles skip the usual one-second landing pause and have no pickup pause;
visual effects still play immediately. Other decision delays stay unchanged.

The main menu is a single viewport with no page scrolling or overscroll. Keep top-corner Sound
and Menu and the version chip reachable. The title always sits above the actions; on short screens
(phones in landscape) it shrinks and the tagline is hidden. Fit the complete center group to the
available height when necessary, including Continue and the optional join-name field. Menu pop-ups
and their content retain their own scrolling behavior.

### Layered PNG board art

All static tile artwork uses PNG sprites: property tiers, special icons, suit icons, transport,
vacant land, square/hex shells and district borders, ownership flags, selection outlines, closed
shop shutters, scenery, roads and grass. Buildings and transport accents use explicit base/tint
layers; fixed-color artwork needs only a base. Change-of-suit combines a PNG ring with the
current suit PNG. Prices, labels, initials, highlights and movement remain driven by game state.
The Boon board sprite is a plain gold coin inside a green rounded burst, matching Boom’s
pink coin-burst badge. The coin is 30% smaller in diameter than the earlier up-arrow version;
the surrounding burst keeps its size, and the coin face has no arrow or emblem. `boon-v16/`
contains the active fixed-color base PNG; v15 is preserved. `BOON_SET = previous`
restores the older standalone coin, which remains preserved.
Existing paired Checkpoint/Circus/Motel artwork and all old art files are preserved. `ART_SET` in
`props.ts` selects the layered set or the classic assets and vector fallbacks. The UI Lab can
inspect bases, masks and recolored composites.

The warp icon is a flat, symmetrical four-point star pad on the tile floor, with equal height
and width and four equal-length arms. It has no pedestal, socket or upright crystal. Place the
pad beneath the token’s feet, with WARP above it, so the player appears to stand on the star. Side portals
use a fixed jeweled frame and two separate animated vortex PNG layers. `assets/transport-v13/`
contains aligned base/tint pairs for the earlier crystal and the portal components;
`assets/symbols-v22/` supplies the active painted floor star’s aligned base/tint pair; `warp-v14/` preserves the earlier pad. Matching link colors, bank gold and
unlinked grey are preserved. `TRANSPORT_SET = previous` restores the earlier artwork; all prior
files and tap/hover behavior remain available. Price Up, Taxi and Swap also have base-only PNG icons.

### Painted property buildings

All nineteen property/bank designs now use new toy-town PNG art matching the special-tile set:
five regular shops, three 3-Star Shops, four Circus tiers, Checkpoint, Balloonport, Tax Office,
Home, Estate Agency, Motel and Bank. The eighteen ownable designs have aligned transparent
base and grey tint layers; the fixed-color Bank has a base only. Artwork grows in scale and
grandeur across shop and Circus tiers. Ownership colors and all game rules remain unchanged.
Old PNGs and the earlier layered set remain intact. `PROPERTY_SET = 'previous'` restores the
previous property art independently of other board sprites; `ART_SET = 'classic'` restores the
original complete board artwork.

Every tile picture is sized by its visible drawing, not by its image frame (frames carry different
amounts of empty space), so all pictures stand on the same base line at matching sizes and stay
clear of the tile's border. Hex tiles narrow toward their top point, so their pictures are drawn
at 90% of the square size.

Random suit tiles (`randomSuit`, map glyph `J`) are in the builder’s Suits category, show custom painted freestanding four-suit artwork (`symbols-v22/random-suit-base.png`, fixed colors, no tint layer), and can supply every suit for board validation. They use the same immediate pickup, animation and log as ordinary suits. Wild cards do not count as held suits for this tile. Online protocol version 50 separates this rule from older clients.

### Fresh-match bank entrance

**Moving between menu screens** (main menu, game setup, board collection): the old screen's buttons and panels shrink away (180ms each, a little apart), then the new screen's pop up one after another with a small overshoot (380ms each, 40ms apart, only the first eight waiting their turn). The town scene behind them stays. Taps on the leaving screen are ignored. The main menu pops its buttons in this way whenever it opens. Reduced motion: screens just change.

After everyone readies up, a circle wipe takes the screen from setup to the game: black closes in from the edges to a circle in the middle over the setup screen (600ms), stays shut a moment (220ms), then opens again on a board centered on the bank (650ms); the players start jumping out as it opens. (Without the wipe, e.g. the UI Lab's plain Game opening, the board fades in over 500ms.) The initial board frame has no player sprites or HUD. A new `gameStart` effect uses a soft rising sweep and ascending bell chord, respecting Effects/mute preferences. Setup music fades out immediately; game music does not start during the board reveal or bank jumps.

Players emerge from the bank door in starting-turn order, 220ms apart, each with a 650ms arcing jump and a small-to-normal sprite scale. They settle into their normal bank slots, without changing logical positions, movement statistics or engine RNG. Token name plates remain hidden. After the last landing and a 180ms settling beat, game music begins and everyone **rolls for turn order**: the players hop out of their bunch at the bank into a row across it, in seat order (320ms), so each die can tumble right over its own player's head. The dice tumble for 1s and land; then under each die its player's place and name pop up in their color ("1st Rosa"), 260ms apart, and stay 900ms before the dice fade and the players hop back to their places at the bank. The turn order was already set when the game was made: the dice only show it, each a different number, highest first (picked from the game's starting random state without drawing from it, so every device online shows the same numbers and the game is unchanged). Then the info chip, toolbar and action bar fade/slide into view (520ms with 90ms offsets) while the **player cards arrive one by one as a list**, in turn order, sliding in from the right (420ms each, 140ms apart; the Stocks/Properties row last). With the cards set to Stack, they fold up into the stack 650ms after the last arrives, with the usual fold glide. The first engine turn starts only after that HUD entrance completes; the intro is not fast-CPU scaled.

Only fresh matches play this entrance, on host and guests (`StartInfo.opening`, presentation only). Saved resumes, rejoining and later turn resyncs show existing positions normally. Closing/replacing a game cancels waits and token animation before any music or engine turns can start afterward. Reduced motion shows all players and the HUD immediately without jumps, zooms or staggered slides; music still waits until all players are visible. UI Lab includes Game opening, Game opening (from setup) (with the circle wipe over a stand-in screen), gameStart and Game menu controls. The game menu offers no sound controls because the toolbar Music chip already owns them.

The Draw palette paints selection feedback with the exact shared `drawTileGlow` board renderer: gold tint, pulsing white outline, and two expanding rings in square/hex geometry. Its transparent overlay canvas has extra room for the rings, shares the artwork transform, and does not shift the selected art. Hover and keyboard focus use `tileShape` for the current grid instead of rectangular button backgrounds or outlines. Only the selected overlay animates, only while the pane is visible; pointer/focus changes repaint as needed, reduced motion gives a static outline, and closing/rebuilding the editor cancels pending work. UI Lab: Board builder: Draw.

The Draw panel’s Districts icon contains exactly three colors. On a hex grid, three equal inset pieces form a hexagon, with rounded corners and visible gaps between them. On a square grid, two rounded upper blocks sit above one wider rounded lower block, with matching gaps. The shared square/hex selection and hover feedback remains aligned around the icon. This affects only the brush icon; all twelve actual district colors remain available.

### Jackpot building tile

The Draw pane’s category formerly named Properties is now Buildings: Property, Districts and Jackpot. Jackpot (`jackpot`, map glyph `F`) is an unowned, non-property tile, with no district, price, construction or buyout. Passing it pays exactly `K.jackpotPass` = 10G from that player into that tile’s independent pot. No player receives this contribution, no boost/closure changes it, and there are no dividends or Boon/Boom commissions. Normal end-of-turn debt rules cover insufficient cash.

Stopping on Jackpot collects its entire current pot and resets it to zero; stopping does not also charge 10G. An empty pot gives nothing. All stopping transport arrivals can collect, including Cannon, Taxi, Balloonport, warps, venture movement and either participant in a swap. A portal arrival with movement remaining contributes 10G when passing instead of claiming the pot. Arrival handling prevents duplicate payouts. New matches start with empty pots; optional `Square.pot` survives game saves/reconnects and defaults to zero for older saves. Board files do not seed or carry a played game’s pot.

The cream/gold vault sprite is fixed-color (`jackpot-v21/jackpot-base.png`); the live pot amount is shown beneath it on both grids. Contributions animate from the passer to the tile, and payouts from the tile to the lander. Immediate money announcements avoid an extra landing pause; detailed clickable log entries remain without repeating the same action-bar message. CPU route scoring accounts for pass costs and pot rewards. Online protocol is 51. Existing maps remain unchanged; builders can add Jackpot to custom boards. UI Lab: Board builder: Buildings and Jackpot: pass and collect.

### Shared painted suit and effect symbols

`symbols-v22/` supplies blue Spade, red Heart, yellow Diamond and green Club sprites, the freestanding Random Suit shuffle (no card), the new purple/gold Suit Yourself card, a clean three-coin pink Boom burst, and a painted flat four-point Warp. Warp has equal visible width/height, no pedestal, a fixed cream rim and aligned grey tint layer for pair colors. Player cards and player pages use these same suits, Boom and the existing green Boon burst from v16; missing suits remain faint vector ghosts. All prior PNGs and vector fallbacks stay available through `SYMBOL_ART_SET = previous` in `props.ts`. No game rules change.

During a pop-up, hovering the stack may unfold it for reading only; card/chip taps and keyboard activation remain blocked, as do zoom controls. View board restores ordinary interaction. The layout is named Stack and uses overlapping cards as its icon; stored `smart` preferences remain compatible.

### Gain 10G and Lose 10G tiles

Two unowned special tiles are available in Draw → Specials on both square and hex boards: `gain` (blue plus-coin icon) and `loss` (red minus-coin icon). Stopping pays exactly `K.cashTile` (10G) from the bank to the player, or from the player to the bank, respectively. Passing does nothing. Every stopping transport arrival counts, including cannon, balloon, taxi, warp, venture movement and either participant in a swap; a portal exit only counts if no movement remains. Shared arrival handling prevents double payments when transport is followed by landing. These are public cash transfers, unaffected by shop fees, Boon/Boom, closure, share dividends or other multipliers. A loss uses ordinary debt handling if cash is insufficient. No venture card or extra decision is offered.

Both tiles save/export/import as ordinary board squares, with no owner, district or pot. Map glyphs are `+` and `-`. Existing default boards remain unchanged. Names, inspector descriptions, the Guide and activity log explain the fixed change; the log retains the landing root with a clickable money sub-entry. The action bar immediately announces one gain/loss result; sprites and floating money feedback show it on the board. Bots count the change only for stopping destinations. New fixed-color transparent PNGs are in `money-v23/`, with no tint layer or blue recoloring; the existing build converts them to lossless WebP. Earlier artwork is preserved. Online protocol 59 prevents mismatched clients from sharing a game. UI Lab: Gain and Lose tiles; Board builder: money tiles.
