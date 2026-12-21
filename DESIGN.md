---
name: Arcasa
description: Your home laid out like a developer's unit brochure. One clean plan, one area schedule, and furniture you know will fit.
colors:
  bronze: "#8C6A3E"
  bronze-hi: "#7E5F37"
  bronze-ink: "#74552D"
  on-bronze: "#FBF7F0"
  ground: "#DDD6C9"
  sheet: "#EEE9E1"
  field: "#F6F3EE"
  hover: "#D3CBBD"
  ink: "#24221F"
  ink-2: "#57524A"
  rule: "#C9C0B1"
  cover: "#2F2B27"
  field-edge: "#8A8276"
  shell: "#34302B"
  shell-ink: "#B5ADA0"
  shell-on: "#F1ECE3"
  shell-mark: "#C79B5E"
  fits: "#3F4E33"
  tight: "#7A5212"
  big: "#8A3322"
  floor: "#EEE9E1"
  dot: "#BDB4A5"
  wall: "#24221F"
  window: "#6F8591"
  door: "#6B655C"
  piece: "#BCB4A6"
  piece-on: "#6E655A"
  bronze-dark: "#C79B5E"
  bronze-hi-dark: "#D3A96C"
  bronze-ink-dark: "#D5AE76"
  ground-dark: "#191714"
  sheet-dark: "#25221E"
  field-dark: "#2D2A25"
  cover-dark: "#0F0E0C"
  hover-dark: "#2C2925"
  ink-dark: "#ECE6DB"
  ink-2-dark: "#ABA396"
  rule-dark: "#3B3732"
  field-edge-dark: "#7C7468"
  shell-dark: "#12110F"
  shell-ink-dark: "#A39B8E"
  fits-dark: "#AFC293"
  tight-dark: "#E2B261"
  big-dark: "#EC9783"
  dot-dark: "#4A453E"
  wall-dark: "#8A8276"
  window-dark: "#8FA6B2"
  door-dark: "#9C9488"
  print-paper: "#FFFFFF"
typography:
  display:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(34px, 7.5vw + 6px, 54px)"
    fontWeight: 500
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 500
    lineHeight: 1.2
  title:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.08em"
  label-ar:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.65
    letterSpacing: "0em"
  wordmark:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.16em"
rounded:
  hairline: "1px"
  dot: "3px"
  kbd: "4px"
  sm: "6px"
  seg-inner: "7px"
  tile: "8px"
  badge: "9px"
  md: "10px"
  switch: "13px"
  lg: "16px"
  target: "22px"
spacing:
  row: "14px"
  stack: "16px"
  gutter: "20px"
  section: "24px"
  gutter-wide: "clamp(32px, 4vw, 56px)"
components:
  button-primary:
    backgroundColor: "{colors.bronze}"
    textColor: "{colors.on-bronze}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.bronze-hi}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.hover}"
  button-small:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "44px"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    size: "44px"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "48px"
  segmented-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    typography: "{typography.title}"
    rounded: "{rounded.seg-inner}"
    height: "40px"
  tab-bar:
    backgroundColor: "{colors.shell}"
    textColor: "{colors.shell-ink}"
    typography: "{typography.label}"
    height: "64px"
  tab-bar-active:
    textColor: "{colors.shell-on}"
  dialog:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "12px 22px 24px"
    width: "min(480px, calc(100vw - 24px))"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
  add-to-room:
    backgroundColor: "{colors.bronze}"
    textColor: "{colors.on-bronze}"
    rounded: "{rounded.md}"
    size: "44px"
  key-number:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "20px"
---

# Design System: Arcasa

## December 2026: at full strength

The Unit Plan read as flat on a phone: every surface sat within a few percent of the same stone, and the three-size
scale left titles barely above body text. It now runs at full strength, keeping its world (stone, charcoal, bronze,
rooms drawn to scale, the schedule) and changing four things:

