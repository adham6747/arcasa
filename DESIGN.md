---
name: Arcasa
description: Place real furniture in your real room and know it fits, in a dim, warm majlis at dusk.
colors:
  ground: "#CDBFA8"
  raised: "#E1D7C4"
  raised2: "#EAE2D2"
  ink: "#241C17"
  muted: "#4A3B30"
  line: "#B5A487"
  edge: "#AD9C80"
  field-edge: "#725F4A"
  oxblood: "#6E2A22"
  on-oxblood: "#F3E6D6"
  brass: "#B08A3E"
  brass-hi: "#BF9A4C"
  on-brass: "#241C17"
  indigo: "#2E3A57"
  indigo-2: "#3D4B6F"
  on-indigo: "#E9EAF1"
  fit-bg: "#BFC79B"
  fit-ink: "#2C3D1C"
  tight-bg: "#DFBD72"
  tight-ink: "#4A3006"
  big-bg: "#D8A494"
  big-ink: "#5E1B12"
  floor: "#EAE2D2"
  grid: "#D3C6AE"
  dot: "#B3A285"
  wall: "#241C17"
  window: "#2E3A57"
  door: "#6B5A4A"
typography:
  display:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "48px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(34px, 8vw, 44px)"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  title-sm:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  arabic-line:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.2
  fine:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  figure:
    fontFamily: "Almarai, Segoe UI, system-ui, sans-serif"
    fontSize: "36px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
rounded:
  s: "14px"
  m: "20px"
  l: "28px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "14px"
  xl: "18px"
  xxl: "28px"
components:
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.on-brass}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.brass-hi}"
  button-quiet:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "44px"
  button-quiet-hover:
    backgroundColor: "{colors.raised2}"
  button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.oxblood}"
    rounded: "{rounded.pill}"
    height: "44px"
  button-danger-armed:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.on-oxblood}"
  icon-button:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    size: "44px"
  chip:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  chip-selected:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.on-oxblood}"
  fit-fits:
    backgroundColor: "{colors.fit-bg}"
    textColor: "{colors.fit-ink}"
    rounded: "{rounded.pill}"
    padding: "4px 10px 4px 6px"
  fit-tight:
    backgroundColor: "{colors.tight-bg}"
    textColor: "{colors.tight-ink}"
    rounded: "{rounded.pill}"
    padding: "4px 10px 4px 6px"
  fit-big:
    backgroundColor: "{colors.big-bg}"
    textColor: "{colors.big-ink}"
    rounded: "{rounded.pill}"
    padding: "4px 10px 4px 6px"
  input:
    backgroundColor: "{colors.raised2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.s}"
    padding: "0 14px"
    height: "48px"
  card:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.l}"
    padding: "12px"
  total-card:
    backgroundColor: "{colors.indigo}"
    textColor: "{colors.on-indigo}"
    typography: "{typography.figure}"
    rounded: "{rounded.l}"
    padding: "18px 20px"
  tabbar:
    backgroundColor: "{colors.indigo}"
    textColor: "{colors.on-indigo}"
    rounded: "34px"
    padding: "6px"
    height: "68px"
  tab-active:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.on-brass}"
    rounded: "28px"
  tile:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.l}"
    padding: "16px"
  total-tile:
    backgroundColor: "{colors.indigo}"
    textColor: "{colors.on-indigo}"
    rounded: "{rounded.l}"
    padding: "16px"
  total-tile-hover:
    backgroundColor: "{colors.indigo-2}"
  room-switcher:
    backgroundColor: "{colors.raised2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 12px 0 16px"
    height: "44px"
  room-switcher-hover:
    backgroundColor: "{colors.ground}"
  shape-button:
    backgroundColor: "{colors.raised2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.s}"
    height: "44px"
  shape-button-hover:
    backgroundColor: "{colors.ground}"
  icon-button-danger:
    backgroundColor: "transparent"
    textColor: "{colors.oxblood}"
    rounded: "{rounded.pill}"
    size: "44px"
  icon-button-danger-hover:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.on-oxblood}"
  plan-size-pill:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.on-oxblood}"
    rounded: "{rounded.pill}"
  new-home-tile:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.l}"
    padding: "24px 22px"
  dialog:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
    rounded: "{rounded.l}"
    width: "min(480px, calc(100vw - 24px))"
---

# Design System: Arcasa

## Overview

