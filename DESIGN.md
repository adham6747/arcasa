---
name: Arcasa
description: A calm gallery for your rooms, in black and white with one ocean-blue light for what is live or current.
colors:
  ground: "#F7F7F4"
  sheet: "#FFFFFF"
  field: "#FFFFFF"
  hover: "#EEEEEA"
  track: "#EEEEEA"
  raised: "#FFFFFF"
  ink: "#0E1014"
  ink-2: "#5B6068"
  rule: "#E4E4E0"
  edge: "#DADBD6"
  field-edge: "#8A9099"
  accent: "#0E1014"
  accent-hi: "#2A2E35"
  on-accent: "#FFFFFF"
  blue: "#3D9BFF"
  on-blue: "#0E1014"
  accent-ink: "#1A66C4"
  accent-soft: "rgba(61,155,255,.1)"
  accent-line: "rgba(26,102,196,.35)"
  fits: "#2A6E4C"
  tight: "#7D5800"
  big: "#A33F29"
  floor: "#FFFFFF"
  dot: "#DADBD6"
  wall: "#0E1014"
  window: "#5F7886"
  door: "#6B6F76"
  piece: "#E4E5E1"
  piece-on: "#1A66C4"
  ground-black: "#0B0D10"
  sheet-black: "#16191F"
  field-black: "#1C2027"
  hover-black: "#20242C"
  track-black: "#20242C"
  raised-black: "#2E333B"
  ink-black: "#F4F5F7"
  ink-2-black: "#A3A8B0"
  rule-black: "#2A2F37"
  edge-black: "#2E333B"
  field-edge-black: "#7A808A"
  accent-black: "#3D9BFF"
  accent-hi-black: "#5AAEFF"
  on-accent-black: "#0B0D10"
  accent-ink-black: "#6FB4FF"
  accent-soft-black: "rgba(61,155,255,.16)"
  fits-black: "#6FCF97"
  tight-black: "#F2B84B"
  big-black: "#FF8A80"
  floor-black: "#16191F"
  dot-black: "#2E333B"
  wall-black: "#C9CDD3"
  window-black: "#7FB2E0"
  door-black: "#8A9099"
  piece-black: "#2E333B"
  piece-on-black: "#A3A8B0"
  dark: "#0F1115"
  dark-ink: "#F5F5F2"
  dark-ink-2: "#A3A8B0"
  dark-accent: "#3D9BFF"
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
  button-primary-black:
    backgroundColor: "{colors.accent-black}"
    textColor: "{colors.on-accent-black}"
    typography: "{typography.title}"
    rounded: "{rounded.md}"
    padding: "0 18px"
    height: "44px"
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
    backgroundColor: "{colors.raised}"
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
    textColor: "{colors.ink}"
  count-badge:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.on-blue}"
    typography: "{typography.label}"
    rounded: "{rounded.badge}"
    height: "18px"
  size-pill:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.on-blue}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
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

Arcasa hangs your rooms like a gallery hangs its prints: plain walls, plain sheets and nothing loud, so the furniture
and the rooms carry the colour. Since January 2027 the gallery is black and white with one light in it: the
ocean-blue dot from the logo (`docs/whitemode.md`). Blue means live or current, exactly like the dot, so the one blue
thing on a screen is where you are: the selected tab, the current room, the selected piece, whatever is running. It
replaced the navy look of December 2026, which itself replaced The Unit Plan's stone, basalt and bronze.

There are two appearances, chosen in Account > Appearance: **White** (white sheets on a white ground, black ink) and
**Black** (black sheets on a black ground, white ink). **Auto**, the default, follows the phone: White when it is
light, Black when it is dark. The page sets its appearance before the first paint (the script in `index.html`'s head,
then `js/theme.js`), and the iPhone app follows it (`AppearancePlugin` in `MainViewController.swift`), so the status
bar stays readable. The screens where the camera or the room is the star are dark in both: the camera scan, AR
measuring, Auto Scan, "Step inside", and the note over the in-app Walk view. The layout sheet always prints White.

What stayed from The Unit Plan is the product's own language: each room is a line in a schedule with its size, free
floor, fit and cost; each room is a plan drawn on a plain floor; rooms switch from a strip of plans drawn to one shared
scale; fit is always a glyph, a colour and words.