- **The cover.** The top of the welcome, homes and home screens is a basalt band, edge to edge (`.cover`, colour
  `cover`). It re-inks every token it holds (light ink, mid-stone walls, lit bronze) so the same components read on it.
  The home's cover carries the name at display size, the facts, and the key strip; away from Rooms it shrinks to a
  compact bar. On wide screens the welcome is a split: cover and rendered room on one side, signing in on the other.
- **Sheets.** The plan, the room schedule, each home, each product and each retailer group sits on a sheet that is
  clearly lighter than the ground, with a soft low shadow (`--lift`). Hairlines stay inside sheets. Plan floors on a
  sheet use `field`, so the drawing still reads as paper.
- **A fourth size: display.** Covers and pane titles (Furniture, Shopping list) use the display size. Everything else
  keeps 26 / 16 / 12 and ranks by weight and tracked caps. Catalog section heads became titles (26px, no caps).
- **The product leads.** The welcome shows a real render of the sample living room from Arcasa's own 3D view
  (`public/img/welcome-room.webp`), captioned like a brochure plate with its size and fit. Product renders are larger
  (square tiles), and the list shows proper thumbnails.

Where this section and older text below disagree (the Three Sizes Rule, "no shadows on cards", the stone values),
this section wins.

## Overview

**Creative North Star: "The Unit Plan"**

Arcasa lays a home out the way a Dubai developer's brochure lays out a unit: one clean plan and one area schedule, with nothing else on the page. Each room is a line in a schedule with its size, its free floor, its fit and its cost. Each room is also a plan drawn in charcoal poché on a pale floor. You switch rooms from a strip of plans drawn to one shared scale. The look is calm, dense and exact. Rows are separated by hairline rules, figures sit in one tabular column, and labels are set in small tracked capitals.

The light is warm and low-glare. In the day the ground is stone, with a slightly lighter sheet tone for floors, fields and dialogs. At night the same stone dims to warm basalt and follows the phone's setting. Bronze is the one accent. It marks the primary action and whatever is current: the current room, the selected piece, the open tab. Basalt is kept for the tab bar, the shell's one solid colour field. The system does not use cushioned tiles, chips, shadows on cards, or a white retailer canvas.

Arabic and English share one typeface, Alexandria, self-hosted as variable woff2 (weights 400 to 600) with Arabic, Latin and Latin-ext subsets. RTL is mirrored with logical properties throughout.

**Key Characteristics:**
- Stone ground, charcoal ink, hairline rules, and no box around any row.
- One accent, bronze, used for the primary action and the current state.
- Three type sizes. Rank comes from weight and tracked caps, not from size.
- The key strip: every room drawn to one scale, which also works as the room switcher.
- A fixed fact line for every room and every piece, always in the same place.
- Fit status always shown with a glyph, a colour and words.
- Warm basalt dark mode in which walls turn mid stone.

## Colors

The palette is warm stone and charcoal, with one bronze accent and three earthy status colours. Every light token has a dark twin (the `-dark` keys), applied through `prefers-color-scheme: dark`.

