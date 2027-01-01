---
name: Arcasa
description: A calm gallery for your rooms. White walls, navy only for what you act on, and furniture you know will fit.
colors:
  accent: "#1E2A4A"
  accent-hi: "#16203A"
  accent-ink: "#1E2A4A"
  on-accent: "#FFFFFF"
  accent-soft: "#E4E8F1"
  ground: "#F7F7F4"
  sheet: "#FFFFFF"
  field: "#FFFFFF"
  hover: "#EFEFEA"
  track: "#EDEDE7"
  ink: "#23262B"
  ink-2: "#5E5A54"
  rule: "#E5E5E0"
  edge: "#D6D6CE"
  field-edge: "#8C8780"
  fits: "#2A6E4C"
  tight: "#7D5800"
  big: "#A33F29"
  floor: "#F2F2ED"
  dot: "#CFCFC7"
  wall: "#23262B"
  window: "#6F8CA6"
  door: "#8C8780"
  piece: "#D5D6D0"
  piece-on: "#93A1C2"
  dark: "#0F1115"
  dark-ink: "#F5F5F2"
  dark-ink-2: "#A8A49C"
  dark-accent: "#9DB2E6"
  print-paper: "#FFFFFF"
typography:
  display:
    fontFamily: "Alexandria, Segoe UI, system-ui, sans-serif"
    fontSize: "clamp(34px, 7.5vw + 6px, 54px)"
    fontWeight: 500
    lineHeight: 1.06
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
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.2em"
rounded:
  hairline: "1px"
  dot: "3px"
  kbd: "4px"
  sm: "6px"
  seg-inner: "9px"
  tile: "12px"
  badge: "9px"
  md: "12px"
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
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hi}"
  button-secondary:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.hover}"
  button-small:
    backgroundColor: "{colors.sheet}"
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
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.title}"
    rounded: "{rounded.seg-inner}"
    height: "40px"
  tab-bar:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    height: "64px"
  tab-bar-active:
    textColor: "{colors.accent-ink}"
  placard:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "10px 14px 9px"
  dialog:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "12px 22px 24px"
    width: "min(480px, calc(100vw - 24px))"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.md}"
    padding: "12px 18px"
  add-to-room:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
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

## Overview

**Creative North Star: "The Calm Gallery"**

Arcasa hangs your rooms like a gallery hangs its prints: warm white walls, white sheets, and nothing loud, so the
furniture and the rooms carry the colour. Navy is the one accent, kept for what you act on and whatever is current. It
replaced The Unit Plan's stone, basalt and bronze in December 2026 (Option B in `docs/FRONTEND-DESIGN-OPTIONS.md`).

What stayed from The Unit Plan is the product's own language: each room is a line in a schedule with its size, free
floor, fit and cost; each room is a plan drawn in charcoal on a pale floor; rooms switch from a strip of plans drawn to
one shared scale; fit is always a glyph, a colour and words.

The app is **always light**. The phone's dark setting doesn't change it (the iPhone app sets `UIUserInterfaceStyle`
to Light). Only the screens where the camera or the room is the star go dark: the camera scan, AR measuring, Auto
Scan, "Step inside", and the note over the in-app Walk view.

Arabic and English share one typeface, Alexandria, self-hosted as variable woff2 (weights 400 to 600) with Arabic,
Latin and Latin-ext subsets. RTL is mirrored with logical properties throughout.

**Key Characteristics:**
- Warm white ground, white sheets with a soft shadow under them, charcoal ink, hairline rules inside sheets.
- One accent, navy, for the main action and the current room, tab and piece; navy-soft tints what's selected.
- Big, calm pictures: the welcome room edge to edge, the plan and the 3D room edge to edge on a phone.
- The gallery placard: a small white label on a room's photo that says what it is, how big, and that it fits.
- The key strip, the area schedule and the fixed fact line, unchanged.
- Dark only for the camera and walking, with light navy there.

## Colors

The palette is warm white and charcoal, one navy accent, and three status colours deep enough to read at 12px on
every surface they sit on.

### Primary
- **Navy** (accent): the primary button, the add-to-room button, the current room's walls in the key strip, the
  selected piece's outline, size pill and twist handle on the plan, the current-row dot, the active tab's words and
  underline, count badges, switches when on, focus rings, text selection, the caret and the loading rule.
