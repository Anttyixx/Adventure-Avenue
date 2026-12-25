# Design guide: how Adventure Avenue's interface is designed and built

This guide is how the game's interface is designed: the look, **how to make design decisions**,
and a spec for **every element** (info chip, toolbar, action bar, side panels, pop-ups, cards,
board overlays and more), with code examples. The owner reviewed and approved this style; follow
it for every UI change, by any assistant.

How to use it:

1. Read **§1 The look** and **§2 How to make design decisions** before designing anything.
2. Find the element you are building in **§5 Screen elements** and follow its spec. If it is new,
   pick the closest existing element and adapt it; don't invent a new style.
3. Build it from the **§4 Components** and **§3 Foundations** (tokens, type, spacing).
4. Go through the **§12 Checklist**, then look at it in a browser on desktop and a landscape
   phone (844 × 390) before calling it done.

Where things live: CSS (all of it, one file) in `apps/client/src/style.css`, grouped by feature
with a comment heading each group; elements are built in TypeScript with `h()` from `ui/dom.ts`;
the board and anything on it is drawn on a canvas in `board.ts`. When this guide and the code
disagree, the code is what players see: fix whichever is wrong, and ask the owner if unsure. When
a change sets a new pattern, add it here in the same commit.

---

## 1. The look

A bright, cheerful **toy town** (green grass, cream tiles, pixel-art townsfolk, painted buildings)
under a layer of **dark navy glass** panels that float over it. The interface is calm, rounded and
compact. Color comes from meaning: **players** (each owns a color), **districts** (each a vivid
hue), **gold** (money, the main action, winning, "selected"). Motion is short and springy: things
grow from where they were, pop in from the middle, and glow or pulse only when they need attention.

The feel to aim for: _a polished mobile board game_. Chunky friendly headings, very readable small
text, generous but not wasteful spacing, every control obviously tappable, nothing that looks like
a default browser widget.

---

## 2. How to make design decisions

### 2.1 The process (do these in order)

1. **Name the job.** One sentence: _what does the player need to see or do here, and when?_
   ("While building, pick a district's starting price." / "Before rolling, choose to sell stock.")
2. **Pick the container** from the table in §2.2: where on screen does this live? This is the
   most important choice; most bad designs are the right content in the wrong container.
3. **Pick the controls** from the table in §2.3: what is the simplest control for this input?
4. **Set the hierarchy**: what is the one thing the eye should land on first? Make that the
   biggest (Lilita, larger size or gold); make labels small and muted; push secondary actions
   to ghost buttons or text links.
5. **Decide the motion**: how does it appear (morph / pop / rise / slide), and does anything need
   attention (nudge / glow)? Usually nothing does.
6. **Write the words** (§10): short, plain, name the action.
7. **Check it** in the browser at both sizes, with the checklist (§12).

### 2.2 Which container?

| The player needs to...                                                  | Use                                                                                             | Examples                                                               |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Make **this turn's** choice (2-6 options), or read what's happening now | **Action bar** (bottom center)                                                                  | Buy this shop?, Roll, choose a building, "Rosa is moving..."           |
| Pick a **square** on the board                                          | **Board highlight** (glowing squares) + action bar explaining it                                | Choose where to move, cannon target, invest in a shop                  |
| Edit **many settings** or a **long list** while still seeing the board  | **Side panel** (right edge, nonmodal)                                                           | Board settings, the selected tile's options, the Tiles pane            |
| Read or decide something **big**, with the board out of the way         | **Pop-up** (centered, dims the board)                                                           | Guide, menu, results                                                   |
| Make a choice that needs **a big view to choose from**                  | **Pop-up + action bar**: the view in a non-dimming pop-up, the choice in the bar                | Stock screen, venture board, arcade games, info pop-up                 |
| Answer a **yes/no** that can lose something                             | **Question pop-up** (small pop-up, Cancel + answer)                                             | Discard changes?, Delete district?, Quit game?                         |
| **Choose one of many things** that have pictures                        | **Card grid** in a pop-up                                                                       | New board templates                                                    |
| **Manage a list** of saved things                                       | **List rows** in a pop-up                                                                       | My boards                                                              |
| Be **told** something happened (no answer needed)                       | **Banner** (top center, fades) or the status line                                               | "Rosa's turn", "Bay Market stock up!"                                  |
| See **details on demand** about something on the board                  | **Tooltip**                                                                                     | Hovering/tapping a square                                              |
| Get to a **screen-wide tool** or info at any time                       | **Toolbar / info chip** (top corners)                                                           | Zoom, Game log, Menu (with the Guide), game name and goal              |
| Pick a **tool** in an editor                                            | **Tool rail** (icon buttons, left edge)                                                         | Select, Move, Pan, Draw, Erase                                         |
| Pick **one color/category** while doing something else                  | Use an action-bar color row for deliberate district painting; otherwise let **the game decide** | District painting in the action bar; warp/portal colors stay automatic |

Rules of thumb:

- **The action bar is for one decision at a time**, never a form. If it needs a scroll bar, a
  list of more than ~6 buttons, or more than one input, it belongs in a side panel or pop-up.
  (Example: Board settings used to be crammed into the action bar with a scrolling box; it now
  lives in a side panel and the action bar just says "Board settings · ready to play".)
- **Side panel vs pop-up:** if the player benefits from seeing the board change while they edit
  (prices on tiles updating, a selected tile), use a side panel. If the board is irrelevant or the
  content is wide (tables, charts, card grids), use a pop-up.
- **Never use the browser's own dialogs** (`alert`, `confirm`, `prompt`). Use a question pop-up.
- **Don't stack** pop-ups more than two deep (a question over a pop-up is fine).

### 2.3 Which control?

| Input                                           | Control                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------- |
| The main thing to do                            | One gold **main button** (`.btn.main`)                                      |
| Other options in the same decision              | Navy **buttons** (`.btn`) or **ghost** buttons for "no/skip"                |
| Destructive yes                                 | Red **no** button (`.btn.no`) inside a question pop-up                      |
| A small action next to content (delete, more)   | **Icon button** (`.ed-icon-btn`, 30 × 30, line icon)                        |
| A quiet secondary action under a value          | **Text link button** (`.ed-link-btn`, gold 11px bold)                       |
| "Add another" at the end of a list              | **Dashed add row** (`.ed-add`)                                              |
| Choose 1 of 2-4 modes                           | **Segmented pills** (`.seg` + `.seg-btn`)                                   |
| A number in a **list** (several per screen)     | **Stepper** (`ui/stepper.ts`: − value +, hold to repeat)                    |
| An amount from a short ordered list (None…All)  | The stepper look (`listStepper` in `ui/start.ts`), ends disabled            |
| One **big** amount (shares, investment, target) | **Digit picker** (`ui/digits.ts`)                                           |
| A name                                          | Text input; inside cards use the **inline-edit** style                      |
| A color                                         | Round **swatch** wrapping a hidden `<input type=color>`                     |
| A square on the board                           | **Board highlight** (`board.setChoices`)                                    |
| One of many pictured things                     | **Cards** (picture on top, title, one-line description)                     |
| A category while placing                        | District painting: action-bar color squares; otherwise decide automatically |
| Show that something needs fixing                | **Problem badge** (red / yellow) on it; list on select                      |

Never use: native-looking range sliders for money, free-typed numbers for money, dropdowns with
two options (use segmented pills), tiny ✕ glyphs as close buttons.

### 2.4 Hierarchy and density

- **One focal point per container.** In a district card it's the name; in a price row it's the
  gold value; in a pop-up it's the title then the main button.
- **Three text levels are enough:** title / value (Lilita, 16-22px, `--text` or gold), body
  (Atkinson 13-15px, `--text`), label (Atkinson 11-12px, `--muted`).
- **Section headings are small, not big:** 12px bold uppercase, letter-spacing 0.06em, muted
  ("BOARD", "DISTRICTS"), with an optional count on the right ("8 of 12").
- **Group with surfaces, not lines.** Related things share an inset box (`rgba(255,255,255,.05)`,
  radius 10). Use a 1px `--glass-line` divider only between major sections.
- **Compact by default.** Put pairs side by side (label left, value right; two-column fact grids).
  If a list row needs more than two lines on desktop, it's doing too much.
- **Fill the container.** Lists and menus span the full width of their pop-up; don't leave a
  dead column. Size pop-ups to their content (a menu is ~400px wide, not 760px).

### 2.5 Things to avoid (real mistakes that were fixed)

| Don't                                                                | Do                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| A form crammed into the action bar with its own scroll box           | A side panel; the action bar shows a one-line status                   |
| A big digit picker (Min/Max buttons, arrows) repeated in a list      | A compact stepper per row                                              |
| `confirm()` / `alert()`                                              | `ask(title, text, yes, danger)` question pop-up                        |
| Board thumbnails showing a tiny board in the corner of an empty grid | Thumbnails trimmed to the tiles (`boardThumb` does it) in a framed box |
| Names wrapping onto three lines in a list row                        | One line with ellipsis, details in a muted line below                  |
| Each panel styling its own headings differently                      | The shared side-panel head and section head                            |
| A menu narrower than its pop-up, leaving a blank strip               | Full-width rows; pop-up sized to the content                           |
| Twenty near-identical UI Lab buttons                                 | A few controls that open meaningful states                             |
| A link line that only arcs upward when tiles are side by side        | A bend at the middle, at right angles to the line (always an arc)      |
| Color pickers for things the game can decide (transport pair colors) | Let the game assign; show the result                                   |
| Content cut off in a hard line at a scroll area's edge               | A `scroll-fade` area (or one in `SCROLLERS`) inside the pop-up         |

---

## 3. Foundations

### 3.1 Color tokens (`:root` in `style.css`)

| Token          | Value                       | Use                                                                   |
| -------------- | --------------------------- | --------------------------------------------------------------------- |
| `--navy`       | `#101a33`                   | Page background behind everything                                     |
| `--navy-2`     | `#18244a`                   | Raised dark surfaces, `<option>` backgrounds                          |
| `--glass`      | `rgba(16, 26, 51, 0.82)`    | Floating panels; over the live board `rgba(31, 44, 57, .92)`, no blur |
| `--glass-line` | `rgba(255, 255, 255, 0.12)` | 1px borders on glass, ghost buttons, inputs, dividers                 |
| `--text`       | `#eef2ff`                   | Main text on dark                                                     |
| `--muted`      | `#a9b4d6`                   | Labels, captions, section headings, secondary text                    |
| `--accent`     | `#ffd166`                   | Gold: selected, focus outline, important numbers, top edges           |
| `--good`       | `#7cf29a`                   | Gains, rises, "complete" (e.g. a full 4/4 count)                      |
| `--bad`        | `#ff8a8a`                   | Losses, falls, problems, delete hover                                 |
| `--radius`     | `14px`                      | Glass panels                                                          |
| `--head`       | Lilita One                  | Display font                                                          |
| `--body`       | Atkinson Hyperlegible       | Text font                                                             |

Use tokens, not new literal colors, for anything on the dark interface. Meaning colors:

- **Player color** `--pc` (`PLAYER_COLORS`: red `#e5484d`, blue `#3e7bfa`, green `#30a46c`,
  purple `#a855f7`, orange `#f76b15`, magenta `#d6409f`; six for at most five players, so they can
  swap in game setup): that player's card edge, glow, dots, chips, owned tiles.
- **CPU level colors** (`.seat-level`, `.pv-cpu`, `--lv`): Easy green `#7cf29a`, Normal blue
  `#7fb2ff`, Hard orange `#ffa057`, Master purple `#d29bff`. The bot's **difficulty chip** in game
  setup takes the Ready chip's place and shape (pill, 2px border in `--lv` over a 14% tint, bold
  12px text in `--lv`, at least 70px wide) holding just the level's name. As a button it brightens on hover and presses in; for
  joined players it is a plain badge. On the player page the "Master CPU" tag uses the same
  colors (1px border), followed by the play style in muted 11px text.
- **Color swatches** (character picker in game setup, `.color-swatch`): 30px circles in the color
  with a 3px faint rim; the player's own has a white rim and a soft glow of its color; taken ones
  are at 35% with a white slash.
- **District color** `--dc` (set per board, ten defaults in `ui/editor-districts.ts`): district
  card edge, swatches and dots, tile borders.
- **Link color** `--lc`: a warp/portal pair's color (`transportColor()`; five colors, gold for
  bank links, grey `#9aa3b5` for unlinked).
- **Gold** = money, the main action, selected, focus. **Green/red** = gain/loss, good/problem.
- **Charts** use fixed color-blind-safe series colors (net worth: cash `#3987e5`, properties
  `#d95926`, stock `#199e70`), always with a legend; text never in the series color.

Pass a meaning color as a custom property on the element and use `var()` inside:

```ts
h('div', { class: 'ed-dcard', style: `--dc:${district.color}` }, ...)
```

```css
.ed-dcard {
  border-left: 4px solid var(--dc);
}
```

### 3.2 Surfaces (lighter = closer)

| Surface         | Value                                                                                                           | Where                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| HUD glass       | `--glass` (92% solid over the live board, never a blur), 1px `--glass-line`, shadow `0 8px 28px rgba(0,0,0,.3)` | Info chip, toolbar buttons, cards, action bar |
| Panel / pop-up  | `rgba(16, 26, 51, 0.94-0.97)` (more opaque: for reading)                                                        | Side panels, pop-ups                          |
| Inset box       | `rgba(255, 255, 255, 0.05)`; hover `0.07-0.12`                                                                  | Cards in panels, fact boxes, list rows        |
| Input           | `rgba(255, 255, 255, 0.08)` + `--glass-line` border                                                             | Text fields, selects                          |
| Dark well       | `rgba(0, 0, 0, 0.22)` + inset 1px `--glass-line` ring                                                           | Stepper track                                 |
| Backdrop        | `rgba(5, 10, 25, 0.45)`                                                                                         | Behind pop-ups                                |
| Gold tint       | `rgba(255, 209, 102, 0.16)` + inset 2px gold ring                                                               | Selected item in a grid/list                  |
| Good / bad tint | `rgba(124,242,154,.16)` / `rgba(255,138,138,.18)`                                                               | Count chips, problem rows                     |

### 3.3 Typography

| Font                                  | Use                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| **Lilita One** (`--head`), weight 400 | Titles, buttons, names, values and money, banners, badges, counts            |
| **Atkinson Hyperlegible** (`--body`)  | Sentences, labels, hints, tables, inputs, section headings (bold, uppercase) |

Lilita One has one weight: always `font: 400 <size> var(--head)`; never bold it.

| Size  | Use                                                                   |
| ----- | --------------------------------------------------------------------- |
| 10-11 | Tags, tiny captions, notes under a value ("Auto, by distance")        |
| 12    | Section headings (UPPERCASE, 0.06em, muted), field labels, sub-titles |
| 13    | Hints (`.hint`), small buttons, secondary rows                        |
| 14-15 | Body text in panels and pop-ups, inputs, the status line              |
| 16-17 | Buttons, list/menu item titles, card titles, stepper values           |
| 20-22 | Side panel and pop-up titles, big values                              |
| 26-30 | Banners, hero numbers                                                 |

Long names: one line, `overflow: hidden; white-space: nowrap; text-overflow: ellipsis`.
Paragraph line-height 1.35-1.45.

### 3.4 Spacing, radius, shadow

**Spacing scale (px):** 2, 4, 6, 8, 10, 12, 14, 16, 18. Common uses: 6 between buttons in a row,
8 between cards/list rows, 10-14 panel padding, 12-14 between sections (with a divider), 16-18
pop-up padding. Screen edge margin for HUD: 10px (phones: still 10, pop-ups ≥ 22px).

**Radius:** 999px pills (tags, chips, segmented pills, zoom chip, steppers, banners) · 50% dots,
swatches, round buttons · 3px progress bars, tiny swatches · 8px inputs, icon buttons, thumbnails ·
10px buttons, inset cards, list rows · 12px player cards, picture cards · 14px panels and pop-ups.

**Borders:** 1px `--glass-line` around glass and ghost things. Meaning is shown with a thicker
**single side**: 4px top edge (gold) on side panels, 4px left edge (`--dc`) on district cards,
5px top edge (`--pc`) on a player's pop-up, 5px left edge (`--pc`) on player cards. Selection is
an **inset ring** (`box-shadow: inset 0 0 0 2px var(--accent)`) so size never changes.

**Shadows:** `0 8px 28px rgba(0,0,0,.3)` floating panels · `0 12px 30px rgba(0,0,0,.35)` action
bar · `0 20px 60px rgba(0,0,0,.5)` big pop-ups. Glows use the meaning color with blur.

---

## 4. Components

Small reusable pieces. Several were first built for the board builder and carry an `ed-` prefix;
when you need one elsewhere, **move its CSS to a shared group and give it a neutral name** (e.g.
`.ed-icon-btn` → `.icon-btn`) instead of copying it.

### 4.1 Buttons

All `.btn`: Lilita 16px, radius 10, padding `9px 16px`, press `translateY(1px) scale(.98)`,
hover one shade lighter, disabled `opacity .4`.

**Buttons are flat: never a raised lip or drop edge.** The main button stands out with color
and a **glow** instead: `0 0 0 3px rgba(255,209,102,.28), 0 0 18px rgba(255,209,102,.55)`, the
same soft gold glow used for "can win" and selected things. It is the only button that glows, so
the glow means "this is the one". A red main answer (`.btn.no`) glows red, a green "ready" state
glows green, and disabled main buttons don't glow. Every main button (`.btn.main`, the action
bar's, Ready `.sb-go.main`, Resume `.gm-resume`) uses it.

| Class             | Look                                | Use                                                                       |
| ----------------- | ----------------------------------- | ------------------------------------------------------------------------- |
| `.btn`            | Navy `#2c3a6b` (hover `#3a4b86`)    | Ordinary options                                                          |
| `.btn.main`       | Gold gradient, dark text, gold glow | **The** main action (max one per group)                                   |
| `.btn.main.nudge` | + a small hop every ~2.6s           | Main action outside the action bar (automatic in `.modal` and `.results`) |
| `.btn.ghost`      | Transparent, 1px `--glass-line`     | Cancel, Skip, Close, secondary                                            |
| `.btn.no`         | Red gradient, white text            | Destructive or costly answer (Delete, Buy out)                            |
| `.btn.danger`     | Dark red                            | Destructive item in a menu (Quit game)                                    |
| `.btn.small`      | `6px 10px`, 13px                    | Toolbars, panel heads, rows                                               |
| `.btn.pic`        | Picture over a short name and price | Choosing pictured things in the action bar                                |

Order: main action **last in a row** (right) or **first in a stack**; Cancel/ghost before it. In
the action bar `Hud.prompt` puts the main button last by itself (`mainLast`). A button with a price
shows it as a **second, smaller line under its label** (`PromptButton.sub`, `buttonLabel` in
`ui/dom.ts`, `.btn.two` / `.bl`): "Buy" over "Price 391G", never the price in a box inside the
button. The turn's Roll / Ready to roll is the **big** main button (`big`: larger, a die before it).
Labels are short verbs: "Buy", "Link", "Use auto", "Delete". **Every pop-up and side panel closes
with a "Close" ghost button in its top-right corner**, never a bare ✕.

### 4.2 Icon button (`.ed-icon-btn`)

30 × 30, radius 8, transparent, `--muted` line icon 18px (stroke 1.8, round caps). Hover: red
tint + `--bad` for delete (use a neutral hover for non-destructive icons). Always an
`aria-label` and a `title`.

```ts
h(
  'button',
  { class: 'ed-icon-btn', 'aria-label': `Delete ${d.name}`, title: 'Delete district' },
  icon(TRASH),
);
```

Icons are simple 24 × 24 line paths (`icon(d)` in `ui/editor.ts`); no emoji, no icon fonts.

### 4.3 Text link button (`.ed-link-btn`)

Gold bold 11px text, no box, underline on hover. For a quiet action that belongs to a value
("Use auto" under a custom price). Hide it (`hidden`) when it doesn't apply rather than disable it.

### 4.4 Dashed add row (`.ed-add`)

Full width, 1px dashed `rgba(255,255,255,.25)`, radius 10, Lilita 15px "+ Add district". Ends a
list of cards; disappears when the list is full.

### 4.5 Pills, tags and count chips

- **Tag** (`.tag`): 10px, `1px 6px`, gold on gold tint ("Auto play"); red on red tint for bad.
- **Card effects** (`.pc-fx`, `.pc-motel`, on `.pc-side`): short-lived effects sit on the
  character, never in a row of the card. A hidden status effect on the player
  (`statusSparkles`: Boon or Boom, raised fees; on a team card, on either teammate; not closed
  shops, saved motel spaces or a promotion, which the board, the mini die and the hopping suits
  already show) is a soft radial glow behind the character (45% to 70%) plus nine 6px/4px sparkles
  rising 36px and fading, in the player's color (`--fx`): a near-white core (30% color) with a
  1.5px color ring and a color glow, so they show even on a card of the same color. They only say
  "something is on them"; the tooltip, glance and player page say what (reduced motion: still
  dots, no glow pulse). Saved motel spaces are a mini copy of the board's die (`miniDie` from `ui/teamdice.ts`: an SVG with the painted die sprite and round pips; navy pips, a larger red 1), 18px at the character's bottom right; it pops in. Use `miniDie` for any die smaller than about 30px; the HTML `dieFace` rounds its pips to whole pixels and stretches them when small.