Arabic and English share one typeface, Alexandria, self-hosted as variable woff2 (weights 400 to 600) with Arabic,
Latin and Latin-ext subsets. RTL is mirrored with logical properties throughout.

**Key Characteristics:**
- Black and white, nothing else: white or black sheets with a soft shadow under them, hairline rules inside sheets.
- One light, ocean blue, for what is live or current; in Black it also carries the main action.
- Big, calm pictures: the welcome room edge to edge, the plan and the 3D room edge to edge on a phone.
- The gallery placard: a small label on a room's photo that says what it is, how big, and that it fits.
- The key strip, the area schedule and the fixed fact line, unchanged.
- Dark only for the camera and walking in White; the same dark screens in Black.

## Colors

The palette is black, white and greys, one ocean-blue light, and three status colours deep (in White) or bright (in
Black) enough to read at 12px on every surface they sit on. Every token has a White value and a Black value
(`-black` in the frontmatter); `public/css/app.css` sets White on `:root` and Black on `:root[data-theme="black"]`,
screen only.

### Primary
- **Ocean Blue** (blue, #3D9BFF in both): as a shape only: the current room's walls in the key strip, the selected
  piece's outline, size pill and twist handle, the current-row dot, the dot under the active tab, count badges, the
  chosen swatch's ring, a chosen scan option's edge, the loading and scan-complete rules, the saving dot, text
  selection and the caret. Words on blue are black (on-blue): 6.6:1.
- **Blue Ink** (accent-ink): blue as words: links, the chosen segment, the current room's name, focus rings. On white
  it is the deeper #1A66C4 (5.2:1), because ocean blue is only 2.9:1 on white; on black it is #6FB4FF.
- **Blue Soft** (accent-soft): the tint behind the current room in the schedule and a chosen scan option.
- **Main Action** (accent, accent-hi, on-accent): in White, black with white words (the logo's black mark); in Black,
  ocean blue with black words. Primary and add-to-room buttons, switches when on, an open tools button.

### Neutral
- **Ground** (ground): the page, and the 3D view's sky. #F7F7F4 / #0B0D10.
- **Sheet** (sheet, field): cards, dialogs, the plan's stage, the tab bar, inputs. #FFFFFF / #16191F (#1C2027 fields).
- **Hover**, **Track** and **Raised** (hover, track, raised): the hover wash; the segmented control's track; the chosen
  segment lifting out of it.
- **Ink** (ink): text, walls, rules over schedules and tables, the toast. #0E1014 / #F4F5F7.
- **Second Ink** (ink-2): secondary text, fact lines, dimensions, column heads, idle tabs.
- **Hairline** (rule) and **Edge** (edge): separators inside sheets; the 1px edge of secondary buttons and the
  language button.
- **Field Edge** (field-edge): the edge of inputs (3.2:1 on white, 4.4:1 on the black sheet).
- **Plan inks**: floor (white / the black sheet), dot (50 cm floor dots), wall, window (cool blue-grey double line),
  door (dashed swing), piece and piece-on (pale furniture fills; the current room's pieces in the key strip are blue
  ink in White, light grey in Black).

### Dark screens
- **Dark** (dark), **Dark Ink** (dark-ink), **Dark Ink 2** (dark-ink-2), **Ocean Blue** (dark-accent): the camera
  scanner, the Android measure overlay, the iPhone's native camera screens (`ARMeasurePlugin.swift`,
  `RoomScanPlugin.swift`) and the "Step inside" map, the same in both appearances. The live dot over the camera glows
  like the logo's: a radial halo 4.2 times the dot's radius, screen-blended, never clipped.

### Status
- **Green** (fits), **Amber** (tight), **Brick** (big): fit status, always with its glyph and words, never blue. Brick
  is also the danger colour. White keeps the deep shades that pass 4.5:1 on the blue-soft tint and the hover wash;
  Black uses bright ones (9.3, 9.8 and 7.7:1 on the black sheet).

### Named Rules
**The One Light Rule.** Ocean blue means live or current, like the dot in the logo. If something is blue it is where
you are or what is running; in Black it is also the main action. Never decoration, never illustration, never fit.

**The Logo's Dot Rule.** The blue comes from the logo's dot and nowhere else; the old bronze, turquoise and navy stay
out of the interface.

**The Two Appearances Rule.** White and Black are the whole set, with Auto following the phone. Every colour is a token
with a value in both; nothing is written as a literal that only works in one.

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

Phone-first, one column, a 20px gutter (respecting safe areas), and the tab bar fixed at the bottom (64px plus
the safe area). On the editor one area owns each screen: Rooms (key strip and schedule), Plan (the plan or 3D room
with one inspector beneath it), Furniture, List.

**The welcome.** On a phone: the wordmark and language button; the room photo edge to edge and square, its placard at
the foot; the headline and lede; "Try it without an account" (so the guest demo is in the first screen); then the
sign-in card. At 1000px and up it splits: the photo fills the left side top to bottom (sticky), the right side holds
the wordmark, headline, lede, guest button and sign-in card, centred in 440px.

**The guest demo.** With no homes yet, the homes page shows what to do and the sample flat as a card of its own, its
rooms drawn to one scale, which opens it. The "or explore a furnished sample flat" line returns once there are homes.
Room ideas are a rail of large photos on a phone (86% wide), three across on a wide screen.

**The first room.** Under 1000px the plan's stage runs edge to edge, a sheet-coloured band between two hairlines, and the 3D
and Walk views fill it (62% of the screen's height). At 1000px and up the editor is two columns: the home and the open
pane on the left (clamp(400px, 33vw, 480px)), the plan sticky on the right.

### Named Rules
**The One Area Rule.** Each screen has one working area; the home name steps down when the work is elsewhere.

**The Key Strip Rule.** Every room drawn to one shared scale, bottom-aligned, in a row that scrolls sideways. The
current room has blue walls. Each room is a 44px target at least.

## Elevation & Depth

Depth is a sheet on a wall: white on a white ground, or black on a black one. Sheets (the schedule, the plan's stage,
home cards, product cards, retailer groups, the sign-in card, the tab bar) carry the soft lift shadow; rows inside them
are separated by hairlines, never boxed. Floating layers (dialogs, the toast, the scanner's card) take the float shadow
over a scrim (rgba(14,16,20,.36) in White, rgba(0,0,0,.6) in Black). Shadows and hairline rings are written as
`rgb(var(--shade) / a)` and `rgb(var(--ink-rgb) / a)`, so each appearance sets their colour once.

### Shadow Vocabulary
- **Lift** (`0 14px 32px -18px rgba(14,16,20,.22), 0 1px 3px -1px rgba(14,16,20,.08)`; Black
  `0 14px 32px -18px rgba(0,0,0,.85), 0 1px 0 rgba(255,255,255,.03) inset`): sheets.
- **Float** (`0 18px 40px -18px rgba(14,16,20,.28), 0 2px 8px -4px rgba(14,16,20,.12)`; Black
  `0 18px 40px -18px rgba(0,0,0,.8), 0 2px 8px -4px rgba(0,0,0,.5)`): dialogs and the toast.
- **Placard** (`0 1px 2px rgb(var(--shade) / .08), 0 12px 28px -14px rgb(var(--shade) / .35)`): the label on a photo.

### Named Rules
**The Hairline Rule.** Rows are separated by 1px rules inside a sheet and never boxed. An ink rule opens a list or
table. Shadows belong to sheets, never to rows.

## Shapes

12px for buttons, inputs, the segmented track, the placard and product tiles; 16px for sheets, dialogs and photos; 9px
inside the segmented track. On a phone the welcome photo and the plan's stage are square-cornered because they run edge
to edge. Round things are fully round. Plan walls are square-cornered; pieces are softly rounded with a front-edge line.

## Components

### Buttons
- **Primary:** the main action: black with white words in White, ocean blue with black words in Black. 44px (52px full
  width). One per screen: the next thing to do.
- **Secondary:** the sheet with a 1px edge, ink words; hover is the hover wash; press nudges down 1px.
- **Ghost:** no edge, second ink. **Danger:** brick edge and words; armed, it fills brick.
- **Links:** blue-ink words with a soft blue underline that firms on hover.
- **Focus:** a 2px blue-ink ring, offset 2px, on everything.

### Segmented control and switch
- **Segmented:** a quiet track; the chosen segment lifts out (raised: white in White, #2E333B in Black) with blue-ink
  words (600). Account > Appearance is one: Auto, White, Black.
- **Switch:** 44 × 26; the main-action colour when on, the knob the sheet's colour.

### Inputs
The field colour, a 1px field-edge border, 12px radius, 48px tall. On focus the border turns blue ink with a 2px ring.

### Navigation
- **Tab bar:** a sheet with a hairline and a soft shadow along its top; four tabs, icon over a 12px label. The active
  tab's label is ink (600) with a 5px blue dot under it, the logo's dot; the List tab's count badge is blue with black
  numbers. On desktop it's an inline rounded bar with tracked-caps tabs.

### The Placard (signature)
A small sheet-coloured label on a room's photo, at its foot and start side: the room and its size, then the fit status in
tracked caps. It rises in half a second after the photo.

### The Area Schedule (signature)
Column heads over an ink rule, one row per room (name and AED; size, free floor and fit), hairlines between, a
Total row. The current room has a blue dot, a blue-ink name and a blue-soft tint with round corners.

### Plan Drawing
Ink walls on the plain floor (black on white in White, light grey on the black sheet in Black), 50 cm dots, windows a
blue-grey double line, doors a dashed swing. Pieces are drawn in their own colour with a hairline edge and a front-edge
line; the selected one gets a blue outline, a blue size pill with black words and a blue twist handle. A piece with a
fit problem gets a dashed amber or brick outline, plus a soft blue halo when it is also selected.

### Dialogs, Toast, Loading
Dialogs are sheets with the float shadow; bottom sheets under 640px. The toast is ink with sheet-coloured words above
the tab bar. Loading is the blue dot breathing (100% to 45%, 1.6s). The launch and scan-complete moments draw the walls, then
settle the pieces, with a blue rule.

### Motion
Calm and light (`docs/ANIMATIONS.md`): one ease (cubic-bezier(.16,1,.3,1)), four durations (120ms taps, 200ms small
moves, 320ms screens and sheets, 600ms a room building), and only transform, opacity and stroke-dashoffset, with a
ready-made glow faded rather than a shadow or blur animated. No animation library.
- **The dot:** the blue dot under the tabs slides to the chosen tab; loading is the dot breathing; the camera's live
  dot breathes with its glow. Loops run only while something is live and pause in the background.
- **Screens:** a tab, room or list someone taps for cross-fades (View Transitions, 320ms); elsewhere the pane fades up
  6px. The appearance switch opens as a circle from the button. Dialogs rise 20px and, where the browser can, sink
  back faster (200ms) when closed.
- **Pieces:** a placed piece drops in (1.03 to 1) with a soft shadow that tightens; a dragged one lifts (1.02, shadow)
  and lands when let go. Fit answers back: the tick draws, tight nudges twice, too big pulses its outline twice.
  The list's count bumps when a piece goes in; room-idea photos fade in as they arrive.
- **Rooms:** launch and scan-complete draw the walls; a new room's walls rise from the floor the first time it's seen
  in 3D (600ms), the only time the 3D view draws frame after frame on its own. A wall, door or piece the camera
  scanner finds snaps in from 1.15 to its outline.
- **Reduced motion:** transitions off, animations 0.01ms, no cross-fades or reveals: state, colour and words stay.

## Do's and Don'ts

### Do:
- **Do** give every room the same fact line in the same place, and every piece its name, size, fit and price.
- **Do** make free floor each room's live figure.
- **Do** show fit with its glyph, its colour and its words, every time.
- **Do** keep blue for whatever is live or current (and, in Black, the one main action per screen).
- **Do** use #1A66C4 for blue words on white, never #3D9BFF.
- **Do** put content on sheets with the lift shadow, and separate rows inside them with hairlines.
- **Do** let photos and the plan be big: edge to edge on a phone.
- **Do** keep every touch target at least 44px.
- **Do** use logical properties so RTL mirrors itself, and set Arabic with no tracking and 13px small text.
- **Do** check every screen in White and in Black, English and Arabic.

### Don't:
- **Don't** use blue for decoration, illustration, secondary actions or fit.
- **Don't** write a colour that only works in one appearance: add a token with both values.
- **Don't** put more than one glowing dot on a screen.
- **Don't** bring back bronze, turquoise or navy.
- **Don't** put shadows on rows, or box a row a hairline can separate.
- **Don't** track or uppercase Arabic, or write "CM".
- **Don't** let colour alone carry fit, error or state.