- **Navy Pressed** (accent-hi): hover and press on navy fills.
- **Navy Ink** (accent-ink): navy as text (links, the chosen segment, the current room's name).
- **On Navy** (on-accent): white, for words and icons on navy.
- **Navy Soft** (accent-soft): the tint behind the current room in the schedule and a chosen scan option.

### Neutral
- **Warm White** (ground): the page, and the 3D view's sky.
- **Sheet** (sheet, field): cards, dialogs, the plan's stage, the tab bar, inputs. Pure white.
- **Hover** (hover) and **Track** (track): the hover wash; the segmented control's track.
- **Charcoal** (ink): text, walls, rules over schedules and tables, the toast.
- **Second Ink** (ink-2): secondary text, fact lines, dimensions, column heads, idle tabs.
- **Hairline** (rule) and **Edge** (edge): separators inside sheets; the 1px edge of secondary buttons and the
  language button.
- **Field Edge** (field-edge): the edge of inputs (3.3:1 on the ground or more).
- **Plan inks**: floor (a warm white a step darker than the ground, so a drawing reads on a white sheet), dot (50 cm
  floor dots), wall, window (cool blue-grey double line), door (dashed swing), piece and piece-on (pale furniture
  fills; light navy for the current room's pieces in the key strip).

### Dark screens
- **Dark** (dark), **Dark Ink** (dark-ink), **Dark Ink 2** (dark-ink-2), **Light Navy** (dark-accent): the camera
  scanner, the Android measure overlay, the iPhone's native camera screens (`ARMeasurePlugin.swift`,
  `RoomScanPlugin.swift`) and the "Step inside" map. The deep navy is too dark on black, so light navy marks what you
  act on there.

### Status
- **Green** (fits), **Amber** (tight), **Brick** (big): fit status, always with its glyph and words. Brick is also the
  danger colour. They are a shade deeper than the design doc's first values so the 12px words pass 4.5:1 on the
  navy-soft tint and the plan floor.

### Named Rules
**The One Accent Rule.** Navy is the only accent. If something is navy it is the next thing to do or the thing you are
on. Never decoration, never illustration.

**The Logo Stays Out Rule.** The bronze and turquoise logo colours stay with the brand mark; none of them appears in
the interface.

**The Always Light Rule.** Screens are light whatever the phone is set to. Dark is for the camera and walking only.

## Typography

**Font:** Alexandria (with Segoe UI, system-ui, sans-serif).

### Hierarchy
- **Display** (500, clamp(34px, 7.5vw + 6px, 54px), 1.06, -0.025em): the welcome headline, the home name on Rooms,
  "Your homes", pane titles (Furniture, Shopping list). In Arabic, line-height 1.3.
- **Headline** (500, 26px): dialog titles, section heads (Room ideas, Start a new home), home and sample card names,
  totals.
- **Title** (500 or 600, 16px): names, prices, buttons.
- **Body** (400, 16px, 1.5): running text, notes and the welcome's lede (36 to 60ch).
- **Label** (500, 12px, 0.08em, uppercase): column heads, fit words, key-strip names, the save state, field labels,
  small buttons. Meta lines use the same 12px at 0.02em without caps.
- **Wordmark** (600, 16px, 0.2em, uppercase): "ARCASA" on the welcome and homes bars.

### Named Rules
**The Four Sizes Rule.** Display, 26px, 16px and 12px (13px in Arabic). Rank comes from weight and tracked caps.

**The Tracked Caps Rule.** Tracked uppercase only for labels and small buttons. Arabic has all letter-spacing zeroed,
13px small text and 1.65 line-height.

**The Lowercase cm Rule.** "520 × 410 cm", Arabic "سم", tabular numerals; areas in m² to one decimal.

## Layout

Phone-first, one column, a 20px gutter (respecting safe areas), and the white tab bar fixed at the bottom (64px plus
the safe area). On the editor one area owns each screen: Rooms (key strip and schedule), Plan (the plan or 3D room
with one inspector beneath it), Furniture, List.

**The welcome.** On a phone: the wordmark and language button; the room photo edge to edge and square, its placard at
the foot; the headline and lede; "Try it without an account" (so the guest demo is in the first screen); then the
sign-in card. At 1000px and up it splits: the photo fills the left side top to bottom (sticky), the right side holds
the wordmark, headline, lede, guest button and sign-in card, centred in 440px.

**The guest demo.** With no homes yet, the homes page shows what to do and the sample flat as a card of its own, its
rooms drawn to one scale, which opens it. The "or explore a furnished sample flat" line returns once there are homes.
Room ideas are a rail of large photos on a phone (86% wide), three across on a wide screen.

**The first room.** Under 1000px the plan's stage runs edge to edge, a white band between two hairlines, and the 3D
and Walk views fill it (62% of the screen's height). At 1000px and up the editor is two columns: the home and the open
pane on the left (clamp(400px, 33vw, 480px)), the plan sticky on the right.

### Named Rules
**The One Area Rule.** Each screen has one working area; the home name steps down when the work is elsewhere.

**The Key Strip Rule.** Every room drawn to one shared scale, bottom-aligned, in a row that scrolls sideways. The
current room has navy walls and light navy pieces. Each room is a 44px target at least.

## Elevation & Depth

Depth is a white sheet on a warm white wall. Sheets (the schedule, the plan's stage, home cards, product cards,
retailer groups, the sign-in card, the tab bar) carry the soft lift shadow; rows inside them are separated by
hairlines, never boxed. Floating layers (dialogs, the toast, the scanner's card) take the float shadow over a navy-grey
scrim (rgba(17,21,30,.36)).

### Shadow Vocabulary
- **Lift** (`0 1px 2px rgba(23,28,40,.05), 0 10px 28px -14px rgba(23,28,40,.16)`): sheets.
- **Float** (`0 24px 56px -22px rgba(23,28,40,.3), 0 2px 10px -4px rgba(23,28,40,.1)`): dialogs and the toast.
- **Placard** (`0 1px 2px rgba(23,28,40,.08), 0 12px 28px -14px rgba(23,28,40,.35)`): the label on a photo.

### Named Rules
**The Hairline Rule.** Rows are separated by 1px rules inside a sheet and never boxed. A charcoal rule opens a list or
table. Shadows belong to sheets, never to rows.

## Shapes

12px for buttons, inputs, the segmented track, the placard and product tiles; 16px for sheets, dialogs and photos; 9px
inside the segmented track. On a phone the welcome photo and the plan's stage are square-cornered because they run edge
to edge. Round things are fully round. Plan walls are square-cornered; pieces are softly rounded with a front-edge line.

## Components

### Buttons
- **Primary:** navy fill, white words, 44px (52px full width). One per screen: the next thing to do.
- **Secondary:** white with a 1px edge, charcoal words; hover is the hover wash; press nudges down 1px.
- **Ghost:** no edge, second ink. **Danger:** brick edge and words; armed, it fills brick.
- **Links:** navy words with a soft navy underline that firms on hover.
- **Focus:** a 2px navy ring, offset 2px, on everything.

### Segmented control and switch
- **Segmented:** a quiet track; the chosen segment lifts out as a white sheet with navy words (600).
- **Switch:** 44 × 26; navy when on, the knob white.

### Inputs
White, a 1px field-edge border, 12px radius, 48px tall. On focus the border turns navy with a 2px navy ring.

### Navigation
- **Tab bar:** a white sheet with a hairline and a soft shadow along its top; four tabs, icon over a 12px label. The
  active tab is navy (600) with an 18px navy underline; the List tab's count badge is navy. On desktop it's an inline
  rounded white bar with tracked-caps tabs.

### The Placard (signature)
A small white label on a room's photo, at its foot and start side: the room and its size, then the fit status in
tracked caps. It rises in half a second after the photo.

### The Area Schedule (signature)
Column heads over a charcoal rule, one row per room (name and AED; size, free floor and fit), hairlines between, a
Total row. The current room has a navy dot, a navy name and a navy-soft tint with round corners.

### Plan Drawing
Charcoal walls on the warm floor, 50 cm dots, windows a blue-grey double line, doors a dashed swing. Pieces are drawn in
their own colour with a hairline edge and a front-edge line; the selected one gets a navy outline, a navy size pill and
a navy twist handle. A piece with a fit problem gets a dashed amber or brick outline.

### Dialogs, Toast, Loading
Dialogs are white sheets with the float shadow; bottom sheets under 640px. The toast is charcoal with white words above
the tab bar. Loading is a navy rule across a hairline track. The launch and scan-complete moments draw the walls, then
settle the pieces, with a navy rule.

### Motion
Calm: one ease (cubic-bezier(.16,1,.3,1)), 150 to 400ms. The welcome photo fades in and its placard rises after it;
panes fade up 6px; pieces settle; walls draw. Reduced motion switches transitions off and runs animations for 0.01ms.

## Do's and Don'ts

### Do:
- **Do** give every room the same fact line in the same place, and every piece its name, size, fit and price.
- **Do** make free floor each room's live figure.
- **Do** show fit with its glyph, its colour and its words, every time.
- **Do** keep navy for one primary action per screen and for whatever is current.
- **Do** put content on white sheets with the lift shadow, and separate rows inside them with hairlines.
- **Do** let photos and the plan be big: edge to edge on a phone.
- **Do** keep every touch target at least 44px.
- **Do** use logical properties so RTL mirrors itself, and set Arabic with no tracking and 13px small text.

### Don't:
- **Don't** bring back a dark mode for ordinary screens, or a dark cover band.
- **Don't** use navy for decoration, illustration or secondary actions.
- **Don't** use the logo's bronze or turquoise in the interface.
- **Don't** put shadows on rows, or box a row a hairline can separate.
- **Don't** use the deep navy on a dark screen; use light navy there.
- **Don't** track or uppercase Arabic, or write "CM".
- **Don't** let colour alone carry fit, error or state.