**Creative North Star: "Majlis at Dusk"**

Arcasa is the majlis where a family sits down at evening to decide what goes where. The room is dim and warm: a sand ground that never glares, cushion surfaces one step lighter, near-black ink. Three house colours do three separate jobs. Oxblood is identity and selection, brass is the one thing you should press, and indigo is the calm chrome that holds the app together. Everything else stays in sand.

The density is generous and phone-first: big soft cards, pill controls at a 44 px minimum, a floating indigo tab bar at the thumb. The room editor is one bento board: the plan is the largest tile, and the selected piece, the home total and your own piece each own a tile beside or beneath it. Colour is flat. There are no gradients and no glass; depth comes from tonal steps of sand, with one soft shadow reserved for things that float and a lighter lift for tiles under a hovering pointer. The single ornament is a woven band of oxblood, brass and indigo threads. It rules titles, it weaves itself while things load, and after a scan it becomes a small loom with real over/under plain weave while the room's walls draw in and the furniture settles.

Dark mode follows the phone and stays just as dim and warm (ground #1F1915): the same roles, re-tuned values, never a cold black or a bright white. The rejected look is the category default: a white retailer canvas with product photos and a blue button, and the owner's earlier teal drafting-table look.

**Key Characteristics:**
- Dim sand ground (#CDBFA8 light, #1F1915 dark); warm near-black ink; no pure white anywhere.
- Three roles, three colours: brass acts, oxblood identifies and selects, indigo holds the chrome.
- Cushion-soft shapes (14, 20 and 28 px radii, pills for every control).
- One bento board: cushion tiles 14 px apart on phones and 18 px on desktop, around the plan tile.
- Every floor carries a dot every 50 cm, in 2D, 3D, thumbnails and catalog tiles.
- One ornament, the woven band; one signature moment, the scan-complete loom.
- Almarai for Arabic and Latin alike; bilingual home titles with the Arabic line in oxblood.
- Fit status is always colour plus ring form plus words.
- Slow, eased, settling motion that collapses under reduced motion.

## Colors

A dim, warm, low-glare palette: sand neutrals carry nearly every surface, and three saturated house colours each own one job.

### Primary
- **Dusk Brass** (#B08A3E; hover Lifted Brass #BF9A4C; dark #C9A458): the only primary-action colour. Primary buttons ("Scan a room", "Plan your own home"), the add-to-room button on catalog tiles, the active pill in the tab bar, text selection, the saving dot. Ink sits on it (#241C17), never white.

### Secondary
- **Majlis Oxblood** (#6E2A22; dark #D08371): identity and selection. The wordmark and brandmark, the Arabic home-name line, selected filter chips, the selected option in every segmented control (Sign in / Create account, Plan / 3D, the shape filter), the selected piece's outline and its size pill on the plan, the Remove icon's ring, focus rings, the switch's on state, links, errors, the count badge, and destructive buttons (outlined, filling only when armed). Cream text (#F3E6D6) sits on it.

### Tertiary
- **Night Indigo** (#2E3A57; dark #28314A): calm chrome. The floating tab bar and the total wherever it shows (the shopping-list total card, the total tile on the board, the total tile in the Rooms stats), plus windows on the plan. Pale text (#E9EAF1) sits on it. Indigo-2 (#3D4B6F) is its one lifted step.

### Fit Status
- **Olive** (#BFC79B on #2C3D1C ink): fits.
- **Saffron** (#DFBD72 on #4A3006 ink): tight, fits but leaves no free space.
- **Faded Oxblood-Red** (#D8A494 on #5E1B12 ink): too big. On the plan, tight and too-big pieces take their status ink as a dashed outline.

### Neutral
- **Dusk Sand** (#CDBFA8): the page ground, the scan-complete overlay.
- **Cushion** (#E1D7C4; dark #30271F): raised cards, room rows, chips, quiet buttons, dialogs, the inspector.
- **Pale Cushion** (#EAE2D2; dark #3B3029): inputs, hovered cushions, nested rows inside cards, the layout document.
- **Plan Floor** (#EAE2D2; dark #3B3029) and **Plan Dot** (#B3A285; dark #5E4E41; #c8c8c8 in print): every floor drawing (the 2D plan, room and home thumbnails, catalog tiles, the own-piece preview and the 3D floor texture) is plan floor with a round dot every 50 cm.
- **Plan Grid** (#D3C6AE): the ruled grid of the welcome illustration only.
- **Wall Ink** (#241C17): the main ink and the plan's walls (in dark mode walls invert to the light ink #E8DCCB).
- **Worn Leather** (#4A3B30): muted secondary text and dimension lines.
- **Seam** (#B5A487): hairline dividers inside cards, scrollbars.
- **Edge** (#AD9C80; dark #54463B): the 1 px hairline around every cushion card, tile and quiet control (buttons, icon buttons, chips, segment tracks, the room switcher, the save pill), and the dashed border of the new-home tile.
- **Field Edge** (#725F4A; dark #857462): the 1.5 px outline of every input and select, at least 3:1 against what it sits on; also the switch's off ring and knob.
- **Door Umber** (#6B5A4A): door swings, drawn dashed.

### Named Rules
**The One Brass Rule.** Brass is the primary action and nothing else. If a surface has two brass things, one of them is wrong (the tab bar's active pill is the standing exception, as it marks where you are within the chrome).

**The Three Jobs Rule.** Oxblood identifies and selects; brass acts; indigo holds. Never swap them: no oxblood primary buttons, no brass selection, no indigo content cards beyond the total.

**The Dusk Rule.** No pure white and no bright surfaces. The lightest light-mode surface is Pale Cushion (#EAE2D2); dark mode never goes below #1F1915 or above the warm ink #E8DCCB.

## Typography

**Display Font:** Almarai 800 (with Segoe UI, system-ui, sans-serif)
**Body Font:** Almarai 400 and 700
**Label/Mono Font:** Almarai 700, with tabular numerals for every size, price and count

**Character:** One family for both scripts, so Arabic and English sit on the same line as equals. Almarai is self-hosted (400, 700, 800, with separate Arabic and Latin subsets); headings are tight and heavy, body is plain and calm.

### Hierarchy
- **Display** (800, 48px, 1.1, -0.03em): the oxblood wordmark on the welcome screen only.
- **Headline** (800, clamp(34px, 8vw, 44px), 1.1, -0.025em): screen titles and the editable home name (clamp(30px, 7.5vw, 40px), shrinking to 21px once you leave the Rooms pane).
- **Arabic line** (700, 20px, 1.35, oxblood): the home's Arabic name directly under the title, right-to-left; 16px on cards and in non-Rooms panes.
- **Title** (800, 28px pane titles; 21–24px card, dialog and empty-state titles; 17–20px piece-tile titles on one line, ellipsed; 15px small-tile titles): balanced wrapping, negative tracking.
- **Body** (400, 16px, 1.5): running text, inputs (16px so iOS never zooms). Ledes at 17px, max 40ch.
- **Label** (700, 13–15px): buttons (15px), chips (14px), fields (14px), fit pills (13px), tab labels (12px).
- **Fine** (400, 13px, muted): footnotes, meta lines, hints.
- **Figure** (800, 36px, tabular): the list total. Prices elsewhere are 800 weight at 15–17px, always tabular.

### Named Rules
**The 11 px Floor Rule.** Text drawn on a plan or footprint is never smaller than 11 px on screen. A label that can't reach 11 px within its piece is shortened or left to the inspector, never shrunk.

**The Equal Scripts Rule.** Arabic is set in the same family, weight logic and colour roles as English, never as a smaller caption or an afterthought.

## Layout

Phone-first, one column inside 16 px safe-area-aware side padding (max of 16 px and the device inset), with a 1240 px page max. Vertical rhythm comes from stacks with 14 px gaps, and the board's tiles sit one gap apart (14 px on phones, 18 px at 1000 px and up); card internals use 8–12 px; generous blocks (welcome, empty states) open up to 22–28 px. The home editor reads top to bottom: back and status bar, the home title, the Arabic line in oxblood, a thin woven band, then the active pane.

The Plan tab is a bento board. The plan tile spans the full width: its header carries the room switcher pill and the Plan/3D segment, and the floor fills the rest. Beneath it, a two-column board: the piece tile (or, with nothing selected, the room tile) spans both columns; the indigo total tile sits beside the "Add your own piece" tile; "Similar for less" or the room-settings tile follows at full width. The Rooms pane opens with stat tiles (area and pieces side by side, the indigo total spanning both and opening the list), then the rooms as a grid of tiles (158 px minimum), each with its plan on top. The homes grid (320 px minimum tiles) ends with a dashed "Start a new home" tile.

Navigation is a floating indigo tab bar pinned 12 px above the bottom safe area, max 520 px wide, and the body reserves its height so nothing hides behind it. Dialogs become bottom sheets under 640 px.

At 1000 px and up, the editor becomes two columns: a side column (clamp(400px, 33vw, 470px)) holding the title, the Arabic line, the tab bar and then the open pane (in the Plan tab, the board's tiles), beside a sticky plan tile that rises to the title row and stays in view. The tab bar docks above the side column, and the Arabic line aligns flush under the start of the title as one lockup.

Every directional property is logical (inline-start/end, block-start/end, text-align:start), so the interface mirrors for right-to-left. Directional icons flip under `dir="rtl"`; the floor plan itself never mirrors, since its geometry is the real room.

## Elevation & Depth

Depth is tonal first: ground, cushion, pale cushion, each one step lighter, carry hierarchy without lines. A single soft, warm shadow is reserved for things that genuinely float above the page: the tab bar, dialogs, and the toast. Cards, tiles and rows at rest have no shadow; a tile that opens something (a room, a home, a total) lifts 2 px with the lighter Lift shadow while a fine pointer hovers it. On wide screens the docked tab bar drops its shadow.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 14px 34px -14px rgba(36,28,23,.45), 0 2px 6px -2px rgba(36,28,23,.18)`; dark `0 16px 36px -14px rgba(0,0,0,.7), 0 2px 6px -2px rgba(0,0,0,.4)`): floating chrome and overlays only.
- **Lift** (`box-shadow: 0 12px 24px -16px rgba(36,28,23,.42)`; dark `0 12px 24px -16px rgba(0,0,0,.6)`): hover only, on tiles that open something; never at rest, never on touch.

### Named Rules
**The Flat Cushion Rule.** Surfaces are flat colour at rest: no gradients, no glass, no blur. If it doesn't float, it doesn't cast a shadow (the hover Lift on tiles that open something is the one exception, and it leaves with the pointer). Flat does not mean edgeless: every cushion keeps its 1 px Edge hairline, so the sand tones never blur into one another on a phone screen.

## Shapes

Cushion-soft everywhere. Three radii: small (14px) for inputs and swatches, medium (20px) for thumbnails, nested rows and notes, large (28px) for cards, the plan stage, the inspector and dialogs. Every control (buttons, chips, segments, pills, the tab bar and its active pill) is a full pill. Icon buttons are 44 px circles. A drawing inside a tile (the plan stage, room and home thumbnails) takes the tile's radius less its inset (20 px). Shape buttons are 14 px rounded squares. Borders are rare: a 1.5 px oxblood ring for destructive buttons, the Remove icon and focused inputs, 1 px seam lines between list rows, and a 2 px dashed seam around the "Start a new home" tile.

Plan geometry follows the same softness: furniture is drawn in its true shape (a box, a circle or oval, or an L of two runs), and pieces round at a fifth of their short side (of the seat or arm on an L; capped at 14 units), room walls are thick ink strokes with rounded joins, and the woven band's threads are 6 px pills.

## Components

### Buttons
Pill-shaped, confident, quiet unless they're the one action.
- **Shape:** full pill (999px), 44 px minimum height; large buttons 54 px and full width; small 36 px only inside dense rows.
- **Primary:** brass with ink text, 700 weight 15px, 0 18px padding.
- **Hover / Focus:** brass lifts to #BF9A4C; quiet cushions lift one tone. Under a fine pointer, buttons, icon buttons and shape buttons also step up 1 px (150 ms); press sinks them 1 px at scale .985 (90 ms), easing back over 120 ms. Focus is a 2.5 px oxblood outline, offset 2 px.
- **Quiet:** cushion background, ink text; inside dialogs it steps up to pale cushion.
- **Danger:** transparent with a 1.5 px oxblood ring; it fills oxblood only when armed ("Tap again to delete") or focused. The Remove icon button on the piece tile is the same ring as a 44 px circle, filling oxblood on hover or focus.
- **Shape buttons:** Box, Round and L glyphs (22 px line icons) on pale cushion 44 px squares at 14 px radius, ground on hover; they open the own-piece dialog in that shape.
- **Link button:** oxblood, 700, underlined with a 3 px offset.

### Chips
- **Style:** cushion pills, 40 px tall, 14px 700 ink. Stat chips are the same pill with muted label text and 800 ink numbers.
- **State:** selected filter chips fill oxblood with cream text. Chip rows scroll horizontally, bleeding to the screen edge.

### Product Renders
Every catalog piece is shown as a small 3D render of its own model, drawn once in the browser (`public/js/preview.js`) from a front three-quarter view in the room view's warm light, with a soft contact shadow and a transparent background. Renders sit on the plan floor with its dot every 50 cm, never on white, so they read as pieces on your plan, not retailer photos. Until a render is ready (or if 3D can't load) the footprint drawing shows instead. A piece in a photo finish renders in its finish colour.
- **Catalog card:** a 4:3 floor tile inset 6 px inside the cushion card, the render centred, the fit pill at the top start, W × D × H at the bottom end (11 px). Below: name (16px 800), retailer and style (fine), price (16px 800) and the brass add button.
- **Swatches:** the list, the inspector and "similar for less" use the same render at 60 × 46 (96 × 72 in the inspector header).
- With all categories showing, the catalog is grouped into sections (Sofas, Chairs...) with a 20px title, a count, and a seam beneath.
- A shape segment (All, Box, Round, L-shape) filters the catalog, and a cushion banner ("Not in the catalog?") with the three shape buttons leads it.

### Stat Strip
The home's floor area, piece count and total sit as stat tiles: area and pieces side by side in cushion, a 13px muted label over a 21–26px 800 figure; the total spans both in indigo, label and figure on one line, and opens the shopping list.

### Fit Pills (signature)
Status that never relies on colour alone: each pill pairs a background, an ink and a 12 px ring form with plain words.
- **Fits:** olive, solid ring.
- **Tight:** saffron, dashed ring.
- **Too big:** faded oxblood-red, ring struck through on the diagonal.

### Cards / Containers
- **Corner Style:** 28px.
- **Background:** cushion; nested rows and thumbnails step to pale cushion or plan floor.
- **Shadow Strategy:** none at rest (see Elevation & Depth).
- **Border:** none.
- **Internal Padding:** 10–16px; home cards carry a 196 px plan thumbnail drawn from the home's own rooms, which scales to 1.03 inside its frame under a hovering pointer.
- **Total card:** the shopping-list total is the one indigo card: pale text, a 36px tabular figure. The board's total tile and the Rooms stats total are the same indigo voice at tile size (22–28px figure), lifting to Indigo-2 on hover and opening the list.
- **New home tile:** the homes grid ends in a tile with no fill, a 2 px dashed edge border and 28 px radius, holding a 21px title, the name field and the button.

### Inputs / Fields
- **Style:** pale cushion fill, 1.5 px Field Edge border, 14px radius, 48 px tall, 16px text.
- **Focus:** the border turns oxblood; the caret is oxblood.
- **Inline titles:** the home name and its Arabic line are borderless textareas that show a cushion tint on hover and pale cushion on focus.
- **Switch:** 44 × 26 track. Off: pale cushion with a Field Edge ring and knob. On: oxblood with a cream knob.
- **Own-piece dialog:** a Box / Round / L segment, size fields (Diameter with an Oval switch for Round; the depth of each side for L), and a live drawing of the piece on a plan-floor preview (20 px radius) with its size at the top end.

### Navigation
- **Tab bar:** a floating indigo pill (68 px tall, 34 px radius, 6 px inset) with four tabs (Rooms, Plan, Furniture, List), icon over a 12px 700 label in pale ink. The active tab is a brass pill with ink text; one pill slides between tabs (240 ms, mirrored in right-to-left), and idle tabs take Indigo-2 on hover. The List tab carries an oxblood count badge.
- **Room switcher:** a pale-cushion pill in the plan tile's header showing the room's name (800) and size (12px muted) with a chevron; a native select lies over it, and focus rings the face in oxblood.
- **Top bar:** a 44 px circular back or account button at one end, a sync status pill (colour dot plus words) at the other.

### Plan Drawings
Every room is drawn the same way at every size: plan-floor fill, a dot every 50 cm, thick wall-ink walls, indigo windows, dashed umber door swings, furniture in its true shape (box, circle or oval, L) in each product's own colour, fit-checked in that shape. The selected piece takes a 5-unit oxblood outline; tight and too-big pieces take a dashed outline in their status ink (a selected piece with a problem keeps its dashes inside a soft oxblood halo). Room dimensions are labelled in 700 ink with muted dimension lines.
- **Labels:** the piece's name, or its first two words; its size instead ("Ø90", "72×76") when neither fits or when two pieces would read the same.
- **Size pill:** the selected piece's size sits in an oxblood pill with cream text, placed beside the piece where it covers the fewest other pieces, never over the piece.
- **Sizes in words:** a circle reads "Ø 90 cm"; everything else W × D (× H) cm.
- **Placing and selecting:** a newly placed piece settles in once (500 ms); tapping the floor or pressing Esc deselects.
- **3D:** the canvas paints the tile colour; the camera fits the room's bounding sphere to the narrower field of view, so the whole room has space around it on any screen. Selection and does-not-fit outlines follow the piece's real shape. The how-to note sits at the bottom start on pale cushion and hides after the first 3D touch.

### The Board (signature layout)
The plan tile and its satellite tiles act as one board.
- **Plan tile:** a cushion tile with a 6 px inset; the header holds the room switcher and the Plan/3D segment, the floor stage (20 px radius) fills the rest.
- **Piece tile:** compact. A one-line name with its render swatch, shape and floor size ("L-shape · 260 × 170 cm"), the price, fit pills with their reasons, and one row of 44 px icon buttons: Rotate, Flip (L only), Match photo (catalog) or Change size (own pieces), and Remove as the ringed danger icon. A new selection re-deals the tile with a 240 ms settle (fade up 6 px from scale .985).
- **Own-piece tile:** "Add your own piece" over the Box, Round and L shape buttons.
- **Similar for less:** cheaper pieces of the same kind and shape as seam-divided rows inside one tile.
- **Own pieces** carry no price and are listed apart on the shopping list as "Pieces you already have", outside the total.

### The Woven Band (the one ornament)
A 6 px (5 px when thin) strip of four threads in 3 : 1 : 2 : 1 proportion: oxblood, brass, indigo, brass. It rules the welcome art and sits under titles. While loading, its threads weave themselves in from the start edge.

### The Scan-Complete Loom (signature moment)
When a scan or new room finishes, the screen settles into ground colour: the room's floor fades in, its walls draw themselves around the perimeter, the door swing appears, and each piece of furniture settles into place in turn. Beneath, three threads (oxblood, brass, indigo) are shuttled across a warp in a true over/under plain weave, then held for a moment as the finished band before the overlay fades to reveal the room. Under reduced motion the finished drawing and band appear at once and the hold shortens.

## Do's and Don'ts

### Do:
- **Do** keep brass for the single primary action on a surface, with ink text on it.
- **Do** use oxblood for identity and selection: wordmark, Arabic line, selected chips and pieces, focus, destructive rings.
- **Do** keep the ground dim sand (#CDBFA8 light, #1F1915 dark) and build hierarchy with one-step-lighter cushions.
- **Do** show fit as colour plus ring form (solid, dashed, struck) plus words.
- **Do** keep every touch target at 44 px or more and every on-plan label at 11 px or more on screen.
- **Do** use logical properties so the interface mirrors for Arabic; keep the floor plan unmirrored.
- **Do** set Arabic in Almarai at full weight, with the home's Arabic name in oxblood directly under its title.
- **Do** make motion slow, eased (cubic-bezier(.16,1,.3,1)) and settling, and collapse it under prefers-reduced-motion.
- **Do** draw every floor as plan floor with a dot every 50 cm, the same in 2D, 3D, thumbnails and catalog tiles.
- **Do** lay the editor out as one board of 28 px cushion tiles, one gap apart (14 px phones, 18 px desktop), with the plan as the largest tile.
- **Do** draw and fit-check every piece in its true shape (box, round, L).

### Don't:
- **Don't** use a white canvas, a blue primary button or retailer-style photo grids; that is the category default this world refuses.
- **Don't** add a second ornament; the woven band is the only one.
- **Don't** use gradients, glass or blur on surfaces.
- **Don't** put white text on brass, or use oxblood or indigo as a primary-action fill.
- **Don't** let a fit status rely on colour alone.
- **Don't** shrink plan text below 11 px to make it fit; shorten it or leave it to the inspector.
- **Don't** cast shadows from cards or rows at rest; only floating chrome and overlays get the float shadow.
- **Don't** put the selected piece's size pill over the piece itself.