### Primary
- **Cast Bronze** (bronze): the primary button, the add-to-room button, the current room's walls in the key strip, the selected piece's outline and size pill on the plan, the current-row dot in the schedule, the loading rule, selection highlight, and the text caret. In dark mode it lightens to Lit Bronze (bronze-dark).
- **Bronze Pressed** (bronze-hi): hover and press state of bronze fills.
- **Bronze Ink** (bronze-ink): bronze used as text (the current room's name in the schedule and key strip, the filter count). It is darker than the fill so it passes contrast on stone.
- **On Bronze** (on-bronze): text and icons on a bronze fill. It is warm off-white, never pure white.

### Neutral
- **Stone Ground** (ground): the page. It is warm and dim, chosen so there is no stark white anywhere on screen.
- **Plan Sheet** (sheet / floor): one step lighter than the ground. Used for plan floors, product tiles, dialogs, and the layout-sheet document.
- **Field** (field): text inputs and selects. It is the lightest surface and is always edged.
- **Hover Stone** (hover): the hover wash on rows and quiet buttons.
- **Charcoal Ink** (ink): text, the walls in light mode, header rules over schedules and tables, the selected segment, and the toast.
- **Second Ink** (ink-2): secondary text, fact lines, dimension lines, and tracked-cap column heads.
- **Hairline** (rule): every separator between rows and the border on quiet buttons.
- **Field Edge** (field-edge): the 1px edge on inputs and the off-state switch track.
- **Basalt Shell** (shell), **Shell Ink** (shell-ink), **Shell On** (shell-on), **Shell Mark** (shell-mark): the tab bar and its idle text, active text, and active underline and count badge.
- **Plan inks**: dot (the 50 cm floor dots), wall (solid poché), window (cool grey-blue double line), door (dashed swing), piece and piece-on (furniture fills in the key strip and illustrations).

### Status
- **Sage** (fits), **Amber** (tight), **Brick** (big): fit status. Each colour is always paired with its own glyph and with words (see The Three Signals Rule). Brick is also the danger colour.

### Named Rules
**The One Accent Rule.** Bronze is the only accent. It marks the primary action and the current room, piece or tab, and nothing decorative. If something is bronze, it is either the next thing to do or the thing you are on.

**The No Stark White Rule.** No surface on screen is pure white. Grounds are warm stone (lightest: field), and text on bronze is warm off-white. White paper (print-paper) appears only in print, where the sheet is real paper.

**The Mid-Stone Walls Rule.** In dark mode, walls are drawn in mid stone (wall-dark), not in light ink. A bright outline on basalt glares, while a mid-stone wall still reads as a wall.

## Typography

**Body Font:** Alexandria (with Segoe UI, system-ui, sans-serif)

**Character:** Alexandria is a geometric sans that covers Arabic and Latin with one voice. Its wide, even letters suit figures and capitals, so the schedule reads like a printed spec.

### Hierarchy
- **Headline** (500, 26px, 1.2): the home name on Rooms, pane titles, dialog titles, empty-state heads and the layout-sheet title. Away from Rooms on phones, the home name steps down to title size, so the work owns the screen.
- **Title** (500 or 600, 16px): room and piece names, prices, buttons, and section heads. It is the body size, distinguished by weight.
- **Body** (400, 16px, 1.5): running text, fact lines on desktop, and notes (60ch max).
- **Label** (500, 12px, 0.08em, uppercase): column heads, fit words, key-strip room names, the save state, catalog section heads, small buttons (0.06em) and desktop tabs. Meta lines (size, retailer) use the same 12px at 0.02em without caps.
- **Wordmark** (600, 26px, 0.16em, uppercase): "ARCASA" on the welcome screen. The bar brandmark uses 16px at 0.14em.

### Named Rules
**The Three Sizes Rule.** On screen there are three sizes: 26px, 16px and 12px (13px in Arabic). Rank comes from weight (400, 500, 600) and tracked caps, never from a fourth size.

**The Tracked Caps Rule.** Tracked uppercase is only for labels and small buttons. In Arabic, all letter-spacing is zeroed (`html[lang="ar"] *`), the small size rises to 13px, and body line-height opens to 1.65. Arabic has no case, and tracking pulls its letters apart.

**The Lowercase cm Rule.** Dimensions are written as width × depth with a lowercase "cm" ("520 × 410 cm", Arabic "سم"), with tabular numerals. Areas are written in m² to one decimal.

## Layout

The layout is phone-first, a single column with a 20px gutter (respecting safe areas) and the basalt tab bar fixed at the bottom (64px plus safe area). On the editor, one area owns each screen. Rooms shows the key strip and the area schedule. Plan shows the plan with one inspector row beneath it. Furniture shows the catalog grid. List shows the basket by retailer. On phones, panes are switched by the tab bar, not stacked.

At 1000px and up, the editor becomes two columns. The left column (clamp(400px, 33vw, 480px)) holds the home name, the facts line, an inline basalt tab bar (56px, rounded 10px, tracked-caps tabs) and the open pane. The right column holds the plan, which stays sticky in view beside every pane. The gutter widens to clamp(32px, 4vw, 56px). The page maxes at 1360px. The homes list is an auto-fill grid of 340px minimum, and the welcome screen splits into the plan illustration and the form.

Rhythm: rows pad 14px top and bottom, stacks gap 16px, panes gap 20px, sections 24px. Catalog cards sit in an auto-fill grid (150px minimum, 2 columns on desktop) with a 28px by 16px gap.

### Named Rules
**The One Area Rule.** Each screen has one working area. The home name and facts step down when the work is elsewhere. Nothing competes with the plan or the schedule.

**The Key Strip Rule.** Every room in the home is drawn to one shared scale, bottom-aligned, in a row that scrolls sideways. The current room has bronze walls and a bronze-ink label. Each room is a button with at least a 44px target, even when its drawing is smaller. The strip switches rooms on Rooms and on Plan (where it is compact, without labels).

## Elevation & Depth

The system is flat. Depth comes from tone (stone ground, lighter sheet, lightest field) and from rules: a charcoal 1px rule heads every schedule, table and inspector, and hairline rules separate rows. Cards, rows and tiles carry no shadow. Only layers that truly float above the page (dialogs, the toast, the scanner's result card) take the float shadow, and dialogs sit over a warm scrim (rgba(30,28,25,.42)).

### Shadow Vocabulary
- **Float** (`box-shadow: 0 18px 40px -18px rgba(36,34,31,.45), 0 2px 8px -4px rgba(36,34,31,.2)`; darker in dark mode): dialogs and the toast only.

### Named Rules
**The Hairline Rule.** Rows are separated by 1px rules and never boxed. A charcoal rule opens a list or table, and hairlines separate its rows. No card shadows.

## Shapes

Corners are gently rounded and consistent. Buttons, inputs, segmented frames, the desktop tab bar and the layout-sheet document use 10px. Dialogs and the scanner panel use 16px (bottom sheets on phones round only the top). Product tiles use 8px, segment insides 7px, and swatch chips and the focus ring 6px. Round things are fully round (status dots, count badges, swatches, the switch). Plan walls are square-cornered (miter joins), and furniture pieces have softly rounded corners with a darker front-edge line that shows which way they face.

## Components

### Buttons
- **Shape:** gently rounded (10px), 44px minimum height (52px for full-width primary actions).
- **Primary:** bronze fill, on-bronze text, title weight, 0 18px padding. There is one per screen: the next thing to do (Add a room, Place it, Print or save PDF).
- **Secondary:** transparent with a hairline border and ink text. Hover is a stone wash. Press nudges down 1px.
- **Small:** the same outline, 12px tracked caps (0.06em), 0 14px padding, still 44px tall.
- **Danger:** brick border and text. Armed ("Tap again to delete") it fills brick for four seconds.
- **Icon buttons:** 44 × 44, transparent, or hairline-edged in the inspector's action row. A count badge (bronze, fully round) shows alternatives.
- **Focus:** a 2px ink outline, offset 2px, on everything.

### Segmented control and switch
- **Segmented:** a hairline frame with 3px inner padding. The chosen segment is filled ink with ground-coloured text, and the others are second ink.
- **Switch:** 44 × 26 track outlined in field edge. When on, it fills ink and the knob slides (mirrored in RTL).

### Inputs / Fields
- **Style:** field fill, 1px field-edge border, 10px radius, 48px minimum height, 16px text. Labels above are tracked-cap labels in second ink. Selects draw their own chevron and flip it in RTL.
- **Focus:** the border turns ink, plus a 2px ink outline. The caret is bronze.
- **Error:** a brick message in label size beneath the field.

### Navigation
- **Tab bar:** basalt (shell) with four tabs (Rooms, Plan, Furniture, List), each an icon over a 12px label. Active text is shell-on with an 18px bronze underline. The List tab carries a bronze count badge. On desktop it becomes an inline rounded bar with tracked-caps tabs.

### The Area Schedule (signature)
A column head (Room / AED, tracked caps) over a charcoal rule. Then one row per room: the name and AED figure on the first line, then the size and free floor ("520 × 410 cm · 17.4 m² free") with the fit status on the second line. A hairline sits between rows, and a Total row closes the schedule. The current room gets a bronze dot and a bronze-ink name. The whole row is a button with a stone hover wash.

### The Inspector (piece or room row under the plan)
It opens on a charcoal rule. For a piece: a 56 × 44 swatch, the name, the fact line (size in cm, then fit), and the price. Then a row of outlined icon actions (turn, photo match, alternatives, remove) and colour swatches. For a room with nothing selected: the free floor and piece count, the AED total, and an "everything fits" status. Alternatives open beneath as hairline-separated rows.

### Fit Status
A 14px masked glyph plus words, in the status colour: a ticked circle in sage for fits, a warning triangle in amber for tight, and a crossed circle in brick for too big. In rows the words are tracked caps.

### Plan Drawing
Solid charcoal walls (mid stone in dark mode). Floor dots every 50 cm. Windows are a double cool line, doors a dashed swing. Pieces are drawn as pale fills with a hairline edge and a front-edge line. Overall dimensions sit outside the walls in second ink with lowercase cm. A piece with a fit problem gets a dashed amber or brick outline.

### Catalog Card
A 4:3 plan-sheet tile (8px) showing the piece's footprint or render, with the fit status top-start and the size bottom-end. Beneath it: the name (two lines at most), a meta line (retailer · style · shape), colour swatches (44px targets), the price, and a 44px bronze add button. There are no card borders or shadows.

### Layout Sheet
The brochure itself: a sheet-tone document (10px radius, generous clamp padding) opened by a charcoal header rule. For each room, a plan sits beside a table. In the plan, each piece carries an ink number badge (key number), and the same number leads its table row. Print drops to white paper and black ink, and hides everything but the document.

### Dialogs, Toast, Loading
Dialogs are sheet-tone with a 16px radius and the float shadow. On phones under 640px they become bottom sheets. The toast is ink on ground, 10px radius, and sits above the tab bar. Loading is a 2px bronze rule that draws across a hairline track. The launch and scan-complete moments draw the room's walls, then settle its pieces, with a bronze progress rule.

### Motion
Motion is calm: one ease (cubic-bezier(.16,1,.3,1)), 150 to 400ms. Panes fade up 6px, the inspector deals in, pieces settle, and walls draw themselves. Under reduced motion, transitions are switched off, and animations run for 0.01ms so their end states and events still land. Drawn walls and progress rules appear complete.

## Do's and Don'ts

### Do:
- **Do** give every room the same fact line in the same place: name and AED, then "W × D cm · N m² free", then fit status. Give every piece the name, then "W × D cm", fit, then price.
- **Do** make free floor (m² free, one decimal) each room's live figure, and recompute it as pieces move. Rugs take no floor.
- **Do** show fit with its glyph, its colour and its words, every time.
- **Do** use one label size per plan, never under 11px on screen. When a name can't fit, fall back to its first two words, then the piece's size ("Ø90", "72×76"), then no label (the inspector names it).
- **Do** fade every other piece to a faint outline (fill 0.1, stroke 0.4) when a piece is selected on the Plan tab, and show the selected size in a bronze pill placed where it covers the least.
- **Do** number pieces on the printed layout sheet instead of naming them on the plan, with the same numbers leading the table rows.
- **Do** keep every touch target at least 44px, including key-strip rooms, swatches and icon actions.
- **Do** use bronze for exactly one primary action per screen and for whatever is current.
- **Do** separate rows with 1px hairlines and open lists and tables with a charcoal rule.
- **Do** use logical properties so RTL mirrors itself, and set Arabic with no tracking and 13px small text.

### Don't:
- **Don't** add a fourth type size. Rank by weight and tracked caps.
- **Don't** track or uppercase Arabic text.
- **Don't** write "CM" or "Cm". Dimensions are lowercase "cm".
- **Don't** put shadows on cards, rows or tiles, or box a row that a hairline can separate.
- **Don't** use pure white on screen or a cool grey ground. Grounds stay warm stone or basalt.
- **Don't** use bronze for decoration, secondary actions or illustration accents.
- **Don't** draw dark-mode walls in bright ink. Use mid stone.
- **Don't** let colour alone carry fit, error or state.