- **Player glance** (`.pc-glance.glass`, `Hud.showGlance`): a 230px glass pop-up beside a player card, vertically centered on it on the left (above it when there is no room), with a 5px top border in the player's color. Head: a 34px face on a tinted rounded square, the name in Lilita 17px, "Lv 3 · Player" muted 12px. Rows: a 20px icon (board symbols for Boon/Boom, the mini die, 24px line icons otherwise) and 13px text, colored `--good`/`--bad` by whether the effect helps. Team cards (`.pc-glance.team`, 250px): two 30px faces side by side (4px apart, never overlapping) in the head with the team name and "Rosa & Milo", then a box per teammate (`.pg-mate`: 10px radius, 4% white; the one pointed at `--pc` 18%) with a 20px face, the name in Lilita 14px, the muted level line (one line, ellipsis) and that teammate's rows. Footer: a thin divider and "Click to view more info" (team: "Click a character to view more info") in gold Lilita 13px, centered. It is `pointer-events: none`, fades and slides 6px in (160ms; no motion when reduced). The character it belongs to brightens on hover with a drop-shadow in `--pc` and has a pointer cursor; only the character opens the player page.
- **Raised-fee mark:** on the board a green (`#1fa856`) up arrow with a white outline after the
  fee; in the tooltip a `.tt-up` pill ("▲ Increased", `--good` on a green tint) between the fee
  label and amount.
- **Count chip** (`.ed-count`): Lilita 12px, `1px 7px`, pill. Red tint when incomplete
  ("2/4"), **green tint when complete** ("4/4"). Use for any "n of required" count.
- **Chips** naming players/properties (log, trades): pill with a color edge or player color.
- **Trade suit row** (`.tx-suits`, team trades): all four suits bare (no containers, like player cards), spread evenly across the side and centered (`space-evenly`), 26px (22px on phones). `.tx-s.on` lifts 3px with a white glow (trades only; cards never glow); `.blocked` (the teammate has it) is grey and faded; `.none` is the empty outline. The Suit Yourself card leads the row (`.tx-s.wild`, the row goes `.tight`) and cycles 1, 2... all, then none on taps; its selected count is a white Lilita number on its bottom-right corner (`.tx-n`, none when 0).
- **Suit Yourself count** (`.wild-n`, player cards and pages): a plain white Lilita 10px number with a navy outline overlapping the card's bottom-right corner (no "x", no circle).

### 4.6 Segmented pills (`.seg` + `.seg-btn`)

A row of pill buttons with a `--glass-line` border; the chosen one is gold with dark text. Inside
a panel make them share the width (`flex: 1`). Use for 2-4 exclusive choices (Square / Hex,
Guide tabs, game setup options). Set `aria-pressed`.

### 4.7 Stepper (`ui/stepper.ts`)

A dark pill well: round − button, the value (Lilita 16px gold, tabular numbers, min 62px), round

- button. Click steps once; **holding repeats**, speeding up; keyboard Enter/Space steps once.
  Ends are disabled at min/max. `onStart` runs once per press (save an undo step there).

```ts
const price = stepper({
  value: 340,
  min: 80,
  max: 1970,
  step: 10,
  label: `${d.name} starting average`,
  onStart: snapshot,
  onChange(v) {
    d.startingValue = v;
    redraw();
  },
});
row.append(price.el);
```

### 4.8 Digit picker (`ui/digits.ts`)

Up/down arrows per digit plus Min/Max. The arrows are gold buttons with a dark triangle drawn by
CSS (`.dg-arrow.up` / `.down`, `::before` with a `clip-path`, at most 12 x 7px and 36% of the
button), so the arrow stays centered with room around it at any button size; never put a text
glyph in them. Only for **one big amount on its own** (buying shares,
investing, the target net worth). Never repeat it in a list.

### 4.9 Inputs

- Standard field: full width, `7px 10px`, radius 8, input surface, 14px; gold 2px focus outline.
  Label above it: 12px muted (`.ed-field > span`).
- **Inline-edit** (a name inside a card): looks like plain Lilita 16px text (transparent border and
  background) until hovered or focused, then shows the input surface.
- **Color swatch** (`.ed-swatch`): a 22px round dot in the color with an inset white ring; a hidden
  `<input type=color>` fills it, so clicking the dot opens the picker; focus ring on
  `:focus-within`.
- Selects only when there are 3+ options (else segmented pills); style with the input surface.

### 4.10 Inset box, facts and tables

- **Inset box**: `rgba(255,255,255,.05)`, radius 10, padding `10px 12px`. Groups a label + value +
  its actions (e.g. tile info "Leads to · The bank · Change link · Unlink").
- **Label/value row**: label 13px muted left, value Lilita 20-22px gold right.
- **Fact grid**: two columns of inset boxes, label small/muted, value bold.
- **Action-bar facts**: `question(text, [[label, value, 'big'?]])` from `ui/pick.ts`. Each fact
  chip keeps its own height (the row uses `align-items: center`, never stretching a chip to the
  gold ticket's height) with even padding (3px 9px; 1px 6px on phones), so its text sits centered.
- **Tables** reuse the stock screen's `.m-grid`: district swatch + name left, numbers right in
  Lilita, rows with nothing dimmed to 0.5, totals in a plain final row.

### 4.11 Thumbnails (`.ed-thumb` + `boardThumb`)

A fixed frame (radius 8, grass `#7fc25a` fill) with the board picture centered inside.
`boardThumb()` trims to the tiles, so a board never sits tiny in a corner. Tiles are marked so they
can be told apart (`TILE_LOOK` in `thumb.ts`): properties a light face (`#fffaf0`) with a thick
outline in the district color (17% of the tile; dashed for plots), other tiles a fill in their
art's main color with a centered letter or symbol in Lilita (62% of the tile; 78% for suit
symbols and arrows) or a tiny drawing; marks are skipped below 9px tiles. Card thumbnails fill the
card width at a fixed height (86px); list thumbnails are 112 × 64. Empty boards show "Empty grid".

### 4.12 Progress, icons and art

- Progress: 5px track `rgba(255,255,255,.12)`, fill in the meaning color, number beside it.
- Pixel art (characters, buildings) always `image-rendering: pixelated`, whole-number scales.
- Vector icons (suits, boon/boom, wild card) stay smooth; generated from canvas, never emoji.
- Money uses one painted gold coin (`assets/gold-coin.png`): amounts in text (`.coin`,
  `coinIconURL`) and on the canvas (`drawCoin`: board prices, flying and spilling coins). Its
  darker G must stay readable at small sizes. If the picture fails to load, `drawCoin` falls back
  to the drawn vector coin.
- Property pictures via `propIconURL` / `propertyIconURL` (owner color applied, grey unowned).

---

## 5. Screen elements

Each element: **purpose**, **placement**, **anatomy**, **spec**, **behavior**, then examples.

### 5.1 Info chip (top left) — "info bar"

- **Purpose:** what you're playing/editing, always visible.
- **Placement:** `top: 10px; left: 10px` (`.top-row`; the UI Lab puts its build chip `.lab-ver` to
  its right).
- **Anatomy (game):** gold Lilita title ("Adventure Avenue") · a muted goal pill · Room button
  online · the Info button at its end. **(builder):** "Board builder" · inline name input · save status
  ("Not saved yet" gold, "Saved" green) · "Board settings" small ghost button.
- **Spec:** `.info-chip.glass`, padding `5px 6px 5px 12px`, gap 6, 12px text, wraps if needed.
- **Behavior:** buttons in it turn **gold while their thing is open** (`aria-pressed="true"`).
- Keep it to one line on desktop; put nothing here that changes every second.

### 5.2 Toolbar (top right)

- **Purpose:** screen-wide tools.
- **Anatomy:** zoom chip (a pill showing "250%"; tap = reset zoom **and recenter**; its 2px border
  shows the zoom mode: grey `#8a93a8` free, blue `#4c9bff` auto, red `#e5484d` locked, via
  `data-mode`), then small
  buttons ("Game log", "Music", "☰ Menu"; builder: Undo, Save, gold "Test play", Menu).
- **Spec:** `.toolbar`, `top/right: 10px`, gap 6, buttons `.btn.small` on glass. Order: View
  board chip (only while a pop-up is up; pops in, gold "Back" while the pop-up is hidden), zoom
  chip, Game log, Music, Menu. The Guide is an item in the Menu pop-up (under Resume), not a toolbar
  button.
- **Rule:** at most one gold button here (the thing to do next, e.g. Test play).

### Music and sound pop-up

- **Job:** identify the current music and adjust audio without leaving the current screen.
- **Container:** anchored nonmodal `.snd-pop.glass`, right-aligned under its chip, 336px wide
  (up to viewport minus 16px), 14px radius, 12px padding, navy 96% background and the shared
  glass edge/blur/shadow. Clamp within 8px of the viewport, reposition on resize and scroll
  internally if needed. Use a 180ms pop-in; no backdrop wash or game pause.
- **Hierarchy:** gold Lilita 20px Music & sound heading and a round 30px Close button; an inset
  current-track card with a small muted uppercase label, Lilita 18px title and 12px scene/status.
  Four tiny gold level bars move only while audible. Keep track titles on one line with ellipsis
  and full title on hover. Muted/zero-volume/not-started/no-track states replace the scene line.
- **Controls:** an inset group with Music/Effects labels, gold percentages and rounded gold-filled
  range sliders (28px touch area, 18px thumb); a full-width navy mute toggle below. These are
  audio levels, not money controls. All instances share live settings. Slider changes unmute;
  Effects previews a coin sound on release. The in-game menu omits duplicate audio controls; the toolbar Music chip is the entry point.
- **Chip:** Music after Game log, before Menu; note icon with a desktop label, icon only on phones.
  Open chips have a gold inset edge; muted chips have a red icon. Menus/setup retain Sound labels.
- **Access:** dialog name, expanded/control state, labelled sliders with percentage value text,
  visible keyboard focus and a pressed mute toggle. Escape/Close returns focus to the chip;
  outside click and a second chip click dismiss. Audio-control keys never trigger turn shortcuts.
  Reduced motion removes pop-in and level animation.

### 5.3 Action bar (bottom center)

- **Purpose:** this moment's one decision, or what's happening now.
- **Placement:** centered on the whole window, `bottom: 16px`, never under the player cards.
  When the window is too narrow for a centered bar to have 520px (`AB_CENTER_MIN` in `hud.ts`)
  between the cards on both sides, the HUD gets `.ab-left` and the bar sits bottom left
  (14px from the edge, 8px on phones), using all the room up to the cards. With `.ab-left`, the
  pop-up layers (`.stock-layer`, `.venture-layer`, `.arcade-layer`, `.info-layer`) use
  `justify-items: start` with the same left gap, so pop-ups line up with the bar. `hud.ts` sets
  `--ask-free` (the room the bar takes at the bottom) so pop-ups can fill the height above it. Decide by window size
  only, never by the bar's content, so the bar does not jump between prompts. Safety net: if a
  centered bar's new options still overflow (or squeeze its question into a sliver), it moves
  bottom left for that question only; old content waving out is never measured.
- **Two modes:**
  - **Status line** (`.status`): one line, an icon for the kind of event, names in their colors,
    ellipsis when long. "Rosa is buying stocks...", "Board settings · 2 problems to fix".
  - **Options**: question on the left (or a `question()` fact strip), buttons on the right with
    the main one gold.
- **Status chip** (`.ab-chip`, `ui/status-chip.ts`): a separate element beside the bar (the bar
  clips while it morphs) that follows it each frame. On the status line it is a 30px circle in
  `--pc` (the current player's color) over the line's `.ab-slot`, holding the event's white icon
  (`kindIcon` kinds: glossy white painted sprites from `status-icons-v24/small/`, 72px copies of the
  256px source art; `ICON_SET = 'previous'` in `ui/log.ts` restores the line icons; the `crown`
  kind, gold `#d4a017`, is only for the win) with a small
  looping animation per kind (`abc-walk`, `abc-flip`, `abc-pop`, `abc-tilt`, `abc-rise`,
  `abc-spin`; painted arcade/effect icons rock with `abc-tilt` so their lighting stays put). Icon loops
  stay inside the chip (the icons fill about 23 of its 30px, so nothing grows past ~1.1x: the house
  and star hop and squash at most 1.08x, `abc-pop`; the change pop reaches 1.08x; the painted three
  dots are cut into one slice per dot that bounce in turn with the text's dots (`abc-dot`: the same
  timing as `ab-dot`, but 1.5px above and below the chip's middle so they stay centered); the painted die,
  drawn leaning 14°, shakes ±5° around upright three times, spins once, then rests, `abc-roll`, 2.6s), turn around the icon's middle and never slide it sideways (a slide plus a tilt reads as swinging from
  a corner); the same kind keeps its icon element so the loop never restarts. The UI Lab's Action bar
  tab has every kind on the status line and in the question tab, as the active player or watching.
  Names stay in the sentence. For a question
  (`hud.prompt(..., kind)`) it becomes a 34px tab on the bar's top-left corner (22px in, 16px on
  narrow bars, overlapping the border 6px, corners 14 14 14 4) holding the icon and the question
  in white Lilita 17px: up over 560ms (ease-out with an 8px lift past its spot), down over 520ms
  (ease-out, tracking the bar's live size so it never drifts). The tab always holds the question's
  heading: a plain line with options, a `question()`'s `.rich-title` or the building picker's
  `.bp-title` (moved out of the bar), or `prompt`'s `tab` argument for bars with no heading of
  their own (the stock bars, the trade watch bar). One line up to min(460px, 60vw), then it wraps
  (`.wrap`, two lines, taller tab). A question replacing another glides (520ms ease-out) to the
  new size. When the heading leaves the bar empty, the bar gets `.tab-only` (buttons side by side,
  centered); the bar's min-width is the tab + 40px, cleared during the resize (`minWidth: 0` in
  the morph's keyframes) so it never snaps wider. A plain line with no options is status-like:
  `.prompt-text.with-slot` puts an `.ab-slot` at its start and the chip stays round there; an
  instruction after an event passes that event as `prompt`'s `tab` ("You rolled 4." over "Pick where
  to stop."), and prompts address the player as "you", never by name. On the
  status line the chip keeps the slot's distance from the bar's live start edge while the bar resizes
  (the content is pinned at the end size; a centered bar's edge moves), stays 8px inside it, and glides
  when its slot jumps with no resize running. `abc-pop` squashes from the icon's feet
  (`transform-origin: 50% 100%`, ease-in-out) so it lands where it left, and every chip icon keeps
  `will-change: transform` so it doesn't shift a pixel when a loop pauses. While a
  pop-up darkens the screen the chip takes the bar's z-index, so it stays above the wash with it.
  A pop-up with its own stand-in bar (the info pop-up's `.info-bar` on player pages and while a
  property is shown on the board) takes the chip with `hud.coverBar(bar, title, kind, color)`
  (`StatusChip.cover`): it lifts up to be that bar's tab ("Player info", "Team info", "Shown on the
  board") and follows it every frame; game updates are kept and shown again on `coverBar(null)`.
  Arcade steps put their heading in the tab (`ArcadeStage.bar`, kind `arcade`) and the hint in the
  bar (`.aa-hint`, 15px). Trades name the trade in the tab; `.tx-end` holds only the buttons.
  `updateInsets` adds the tab's headroom (`StatusChip.headroom`). Reduced motion: no
  icon loops or pops.
- **Spec:** one container for both modes. Glass with a soft top light (a navy gradient and a 1px
  inner highlight); corners always 26px; it grows to fit its content (no fixed height): the
  one-line status line is 52px tall with its border, so it is a pill, and a question is a taller
  rounded box. 2px border in `--pc` (the deciding player's color) that glows softly in and out
  while waiting (`ab-glow`, 2.4s). Width = content (max 920px, no minimum). Padding 16px 20px 16px
  24px (status 10px 20px 10px 10px; phones 14px 16px), and nothing inside clips (the text box,
  facts and buttons have `overflow: visible`; too many buttons wrap to a new line instead of
  scrolling), so buttons, glows and every animation always keep clear space to the edge.
- **Motion:** morphs size between states (520ms, content laid out at its final size so text never
  jumps), with a bounce (`bounceFrames`, `BOUNCE` in `hud.ts`): it first winds up the other way by
  4% of the change (at 13% of the time), then goes 6% past its new size (at 70%) and settles back. Content changes as a bouncy wave (`waveIn` / `waveOut` in `hud.ts`): the old content
  is lifted out, pinned to the point the bar grows from (bottom middle, or bottom left), and
  lifts and fades away letter by letter (140ms each, a few ms apart); the new content rises in
  letter by letter and piece by piece (icon, coins, ticket, buttons each move whole: up from 6px
  and 85% with a small overshoot, 300ms each, at most 12ms apart, the whole wave within about
  0.35s). While the bar resizes the new wave waits 200ms, until the bar is nearly its new size,
  so nothing shows before there is room for it. Buttons pop in separately (from 60% with a bounce,
  340ms, 55ms apart) once the bar has nearly finished resizing (480ms), or straight after the text when
  it doesn't resize, and shrink away (170ms) when they leave. During a resize the new content is
  laid out at its final size and pinned exactly where it will end up (to the bar's bottom and the
  point it grows from), so it never moves or snaps. Money is turned into coins and the text split
  into letters before the bar measures its new size, since both change the text's width a little.
  After a choice the question waves out and the bar morphs straight to the next message
  (`clearAsk`); the status from before the question is never shown again
  (`StatusMessages.decision` clears it). The bar is never left sitting empty: if no new message
  arrives within 40ms (`ASK_EMPTY_HOLD`), it morphs to a fresh "Rosa's turn..." line
  (`turnStatus`) until the next real message replaces it. The fit check (`askOverflows`) measures pieces by layout, ignoring transforms, so a
  bounce or hop never counts as not fitting (which would blur the board and stack the buttons).
- **Pieces:** the main button is flat gold with the main button glow (see 4.1; 12px corners, a
  light sweeping across every 3.2s) and floats 4px up and down every 2.4s (`ab-float`, in place
  of the hop; off with reduced motion). Every gold button in any action bar does this by its CSS
  (`.prompt-center .btn.main:not(.no)`), so buttons a bar builds itself (Build, Propose, Accept,
  Buy / Sell shares, Invest, Continue, the info bar's Close) match the ones from `Hud.prompt`.
  Outside the action bar gold answers in pop-ups (`.modal`, `.results`) hop (`nudge`) instead. Every option sits in one row, side by side, with the main
  one last at the right end, and nothing divides them (space groups them). The price sits on the
  button as a second line (`sub`: "Price", "Cost", "Your bid", "Fee", "Starts at", "You gain");
  the one detail worth knowing goes in a small muted hint right beside the buttons (`ask(title,
hint)` in `ui/pick.ts`, `.q-hint`; bold parts with `bold()`, never HTML strings), never fact
  chips on the far side. Buying and buying out list two or three short facts there instead, one
  per line (`askFacts(title, rows)`, `.q-facts`: a muted 14px label, the amount in bold 15px on the
  right; `keepRow` gives "You keep", red when it is below zero). The main button is bigger than
  the options beside it (19px, 58px tall with a price line; the others 15px, 46px tall); phones
  15px / 12px. A red main button (`danger`, a buyout) has a white price line. Debt adds one red box before the hint (`.q-debt`: "YOU OWE" in small caps over the amount in
  white Lilita 28px, phones 21px; a red gradient with a 2px red border and a slow heartbeat,
  `q-debt-pulse` 1.8s, swelling 5% with a red ring spreading out; off with reduced motion). Equal
  choices (debt's Trade / Sell stock / Sell property, Coin Derby's Grab / Sprint) are plain
  buttons, neither gold. Button text is centered (`inline-flex`, centered both ways). A red
  button (`.btn.no`, e.g. Buy out) gives a short nervous shake every 2.8s (`ab-risk`: still most
  of the time, then a quick side-to-side wobble with a red flare), so a risky choice feels risky;
  off with reduced motion. Layout order (`chooseAskLayout` in `hud.ts`): buttons beside the
  question first, on every screen size; under it (`.ab-col`, side by side, centered) only if they
  would wrap, the title would be cut or the question squeezed; spread over the cards with the blur
  (`.ab-over`) only if even that doesn't fit. See Spec for the spacing rule. The status line's icon is round and pops in
  when the line changes, and a trailing "..." becomes three bouncing dots (`statusText` in
  `hud.ts`).
- **Do:** say what to do when the choice is on the board, in words about the choice ("Pick where to
  stop.", "Pick a rival's shop to buy out."), not "Tap a glowing square". Prompts say "pick", never
  "tap" ("Pick a tile to flip.", "Pick a building you want to renovate.").
- **Don't:** put forms, lists or scrolling areas here (→ side panel / pop-up).
- **Picker variant** (`.bp`, building on a vacant plot / renovating, `buildPrompt` in
  `ui/modals.ts`): when the choice is one of several pictured things and each needs explaining,
  use a two-column grid (`auto 260px`, gap 16; phones `auto 180px`). The question is a
  `.bp-title`, so it moves into the bar's tab. Left: the cards (`.bp-cards`) four across in
  same-size 80px columns (52px on phones, picture + price only). Right: the details panel
  (`.bp-panel`) with the picked or hovered card's details on top in a box (`.bp-det`: the `.m-card`
  look, 12px corners, a soft drop shadow, floating 3px up and down every 3s with `pc-float`, off
  with reduced motion; phones 6px 9px padding; `aria-live`:
  Lilita 18px name + gold price, then 14px "Rivals:"/"You:" lines with gold labels; renovating adds
  the cost's breakdown as a slim inset strip, `.bp-break`: "Price 200G + Swap 150G = 350G", the sum
  in gold; then a muted note, red when it can't be built) and Skip (ghost, 15px) / Build (gold, 19px,
  60px tall, "Pick one" under it, then the cost) filling the panel's width at the bottom
  (`grid-template-columns: 1fr 1.5fr`). The details area keeps one size: an invisible copy of every buildable building's details
  (`.bp-ghost`) sits in the same grid cell as the live details (`.bp-live`), so the bar is sized
  for the longest one and never grows when a card is picked. Before a pick it shows a muted hint,
  20px (phones 15px), centered in that area (`.bp-live.empty`), its lines balanced
  (`text-wrap: balance`, never one word alone on the last line). New
  the box pops in with the bar's wave as one piece (it is a wave unit, `WAVE_UNIT` in `hud.ts`), and each new set of details waves in letter by letter like the bar's other text (`waveText`, off with reduced motion). Cards:
  14px inset tiles with an even 1px hairline (selected: gold tint, 2px inset gold ring, a soft
  gold glow, lifted 3px; unavailable = greyscale picture and muted text, still selectable to read
  why); how many more of a building the board allows is a row of `K.buildingLimit` dots above
  the picture (filled gold = still free, red outlines when none are left). Cards join the bar's
  wave. Choosing is two steps (select, then the main button or a second tap on the card) so one
  stray tap never commits money. The bar lifts its height cap for it (`.prompt-center:has(.bp)`).

Example (TypeScript):

```ts
const yes = await hud.prompt(
  question('Upgrade your circus?', [
    ['Cost', fmt(300), 'big'],
    ['Fee when rivals land', '100G → 500G'],
  ]),
  [
    { label: 'Upgrade', value: true, main: true },
    { label: 'Not now', value: false, secondary: true },
  ],
  player.color,
);
```

### 5.3b Action panel (small screens)

- **Purpose:** on short screens a pop-up and a small action bar beside the player cards waste
  space and squeeze each other, so the bar **becomes** the pop-up.
- **When** (`hud.ts` `updateGrow`, `growScreen`): a pop-up that offers View board
  (`offerViewBoard`: the stock market, the venture board, the arcade games, a player's page) is
  up, the player isn't looking at the board, and the screen is 540px tall or less, or under
  1100px wide and under 700px tall (phones, 1024x640 tablets). Never on upright screens.
  Laptops and 1024x768 tablets and up keep the pop-up and bar apart. The UI Lab's "Growing bar on
  any screen" (`growTest`) forces it.
- **Anatomy:** `.ab-grow` (first child of the HUD, so the pop-up layers draw over it) is the
  backdrop: a 45% navy wash (`::before`, fading in over 400ms and out over 320ms, opacity only)
  over the frozen board; no blur (the panel covers nearly all of it, and a blur cost every frame
  of the motion). The panel is the action bar itself (`.hud.grown > .prompt-center`): 8px from the
  sides and bottom, 22px from the top (room for the tab), radius 18px, with the bar's navy
  gradient made solid (`--panel-bg`: the bar looks solid because it blurs what is behind, which
  the panel can't afford; at 94% the tiles would show through) and its 2px edge, its controls in one row along the bottom (no column layout, no
  stretching); `.stock-bar`'s summary card and `.aa`'s text sit left with the controls pushed right. The
  pop-up layer fills the frame above the bar (`--top-free` 38px, `--ask-free` from the bar) with
  its own box made transparent (no background, border or shadow); the stock pop-up drops its
  heading (the tab names it). The tab (`StatusChip.grow`) straddles the frame's top edge at the
  left (half above), widened to hold **View board** (`.ab-view`): a 26px chip like the toolbar's (navy glass pill
  over the tab, 2px light rim that turns gold on hover, white bold 12px words, a gold eye icon) on
  its right end; with no tab it sits alone on the frame's top edge. Looking at the board from the
  grown frame, the toolbar's Back chip hides (`.hud.peek-tab`) and the action bar holds Back
  instead (`.peek-bar`, `Hud.syncPeekBar`): a bar of its own standing in for the one under it
  (like a pop-up's stand-in bar; the tab keeps the pop-up's heading) with a note on the left
  (`.pk-note`: "Looking at the board" in Lilita 17px over a muted 13px line, "The venture card is
  hidden while you look around.") and the gold main button saying where it goes
  (`offerViewBoard`'s `back`: "Back to card", "Back to game", "Back to info", "Back to stocks";
  null when the bar has its own Back, as the stock deal's does). The player
  cards keep their stack's z-index inside `.cards-wrap` (`isolation: isolate`), so a front card
  never rises over the frame or a pop-up.
- **Motion:** status line → action bar → action panel are one morph, built like `morphAsk`.
  Growing or shrinking (`updateGrow` → `morphPanel`, `GROW_MS` 440ms and `SHRINK_MS` 420ms, with
  the bar's bounce, `bounceFrames`, kept inside the screen; the corners ease between 26px and 18px) pins the new content
  where it will sit (`.panel-content`, like `.ask-content`) and waves it in on the bar's timing
  (`ASK_WAVE_WAIT`, `ASK_BUTTONS_WAIT`) while the bar lands. While resizing the bar draws like the
  panel (`.panel-morph`: no blur, no glow, still shadow, over the player cards): the bar's blur
  and glow redrawn over a box that big every frame made shrinking stutter. A status line arriving
  mid-resize waits (`morphAsk` stands down while `panelAnim` runs) and eases in after. Growing waits for the pop-up to draw (`offerViewBoard` defers it a microtask, so
  the panel measures the real content): the old content is copied (`copyBar`) and waves out from
  where it stood (`leaveCopy`, an `.ask-leaving` layer), the bar animates its left, top, width and
  height from its old box to the new one while the new content waves in as it lands, the pop-up
  is cut to the growing panel (a `clip-path` on the same keyframes) while its pieces (`outUnits`, as
  below) pop in one by one once the panel is 90% open, in the order its edges passed them (bottom
  first), each hidden until its turn (`popInParts`: rise 10px with a little overshoot and fade in,
  560ms each, starting over 240ms, at most 12ms apart; `PART_IN_AT`, `PART_IN_SPREAD`,
  `PART_IN_MS`). A box split into its pieces that draws a background or border (the stock market's
  mini board frame) pops in just before the first of them, so it never stands empty.
  The pop-up's own opening animations are finished first, so the pieces are measured where they sit. Shrinking (View board, or the pop-up closing)
  swaps the pop-up for a still copy in a stand-in HUD (`ghostLayers`, `.hud.panel-ghost`, z-index 7
  over the panel, with the HUD's classes so the panel's styles still apply and its own CSS
  animations off; the real layer hides with `.panel-gone`) while the bar's content waves out. A
  frame in, the HUD leaves the panel's layout and the panel shrinks straight away (over the
  player cards: `.panel-morph` z-index 3, the tab above it at 8): left, top, width and height
  together on one direct path (only those blend in the keyframes; `.panel-moving` sets the other
  edges and limits out of the way). The copy is cut to the panel with a `clip-path` on the same
  keyframes, so the panel closes over it, and its pieces (`outUnits`: the biggest split into its
  children until about 30, rows and cards kept whole) shrink toward the bottom left and fade
  (170ms, ease-in) just before the panel's top or right edge reaches them (`popOutParts`). The bar's new content
  waves in once it is its size (text at 85% of the shrink, buttons at the end). The tab tracks
  the panel's top edge every frame (`StatusChip.grow`) and keeps the panel's heading through the
  whole close (`StatusChip.hold`; on the panel it ignores the status line), taking the game's
  heading when the shrink ends. The toolbar and the info chip slide up 70px and fade while it is
  grown and slide back after it shrinks. The board holds still (`BoardView.frozen`) while the
  panel is up and through its close until halfway through the shrink (`closeFreeze`); then the
  board draws again and its camera move starts. View board pops in with a spring after 300ms.
  Reduced motion: no animations.
- **Fitting:** `fitInLayer(box, min, grow)` may zoom a box _up_ to `grow` in the grown frame (the
  arcade games use 1.8); it watches the layer's size so it refits when the bar grows or shrinks.
- **Filling the frame** (`.hud.grown` rules in `style.css`): Coin Derby's paving stones grow with
  the screen width (`--cell` up to 46px) so the race runs across the frame; Lucky Wheel's wheel
  grows to 220px beside 420px of bet buttons; Lucky Reels puts its prize list in one column beside
  the reels; the venture board is as tall as the frame (4px edge); a player's page fills the
  frame, its Close button moving down to the bottom row, right of the player tabs (`.ib-close`). The stock market's and the properties' Close is full size (44px tall, like the bar's other main buttons).

### 5.4 Side panel (right edge) — Board settings, tile info, Tiles pane

- **Purpose:** edit settings or a list while the board stays visible and live.
- **Placement:** `top: 58px` (below the toolbar), `right: 10px`, width `min(320px, 100% - 96px)`
  (phones 270px); stops above the action bar; nonmodal (the board still works).
- **Anatomy:**
  1. **Head** (`sideHead(title, subtitle, onClose)`): Lilita 21px title, 12px muted subtitle
     ("Column 17 · Row 15"), "Close" ghost button right; 1px divider under it. Stays put.
  2. **Body** (`.ed-side-body`): scrolls; padding `10px 14px 14px`.
  3. **Sections** (`sideSection(title, aside, ...)`): uppercase muted heading + optional count
     right ("DISTRICTS · 8 of 12"); sections separated by a divider and 12-14px.
- **Spec:** `.ed-side.glass`, background `rgba(16,26,51,.94)`, **4px gold top edge**, slides in
  from the right (16px, 220ms).
- **Behavior:** Escape or Close closes it; the button that opened it is gold while open; keep the
  body's scroll position across re-renders.

```ts
panel.append(
  sideHead('Board settings', null, close),
  h(
    'div',
    { class: 'ed-side-body' },
    sideSection('Board', null, gridField, madeByField),
    sideSection('Districts', '8 of 12', hint, ...districtCards, addRow),
    sideSection('Ready to play', null, summary, okRow),
  ),
);
```

### 5.5 Cards inside panels — e.g. the district card

- **Anatomy:** inset box, radius 10, **4px left edge in the item's color**. Top row: color
  swatch · inline-edit name (flex 1) · count chip · icon button. Second row: label + muted note
  on the left, control (stepper) on the right.
- **Spec:** padding `8px 8px 8px 10px`, 6px between cards.
- **Example:** `● Brick Row ............ [4/4] 🗑` / `Starting average · Auto, by distance  [− 340G +]`
  (the 🗑 here stands for the trash line icon; never use the emoji).

### 5.6 Pop-up (centered)

- **Purpose:** read or decide something big; board out of the way.
- **Anatomy:** backdrop dim over everything; box with head (Lilita 20-28px title + "Close" ghost
  right, 12px gap below) and body that scrolls inside.
- **Spec:** `.modal`, background `rgba(16,26,51,.96)`, radius 14, padding `16px 18px 18px`, big
  shadow. Width by content: menus ~400px, standard 460px, wide 720-760px, extra-wide 980px.
  A player's pop-up gets a 5px top edge in `--pc`.
- **Motion:** pops in (scale .92 → 1, 220ms, slight overshoot), closes faster (160ms).
- **Behavior:** Escape, Close or clicking the backdrop closes it; **Escape only closes the top
  pop-up** (stop the event so nothing underneath reacts). Use `hud.modal()` in games; the builder
  has its own `modal()` with the same look.
- **Scrolling (every pop-up and the action panel):** whatever scrolls fades out at its top and
  bottom instead of being cut off in a hard line. `ui/scroll-fade.ts` does it for every area in
  its `SCROLLERS` list or with the `scroll-fade` class: a mask (`.sfade`) whose top and bottom
  fades reach up to 24px, each only while there is more to see that way (none at the top until
  you scroll down, none at the bottom at the end). A new scroll area must use one of those (dev
  builds warn about one that doesn't). Scroll an inner part, never the pop-up box itself: a box
  with its own background is left alone, as fading it would fade its frame too.

### 5.7 Question pop-up — `ask()`

- **Purpose:** confirm something that can lose work or change a lot.
- **Anatomy:** title as the question ("Delete Brick Row?"), one muted sentence saying what happens
  ("Its 4 properties will be removed from the board."), then **Cancel** (ghost) and the answer
  button named for the action ("Delete" red `.btn.no` when destructive, else gold "Switch").
- **Spec:** width ~380px; answer button focused on open; Escape/Cancel = no.

```ts
if (!(await ask(`Delete ${d.name}?`, 'Its 4 properties will be removed from the board.', 'Delete', true)))
  return;
```

### 5.8 Menu pop-up

- **Anatomy:** full-width rows (`.pop-menu-item`), each a Lilita 17px title + a 12px muted line
  saying what it does ("My boards — Open, export or delete boards saved on this device"). The
  "leave" item (Back to main menu) is set apart below with an outline instead of a fill.
- **Spec:** pop-up ~400px; rows padding `10px 14px`, radius 10, inset surface, 6px gap.
- Shared classes: `.pop-menu` (the list) and `.pop-menu-item` (a row) inside a `.modal`; used by
  the board builder's Menu and the main menu's Menu (What's new, Board editor, Credits). A
  "New" tag (`.tag`) can follow a row's title; the button that opens the menu carries the red
  "New" dot instead.
- **Game menu** (`.menu-modal`, `hud.buildMenu`): 330px wide, radius 22, near-opaque navy with a
  2px gold ring (`rgba(255,209,102,.7)`): it belongs to the game, not a player. Its own header
  (`.gm-head`, replacing the modal head): a pulsing gold pause mark (`.gm-pause`, only while the
  game is paused), "Game paused" in Lilita 21px with a 12px muted line "Round N · ● Name's turn"
  (`.gm-dot` in the player's color), and a 30px round × (`.gm-close`). Rows (`gmRow`, 48px):
  a 30px icon tile (radius 9; Guide purple, Auto play teal, Fast CPU orange, Full screen blue,
  Quit a faint red with a red icon and red name), a Lilita 16px name and an 11px muted line.
  Switch rows (`.gm-toggle`) end in a 38x22 pill switch whose knob slides right and turns the
  track green. One gold highlight (`.gm-hl`) slides to the row under the pointer or focus. Rows
  slide in 8px from the left, 60ms apart, on open. **Resume** (`.gm-resume`) is a full-width
  flat gold main button (gradient, the main button glow, a shine sweep every 4s) at the bottom.
  Phones (`max-height: 500px`): 40px rows and smaller icon tiles so it fits.

### 5.9 Card grid pop-up (choose one of many pictured things)

- **Anatomy:** grid `repeat(auto-fill, minmax(160px, 1fr))`, gap 8; each card: thumbnail (full
  width, 86px), Lilita 16px title, 12px muted one-line description.
- **Behavior:** hover lifts 2px and brightens; the whole card is the button.
- **Example:** New board (Starter loop, Lakeside, Copy of Town...).

### 5.10 List rows pop-up (manage saved things)

- **Anatomy per row:** thumbnail 112 × 64 · name (Lilita 17px, one line, ellipsis) over a muted
  detail line ("50 tiles · saved 11/2/2026 · open now") · actions right: gold "Open", ghost
  "Export", trash icon button. The current item has a gold inset ring.
- **Phones:** drop secondary text buttons (keep Open and the icon).

### 5.11 Tool rail (builder, left edge)

- **Anatomy:** glass column of 44px icon buttons (24px line icons), vertically centered, 10px from
  the left: Select (arrow), Move (tile with outward arrows), Pan (four arrows), Draw (pencil), Erase (eraser).
- **States:** active = gold fill with an inset light ring; name appears to the right on hover or
  focus. The action bar always explains the active tool in words.

### 5.12 Tiles pane (builder)

- A side panel (§5.4) titled "Tiles" with the hint "Pick one, then click or drag on the board";
  groups (LAYOUT with the Blank placeholder, BUILDINGS, SUITS, SPECIALS, TRANSPORT) use section
  headings; tiles are the game's own
  tile art in a two-column grid. The chosen tile glows like a game choice (pulsing white outline
  in a gold glow + white rings spreading out, painted by the same `drawTileGlow` renderer as the board).
  Shown only while placing.

- **View chip** (`.ed-view-chip`, first in the toolbar): "View: Normal" / "View: Tile types",
  gold outline and text when on. The tile-type view is a planning aid: solid fills by kind
  (`TILE_TYPE_COLORS`), district borders with a white ring inside, no pictures, and a glass key
  (`.ed-legend`: 12px swatches and names, 12px bold) under the info chip while it is on.

### 5.13 Problem badges and lists

- **Where:** on the thing with the problem (a tile's top-right corner) and, with a count, on the
  button that opens the full list (Board settings). Red = can't continue until fixed; yellow =
  worth fixing, still works. A number when it's meaningful ("2" properties missing), else "!".
- **On select:** the thing's own problems are listed first in its panel (red/yellow rows, worst
  first, one plain sentence each saying how to fix it).
- **In the full list:** errors first; rows tied to a thing are clickable (they select it and move
  the view to it).
- **District painting:** Draw → Buildings → Districts shows all twelve rounded color squares centered in the action bar. Keep full colors visible; selected gets a gold outline, and accessible names/tooltips include district name and count. Do not color new properties automatically. Painting the fifth unassigns the oldest member without deleting tiles. Warp/portal link colors remain automatic.

### 5.14 Player cards (bottom right)

- Glass card, radius 12, **2px border in `--pc` all the way round** (every card) and the player's
  color fading in from behind the character (55%) to navy under the numbers (UI refresh, Option K);
  whole character sprite left; name (Lilita)
  - level badge + suits on top; progress bar; cash (coin) bottom-left, rank badge + net worth
    bottom-right. Active player: the card slides out 12px, floats 3px up and down (`pc-float`,
    2.2s, on the separate `translate` property so it adds to the stack's transforms) and a soft
    gold glow breathes just outside its border (`::after`). Small motions on change: the goal bar
    glides to its new length with a light sweep (700ms), a newly collected suit pops, a changed
    rank bumps, the cash flashes green or red as it counts. Money changes pop out
    beside the card ("+120G" green / "-50G" red). Can win: net worth and portrait pulse gold.
    Pointing at the character shows the player glance; clicking the character opens that player's page in the info pop-up.
- **Width (one for all cards):** `.cards-wrap` is `clamp(--cards-min, --cards-fit, --cards-max)`
  (computers 252-336px, phones 236-312px, layout pixels before the zoom). `hud.ts`
  `fitCardWidth` (after every `renderCards`, and once fonts load) sets `--cards-fit` to what the
  card with the most to show needs: each top row (`.pc-top`; Partners `.pc-mate` rows) and money
  row measured at natural width (a name's full text from its `.name-run`, other parts as drawn,
  plus the row's gaps and 8px of air), using `offsetWidth` so zoom and stack transforms don't
  count. The top row never wraps: a name too long for the maximum shrinks its box and slides
  (`.name-fit`). If something new joins a card's row, it is measured the same way; keep every
  part but the names a fixed size.
- **One design at every size:** the card is built once, at its computer size (up to 336px wide, shown
  10% bigger there with `zoom: 1.1`). Phones and short screens (`max-height: 500px`,
  `max-width: 760px`) show the very same card scaled down as a whole (`--card-zoom` 0.72 on
  `.cards-wrap`, up to 312px wide; `.cards-bar` undoes it so the chips keep their size), never their own font sizes,
  rows or icon sizes, so the coin always matches the cash and the layout never changes. Too
  little room still shrinks the cards further (`fitCards`).
- **Chips under the cards** (`.cards-bar` of `.cards-chip.glass`): one row, right-aligned, 5px
  apart: Stocks (hidden on Easy rules), Properties, then the layout chip (`.cards-mode-chip`). Glass
  pills with a 2px border (one step thicker than the glass default), Nunito 700 12px, padding 2px 9px; hover gives a gold border; `.on` (its pop-up is open) is
  gold with dark text, like the Info button; focus shows a gold ring.
- **Card layouts** (`.cards-wrap.collapsed`, `hud.setCardsMode`): the layout chip shows only the
  current layout as a 14px stroked SVG icon only (the name is its tooltip and aria-label), List (three bars) or Stack (three overlapping cards); a tap switches to the other one (`CARDS_MODES` in `hud.ts`).
  Collapsed (Stack), every card shares one grid cell (`grid-area: var(--row) / 1`, with
  `--stack-n` x 7px of room above for the peeking cards); the active card is in front
  and the others sit behind by turn order (`--d` = depth), each 7px higher and 5% narrower, filled
  with their `--pc` and their contents hidden (3 show, deeper ones fade out). Back cards use
  `contain: size` and stretch to the front card’s grid row: hidden status content never sizes
  the stack. Opening or popping removes containment and restores natural card height. Folding/unfolding (`setCardsCollapsed`): each card glides from
  where it was to its new place, matched at its top middle (`.pcard` `transform-origin: 50% 0`,
  `T.cardStack` 504ms, `T.cardStackStagger` 26ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`; `hud.glide`, the
  one motion for the layout chip, opening a stack for a moment and smart pop-outs), with the cards' own
  transform transitions off meanwhile (`.cards-wrap.stacking`). The chips remain anchored below the bottom card, with no translation animation
  while the cards fold, unfold or pop out. Interrupted glides resolve to the intended depth
  transform, with a generation guard preventing cancelled glides from ending a newer one. Turn change: the old front card
  drops 55% of its height (ease-in), goes behind the stack, then rises into its back place
  (ease-out; `T.cardCycle` 750ms, Web Animations), while the rest ease forward (0.4s). Behind cards are `inert`.
  Opening a stack (`openStack` / `closeStack`, `hud.stacked`): a click or tap on `.cards` (the
  front card or the strips) unfolds it to the list with the same glide for `T.stackOpen` (3s); a
  mouse `pointerenter` keeps it open until `pointerleave` (taking over a tap's timer). Cards open
  the info pop-up only while the cards aren't stacked; the layout chip doesn't change.
  Smart: a card behind the front one (never the active player's) whose cash or net worth changes
  gets `.popped`
  (`popCard`): it takes a row of its own above the stack (`--row` 1, 2... in turn order, the stack
  on the next row) with its contents showing, and goes back `T.cardPop` (2.8s) after its last
  change; its count-up and money chip start `T.cardStack` later, once it has arrived. Rising out
  and going back glide every card from where it was (`glide`, `T.cardStack`), once per update
  however many cards changed; a card already running its own move (the old front card's drop to
  the back) is left to finish it. The pattern for any stack of
  same-shaped cards where only the front one matters.

### 5.15 Info pop-up (pop-up + action bar)

- **Refreshed look (UI refresh, P1):** 22px corners, a soft top light, and an even edge all the way
  round: a 2px ring in the player's color with a faint glow on a player's page, the thin glass line
  on Game info, the stock market and the properties (no top edge). Opening: the pop-up rises 30px
  with a little overshoot (320ms), its parts rise in 40ms apart and the net worth ring spins in
  and draws its parts (`riseIn` in `info.ts`, `.pv-donut.drawing`). No one-sided edges inside:
  property rows are inset tiles with a hairline, the district shown as a 2px ring round the
  building's picture. Player page net worth: the ring (140px, 104px on phones) has the net worth
  in the middle (a part's share on hover); Cash / Properties (count) / Stock (shares) are inset rows
  beside it (min 190px), dropping under the ring when the column is narrower (`.pv-mix` wraps;
  the first column is at least 340px, so nothing runs into the next column);
  three quick facts below (`.pv-quick`): to the goal, suits held, lead over 2nd (green) or behind
  1st (red). Closing: its parts tuck away last first while the pop-up lifts a touch, then sinks
  and shrinks (`POP_OUT`). Every dialog (`hud.modal`) opens with the same rise (`pop-rise`) and
  closes with `POP_OUT` as its backdrop fades; the screen unlocks as soon as closing starts.
  The action bar's wave ends each piece at its own opacity, so disabled buttons and sold-out
  building cards are dim from the moment they appear.

- **Info button** (`.info-btn`): a pill at the end of the info chip, an "i" in a white outlined circle and "Info";
  gold (`.on`) while the Game info pop-up is open. The Stocks and Properties chips under the player
  cards open the stock market and properties pop-ups the same way (5.14).
- **Pop-up lock** (`hud.updateLock`, `.hud.locked`, `board.locked`): while any pop-up layer has
  content (info, stock, venture, arcade, or a `.modal-wrap` dialog) and View board isn't peeking,
  `pointer-events: none` on the top-left chips, the zoom chip and the player cards with their chips,
  and the board ignores hover, taps, wheel and pinches (glowing squares of a choice stay
  pickable). The action bar and the toolbar's View board, Game log, Music and Menu stay live. Use
  this for every new pop-up: put it in one of those layers so the lock follows it. Mouse movement over the visible card region can still unfold the stack through the backdrop, except behind a dark tint (`Hud.tinted`: a `.modal-wrap` dialog or an `.over-cards` layer, whose wash takes `pointer-events: auto`), where nothing behind reacts, not even hover. It never highlights board tokens or enables card/chip clicks or keyboard activation; moving away folds it. Clicks on locked cards must not dismiss the pop-up behind them.
- **Pop-up** (`.info-layer > .modal.info-pop`): one width (up to 1,000px). Game and Stocks take
  the height they need (max 640px); player pages (`.player`) all share one fixed height (400px;
  phones fill the free area; with three columns the properties list `.pv-props` scrolls inside
  its column, scroll bar hidden) so flipping between players never resizes it; page changes ease the
  height (320ms); pages scroll inside. 5px top
  edge (gold; the player's `--pc` on a player page, fading between). Filled **Close** button (`.btn
small`, 14px) in the top right (`.info-close`; `.pv-close` elsewhere), with a soft halo in the
  pop-up's color (`box-shadow: 0 0 14px 10px`) so content scrolling under it fades out. Player and
  team pages scroll right to the pop-up's top and bottom edges (`.pv-body` negative margins) and
  fade out over 26px there (`mask-image`), instead of being cut at the padding. Lined up with the action bar (centered, or on the left), and never moved to dodge the cards:
  covering them darkens the screen behind (`blurOverCards`: a navy wash, no blur);
  non-dimming, only the box catches clicks; opening/closing motion as for the stock market. Page
  changes pop: the old page's parts (`popParts`: head, sections, map, shop cards, table) shrink
  to 0.82 and fade (136ms, 16ms apart), the box morphs its height (235ms), then the new parts pop
  in (0.82 → 1.03 → 1, 253ms, 27ms apart). Scrolling areas keep 6px of room inside their edges
  (`.info-scroll`, the property list's right side) so popping and hovered parts are never clipped. Player pages: columns 26px apart (rows 18px),
  sections 16px apart, the first column at least 300px; a container query keeps the top-right
  heading (or the name, single column) 70px clear of Back.
- **Action bar:** (Small screens: the stock market and the properties grow the action panel with no
  View board on its tab, `offerViewBoard(..., chip = false)`; finding a property there peeks at the
  board with `hud.setPeek(true, note)`, the Back bar naming it.) Game info and the stock market leave the real bar showing
  (`.hud.info-plain`, `InfoPopup.syncBar`) and offer no View board chip: View board is only for
  pop-ups that can't be closed until a choice is made. Player pages (and finding a property) use a
  stand-in `.prompt-center.info-bar` over the real bar (`.hud.info-open` hides the real one and
  any stock/venture/arcade layer) with pill tabs (`.ib-tab`, 2px border, gold when on), one per player (`.ib-player`: portrait + name, border and fill in `--pc`;
  portrait only on phones, and anywhere the chips don't all fit the bar's widest size:
  `info.ts` `fitTabs` adds `.compact`, rechecked as the bar resizes). It morphs out of the real bar's size on opening (300ms, tabs fade in
  after 120ms) and back into it on closing (tabs fade out first; then the real bar shows underneath while the
  stand-in fades out over it, and the pop-up stays hidden once its closing motion ends, so nothing
  blinks).
- **Finding a property** (`InfoPopup.showOnBoard`): the box sinks away, `board.overviewHold` +
  `board.focusSquare` (auto zoom; zooming recenters on the square) + `board.spot`, and the bar
  morphs (`swapBar`, 260ms) into `.ib-note` (name, owner) and a gold "Back to info"; no timer.
- **Pages:** Game (how to win and a facts grid at 14-17px; standings as `.pcard.info-pcard`
  cards, the game screen's player card markup, in a ~320px column); Properties (rounded player
  chips `.info-owner` pinned above the scroll area (`.info-fade` masks the top 20px), 2px `--pc`
  border and tint, name in Lilita over "N properties · worth X"; tap to pick: `.on` glows white +
  `--pc`, other chips fade, `.picked` cards' art glows in `--pc` and `.faded` cards drop to 30%; then the
  districts wrapped as many to a row as fit, centered (`.info-props`, flex). Each district is one
  panel styled like a player card and only as wide as its four properties (`.pv-pgroup`: 12px
  radius, a uniform 2px `--dc` border, 12px padding all round (room for an owner's sprite past the
  last property), a `--dc` 24% wash fading out by 70% over `--glass`, its name inside along the
  top); its properties sit side by side in 60px columns 24px apart (20px where two panels would
  not fit; the page's side padding is 10px) with no box, line or edge of their own: 60px art (hover: a white drop-shadow glow on the art; `.chosen`, the one
  read about in the action bar: a gold `--accent` glow), owned properties `.pv-card.owned-by` with
  the owner's whole sprite (`.pv-card-who`, `bodyURL`, 34px tall) at the art's bottom right,
  overlapping it a little, with a soft `--pc` drop shadow; unowned cards `.unowned` dimmed to 55%
  with "For sale"; an empty plot shows the grey vacant plot art, drawn at 52px (`.pv-plot`, nudged
  2px left) so it looks the size of the shops, over "For sale" and "–" with a coin). The page always takes over the
  action bar (the stand-in morphs out of it on opening; tab "Property info"): a muted line ("Every
  property on the board. Tap one to see more about it.") and Close at its right end. On big
  screens the pop-up sits higher (150px below it) so the bar can grow taller. Tapping a property
  puts it in the bar (`InfoPopup.choose`, the tab turns the owner's color): `.ib-prop` (60px art;
  name in Lilita, kind · owner, district dot · "N of 4 owned"), `.ib-stats` (Rent / Value or
  Price / Max value: 11px muted uppercase label over Lilita 17px), then ghost Back and main View;
  Stocks (`marketView(..., { split: true })`);
  a player (`playerOverview`: three columns. First: the head (sprite, name + CPU tag,
  level/rank/suits, net worth in Lilita 26px at the right; the head wraps, so on a narrow page
  the net worth drops below the name instead of squeezing it; the sprite sits in `.pv-avatar`, which
  carries the player card's effect sparkles `.pc-fx` bigger: 7px/5px particles rising 56px via
  `--rise`), the effect tiles (`.pv-effects`: a grid of tiles min 150px, 6px apart; `.pv-effect`:
  12px radius, white 5% with a 1px inset hairline, a 30px icon square (9px radius) on `--tone` 18%
  in `--tone` (`--good`, `--bad`, gold `#ffc23d` for Boom, else `--pc`), the name in Lilita 14px
  with a 12px muted clock `.pv-effect-turn` for until-next-turn effects, the detail muted 11px;
  both one line with ellipsis), an 8px goal bar (`.pv-goal`;
  hover/focus pops a `.pv-tip` with the percentage and what is left), a muted "Next promotion
  pays" line, then the ring chart. Second: properties as a one-column list (`.pv-row`: 4px
  district left edge, 40px building art on the left, then the kind in bold over the district with
  its dot, and "Rent" (gold Lilita) over "Value" on the right; hover nudges it 2px; click to find
  it on the board). Third: the shares table, starting 16px
  lower so its heading sits beside Back).

### 5.16 Banner

- A pill near the top center: Lilita 26px on a dark glass gradient, with a 2px ring in the
  meaning color (`--bc`, as a box-shadow). It pops in with a small overshoot (`banner-in`) and
  rises and shrinks a little as it fades out. One short line: "Rosa's turn", "Bay Market stock
  up! 12G → 14G". There is no banner for a new round.
- **Turn banner** (`.banner.turn`): taller (80px; 60px on phones) with Lilita 32px (23px on
  phones). The player's full-body character (`.banner-char`, 48x56; 36x40 on phones) stands fully
  inside at the left end, at least 10px from the ring on every side, over a soft wash of their color, and hops up from below the edge just
  after the pill lands (`banner-hop`, clipped by the pill, so nothing pokes out); the ring is the
  player's color. Reduced motion: no pop or hop.
- Banners stack in a column (8px apart). When one leaves, the ones still showing glide up into
  its place (`hud.dropBanner`: `T.bannerShift` 360ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`, on
  `translate` so it doesn't fight the rise-in or fade-out) instead of jumping there.

### 5.17 Tooltip

- Glass box near the pointer (kept on screen), 220-280px, **5px top edge in the district color**.
- **Head** (`.tt-head`): a 56px picture of the tile drawn with `paintSquare` (`.tt-pic`), then the
  name (Lilita 15px, no price) and the owner pill (player color + portrait) or a muted "For sale"
  pill (`.tt-owner.free`).
- **Headline number** (`.tt-hero`): one gold Lilita 22px amount on a faint gold panel with a muted
  label: the Fee when owned (muted and struck through when closed), the Price when for sale.
- **Lines** (`.tt-lines`): muted label left, bold amount right (Value, Max value, Buyout, Stock).
  Never repeat a number: a shop for sale shows only its price.
- Then a plain sentence (`.tt-info`: what a building or special square does) and the district strip.

Partners teams: under the owner chip (the buyer's face and name), `.tt-control` names the team that controls the shop ("Red Team controls it", 12px bold muted, an 8px dot in the team color). United teams keep the one team chip (both faces and the team name).

### 5.17b Board tiles (canvas)

- Property tiles use the same two spots (`drawSquare` in `board.ts`): pictures stand on one base
  line (property and building art is bottom-aligned at `artY + 23`) and the price or fee is
  centered on one text line (`textY`). **Special tiles have no text**: their picture is centered on
  the tile by its visible part (`drawPropCentered`, about 66 x 66; the bank 76 x 64). The
  owner's initial badge sits in the same spot on every property (`x + 22, y + 14` from the art).
  Everything keeps at least 5px clear of the border's inner edge (art at most ~59 x 45, text 15px).
  `drawProp` fits each image's visible part (its alpha bounding box, `contentBox` in `props.ts`),
  never the frame, so sprites with uneven padding line up. Hex tiles draw their pictures at
  `HEX_ART` (90%) around the base line, clear of the slanted top edges.
- Sprites must never be clipped: check new art for straight cuts at the image edge (the old Boom
  burst had them; `boom-v17/` replaces it).
- **Rides** (`travel-art.ts`, drawn by `BoardView.travel`): each way of jumping to a square has its Balloon rides use `balloon-v18/` base/tint art, with a recolored canopy, cream panels and warm wicker basket. Keep the rider visible in the open suspension gap and anchor the basket rim at their waist. Boarding uses a 5% larger basket: the player steps in over the first 18% of the ride, shrinking to 62% size, then hops out and returns to full size during the final 18%, after landing. Reduced motion skips the ride.
  own look (warp beam, portal vortex, cannon smoke and tumbling arc, taxi with the rider's color on
  the roof, hot-air balloon in the player's color, swap trails in both players' colors, venture
  gold stars). New rides follow the same pattern: a token pose plus short-lived world effects.

Trade bar (`ui/pick.ts`, `.trade-bar`): two side cards (`.tx-side`: inset 5% white, radius 10, 4px left edge in `--pc`) with a 20px muted two-arrow line icon between them (`.tx-swap`), then `.tx-end`: a section heading (12px bold uppercase muted: "Trade", "Team trade", "Counter-offer", "Kai's offer") over `.tb-btns`. A side: head (30px face on a 40% `--pc` rounded square like the player glance, the label in Lilita 16px, the side's worth in Lilita 15px gold), a line with the shared stepper for cash (`ui/stepper.ts`, 50G steps; never a typed amount) (team trades put the suit row, `.tx-suits`, between the head and the cash line), then properties as chips (`.tx-chip`: 28px pill, 4px `--dc` left edge, property picture, bold 13px short name, gold Lilita value; editable ones hover `--bad` on the red tint), or a dashed hint (1px dashed, radius 10, 13px muted; only while building a trade: an offer with no properties on a side leaves the row out). Offers show cash as a gold-tinted chip; team offers show the same suit row, read-only. Steppers update only the worth and the main button (never redraw the bar, so holding keeps stepping). The buttons sit in one row, the main one last (`.tb-btns.row`): building a trade, Propose (or Send) stacked over a smaller ghost Cancel (`.tb-stack.propose`: 18px over 14px, 7px apart); answering one, Counter, then Accept with "You gain +200G" (or "You lose") under it stacked over a red Decline of the same width (`.tb-stack.answer`: both a little bigger, 18px / 17px, and 9px apart so their glows don't touch). A lone main button (Gift shares' "Take 20 shares") is not stretched: it keeps its own size (18px, 10px 22px padding), centered. Phones shrink everything (22px chips and stepper buttons, 11px text, 22px faces, 12px buttons). The Give/Get labels over squares on the board are bordered in the color of the square's current owner (`setChoices` `labelColors`).

Checkpoint and suit arrivals skip the generic landing announcement and pause, so the effect takes priority immediately. Checkpoint payment and toll-rise effects run without pauses between them, matching a pass-through; subsequent decisions restore normal pacing.

Motel check-in uses the existing action-bar question: show the lodging fee, “Added to your next roll +N spaces”, and that checking in ends the turn. Check in and Keep moving are the only choices. Normal landings skip this prompt. Player cards show pending carryover as a status tag; roll-result text explains “5 + 2 saved = 7 spaces,” with the real die face preserved. Saved spaces are a second die: at check-in the counting die flips to the saved number and arcs into the motel tile, shrinking and fading (`T.dieToMotel`); on the next roll it pops out of the motel in an arc and lands left of the new die (`T.diePop`), then both shrink beside the head (saved left, new right). The saved die counts first. A saved die dropped by a second check-in puffs away (grows, fades, a ring of small white clouds).

Tax Office board labels and tile-info headlines show the active player's actual fee, or “Receive” and the owner payout on their own turn. Estate Agencies show “Buy” for the owner and “Break” for rivals. Shop landing and Buy/Pass action bars omit the price; the board and tile info remain the price reference.

Arcade art uses the same rounded painted style as board props (`arcade-v19/`). Memory cards retain their flip, reels retain their spin/lock feedback, and treasure chests crossfade between closed and open sprites; reduced motion suppresses transitions. Keep wheel numbers and alternating red/blue sectors separate from its gold frame so bets remain accurate. Pin sprites use a fixed cream center and recolored body, preserve tip alignment and bobbing, and freeze the bounce with reduced motion. Preserve the earlier CSS and vector art behind independent rollback flags. Wheel numbers sit at 28% of the wheel diameter from the center, with slightly bold white text, a subtle dark outline, and counter-rotation that keeps them upright during and after a spin. Numbers have no circle or background. The wedge under the pointer glows as the wheel spins; the winning wedge and number stay lit after the spin. Once everyone locks in, reveal each player’s portrait, color and wager inside their chosen bet container for two seconds before spinning. Keep these markers visible during the spin, then update the same markers to their gain or loss after it stops. Player names and original bets remain in accessible labels/tooltips; skipped players are named in the subtitle. There is no separate row of bets under the wheel. Landscape phones use compact markers and a flexible betting panel so up to five wagers on one choice remain readable. At viewport widths of at least 1100px and heights of at least 700px, grow the wheel smoothly from 200px to at most 250px (25% larger); retain the 160px phone wheel. Memory cards reserve an inset text area, split shop effects onto two lines, and use dark, bold live text. On landscape phones, five cards above four centered cards fit two rows without shrinking the labels; the wheel grows to 160px with 14px numbers.

### 5.17t Teams mode: team chip and dice tray

- **Team colors** are player colors: teammates share one (`--pc`), so a team reads as one
  player color everywhere. Team outlines and slots in the seat bar take their team's color too.
- **Team chip** (`teamChip` in `names.ts`, `.team-chip`, color `--tc`): a pill, 1.5px border in
  `--tc` over a 22% tint, bold 11px white text. On team cards in game setup it is the team's name
  ("Red team"; for the host a button, 2px border, brightens on hover, presses in, that recolors
  the team). On player cards it is the first item of the tags row and says "with Milo" or "Solo".
- **Getting ready** (teams): the turn prompt's main button reads **Ready to roll** for both
  teammates (`preRollPrompt` in `ui/activity.ts`). The hand-off has no
  banner. The team's turn banner says "Red Team's turn" with both characters (the second 40x47,
  tucked 16px under the first, hopping 0.2s later); the second teammate's part of the team turn
  gets no banner (the log's "The turn passes to ..." line shows it).
- **Team cards** (player cards in teams mode, `Hud.cardKey` / `teamSide`, `.pcard.team-card`): one
  per team, built like a player card. The left side (`.pc-side.team`) holds both characters
  bottom-aligned in a fixed order (by id), 3px overlapping: the teammate moving first in the team's
  turn (`Hud.cardLead`, it changes only as a new round starts) at the card's character size
  (`--bw` x `--bh`), the other (`.small`) at 65% with 80% opacity and a little less color. Those two
  images stay in place while the rest of the card is redrawn, so swapping who leads
  transitions their width and height (450ms, a springy overshoot) and one grows as the other
  shrinks; reduced motion swaps them at once. The name is the team's (`teamColorName`, "Red Team";
  under 760px wide or 500px tall just "Red", `.short-name`); under it, in place of the team chip,
  `.pc-mates` lists both teammates (fixed order) in muted 11px 600 with "&" between, the one
  acting right now in `--text` 800 (none outside the team's turn). Level, suits and cash follow the featured teammate; goal bar, rank and net worth
  are the team's. **Partners** (`G.ownWallets`): no `.pc-mates`; instead a `.pc-row.pc-top.pc-mate`
  per teammate (id order): `.lvl`, the name (`nameText`, Lilita 15px, `flex: 1 1 0`, at least 30px,
  sliding when long), the cash (`.m-cash`: 15px coin and Lilita 15.75px `--good`, right-aligned in
  at least 60px so both rows' cash line up) and 20px suits (1px apart) on the right; the acting
  row full, the other (`.off`) at 62% opacity. The money row's left holds the team name
  (`.pname.team-name`) instead of cash. Each row's cash counts up and flashes on its own.
- **New game pop-up** (`pickMode` in `ui/menu.ts`, `.mode-pick`): opened by Play on the main
  menu, a pop-up (Cancel in its head) holding a two-column card grid (`.mode-cards`), built like
  the card grid pop-up (5.9): each card has an 86px grass picture of characters on discs in player
  colors (Normal: four colors; Teams: two pairs of one color with "vs"), a Lilita 18px title and
  a 12px muted line; hover or focus lifts it 2px.
- **Team Style card** in the rules panel (`.su-set-money`, teams games only): the first setting
  card, "Team Style", with **United** / **Partners** (`seg`) and a line on what the picked style
  shares. Random teams are only the seat bar's **Random Teams** button, not a setting.
- **Dice tray** (`ui/teamdice.ts`, inside the action bar as a rich prompt): the question ("Pick the die you want to use" / "Rosa is picking a die") sits in the bar's tab;
  the body is one row with no text (`.team-pick`): `.team-tray`, two bare `.team-die` buttons (no
  box, border or label; 26px apart), each holding the board's die as a 66px vector image (phones
  50px) (`rolledDie`, `.rolled-die`: the same shape,
  outline, shadow and pips as `BoardView.paintDie`). Each die floats (`.team-die-float`: 5px up
  and down over 2.6s, the two half a cycle apart); the selected die grows to 1.2x
  (springy 0.25s, so it stands bigger than the other), a hovered one only 1.06, a press 1.08. The selected die glows with a slow gold pulse (drop shadow 3px to 9px of `#ffd166`, 1.6s); reduced
  motion stops the float and keeps a steady glow. The gold **Go** button sits beside the tray, bigger than other main buttons (26px, 18px 42px
  padding; phones 20px, 11px 28px), a little taller than the dice (54x56px; phones 40x42px). Hovering a
  die never changes the board: only tapping selects (and lights the board), and only Go confirms.
  The teammate watching (`.team-tray.watch`, `watchTeamDice`) gets the same dice with no Go: the
  picker's selection glows and is lit on the board.
- **Board while choosing**: teammates share a color, so their squares are told apart by
  **face pins** (`BoardView.teamPins`, drawn by `drawTeamPins` / `facePin` with `bodyCanvas`: the whole character).
  The looking teammate's squares ("You") glow as usual (tint and outline glow in the team color,
  `setChoices`) with gold outline and spreading rings (`TEAM_PICK_RING`, `#ffd166`), under a big
  bobbing round pin (radius 25) with a gold rim, their whole character and a gold "You" tag. The other teammate's squares
  (`BoardView.secondGlow`) get a soft outline without rings and a small still pin with a white rim.
  Each tray die carries a `.team-die-who` tag below it (gold "You" / white name) for who takes it.
- **Dice hand-off**: once both teammates rolled, the dice over their heads pop away
  (`BoardView.popTeamDice`: swell to 1.2x in the first 30%, then shrink to nothing and fade,
  `T.teamDiePop` 360ms) and the tray's dice pop in (scale 0 to 1, a springy overshoot, 420ms, the
  second 90ms later). On Go the tray's dice pop out (`.team-die.leave`: 1.12x, then to nothing,
  260ms) and each teammate's die pops in beside their head (`holdTeamDice`: 0 to 1.18x, settling
  to 1). Reduced motion: no pops.
- **Dice over heads** (`BoardView.teamDice`): a 44px die tumbles 14px above the spot right of the
  roller's head (as the normal roll), settles and shrinks to 34px there; it pops away and back in as above. Two dice closer than 48px
  spread 24px apart; a held die next to the player now moving goes left of its holder's head.

### 5.17c Game setup

- **Layout** (`.setup.su`): a fixed top bar `.su-top` across the screen, 10px from the edges:
  "‹ Back" (`.btn`, navy 60%) and the title (Lilita 34px) in the top left corner, the join code
  chip `.su-code` (dashed gold pill: "Code", the code in Lilita gold, "Copy link") right of the
  title, then the main menu's Sound button in the top right corner; Back and Sound are both 40px
  tall (32px on phones). The status line is a screen-reader-only live region (`.sr-only`). Under
  it `.su-body` (a row): `.su-scroll` (stretched to the full height above the seat bar;
  `overflow: visible`, since every layout fits and a clipping box would cut the panels' shadows
  off in a hard line) with the board panel (left) and the settings panel (right) in a 1fr : 1fr
  grid, equal heights (up to 1120px before scaling), the grid centered across and up and down by
  `margin: auto`. **Fitting** (`setupFrame` `fit`, on every redraw, resize and once the fonts
  load): a scale `--s` = min(window / reference) clamped to 1..2 (reference 1366 x 768 sideways,
  820 x 1180 upright) zooms the top bar, the seat bar and the panels together (measured with
  48px board pictures, so the board panel never decides the height). Then one class on the
  screen: `layout-side` (sideways, when the room is at least `SIDE_WIDTH` 950px before scaling
  and the panels' height fits; with `layout-fill` the panels then grow to fill the room's height,
  up to `SIDE_MAX_H` 560px), `layout-side layout-fill` on narrower sideways rooms down to
  `PHONE_SIDE_WIDTH` 560px (phones: both panels as tall as the room, the board column 0.8fr, the
  settings scrolling inside their panel if needed, their steppers a size smaller), `layout-stack`
  (upright, when Board over Game Settings fits: full width, zoom min(s, room / `UPRIGHT_WIDTH`
  540px)), else `layout-tabs` (one panel at a time at that zoom, `.su-main` exactly the room's
  size with 0/10/10px padding, `.su-tabs` under the title: two `.su-tab` chips on the left
  ("Board", "Game Settings"; Lilita 15px pills, navy 88% fill, 2px `--glass-line` border, gold
  border on hover, solid gold with dark text when chosen, soft shadow, `role="tab"`), the shown
  panel stretched to the bottom (settings scroll inside if needed, the map picture up to 100dvh -
  300px tall above 500px high), the hidden one without `.shown`). Widths and heights are set in
  pixels and heights measured unzoomed, so the browsers' different zoom handling can't push the
  panels under the seat bar. The tab choice is kept between redraws. Under 520px wide the
  title is 22px, Sound is icon-only and the code chip drops its "Copy link" text. Panel headings are title case, Lilita 28px (21px on phones):
  "Board" and "Game Settings"; screen titles too ("New Game"). The settings' `.seg-btn` pills have
  2px borders (one step up from 1px). The Board panel has no tool chips.
- **Setting cards** (`rulesPanel`, `setting()`): the settings are a column of cards, one setting
  per card, one per row, never two side by side (`.su-rules`, 8px apart; 6px on phones). Each
  `.su-set` is an inset box (white 5%, 1px `--glass-line` border, radius 10, padding 10/12px;
  7/10px on phones) holding the name (`.su-set-title`, Lilita 17px, `--text`; 15px on phones),
  one muted 13px sentence on what the setting does (`.su-set-about`; 12px on phones) and, on a
  line of its own, what the current choice means in lighter `#d4dced` (`.su-set-now`, same size;
  left out when there is no choice to explain). Both are whole sentences: never split one sentence
  across the two lines. Then the control (`.su-set-ctl`). The
  list is a size container: from 360px wide the text sits left and the control right (a 180px
  column, 220px from 440px), vertically centered; narrower, the control goes under the text at
  full width. Choice pills (`.seg`) share the control's width (Lilita 15px, 36px tall, 2px
  border, gold border on hover; 13px / 30px on phones, `aria-pressed`). Vacant plots, an ordered
  list of five, uses the shared stepper look (`listStepper()`: `.stp` well, round − / + `.stp-btn`
  36px, 30px on phones, the gold value between; the ends disabled at None and All) spanning the
  control; read-only disables both buttons. The goal's digit picker is a size smaller (34 x 40px faces with 34 x 22px arrows; phones
  28 x 32px faces with 28 x 20px arrows, the same shape), 6px from its "G", right-aligned beside
  the text.
- **Settings scroll line** (`scrollLine()`, `.su-sline`): when the cards don't fit the panel
  (filled and one-at-a-time layouts), `.su-rules` scrolls (native scroll bar hidden) beside a
  line drawn like the carousel's position line: 6px wide, white 14%, the list's full height,
  10px right of the cards, with a gold `.su-sline-bar` (soft glow, at least 18px, the visible
  share of the list tall) that follows the scroll. Drag the bar, tap the track (smooth scroll
  there) or use the wheel over it; hidden (`.off`) when everything fits. The list keeps its
  scroll position across redraws and re-fits (`setupFrame` `rulesScroll`).
- **Map carousel** (`mapCarousel()`, vertical): `.mapcar-wrap.vertical` holds a row
  (`.mapcar-stage`: the column and, 12px right of it, the position line) and under it the chosen
  board's `.mapcar-name` (one line, the name ellipsized, Lilita 24px; a purple "My board"
  `.car-tag`, a red "Needs fixing" `.car-tag.bad` for a board with problems). The column
  (`.mapcar.vertical`, `contain: size` so it takes the panel's room, not its content's; top and
  bottom faded out with an 18%/82% mask; at least one picture plus a 34px strip above and below)
  centers a `.mapcar-track` of five `.mapcar-slide`s (the board and two either side, wrapping
  round the list), each a `.car-thumb` picture (`mapThumb()`) the column's width, 12px apart;
  the middle one (`.on`) is full size, the others scale to 0.8 toward it (`.before`/`.after` set
  the origin, bottom / top) at 45% opacity (70% on hover); tapping one moves there. The picture's
  frame is one fixed size whichever board shows (`--thumb-h` tall; `fitMap` in `fit` sets it to
  the room the column has, less the two strips, at most the column's width / 1.6 and 300px;
  stacked panels: up to min(250px, 30vh); the picture scales to fit inside, centered), so the
  panels never resize as the carousel moves. A move (tap, swipe up or down, one board per mouse
  wheel gesture, the arrow keys: up/left back, down/right on) redraws the column and animates it
  in from one step over (`translateY(k * --map-step)`, a picture plus the gap, 380ms,
  `cubic-bezier(0.2, 0.8, 0.2, 1)`), the new middle board growing from 0.8 and the old one
  shrinking, the name fading in 6px from the side it came from. The position line
  (`.mapcar-line.vertical`: 6px wide, white 14%, up to 220px / 70% tall, with a wider hit area)
  holds `.mapcar-pos`, a gold bar one board's share tall (min 18px) with a soft glow, whose `top`
  eases along with the move. A joined or continued game shows its one board in the older
  horizontal frame (`lockedStage`, `mapSlide()`). Board pictures are drawn once per board and
  copied (`thumbOf`).
- **Landscape phones** (500px tall or less, 540px wide or more): the panels side by side fill
  the room (`layout-fill`) instead of scrolling: the map picture shrinks to fit (board names 17px), settings drop their hints and use 26px
  buttons and a smaller digit picker; only the settings panel scrolls (thin bar) if a phone is too
  short.
- **Seat bar** (`ui/seatbar.ts` `seatBar`, `.seat-bar` in `.su-bar`; game setup and joined
  setup): a bar with the **action bar's design details**: its 26px corners (`--sb-r`), deep blue
  gradient, a `--sb-line` line (3px; phones 2px, since their bar is smaller: the bar's border, team outlines and free slots' dashes all use it, so lines look equally heavy on every screen), 4px dark outer ring, drop shadow and 1px top light; every rounded element inside
  is concentric with it (radius = the outer radius less the room around it: all sharing one center: straight
  in the bar `--sb-in` = `--sb-r` less its 2px border and `--sb-pad` (5px; with the 3px line `--sb-line`, 18px; phones' 2px line, 19px) for team
  outlines and normal games' slots; slots inside a team less `--sb-gp` (3px: 15px; phones 16px); a free
  slot's dashed box there less `--sb-em` too (3px: 12px; phones 13px)) centered along the
  bottom, a **fixed size** that never changes: 640 x 116 (teams 760; phones 500/580 x 84), zoomed
  with the top bar (`--s`). Left: `.sb-slots`, one `.sb-group` (normal) or three (teams, all
  `flex: 1 1 0` so they stay one width: 5px padding and 4px gap (phones 3/3), a 2px
  inset ring of 90% team color `--tc`; an empty team is only the ring, `.filled` adds an 18% tint,
  and `.fill-in` (the first draw it is filled, tracked by color in `seatBar`) animates it in over
  .5s with a 32% peak and a 4px outer glow; inside a team a free slot's dashed box, and the gold outlines while moving a player, sit
  `--sb-em` further in (4px; phones 3px; radius reduced to match), so the outline has room from the
  team's ring without shrinking where the character stands; `teamBar` / `teamSlots` in `start.ts` keep each seat in
  its slot). Each `.sb-slot` shares the width: a player slot (a div, hover tint 8% white when it does
  anything, press .97) holds two buttons: the **name plate** `.sb-plate` at the
  top, over the character (as on the board: `--pc` fill, 2px white rim, Lilita 13px white, ellipsis; a bot's plate
  says "Bot"; a button when the viewer may edit the seat, its name underlining (2px, 2px offset) on
  hover or focus, no icon), and `.sb-body` (the rest of the slot: tapping it edits, or in teams
  games picks the player up / moves a joined player to that team), with the character (`bodyURL`, 50px, pixelated, with a slight
  dark glow: two `drop-shadow`s, no oval under the feet), a green 18px tick badge when ready, and
  a muted 10px tag under it ("You", "Local", "Joined", "Away"; a bot's difficulty in its level
  color). A free slot is a 2px dashed box (24% white) with a Lilita 30px 70% white **+** (gold border, tint and plus on hover; for a joined
  player, a free slot on another team is a button showing a muted "Move here" that turns gold on
  hover, and others are plain). New players pop in (`.arrive`, .32s scale/rise). Right: `.sb-side` (140px; 104
  on phones): the status line (`.su-status`, centered, muted 12px; green when starting, red when
  blocked; in a teams game the host sees the **Random Teams** button `.sb-shuffle` in its place,
  the line kept for screen readers: built like Ready but blue, a flat `#6fa3ff`-`#3e7bfa` face
  (no glow: it is not the main button), white Lilita 15px (12px on phones), 12px radius (the
  corner that meets the bar's rounded corner follows it: `calc(var(--sb-in) - 3px)`, Ready's
  bottom right and Random Teams' top right, with `.sb-side` 3px in from the bar's edge), lighter
  on hover, pressed 1px down; `.sb-side.has-action` gives it and Ready equal shares of the height, Ready adding its
  padding on top so it stays the bigger button (about 3 to 2), with no gap. After a shuffle the players drop into their slots one by one, left to right (`dealIn`:
  from 28px up at half size, overshooting to 1.08, 440ms, 170ms apart), each team's frame glowing
  in its color and the join sound playing as a player lands; none with reduced motion) over the **Ready** button `.sb-go`
  (Lilita 20px, full width: the action bar's gold
  main button, 12px radius, flat with the gold glow and the sweeping light `ab-sweep`; green "✓ Ready" with a green
  glow when on). The + opens `popMenu` (`.sb-menu`: a rounded rectangle centered over the slot, 10px above the
  seat bar, in the bar's gradient, 2px line and ring, 20px corners and 8px padding around
  10px-radius rows, so the corners run parallel; no point. It pops up in .2s, then bobs 4px up and
  down every 2.8s while open (`sb-menu-float`, on `translate` so it doesn't fight the pop). Each row
  (`.sb-menu-item`) is a 34px icon tile (8px radius, 14% gold with a gold line icon; red for
  Remove), the name in Lilita 16px and a muted 12px line: "Add a bot / A computer player", "Add a
  player / Plays on this device", in teams "Move me here / Switch to this team"; a friend's name
  gives "Remove Kai / They leave the game". Hover and keyboard focus light the row 8% white. It
  closes on a pick, a tap elsewhere or Escape). A seat filling plays `join` (a bright pop up a
  fifth) and a seat emptying `leave` (the same falling away), heard on every device in the lobby
  (`seatBar` compares the seats with its last draw).
- **Moving a player in the seat bar** (the host, teams): the picked slot gets a 2px gold inset
  ring and a gold "Moving" tag; every target (whole slot is one button) a 1.5px gold dashed outline
  with a gold tag ("Swap", "Join", "Move here"); the side shows `swapHint` (gold text "Tap a slot
  to move Rosa" over a ghost **Cancel** with a gold outline) in place of the status line and Ready.
  Groups keep their team (`teamGroups`), so a moved player hops into the other group.
- **Bar chip** (`seatbar.ts` `barChip`, `.sb-chip`): a short message centered above the seat bar
  (fixed, 10px over it, one line where it fits): a red pill (`#e9545e` to `#c93a46` gradient,
  2px `#ff8a8a` rim, the action bar's outer ring), white bold 14px text (phones 12px); pops in
  (.36s rise and scale with a little overshoot), stays 2.8s, fades down .3s. Used for "That team is
  full. Only the host can move you to a full team."
- **Edit pop-up** (`ui/seatedit.ts` `editSeat`, `.seat-edit`): the character picker's pop-up
  (`.char-pick`, `--pc` the seat's color) titled "Your player" / "Edit player" / "Edit bot", with
  Done. Rows: Name (`.se-name`, Lilita 18px box, gold focus ring; never focused on open, so no
  keyboard pops up; blurring saves it and scrolls the page back to the top for iOS) or Difficulty (the level `.seg`
  pills), then the color row (normal games), then the character grid (picking highlights, doesn't
  close); actions right-aligned at the bottom (red Remove). It always fits the
  screen: the grid scrolls without a bar (phones: 78px cards, tighter rows).
- **Long names** (`marquee.ts` `nameText`, `.name-fit`): any player name that may not fit (player
  cards, seat slots) is an inner `.name-run` in a clipping box. When it overflows (rechecked by a
  `ResizeObserver`), `.name-long` fades its last part to 30% (a mask twice the box's width, so
  the fade can move) and slides it to its end and back (`--name-shift`; pauses at both ends; 5s
  plus 1s per 12px of overflow), the fade moving to the start while the end shows. Reduced motion:
  no slide, the end stays faded. Never an ellipsis (it would hide the sliding text).
- **Player card** (main menu, `.menu-card` + `openPlayerCard`): a `.menu-sound` button in the top
  right beside Sound, the same shape and height as Sound and Menu (37px, 32px on phones; all three
  `.menu-top > .btn`): the whole character (`bodyURL`, 26px tall, 22px on phones, never cropped
  to a circle) then the name (ellipsis past 200px). Never blank: `ensureProfile` gives a first
  visit a random friendly name and character. Its pop-up is a
  `.modal.player-card` (same frame as the Menu pop-up): the character on a spot in a tile like a
  seat card (`.pc-stage`, gold-free, the seat color's top edge) beside a labeled name input and a
  muted hint; Done in the head. No Save button: changes save as they are made.

### 5.17d Continue game

- `online.ts` `resumeLobby` builds the game setup frame (`setupFrame`, `setupHead`, exported from
  `start.ts`) so continuing looks like starting: the code chip in the top bar, the same two panels
  (`frame.panels`) and the seat bar. The Board panel holds the head "Board" with the muted "Saved
  in round N" pill (`.su-round`) and `boardStage()` (`lockedStage`: a one-slide `.mapcar.locked`,
  so phones' `fitThumb` sizes the picture like setup's); with no picture, `missingBoard()` (a
  dashed `.su-nothumb` box in the picture's place: "No picture of this board" and the name).
  Game Settings is `rulesPanel` locked. The seat bar (`seatBar`) shows only filled seats (teams:
  empty teams left out): tags You / Local / Joined, a ✓ for joined players back online, `.away`
  (faded, "Away") for those not back, the level for bots. Its status line has the rejoin hints;
  **Resume** (`button.btn.sb-go.main`) takes Ready's place.

### 5.17f Board collection

- `collection.ts` `openCollection`: the title scene with the setup screen's top bar (`.su-top`:
  Back and the title left; Add a board (plain), New board (gold) and Sound right). Below, a grid
  that scrolls without a scroll bar (`.coll-grid`, `auto-fill, minmax(250px, 1fr)`; 220px on
  small screens) of dark glass cards (`.coll-card`) with a 3px border: gold when the board is
  shown in new games, grey (`#7c8597`) when hidden, which also greys out the picture. Each has the
  carousel's green frame (`.car-thumb`) at one fixed height so every card matches, a round eye
  button over its top right (`.coll-eye`, gold or grey with a crossed-out eye), the name in the
  heading font with `car-tag` pills, a muted meta line, and outline chips (`.su-tab`) View /
  Remove (Remove turns red on hover; faded and disabled on built-in boards).
- Remove asks in the menu pop-up frame (`modal-wrap menu-pop`): a red **Remove** and a ghost
  **Cancel**. Problems (and only problems) show in the same frame with a gold OK; nothing else
  needs a message because the cards change in place.
- Board viewer (`editor.ts` with `view`, `.ed-viewing`): the builder with the tool rail, Tiles
  pane, side panels, Board settings button and save status hidden; the top right holds the zoom
  chip, a gold Edit and Back. Editing swaps them for Undo, Test play, Menu and a gold Done. The
  save question is the builder's `ask` pop-up with Don't save (ghost), Save as and Save (gold, the
  last button); Save as asks for a name in an input (`.ed-saveas-name`).
- Roads (`board.ts` `drawRoads`): sandy (`#c9b07a` edge, `#efe0b6` paving, 44 and 36 wide). A
  one-way road is the same road with a darker arrow (`#a07b3f`, 13 long, 24 wide) painted in the
  gap between the tiles (or on a portal's short road, 2/3 of the way out), pointing the way
  players may go.
- Portals (`portalGates`, `drawPortals`, `drawPortalRing`): a short road from the tile out
  through its side to a ring 0.72 of a cell step from the tile's center (`portalPoint`). The ring
  is the same for every kind: a 48-unit ivory stone/gold frame with four inset gems in its
  link color, enclosing a shaded colored core. The frame stays fixed. Two separate PNG energy
  layers counter-rotate (outer 4.2 s/revolution, inner 1.3x faster in reverse), with a gentle
  5.5% sinusoidal pulse and three tiny cream lights orbiting the rim. Use continuous time rather
  than wrapping phase, so the different speeds never snap at a loop boundary. Reduced motion
  freezes all parts. Entrance/exit direction is still indicated by the arrow on its short road.
  Live views draw portals every frame over the cached board (`paintBoard(..., portals = false)`);
  still pictures draw them unturned. The cell a portal opens onto gets no scenery.
- Portal pop-up (`hud.showPortalTooltip`): the tile tooltip's frame with the portal's color as
  `--dc`, a title, a `.tt-info` line and a muted `.tt-hint` line. Tapping a portal
  (`BoardView.showPortal`) sets `lookAt` to frame its tile and its linked portals' tiles and
  clears it after `T.portalShow` (2 s) unless something else took the camera. `flashPortals`
  flashes the tapped portal and its linked portals three times over that time: each pulse lights
  the ring white (up to 85%) in its first fifth, then fades, while a glow in the portal's color
  (up to 55%) and a 3px white ring spread out from it.
- Builder Links tool (canvas, world units, radius 15 with a white ring): road badges between tile
  centers: one way is `drawRoadArrow` (navy fill, gold chevron); `drawLinkBadge` is green
  `#2f9e5b` with a white two-headed arrow (both ways) or red `--bad` with a dashed ring and a white
  cross (removed). Free sides (`drawSideMarker`): a faint portal, purple at 75% with a dashed white
  ring and white swirls; gold with navy swirls once picked as a new link's start. A selected portal
  gets a gold ring (radius 23) and gold `drawLink` lines to the portals it joins.
- Portal panel (`gatePanel`, the tile info panel's frame): `sideHead('Portal', place · side)`,
  a **Kind** section with `seg` pills (disabled pills carry the reason as their title), a
  **Leads to / Comes from** section of `.ed-gate-row` buttons (gold dot, tile and place, the side
  on the right in muted text), then a small red **Remove portal** button.

### 5.17e Too big for the room (over the player cards)

- **Action bar** (`hud.fitAskOver`, `.hud.ab-over`): checked after every change once the bar has
  stopped morphing. If anything is cut off or has to scroll (a button, the question or one of its
  chips reaching outside the bar, a button row that has to scroll, or the question squeezed; the
  bar's own scroll size isn't used, since button rows' spare room for shadows pokes past it), the bar keeps its place (centered, or
  from the bottom left) but may reach over the cards (up to the screen less 8px a side), at
  `z-index: 6`, as a column: the question (no line clamp) above the choices, which wrap
  (centered) instead of scrolling; up to the room under the toolbar tall. `.hud::after` is a
  partial wash behind it (`z-index: 5`): from the bottom of the screen to 56px above the bar
  (`--ask-free`), a navy 65% to clear gradient (no backdrop blur), masked to fade out over
  its top 72px; it fades in and out (opacity .35s). The toolbar and the pop-up layers rise to
  `z-index: 6`, so only the bottom strip darkens. Button rows otherwise line up with `justify-content: safe flex-end`, so
  a row that overflows spills to its scrollable side, never out of reach.
- **Pop-ups** (`modals.ts`): `fitInLayer` lets a pop-up that would shrink below 0.9 spread over the
  cards first (`.over-wide`: the layer's right padding drops to 8px; the stock pop-up's width
  limit lifts), then zooms if still needed (its room is the layer's, or the pop-up's own `max-width` when
  that is less). Pop-ups line up with the action bar and never slide to dodge the cards: centered
  (screen center, the stock pop-up no wider than `100vw - 2 * (max(--free-left, --free-right) +
14px)`, the info pop-up `max(720px, that)` up to 1000px) or, with `.ab-left`, from the left in
  the room up to the cards. `blurOverCards` (stock, info, venture, arcade) marks a layer whose
  pop-up overlaps the player cards (`.over-cards`; the arcade layer always has the wash,
  `.wash-all`, wherever it sits): a full-screen navy 30% wash with a 6px
  backdrop blur, which catches the pointer. A blur over moving content is redrawn every frame (it
  halved the frame rate), so everything behind it is frozen while it is up (`.hud.frozen`,
  `BoardView.frozen`, set in `Hud.updateLock`): the board draws one last frame and stops, and the
  HUD's animations under the wash pause; the blur is then worked out once (measured with the CPU
  slowed 4x on a phone-sized stock market: about 52 frames a second frozen, against about 22 for a
  plain wash or a blur over the live board). The action
  bar, its tab and the toolbar always sit above every pop-up layer (`z-index: 7` while any
  stock, venture, arcade or info layer is up; the tab at 8, so it stays on top of a pop-up's own
  bar, such as a player page's), under tooltips, banners and dialogs.

### 5.18 Game log

- **Stacked log (the default):** no panel. The turn boxes float on the board (solid, like the
  player cards) and stack like the player cards' Stack (`hud.stackLog`, `.log-panel.chromeless`):
  the turn in front is open, and the three turns before it peek out above it as 7px strips in
  their player's color, each a little narrower and fainter (older ones hidden). No round
  headings and no chips. **Scrolling over the log** browses its turns (`onLogWheel`): scrolling back opens the stack into a column (`.browsing`) of open turns, from the turn scrolled to (at the top) down to the one being played, in a **fixed area**: the log takes its full height (its max-height: the room above the player cards, or over them on phones), and turns running past its bottom fade out over the last 56px (`mask-image`); the turns before the column stay stacked behind its top turn, peeking out above it as strips (absolutely placed, 40px high, `.col-top` leaves them room); each step back brings the next turn **out of the stack**: it grows from an 18px strip in its player's color (scaled 0.95, 7px up) into a whole turn, its color fading away (an inset fill whose color goes transparent, not one that shrinks from the edges) and its entries fading in once it has opened, while the turns below shift down to make room; coming forward, the top turn shrinks back into the stack and the turns below glide up (`.out-view`: 0 high; `logViewMove` carries the moves across redraws); scrolling forward does the reverse. Small trackpad scrolls add up to one step and steps are at least 220ms
  apart, so each move can be seen; scrolling over the log never zooms the board. On phones a
  vertical swipe does the same (down for earlier turns), and a tap on the strips steps back one
  turn. A moment (700ms) after the mouse leaves the log, and whenever a new turn starts, it
  goes back to the stack like the player cards do: each turn that was open shrinks from where it
  was (its size and dark look there) into its exact strip, its entries fading away first, while
  the turn below glides up into its spot and strips that change depth glide to their new place
  and size. The stacked log never changes layout to do this: resting and scrolled back are the
  same layout (`stackLog`: the turns in view in a column, just the front turn when resting, and
  the earlier turns as absolutely placed 40px strips behind its top), so every change is a move
  between places (`logViewMove`: out of the stack, back in, a strip changing depth, or leaving
  out of sight), each carried on across redraws; only the fixed area and its bottom fade belong
  to scrolling back (`.browsing`). The list reaches 24px past the turns on each side and 14px above them (negative
  margins, matching padding), so clipping it while scrolling back never cuts the cards' shadows
  and glow off in a sharp line. Every turn changing place glides from its old place to
  its new one (`logSlotStyle`, `logSlotMove`, carrying on across redraws); a brand-new turn
  slides up into the front (18px). The stack is as tall as its front turn plus the strips. The
  UI Lab's "Log: stacked / panel" switches to the panel version (`LOG_STYLE_KEY`, kept on this
  device).
- **Game log:** a toolbar button (`.log-toggle`, between the zoom chip and Music, gold `.on`
  while open) opens a glass panel (`.log-panel`) top right: `top: var(--top-free)` (just under the
  toolbar), `right: 10px`, as wide as the player cards (`--cards-w`, min 240px), max height down to
  the top of the cards (`--dock-b`); on phones (`max-height: 500px`) it may run over the cards. It
  pops in (200ms, fade + 8px drop + scale .96 from the top right); Close, the button or Escape
  closes it. The log groups lines by turn, oldest first, so the newest turn is at the **bottom of the list**, but the log scrolls so that turn sits at the **top of the panel** (`followLog`), and the list is sized to it: as tall as the current turn (with its round heading when it opens the round), so the panel grows down as entries arrive and shrinks when a new, shorter turn starts; earlier turns sit above, a scroll away. Growing follows the entries directly; shrinking eases over the log's animation. Once the turn is taller than the room above the player cards, the log shows its newest entries. The list keeps its height across redraws so the scroll never dips. A **round heading** (`.log-round`: "Round 3" in Lilita 13px between two thin rules) comes before the first turn of every round and grows in like a new turn. Scrolling or touching the log stops the following; reading an earlier turn (tapping its header) leaves the scroll alone until the next turn starts. The turn being played is open; every earlier turn is **folded** to its header (`.turn-card.folded`: the body is kept but 0 high), which becomes a button (`.turn-toggle`) with an event count pill (`.turn-count`, just the number when the log is under 300px wide, by a container query) and a chevron (down while folded, up while open); tapping it opens or folds that turn (`hud.logOpenTurns`). After the game ends the last turn stays open. The header stays one line: the round and count never wrap and a long name shortens with an ellipsis. Turn boxes are spaced by a 10px bottom margin, not the list's gap, so a new box can grow its gap with itself. Nothing jumps (`animateLog`, 650ms, `cubic-bezier(0.33, 1, 0.68, 1)`), and because boxes and lines really change height (`logGrow`: a height animation, clipped while it runs; an entry is clipped with 10px to spare below it, so its connector still reaches the next dot while it grows), everything below moves along with them: a new turn's box grows down from nothing; at the same time the turn before folds, shrinking its entries away; a turn opened by hand grows back; the log shows the turn handed to by the host (`hud.logTurn`, set at the handoff after `T.turnEnd`, 1.5s), not the game's own turn, so the finished turn stays up until the player cards and banner move on with it; once the turn is over (the log is only waiting for the handoff) the waiting line shrinks away (`logWaitEnd`, `.waiting.ending`); the stacked log never reaches over the player cards (phones included): `followLog` measures the room above them and, if the front turn is taller, caps its body (`.turn-body.clamped`: newest entries in view, a 24px fade at the top), and under 200px of room makes the list compact (`.log-tight`: 5px header padding, an 18x21 character, 2px line padding, strips hidden, a 12px fade); a waiting line is only made where an entry will go: after each choice it says what the player now does (`activity.ts` `doing`, set by `HotSeat.decide`); it comes only from a real prompt or action, never a placeholder (the action bar's own "Name's turn..." filler, `StatusMessages.filler`, is not shown in the log), so its place (main line or branch) is known before it is made and it is never made only to be taken away; the turn being played starts with just its header (no "Getting ready..." line); a waiting line's text change eases its height over `LOG_SLIDE_MS`; a waiting line inside an entry still growing in (a new landing) is part of that growth and only fades in; and a turn capped to the room above the player cards eases its cap (CSS transition on `max-height`, kept across redraws) rather than jumping; the **waiting line** stands for the entry that will go there: it stays until an entry takes its place (a status clearing for a moment does not remove it, and the same text does not come back under the entry that answered it); when its text changes, the old text (a copy laid over it, `.log-ghost`) fades and lifts away as the new text uncovers, in place (`logSwapText`); the entry that answers it takes over its room with no rise: its dot pops in (a 1.3 overshoot) over the hollow waiting dot and the waiting text fades as the entry's text uncovers. New entries take a little longer than other moves (`LOG_ENTRY_MS`, 900ms) so they read well, while a new waiting line comes in quickly (`LOG_WAIT_MS`, 220ms: it grows in with barely a fade, its own text changes at half pace, and whenever it moves to a new place, below an entry logged where it stood or between the main line and a branch, its dot and text slide there from where they were, the text changing on the way, continuing from their on-screen position on every redraw (`logWaitMove`); the entry logged in its old place comes in there with no old text left behind) so the log stays current. The waiting line sits where the next entry will go, by the engine's own nesting rule: once the turn's latest main entry is a landing, on that landing's branch, unless it waits on movement (`kind: 'move'`), which makes a main entry. When an entry is logged where it stood, the waiting line turns into that entry in place (the old text fades as the entry's uncovers, the hollow dot pops into the entry's dot); then, after `LOG_WAIT_AFTER` (420ms), the line reaches down from the entry's dot (its `::before` scaling from the top) or the landing's branch grows, and the new waiting line comes in at the end over `LOG_WAIT_IN` (380ms), its hollow dot popping by size only (`logWaitAfter`). Each dot pops in boldly: from nothing to 1.75x, back to 0.82x, a little over, then settled, with a ring of its color bursting out to 9px (640ms). Any other new entry grows into place, fades and rises 8px, its dot grows in with a soft 1.15 overshoot and its text uncovers smoothly left to right; entries arriving together follow each other 110ms apart (`LOG_STAGGER_MS`), and a follow-up arriving with its parent comes in as part of it. The log redraws several times per action, so anything still moving resumes where it was (`logBorn`, `logFold`, `logSwap`) instead of restarting or snapping. Reduced motion: no animation. Rolls and arrivals are main rows; follow-up actions use an indented branch beneath their landing. Keep action icons, high-contrast text and colored player names. Tile-linked rows are full-width buttons with a diamond for their dot, a hover background and a visible keyboard focus outline. A venture card row (`.log-card`, `LogLine.card`) is the same kind of button but opens the card (`hud.showCard`): a small pop-up (`.vc-modal`, 380px) holding a purple card (`.vc-pop`: a purple wash with a 2px light purple ring, radius 16) with a 40px purple number badge (`.vc-num`), the title in Lilita 21px and the card's text at 15px. Clicking briefly frames and outlines the tile for 3 seconds, leaving movement choices intact. Legacy rows remain plain text. No extra confirmation is needed.
- **Log entry grid** (`.log-entry`): a 22px icon column, 8px gap, then the text (no arrow: a
  tappable entry shows a diamond instead of a dot).
  Every icon (main rows, follow-ups and the waiting line) is the same 22px rounded square with a
  15px centered picture; the text's line height is 20px plus 1px padding, so the icon centres on
  the first line. Names in the log are bold Lilita at 14px with `line-height: 1`, so they never
  stretch that line. Follow-ups hang off a 2px line that runs straight down from the centre of the
  main icon. The turn header's portrait sits in the same 22px column.
- **Full-size turn** (`.turn-full`, `Hud.logFull` / `toggleLogFull`): just a 16px stroked icon
  as the button, no box (arrows out to the corners, or in from them when full size; 85% white,
  hover: white with a glow along its lines, white then `--pc`) in the turn header just left of "Turn N"; CSS shows it only on a front turn whose
  body is `.clamped`, and on the full-size turn. Full size (`.log-panel.chromeless.full`): the
  panel runs from `--top-free` to 10px above the bottom (over the player cards), only the front
  turn shows (no strips, no float), and its body fills the card and scrolls (`overflow-y: auto`, no
  fade mask). The scroll is kept across redraws (`logFullScroll`; null: pinned to the newest).
  Opening animates (`Hud.toggleLogFull`, `T.logFull` 420ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`): the
  card's `clip-path` starts cut to the turn's old box in the stack and opens out to the whole card
  (content never scales); closing slides the turn from the full card's corner into its place
  (translate + scale 1.02, opacity 0.6 → 1, 80% of the time). Reduced motion: no animation.
- **Team turn cards** (Teams): a team's two turns are one `.turn-card` (`turnKey`): the header
  (`.turn-head.team`) shows the first teammate's character, the second's beside it at 20x23 and
  6px tucked in, and the team's name; a normal entry (`.log-pass`, move icon) "The turn passes to
  Ada." starts the second teammate's part.
- **Turn cards** (`.turn-card`): each turn is a box with the player cards' look: the player's
  color fading in behind a dark glass gradient and a 2px ring in their color. The header
  (`.turn-head`, at least 10px inside the ring on every side, character included) shows their full-body character (24x28), "Turn N" at the right (its number in the whole game), their name in a light tint of their
  color and "Round N" at the right, over a thin divider. The live turn glows softly and floats
  (`log-live-glow`, `log-live-float`). Inside, a timeline in the player's color runs down the
  left, and each line's icon becomes a 10px dot in its action color on it (a new dot pops in);
  an entry you can tap (it shows a tile or a card) gets a 9px diamond instead (a square turned
  45deg on `rotate`); the waiting line is a hollow dot. The timeline and follow-up branches are
  3px, drawn as pieces from one dot to the next that stop 3px short of each dot, so every dot sits
  in a clear gap whatever the box's color (`.log-line::before`; each piece moves with its line).

### Guide (pop-up)

- `hud.modal('Guide', ..., { wide: true })` with class `guide-modal` (up to 900px); the tabs are a
  segmented control; the page scrolls at a fixed height (min(64vh, 540px), 60vh on phones).
- **Jump / filter chips** (`.gd-chip`): small pills with a faint fill and a 1.5px glass-line
  border; the selected one is solid gold with dark text. The row is sticky at the top of the page.
- **Containers** (`.gd-box`, `.gd-step`, `.gd-sq-group`, `.gd-building`, `.gd-card`, `.gd-fact`,
  `.gd-flow-step`): 5% white on the glass, a glass-line border, 12-14px radius, 10-14px padding;
  Lilita titles (15-19px), 13-14px body text. Groups of them sit under a Lilita 19px heading with a
  muted 13px line (`.gd-heading`).
- **Numbers:** a 24px gold circle with dark Lilita digits (`.gd-num`) for steps; 18px faint-gold
  circles for numbered lists (`.gd-steps`); a 30px purple rounded square for venture card numbers.
- **Worked examples** (`.gd-example`): a 4px gold left edge over an 8% gold wash, a gold Lilita
  title, the sum in Lilita 16px with the answer in gold.
- **Up / down** (`.gd-updown`): two containers with a 3px top edge, green for ▲ and red for ▼.
- **Labels** (`.gd-when em`): small uppercase pills, red-tinted for "Rivals stop", green for "You
  stop". Prize boxes (`.gd-prize`): an 8% gold wash with a small uppercase gold label.
- **Animated examples** (`.gx`): a 240x132 patch of grass (12px radius) drawn at `--s` (0.72 on
  phones), holding blank path squares and the game's shop, bank and suit art, character sprites,
  coins and Lilita pop-up words (white with a dark outline; gold for wins, green for money in, red
  for money out). Every piece loops over 6s (`--gx`) with ease-in-out keyframes; use transform and
  opacity, not layout. They run only on screen (IntersectionObserver), restart when they scroll in,
  and hold one frame at 78% of the loop with reduced motion. CSS rules inside them must not match
  the coin icon `coins.ts` puts into money text (use child selectors).

### What's new (pop-up)

- `.whats-new` glass card up to 760px wide; `.wn-list` scrolls. A day is a `details` container
  (`.wn-entry`: 4% white, glass-line border, radius 14; the latest day gold-tinted with a gold
  border). Header: Lilita 19px date, muted bold 12px count on the right with a ▸ that turns,
  muted 13px update titles under it.
- Kind colors (`--tc`, scoped to `.whats-new [data-tag]`): new `#7cf29a`, better `#8fb3ff`, rules
  `#ffd166`, online `#d29bff`, fix `#ff9b8a`. Headline (`.wn-top`): 4px left edge in `--tc` over a
  gradient wash, tag pill, Lilita 21px title, 14px text.
- Kind containers (`.wn-section`) and Smaller changes (`.wn-small`): 5% white, radius 12, a 3px top
  edge (`--tc`, or faint white for smaller changes), a small uppercase heading with a count pill;
  rows split by a faint line (Lilita 15px title, muted 13px text); the small list is a two-column
  bulleted grid. "Show N more" (`.wn-show`) is a small outlined pill.

### Results (pop-up)

- **Footer:** a ghost Back to start and the gold Play again (rematch) on the right; a guest online
  sees a muted 13px note (`.res-note`) instead of Play again.
- `hud.modal(..., { wide: 'full' })`: up to 1600px wide (`.modal.wide.full`), class
  `results-modal`. From 800px tall and 900px wide it is a column filling the screen: the hero is
  fixed and `.res-panels` scrolls; shorter screens scroll the whole pop-up.
- **Hero** (centered): Lilita 30px gold "X wins!" (22px on short screens) and the reason in muted
  14px. **Podium** (`.res-podium`): three columns up to 160px (130px short), 2nd / 1st / 3rd. Steps
  96 / 70 / 50px tall (58 / 42 / 30 short) in the place gradients (gold `#ffe08f`→`#f5b301`,
  silver `#f1f4fa`→`#b9c2d3`, bronze `#f2c59a`→`#c27c43`), radius 10px on top, a 5px top edge in
  the player's color, the place number in Lilita 34px. On each: the trimmed character (54×86 for
  1st, 46×72 others), a **medal** SVG at its lower right (red/blue strap, disc in the place color
  with a lighter ring and the number), the name in Lilita 17px (player color mixed 55% with white
  for contrast) and net worth in Lilita 15px. Steps rise from the bottom (`res-rise`, 3rd, 2nd,
  1st, 0.25s apart), the player then drops in (`res-drop`); none with reduced motion.
  In Teams (`.res-podium.teams`, columns up to 180px) a team's characters stand side by side in
  `.res-stand.team` (8px overlap), with `.res-mates` (muted 12px 600) under the name; ribbon chips
  and the table's `.rs-ph.team` tabs show both faces overlapping, the tab with `.rs-mates` (10.5px).
- **Participation ribbons** (`.res-ribbon`): pill chips, 1.5px border in the player color over a
  16% tint, a teal rosette SVG with lavender tails, muted place, 22px portrait, name, net worth.
- **Panels** (`.res-panel`): faint glass (4% white, inset glass-line ring), radius 14px, padding
  12px, Lilita 17px headings. Order: chart, stats, stocks. Grid areas from 1100px:
  `worth worth / stats stocks` (without stocks: `worth worth / stats stats`, the table centered at
  its own width). The chart redraws to its panel's width (height 42% of it, 180-300px; 200px
  from 1100px wide).
- **Stats table** (`.res-grid`), modelled on the stock table (`.m-grid`): separate borders,
  3px × 2px spacing. Column heads are tabs in the player color (radius 10px on top) with a 38px
  portrait, Lilita 14px white name and a small uppercase place. Cells: Lilita 15px right-aligned,
  13% tint of the player color (22% on odd rows) with 2px side borders in their color, the last
  row closing the strip with a bottom border and rounded corners. Labels: bold, left, 6% white
  (10% on odd rows), rounded on the left. Group rows: gold uppercase Lilita 13px in the label
  column, the strips carrying on at a 6% tint. Best: the gold gradient with dark text and a ★.
  Rows brighten on hover. The first Wealth row ("Made of", `.rs-ring`) holds each player's net
  worth ring (`overview.ts` `netWorthRing`, 66px, 54px on short screens; middle text 14px / 8px),
  and the Cash / Property / Stocks labels start with a 9px rounded dot in that part's color
  (`NET_WORTH_PARTS`).

### 5.19 Board overlays (canvas)

Board rolls, turn-order dice, movement counters, the Teams tray and small motel dice use the same ivory sprite with a flat center, a warm bevel and a navy rim. Draw the pips separately so the face can change as the die rolls or counts down.

- **Choices:** other squares dim; choice squares get a tint of the chooser's color, a pulsing
  white outline glowing in that color, spreading white rings and bouncing pins.
- **Highlights / focus:** irrelevant squares grey `rgba(70,74,84,.72)`; the one that matters
  glows with rings.
- **Builder hover cell:** light tint + 6px dark outer / 3px bright inner outline in screen pixels
  (gold; red while erasing).
- **Builder selection:** selected tiles glow like game choices (`drawTileGlow` from `board.ts`:
  gold tint, pulsing white outline in a gold glow, spreading white rings for up to six tiles);
  the marquee is a translucent gold rectangle.
- **Placing / erasing:** a placed tile bounces (scale up to 1.14 and back, 650ms) inside a gold
  ring with sparkles (`drawRingBurst`, the game's purchase ring); an erased tile leaves a red ring.
- **Problem badges:** a round badge at a tile's top-right corner (screen-sized, ~20px): red
  `#e5484d` with white text for errors, yellow `#ffc21a` with dark text for warnings, white ring
  and a soft shadow. It shows a number when there's one to give (properties missing), else "!".
  The same badge sits on the button that opens the full list (Board settings) with the count.
- **Coins** (`BoardView.coins` / `spillCoins`): money spent by choice flies straight from payer
  to payee as up to 8 painted coins on an arc. Money lost against the player's will spills: 4-10
  coins pop out of the player (460ms), land on an ellipse round their feet with small shadows and
  a bounce, rest (380ms), then fly one by one 55ms apart (600ms each) to the payee. Coins spin
  (squash sideways) while in the air. Reduced motion: the straight flight.
- **Link line** (selected warp/portal, `drawLink`): a quadratic arc whose bend is at the **middle
  of the line, at right angles to it** (upper side), bend = 14% of length (16-90 units) — gentle,
  always visible. Dark 9px outline, 4px line in the link color at 55% opacity, white source ring,
  3 glowing dots with short tails traveling to the destination (1.5s loop), a ring pulse at the
  destination on each arrival, solid destination dot with a white ring. Widths are screen pixels
  at any zoom. Reduced motion: still dots, no pulse.

---

## 6. Motion

| What                                        | Time                        | Easing                                                       |
| ------------------------------------------- | --------------------------- | ------------------------------------------------------------ |
| Hover / press                               | 80-150ms                    | default                                                      |
| Layer fade, modal entrance                  | 200-220ms                   | ease-out                                                     |
| Side panel slide-in (16px)                  | 220ms                       | `cubic-bezier(0.2, 0.8, 0.2, 1)`                             |
| Pop-up open / close                         | 320ms / 220ms               | rise with overshoot / lift then sink (`motion.ts` `POP_OUT`) |
| Market panel / log morph                    | 260-280ms                   | `cubic-bezier(0.2, 0.8, 0.2, 1)`                             |
| Action bar morph                            | 520ms                       | bounce (`bounceFrames`: wind-up, 6% past, settle)            |
| Action panel grow / shrink                  | 440ms / 420ms               | bounce (`bounceFrames`), kept inside the screen              |
| Action bar content wave in / out            | 300ms / 140ms per piece     | overshoot `cubic-bezier(0.2,0.9,0.3,1.2)` / ease-in          |
| Banner rise / fade                          | 350ms / 450ms               | ease-out                                                     |
| Camera pan / zoom easing (builder and game) | per frame, factor 0.12-0.15 | —                                                            |
| Loops (breathe, pulse, link dots)           | 1.1-2.6s                    | ease-in-out / linear                                         |
| Game pacing (walks, coins, pauses)          | `timing.ts`                 | never hard-coded                                             |

Patterns: **morph** (measure old size, change content, animate width/height to the new size with
`overflow: hidden`), **pop** (scale .92 → 1 + fade), **rise** (10px up + fade), **slide** (side
panels, 16px from the right), **nudge** (the expected button hops every ~2.6s), **breathe** (glow
on an `::after` layer, opacity only), **reveal sweep** (clip-path left to right).

Rules: animate `transform` and `opacity`; nothing loops unless it needs attention; every
animation has a `prefers-reduced-motion` path (CSS media query, or `matchMedia(...)` /
`reducedMotion()` in code) that jumps to the end state.

Hold-to-open (the version chip's 1.5-second hold for the dev menu): the control swells (to 1.26,
from its corner) and shakes harder and harder while held, with no progress bar; at the end the
chip grows into the dev menu in the middle of the screen (`morph` in `devmenu.ts`: the panel moves
and scales from the chip's box, its corners as round as the pill, its contents fading in near full
size, 420ms with a slight overshoot, the backdrop fading in). Closing shrinks the menu back into
the chip, which reappears with a small pop. Reduced motion: no swell, shake or morph.

---

## 7. The board (canvas art)

Bright and physical, unlike the dark HUD:

- **Ground:** solid grass `#97c26a` by default (`GROUND_SET` in `props.ts`), for speed, with
  light scenery from `foliage.ts`: a river beside the board (bank `#7fae58`, water `#4cb8cf`,
  broken white ripples) and foliage clumps that thicken away from the board. Only draw scenery
  as separate small pieces (never a full-screen layer), keep tiles, roads and portal openings
  clear, and skip specks when zoomed far out. The textured world below is kept for rollback
  (`GROUND_SET = 'textured'`).
- **World (textured ground):** varied cartoon grass, turquoise water and warm paving, with soft transitions and
  the same rounded forms and cheerful colors as the board tiles. Use light foliage-led
  decoration: trees, flowers, reeds and lily pads, with occasional benches/planters near the
  board. Keep furnishings sparse and distant areas quiet. No default dioramas, enclosing hedge
  walls or decorative walk networks. Keep gameplay tiles, roads and portal mouths clear; no
  sticker rims, opaque floor pads, labels or realistic botanical detail. Terrain uses clean lawn
  tufts, flowing water highlights and chunky rounded paving; keep all lawn tufts/clovers upright
  (no rotated patches or vertical texture mirroring). Keep outlines readable at close
  zoom. Draw decoration PNGs at native resolution, outside the terrain bitmap cache. Match cache
  resolution to camera pixel scale (up to 2px/world unit); soften only the material boundary
  (grass/paving/water: 8/6/3 units, bank 7). Hide scenery in the builder.
- **Ground beneath tiles:** follow the square/hex tile footprint with a continuous margin at
  corners, points and dead ends. Join these pads with the existing path strokes; keep portal
  approach roads their normal width.
- **Tiles** (86 units on a 100 grid): cream `#fdfbf5` (bank `#fff6d6`), radius 12, soft shadow
  down-right. Owned: tint of the owner's color. Properties: 6px district-color border. Vacant
  plots: dashed grey outline + "VACANT".
- **Tile text:** Atkinson 700, navy `#26314f` (`#1b2340` on tints); amounts with the coin
  (`fillMoney`). Special squares: icon + small uppercase label.
- **Warps** (flat four-point star floor pad, equal width/height with four equal arms) and **portals** (round swirl) in their link color: a pair's color,
  gold to the bank, grey unlinked.
- The warp pad sits low on its tile, under the token’s feet, with its WARP label above. Keep its
  geometry square and its plane flat; no socket, pedestal, upright gem or perspective squash.
- **Boon / Boom board sprites:** matched rounded burst silhouettes around gold coins, cream
  trim and bold cartoon shading. Boon is green with a plain gold coin at 70% of the earlier diameter (burst size unchanged); Boom retains its pink
  burst and coins. Fixed colors need only base PNGs; preserve earlier artwork.
- **Characters:** pixel sprites, whole-number scales, sprite-shaped shadow, a name plate (white
  Lilita on a player-color pill with a white outline); the active one is bigger with a bobbing
  arrow.
- **Effects:** gold ring + sparkles (bought, grew), flying coins, floating "+120G"/"-50G" in
  Lilita with a dark outline, stock arrows, shop gates (a drawn navy rolling gate with pale slats
  filling the tile inside its border, a light bottom bar and a red CLOSED sign once down;
  `CLOSED_SET = 'sprite'` brings back the painted `closed` PNG, which is kept).
- Text, rings and lines that must stay readable are drawn at **screen size** (divide widths by
  the camera scale).

---

Portal link feedback uses shared `portal-link-art.ts` arcs in the builder and game. One-way
arcs run from the actual entrance to exit, independent of selection; two-way links draw two
opposing arches, with glowing heads/tails and a static chevron on each lane. Keep line widths
in screen pixels at every zoom. Reduced motion freezes the dots but retains directional arrows.
Side portal frames are 48 world units to meet the 44-unit road; their hit radius is 26 units.
Portal travel is a 1,100ms pull-in / brief disappearance / launch-out pose, with soft local bursts,
no nameplate or base disc during transit, and a small landing hop. Keep the character readable
until it enters and restore its full size afterward; reduced motion skips this transformation.

## 8. Layout and responsive

On smaller screens (`.ab-left`, the action bar sits bottom left), the board centers between the
left window edge and the player cards' left edge (`BoardView.centerLeft`), not on the window.
Whole-board and framed views instead use the free part of the screen where the board is biggest
(`BoardView.freeRects` / `bestView`: left of the cards above the bar, the full width above both,
or between a bottom-left bar and the cards).

- HUD hugs corners with 10px margins; the board fills the screen behind it; the camera keeps
  important squares out from under panels (`hud.updateInsets()`).
- Content-sized panels; caps with `min(<px>, 100% - <margin>)`.
- Phones play **landscape** (test 844 × 390); breakpoints `max-width: 760-900px` and
  `max-height: 500-560px`: shrink type one step, tighten padding, narrow side panels to 270px,
  drop secondary buttons that have another way in.
- Scroll inside panels (hidden scrollbars), never the page.

---

## 9. Interaction and accessibility

- Real `<button>`s for everything clickable; otherwise `role="button"`, `tabindex="0"`,
  Enter/Space. Pop-ups and side panels `role="dialog"` with `aria-label`.
- Focus: `outline: 2px solid var(--accent); outline-offset: 2px` on `:focus-visible`.
- Keys: Escape closes the top layer (question → pop-up → side panel → selection); Enter/Space
  presses the main button; builder: Space+drag pans, arrows pan, −/+ zoom, Ctrl+Z undo.
- Hover is a bonus: anything on hover is also reachable by tap/focus.
- Color is never the only signal: add text, an icon, a sign or a count ("4/4").
- Contrast: light text on navy; dark text on gold and light tints.

---

## 10. Writing on screen

Short, plain, friendly, sentence case, no jargon. Money "1,200G". Name the action on buttons
("Delete", not "OK"). Hints say what to do next ("Pick one, then click or drag on the board").
Status lines say who is doing what ("Rosa is buying stocks..."). Refusals explain how to fix it
("All five warp colors are in use. Unlink a pair first, or link this one to the bank.").
Questions are the title; the sentence under it says what will happen.

---

## 11. Worked example: designing a feature

_Request: "Let builders set each district's starting price."_

1. **Job:** while building, adjust up to twelve prices and see tiles update.
2. **Container:** several values + live board → **side panel** (Board settings), not the action
   bar and not a pop-up.
3. **Controls:** a number per row in a list → **stepper** (not the digit picker); a way back to the
   automatic price → **text link** "Use auto", shown only when the price is custom.
4. **Hierarchy:** district name is the focal point (Lilita, inline-editable); the price is gold;
   "Auto, by distance" is a muted 11px note; delete is a quiet icon.
5. **Layout:** a **district card** per district (4px left edge in its color), count chip "4/4"
   turning green when complete, a dashed "+ Add district" row at the end.
6. **Motion:** none beyond the panel slide-in; values change instantly; holding the stepper
   repeats.
7. **Words:** section "DISTRICTS · 8 of 12"; hint "Each needs exactly 4 properties. In a game the
   nearest one costs 30G less than the average and the farthest 30G more."
8. **Check:** desktop and phone; Escape closes; keyboard works on − / +; the action bar shows
   "Board settings · ready to play".

---

## 12. Checklist for a new or changed element

- [ ] The right **container** (§2.2) and the simplest **controls** (§2.3).
- [ ] One focal point; labels small and muted; section headings uppercase 12px.
- [ ] Built with `h()`; CSS in `style.css` under a commented group, using the tokens.
- [ ] Surface, radius, edge and shadow match its kind (HUD glass / panel / pop-up / inset card).
- [ ] Lilita for titles, buttons, values; Atkinson for the rest; sizes on the scale.
- [ ] Meaning colors via `--pc` / `--dc` / `--lc`; gold only for money, main action, selected.
- [ ] At most one gold button per group; "Close" ghost button top right on panels and pop-ups.
- [ ] No browser dialogs; questions use `ask()` with an action-named answer button.
- [ ] Right motion (morph / pop / slide / rise); reduced motion handled.
- [ ] Keyboard, touch and Escape work; visible focus; names don't wrap out of shape.
- [ ] Looked at in a browser on desktop and 844 × 390; nothing cut off, no dead space.
- [ ] UI Lab control added (a meaningful state, not one per tweak) and listed in a new `LAB_RECENT` entry.
- [ ] If it introduced a new pattern, this guide is updated in the same commit.

Problem entries in Board settings and tile info share inset cards with 14px body text, 1.45 line
height, clear spacing, a colored side edge and a plain severity label (Needs fixing or Worth
checking). Tile-related settings entries are full-width buttons with a View tile position hint.
Click, Enter or Space closes settings, selects the first valid affected tile, centers the camera
on it and opens tile info. Board-wide entries remain readable, noninteractive cards. Tile info
uses the shorter tile-specific wording where available.

### Action-bar lifecycle priority and quiet gaps

`ui/status-messages.ts` gives new action phases priority over old result timers. A phase change
clears obsolete events immediately; repeated updates for the same phase preserve short event
overlays. Keep the last action during the one-second end-turn pause. Show Passing the turn to [name]
when the slower camera glide starts, Rolling during die animation,
Rolled [n] during its one-second hold, then Moving from the first step. Suit/fee overlays last
one second while walking continues, then resume moving without another idle delay. Same-phase
bursts use 0.8-second slots, at most six pending events. Full history stays in the log.

Generic waiting is deferred for 1.2 seconds; overlap that debounce with event reading time,
never add them. Known automatic CPU pre-rolls skip deciding text. Actual controls remain
immediate. Use `hud.action(key,text,kind)` for a real phase, `hud.tick(..., hold, true)` for an
in-phase overlay, and `hud.status` for fallback activity. Preserve the existing morph/typing
reveal and duplicate-purchase consolidation. UI Lab’s Action lifecycle and Event burst → quiet
fallback controls demonstrate the priorities. Turn-camera glides stay 1.6 seconds with reduced
motion snapping the camera; no other decision delays change.

The main menu's Play button doubles as Join: a field inside the big button (right side, labelled
"Have a code?") changes the button itself (gold Play → blue Join with a small 1.03 pop) rather than
adding a second button. The button is a `div.menu-btn` holding a real `<button>` for the label
area and a `<label>` for the field, since an input can't sit inside a button; clicks on the field
never press it. Secondary actions under it (Continue) are slimmer rows, never a second big button.

**Title scene motion** (`titleScene`, menu and setup): kept calm and slow. Rays turn behind the
sun (80s a turn, faint, masked off the disk) while it glows (6s); clouds drift; the logo bobs.
The shops stay still and there are no birds (the owner prefers the scene calm). **Play** breathes (a gold glow around it swells and fades over 3.2s: a `::before` exactly the button's size plus its 6px ledge, with its 18px corners, so the glow starts right at the edge with no gap; two soft shadows, 16px and 40px; the button never
moves, so it stays easy to press) and a shine sweeps across it every 5s; both pause on hover or focus. All
of it stops with reduced motion.

The main menu is a single viewport with no page scrolling or overscroll. Keep top-corner Sound
and Menu and the version chip reachable. The title always sits above the actions; on short screens
(phones in landscape) it shrinks and the tagline is hidden. Fit the complete center group to the
available height when necessary, including Continue and the optional join-name field. Menu pop-ups
and their content retain their own scrolling behavior.

### Stock screen (pop-up + action bar)

**Investing** uses the same pop-up and bar (`investAmountModal`, `stockPopup(..., 'inv-pop')`, 440px,
no visible title): the shop card (`.inv-shop`: the shop's picture on a tile in the owner's color,
Lilita 21px name, "Can grow to" muted), two big cards "Fee a rival pays now" / "After investing" (`.inv-cmp`,
Lilita 26px, the fee after investing green, a green arrow between), the now → after rows (`.inv-row`) and a
centered 12px note (`.inv-note`, gold when cash would go below 0G). Phones lay it out in two columns
(shop and cards left, rows right). The action bar (`.stock-bar.inv-bar`) is the stock bar's: the
digit picker (`suffix: 'G'`, 0 and Max), then Invest (the amount under it) stacked over Back.

Buying and selling stock and the district venture cards (Gift shares, Bull/Bear market) follow the
same pattern as the venture board: the stock market (`marketView(..., { split: true })`: a grid
(`.m-split`, areas `map` / `shops` / `table`) with the map top left, the shop cards (`shopCards`,
`.m-shopcards`: a label column then one card per shop, 58px-tall board art from `shopIcon` for
every kind of property (40px on small screens), fixed row heights, and faint `.msc-fill` cards up
to the biggest district's count so the row never changes size) under it and the table on the right filling the height; the table keeps its width
and the left column (`minmax(min-content, 1fr)`) gives up room first; upright screens
(`orientation: portrait`) stack the three) sits in a centered glass pop-up that does not
dim the board (`.stock-layer > .modal.stock-pop`, only the pop-up catches clicks; the layer's room is
`--top-free` + 8px to `--ask-free` + 8px, it lines up with the action bar (centered, or on the left
with `.ab-left`) and never slides to dodge the cards (covering them darkens the screen,
`blurOverCards`), and it never scrolls: `overflow: hidden`, `fitInLayer` zooms it down to fit). On
small screens (`FILL_SCREENS`: 500px tall or less, or 760px wide or less; the action panel
below takes over on those) the layer gets `.fill`:
the pop-up fills the room (2px under the toolbar, 8px from the sides, over the player cards, 4px
above the action bar) and the layer behind it is a 30% navy wash with a 6px backdrop blur over the frozen board
(see `.over-cards`); the toolbar and the action bar stay above it (`z-index: 7`). **Fitted market**
(`.stock-layer.fill` and `.info-pop`, which gives the stocks page a set height: `.info-pop.stocks`,
600px at most, the whole room on small screens): rows `minmax(0, 1fr) auto`, the map canvas
`object-fit: contain` up to its natural size (`--map-w`/`--map-h`), and `fitMap` adds `.no-map` when
less than `MAP_MIN` (70px) is left for it. Shop cards: 6px apart, 6% white fill, 10px radius, numbers centered in Lilita 16px (14px on
small screens), labels muted 11px right-aligned, names in bold body 13px with the building in muted
10px under it; owned cards 22% the owner's color with a 3px inset strip along the top. The district table then
shows as many rows as fit (`marketView` measures them, a `ResizeObserver` re-counts) as a looping
window onto the list (`holdingsGrid(..., order)`): the selection moving past either end shifts it
by one, wrapping from the last district to the first. Its holder columns come from
`holderColumns`: one per player, or in Teams one per team (`.m-ph.pair`: both faces side by side
in `.m-ph-faces`, 2px apart, on the team's color; `columnShares` counts a shared holding once). The viewer's column (`marketView`'s `viewer`: the
trader in `stockModal`/`districtStockModal`; on the stocks info page `hud.myPid`, else
`hud.activePid`) is marked `.mine`, and `placeGlow` lays `.m-glow` over it (absolute in the
`.m-grid-wrap`, `pointer-events: none`, 8px radius; placed from the cells' layout offsets added up
to the wrapper, and placed again whenever the table changes size, as it does while the action
panel opens): `0 0 4px 1px --pc` plus an inset 10px glow,
its opacity pulsing 0.3 to 0.85 over 2.4s (still at 0.6 with reduced motion). The outer glow fits
the table's 3px column gaps, so it covers nothing.
Tall narrow screens (760px wide or less,
600px tall or more) bring back the title, map and shop cards above the table. The live auction
uses the same frame, and the decision is in the action bar (`.stock-bar`):
the summary card (`.m-card`, compact), the digit picker with Max beside it, then `.tb-btns` with
the gold "Buy 10 shares" (the total under it: "Total 100G"; selling: "You get 120G") stacked over a
ghost Skip/Cancel of the same width, the pair filling the bar's height with the gold one the bigger
(19px vs 15px, `flex` 1.7 : 1) (the card bars: "Take 20 shares" / "Free", "Pick Gold Street" /
"Price +20%"). Changing district in the pop-up redraws the bar in place (no new prompt, so the bar
doesn't morph). The summary card has no dividers: market price + shares held, then price per share

- cash. The toolbar's **View board** chip (`.view-chip`, `hud.offerViewBoard(el)`; while on offer it
  pulses (scale 1.06) with a gold glow every 1.6s; it morphs into
  "Back": width eases over 260ms while the word cross-fades, colors transition) hides the pop-up with
  the pop-up closing motion (sink 14px, shrink to 0.97, fade, 180ms; showing again plays the 220ms
  opening motion) and the action bar morphs to its new content (`hud.morphChange`)
  (`hud.setPeek`, `board.overviewHold` for an auto whole-board view); the stock bar then swaps to a
  short note with a gold "Back to stocks". The deal chip is `.m-corner` (absolute, top right of the card); the price per share
  is an `.m-line.m-pay` row in gold (a deal strikes the market price through and glows the
  player's price green). The digit picker runs with `minButton: false` and no suffix, Max
  beside it with even padding. The bar's padding is the same on all four
  sides (12px, phones 8px; no min height). The card's heading names only the action and district
  ("Buy Brick Row shares"). A discount or premium is a `.m-deal-row`: the green deal tag, the market
  price per share struck through, and the player's price in green Lilita with a pulsing glow
  (`.m-deal-price`, still under reduced motion). Shaken districts get `.m-shake.on` (a red
  falling-chart icon) after their name in the table; every name has the empty 14px slot. Phones: the pop-up keeps only the district
  table (6 rows at a time, shifting by one to follow the selection), the digit faces shrink to 32x34 and the "shares you hold" line (`.m-line.held`) is hidden.

### Auction (action bar + board, live)

The live auction is all in the action bar (no pop-up): one live `hud.prompt` that stays up for
the whole auction and is redrawn in place (no morphing between bids), with the lot in the tab
(`Auction: Kai's Bay Market shop`, kind `money`). Left (`.au-ask-text`): the leader line in gold
Lilita 18px ("Kai leads with 340G", "You lead" for the one bidder on this device; `aupop` on each new
bid), the countdown (`.au-clock`: a 16px bar, min 220px, emptying to the end with "Sold in 3s" on
it, gold, red for the last 2 seconds; every bid refills it) and the bidder chips (`.au-bidder`:
pills with a 20px portrait, name and In / Leading in gold / Passed / Too pricey faded; phones drop
the name). Right: a row per bidder on this device (`.au-me`): ghost **Pass**, then gold
**Bid** with "Your bid 374G" under it, or a "You lead" / "Passed" tag (`.au-tag`); several people on one device get their name
first in their color. Watchers get the same bar with no buttons. The lot glows on the board
(`setChoices`) in the leader's color (gold before any bid), labeled with the bid to beat. The
result is a prompt ("Sold!" / "No sale" in the tab) with Continue (auto after a moment). Picking
a property to auction is on the board like buying (`auctionOnBoard`: value labels, the question
and facts in the bar after a tap, Auction it / Cancel).

### Fitting small screens

Phones in landscape can be 320px tall. Rules, in order: (1) pack first: short labels
(`.tb-long` / `.tb-short` in the toolbar), compact rows (the player cards scale down as a whole, 5.14), hide decoration (the info chip's game name); (2) then shrink: a board or
pop-up whose contents don't fit its layer gets `fitInLayer(box)` (CSS zoom, down to 55%) rather
than scrolling or clipping; the player cards shrink with `fitCards` so they never reach the
toolbar; (3) layers above the action bar pad their bottom with `--ask-free` (the bar's real height),
never a fixed number. Check 568x320, 667x375 and 844x390 with five players.

### Choices that cover the whole board

When almost every square is a choice (`setChoices(..., { plain: true })`, used when the options
are more than 60% of the board), don't dim, light or pin anything: only the hovered square glows,
and the bar says "Tap a square". Lighting the whole board hides it and costs frame time.

### Badges on picture cards

A count on a picture card (the build bar's "2 left") is a small navy pill in the card's top right
corner (`.bp-left`: 9px bold, `--text`; red when 0). On phones it shows the number only, so it
doesn't cover the picture.

### UI Lab

The Lab's controls live in a pop-up (`.lab-panel`, glass, 14px radius, up to 580px wide, under
the top-left chips, a 180ms pop-in from the top left) that the version chip opens and closes
(`.lab-ver`: a gold "UI Lab" `.lab-ver-tag` and the build in a 2px grey outline, gold with a soft
gold glow while open; Escape and the
pop-up's round × close it too; the open state is remembered on the device). It overlays the
screen (it doesn't take room from the board or pop-ups). Inside: a header (Lilita gold "UI Lab",
a pill search field, ×), the target player as pills in each player's color (filled when chosen),
then two panes. Left, the categories (`.lab-rail`, `LAB_TABS`): **New** (only the new controls, from every section: those in `LAB_RECENT` entries
(`ui/lab-recent.ts`) that this device hasn't tapped and first saw no more than 5 pushes ago,
counted with the build's commit count `BUILD.n`; remembered in `localStorage['aa-lab-new']`; a
tapped control stops glowing at once and leaves New when the Lab next opens) first, then one per
group of sections (**Every bar use** gathers every scenario that fills the action bar, by sub-header,
plus the pop-ups that take it over; its tiles tap the same control elsewhere in the Lab, so each
scenario is written once), each with its number of controls; the chosen one is gold on a gold 16% fill,
and a gold dot marks categories with new controls. Right, the controls (only this pane scrolls):
each section has a small muted uppercase heading and note; big sections split into sub-headers
(`sub` in `lab.ts`: `.lab-group` with a light 12.5px bold `h5` over a thin rule), then the
controls as even tiles in a grid (`.lab-row`, min 150px, left-aligned 12.5px bold text on white
6%, a gold outline on hover). View switches (who is watching, card layout, log style, stock
system, the Lab's board) are not tiles but toggle chips (`toggle`: `.lab-toggle`, its muted name
then pill `.lab-chip`s, the current one gold) at the right of their sub-header; a new toggle
glows and shows its sub-header in New. Search looks through every
category; "No controls match." shows when nothing does.

Board controls (the Board effects section, made with `boardBtn` in `lab.ts`, except the builder
button) step the pop-up aside so the effect can be seen: it fades out (160ms), 0.5s later the
effect plays, and 0.5s after it has finished (its promise resolves, then no board effects are left
and the camera is at rest, at most 8s) it pops back in on the same tab and scroll position.
The **Turn moments** section (Board tab) plays real rolls in a separate, non-saving game, like the
Arcade Lab: "Roll and choose where to land" (the target player rolls a 4, free to go either way, so
the glowing choices come up) "Roll after a motel check-in" (6 saved spaces and a roll of 7: the saved die pops out of the motel)
and "Check in again with two dice" (4 saved and a roll of 3, one square before a motel: checking in
keeps only the 3 and the old die puffs away).
Opening or closing the pop-up by hand meanwhile cancels the return (`playOnBoard`). "Travel
through a portal" walks the target player three tiles up to a portal, through it, and three tiles
on. While the
effect plays, the camera zooms in on the target player at the game's close zoom and follows them
(so a ride or a ring stays in view, as in a real game), then returns to the Lab's overview zoom as
the pop-up comes back. The zoom controls (Zoom in, Zoom out, Zoom modes) pass `focus: false` and
leave the camera to themselves.

### Arcade games (board + action bar)

Available venture panels scale up on hover only while picking, with a 10px glow in the choosing player’s color as a blur around it (14px) and fading in from its inner edge (12px inset blur, no solid ring) (`--pc` on `.vgrid`, taken from `VentureView`’s player rather than the local viewer). Flipped panels keep their owner color and do not get the hover glow; the board player's own (and a teammate's) flipped panels get `.mine`: they pulse so they stand out: grow to 1.1x and back, brightening 15%, with a white 2px inner ring (55% to full white), a white inner blur and a blurred `--pc` glow (6px at 55% to 14px at 90%) (`vb-mine`, 1.8s; a bonus line's gold `.in-line` glow takes over; reduced motion: still, with the white ring and a 10px glow). The player who drew the card gets the card in the action bar with a greyed-out OK from the moment the tile flips (`PromptButton.ref`), turned on in place by `read`, so the bar changes size once. UI Lab: Venture grid (play); choose a target player to preview their color.

The venture board's layer keeps `--venture-ask` free at the bottom: `max(116px, --ask-free)`
(94px on screens 500px tall or less), the room the action bar takes once it shows the card
drawn, so the board never jumps or shrinks as the bar grows (the arcade layer does the same).

Arcade games follow the venture board: a glass board centered on the screen
(`.arcade-layer > .arcade-stage`, kept clear of the toolbar, the action bar and, on phones, the
player cards) and the action bar for words and buttons. Never a pop-up. The room kept for the bar
is at least its tallest arcade prompt (156px), so the board stays still as the bar changes between
steps.

- **Board head:** the game name in Lilita gold, a muted one-line subtitle ("Leg 1 of 3", "Everyone
  may bet"), and for party games a row of portraits: gold ring + bob = still choosing, green tick
  = locked in. Everyone chooses at the same time, so there is no "waiting" state.
- **Pick, then lock in:** party choices are picked first (the picked option gets a gold inset
  outline, `.aa-pick[aria-pressed='true']`, or the board zone/chest is pressed) and a gold **Lock
  in** button sends it. After locking in, the status line names who the round still waits for.
- **Action bar (`.aa`):** a Lilita title saying what to do or what happened ("Rosa: pick a chest",
  "Rosa leads after leg 2"), one muted hint line with the numbers that matter, and the controls on
  the right (stacked under the text on phones). One gold button; equal options (Sprint / Grab
  coins) are plain buttons; Skip/Take are ghost. Results end with a gold Continue that also moves on
  by itself.
- **Picking on the board:** things you choose (slots, cards, bets, chests) are tappable on the
  board with the build picker's selected look (gold tint + 2px inset ring + lift); the action bar's
  gold button then names the choice ("Bet 20G on Red", "Take the 150G chest").
- **Art:** smooth icons (`coinIconURL`, `starIconURL`, suit icons, wild card), cream "paper" faces
  for slots and cards, player portraits for people. No text-symbol stand-ins.
- **Sound:** the venture board and each arcade game have their own music (`HotSeat.setScene`, `GAME_MUSIC`); a card
  flipping plays `flip`.
- **Motion:** slots not kept spin (symbols flick past blurred every 70ms, then stop left to right with a small bounce, `reelTick`/`reelStop` sounds); memory cards flip with 3D `rotateY`
  and `backface-visibility: hidden`; derby runners are the players' walking sprites (no circle), stepping one space at a time along their lane (`.derby-lane`: name and coins on the left, a row of cells that fill in the player's color behind them, every fifth cell taller, the finish flag on the right); the counter (`.as-count`, `ArcadeStage.counter`: Coin Derby's "Leg 2 of 3" or Lucky Wheel's "2 of 4 bets in", over a pip per leg or player, gold when done, the current leg pulsing) sits centered in the pop-up's header; Lucky Wheel's bets are tiles (`.wheel-zone`): Red and Blue span half the row each in a red or blue gradient with white text, the groups a third each with their numbers; each name has its payout beside it as a gold pill (`.wz-x`, "×1" / "×2"); the picked bet lifts with a gold ring and glow; the wheel spins about
  four turns and eases out; chest lids swing open. All respect reduced motion.

### Board PNG layers

Use the rounded, outlined toy-town PNG set in `assets/tiles-v2` for static board art. Retain
existing paired Checkpoint/Circus/Motel art. Fixed details belong to the transparent base; owner,
district and transport colors use a same-size grey tint mask. Base-only art keeps its colors.
Square and hex shells share icon art; each shell has its own aligned border/shadow/selection
sprites. Text, amounts and motion remain live. Inspect masks and red/blue composites with the
UI Lab’s Tile sprites and tint layers control; keep original assets for reversible art changes.

### Painted property set

`assets/properties-v3` uses the same charcoal outlines, light rim, rounded shapes and soft painted
shading as the special-tile sprites. Cream walls, green planting and gold details remain fixed;
roofs, awnings, banners and signs take the owner's color through explicit grey tint layers.
Tier silhouettes grow from cottage to tower, boutique to mall and small tent to grand circus.
Bank art keeps its gold roof. Keep all previous art files; property-only rollback uses
`PROPERTY_SET` in `props.ts`. The existing layer inspector and Design gallery show the active set.

### Random suit tile

The builder adds Random suit to the existing two-column Suits palette and uses its normal tile inspector. The tile uses a custom fixed-color PNG (`symbols-v22/random-suit-base.png`): four freestanding colored suits and small gold shuffle arrows, with no card backing, matching the rounded board art; the four live suit symbols provide a fallback while art loads. It uses the suit color in Tile types view, a clear Random suit name and description, and the ordinary immediate suit pickup feedback. No prompt is needed: the engine chooses one missing suit. Landing also opens the usual venture board. UI Lab’s Random suit tile button demonstrates the tile and a real passing pickup with two suits missing.

### Builder Move tool

Add Move to the existing icon-only tool rail, beside Select. Use a tile with outward arrows icon, the existing hover name and selected treatment, and hide the Tiles pane. Use a grab cursor at rest and grabbing during a direct drag. Reuse the selected-tile movement preview, original-position outline, grid snapping, and red invalid-drop outline. The status says to drag and release; Escape cancels. Direct dragging works with a pointer or one finger, and two fingers cancel the drag before panning/zooming. Keep Select’s click-to-place group move. UI Lab’s Board builder: Move opens a sample board with the tool active.

Draw replaces Place, retaining its pencil icon and tile pane. Buildings contains a neutral Property option, a Jackpot tile and a Districts option pictured with three rounded color regions. District painting expands the action bar for its color controls; other tools retain the collapsed status bar when they have no actions. Unassigned properties show No district in their inspector. The inspector uses the same four-member rollover policy. UI Lab has Board builder: Draw and Board builder: Districts previews.

### Fresh-game entrance

Setup to game is a **circle wipe** (`game-opening.ts` `irisToGame`): the real setup surface stays on top, inert, while a full-screen black layer (`.iris`: a clear circle, `.iris-hole`, with a 200vmax black shadow around it; its size is set each frame since a scaled shadow would shrink too) closes to the middle with an ease-in, holds black, then opens on the bank with an ease-out (`TIMING.irisClose/irisHold/irisOpen`). Use it only for entering a game; other screen changes use the screen swap below. After the jumps, the **turn-order roll** lines the players up in a row across the bank in seat order (`BoardView.lineup`, a 320ms hop each way, `TIMING.orderLineup`; columns as wide as the label, at least 48 world units) and puts each die just above its own player's head (`BoardView.orderDice`, 42px dice, tumbling like the team dice), each with a pill under it in the player's color ("1st Rosa", Lilita 14px, a white 2px ring) that pops in with a 1.15 overshoot; then the player cards slide in from the right one by one as a list (`Hud.introCards`, individual `translate`/`scale` so the active card's own transform stays) and a stack folds up with the usual glide.

**Screen swap** (`ui/screen-swap.ts`): moving between menu screens shrinks the old screen's parts away (to 0.85 and 6px down, fading, 180ms, ease-in, half the stagger) and pops the new ones in (from 0.85 and 10px down, over 1.03 to rest, 380ms, 40ms apart, at most eight steps of stagger). The parts are listed in `PARTS` (top bars' buttons, panels, the seat bar, collection cards); the shared town scene never moves. A new screen adds its parts to `PARTS`.

Use the actual setup surface as the cover the wipe closes over, with no new pop-up or loading controls. The board holds on the bank with its HUD and all tokens hidden before the first rendered frame. Players jump out in turn order and scale up from the bank door into their regular slots, staggered rather than simultaneous. Keep name plates hidden during this introduction. A soft rising sweep and bell chord are a one-shot Effects sound (`gameStart`); fade setup music out and hold game music until all players land.

Once everyone is on the board, the HUD’s existing containers enter: info chip first, toolbar next, then player cards and the action bar. Animate opacity and additive `translate` so existing fixed positions, card stacking and action-bar centering are preserved. The new board itself fades in without transforming its canvas host (canvas dimensions must remain accurate). Hold input and engine turns until the entrance is complete. Honor reduced motion with immediate static visibility, and cancel all entrance work when the game is destroyed. Do not replay this on a saved resume or reconnect. See TIMING.opening* for all durations and UI Lab → Game opening for the real sequence. Remove Sound from the game menu; keep the Music toolbar chip and its existing pop-up.

The Draw palette paints selection feedback with the exact shared `drawTileGlow` board renderer: gold tint, pulsing white outline, and two expanding rings in square/hex geometry. Its transparent overlay canvas has extra room for the rings, shares the artwork transform, and does not shift the selected art. Hover and keyboard focus use `tileShape` for the current grid instead of rectangular button backgrounds or outlines. Only the selected overlay animates, only while the pane is visible; pointer/focus changes repaint as needed, reduced motion gives a static outline, and closing/rebuilding the editor cancels pending work. UI Lab: Board builder: Draw.

The Draw panel’s Districts icon contains exactly three colors. On a hex grid, three equal inset pieces form a hexagon, with rounded corners and visible gaps between them. On a square grid, two rounded upper blocks sit above one wider rounded lower block, with matching gaps. The shared square/hex selection and hover feedback remains aligned around the icon. This affects only the brush icon; all twelve actual district colors remain available.

### Jackpot in Buildings

Rename only the Draw palette category Properties to Buildings; keep the Property tile, Districts brush and the game’s separate Properties chip names. Add Jackpot as a third art-only option, sharing square/hex hover and selection feedback. Its custom cream/gold public coin-vault sprite uses a fixed-color base PNG with no owner tint. Render it at the property art position with the current pot as live money text below; keep room between artwork and amount. The inspector describes the 10G pass contribution and land-to-claim rule, with no ownership or district controls. Contributions and payouts use ordinary money feedback, with the vault as the destination/source respectively. UI Lab has Buildings and Jackpot: pass and collect previews.

### Shared painted HUD symbols

Use the board’s painted suit and effect PNGs in player cards and player pages: blue Spade, red Heart, yellow Diamond, green Club, the existing green Boon coin burst and cleaned pink Boom coin burst. Missing suits use `symbols-v22/*-empty.png`: the sprite's own silhouette as a faint white slot with a soft rim. On player cards the suit images are drawn at 22px (16px on phones) with negative margins, since the PNGs keep a transparent margin round the symbol. An active Boon or Boom is no longer drawn on the card as a symbol (see Card effects); the player page still uses the symbols. Suit Yourself uses the purple/gold star card; Random Suit is a freestanding shuffle with no card. `symbols-v22/` preserves the toy-town style, transparent margins and fixed colors. Warp uses a flat equal-width/height four-point star, cream fixed rim and aligned grey tint. `SYMBOL_ART_SET` restores preserved art. The Stack chip uses three overlapping cards, with no arrow.

Pop-up hover expansion keeps the existing card glide and cancellation guards. Observe mouse position through the backdrop rather than raising cards above the dialog or enabling pointer events. Actual dialog/action-bar controls retain precedence; card/button clicks and keyboard activation stay blocked. Moving off the stack folds it; View board restores ordinary interaction. UI Lab: Updated symbol artwork and Stack: hover during a pop-up.

### Gain and Lose tiles

Use the existing Draw → Specials icon grid and tile inspector for Gain 10G and Lose 10G. Fixed-color `money-v23/` sprites pair a gold plus/minus coin with a blue/red circular backing, cream rim and warm outline matching the painted board art. A symbol distinguishes gain/loss without relying on color. Keep them centered within the square/hex tile like other specials, with the same palette hover/selection feedback. The inspector and tooltips explain that passing does nothing and transport arrivals count. On stopping, use existing coin travel, colored floating cash, card count-up and money log entries; announce the fixed cash result immediately without a redundant landing pause or duplicate log announcement. UI Lab’s Gain and Lose tiles plays both effects; Board builder: money tiles opens the real palette.
