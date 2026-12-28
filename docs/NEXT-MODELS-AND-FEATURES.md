# Next models and features for Arcasa

A backlog to hand to Claude Code one item at a time. Each section ends with a prompt you can paste as it is.
Do them roughly in order: each tier builds on the one before it.

## How to ask (paste this first, once per session)

```
Read PRODUCT.md and DESIGN.md first. Rules for every change in this session:
- A new piece needs three things: a row in public/js/catalog.js (RAW) whose last column names its model,
  that model in public/js/models.js (a builder function plus a named entry in MODELS, e.g. "nightstand-oak-drawer";
  reuse an existing model when the piece looks like one), and an Arabic name in NAME_AR in public/js/i18n.js.
- Rooms have a type (ROOM_TYPES in public/js/geometry.js; roomType(r) also reads it from older rooms' names).
  Use it, not the room's name, for anything that depends on what a room is for.
- Models are built at their real catalog size, front facing +Z, sitting on y = 0, and must stay inside
  their w x d footprint so the plan and the fit checks agree. Reuse the helpers that are already there
  (mat, skin, surface, tone, legs, roundedBox, the wood and metal colours).
- Retailers and prices stay fictional: Dunes Living, Palm & Oak, Saffron Home, Majlis House. Never use a real shop name.
- Any new visible text gets an English and an Arabic entry in i18n.js.
- If you add or rename a file in public/, add it to SHELL in public/sw.js and bump VERSION.
- Run the local server and check the piece in the catalog card, the 2D plan and the 3D view before you finish.
Do one item at a time, show me the result, then wait for me.
```

---

## Part 1: new furniture models

The catalog has 46 pieces in 12 categories (sofas, chairs, coffee tables, side tables, dining, beds, bedside tables,
storage, desks, TV units, rugs, balcony).
The gaps below are the ones people notice first when furnishing a UAE flat.

### Tier 1: fill the rooms people actually furnish (done)

Built in December 2026: all twelve pieces below, the three new categories, and balcony pieces offered only in
rooms whose type is Balcony (or anywhere when the Balcony category is picked).

Bedrooms and entrances are thin today (no nightstands, no dresser, no shoe cabinet), and there's nothing for
the balcony, which most UAE flats have.

| id | Name | Category | Style | W × D × H cm | AED | Retailer |
|---|---|---|---|---|---|---|
| n1 | Oak nightstand | nightstand (new) | scandinavian | 45 × 40 × 55 | 290 | Palm & Oak |
| n2 | Fluted bedside table | nightstand | modern | 50 × 40 × 50 | 420 | Dunes Living |
| n3 | Brass-handled bedside chest | nightstand | arabic | 50 × 42 × 60 | 520 | Majlis House |
| w6 | 6-drawer dresser | storage | minimalist | 140 × 48 × 80 | 1,150 | Saffron Home |
| w7 | Shoe cabinet, 3 flaps | storage | modern | 90 × 24 × 110 | 480 | Dunes Living |
| w8 | Tall bookcase | storage | scandinavian | 80 × 32 × 200 | 690 | Palm & Oak |
| e1 | Round side table | sidetable (new) | modern | 45 × 45 × 55 | 260 | Dunes Living |
| e2 | Brass drum side table | sidetable | arabic | 40 × 40 × 50 | 340 | Majlis House |
| e3 | Narrow console table | sidetable | minimalist | 120 × 35 × 78 | 640 | Saffron Home |
| o1 | Balcony bistro set (table + 2 chairs) | outdoor (new) | modern | 120 × 70 × 75 | 790 | Saffron Home |
| o2 | Teak lounge chair | outdoor | scandinavian | 70 × 85 × 75 | 880 | Palm & Oak |
| o3 | Outdoor majlis corner | outdoor | arabic | 220 × 160 × 70 | 3,200 | Majlis House |

```
Add a new category "nightstand" (Bedside tables) and build models n1, n2 and n3 from the table in
docs/NEXT-MODELS-AND-FEATURES.md, Tier 1. n1: oak box with one drawer on four tapered legs. n2: a fluted
front (vertical grooves) on a plinth. n3: dark carved front with two small brass handles. Add the category to
CATS and CAT_AR, give it a fallback model in BY_CAT. Check all three fit next to
the queen bed in the sample flat.
```

```
Build w6 (6-drawer dresser), w7 (shoe cabinet with 3 tilting flaps) and w8 (tall open bookcase with
5 shelves and a few books as simple coloured boxes) from Tier 1 in docs/NEXT-MODELS-AND-FEATURES.md.
They go in the existing "storage" category.
```

```
Add a new category "sidetable" (Side tables) and build e1, e2 and e3 from Tier 1 in
docs/NEXT-MODELS-AND-FEATURES.md. e2 should look like a hammered brass drum: a cylinder with a slightly
darker band near the top and bottom.
```

```
Add a new category "outdoor" (Balcony) and build o1, o2 and o3 from Tier 1. o1 is a small round metal table
with two folding chairs, all inside its 120 x 70 footprint. o3 is an L-shaped low majlis with cushions in an
outdoor fabric colour. Outdoor pieces should only be offered for rooms whose type is "balcony"
(roomType(r) in geometry.js) unless the "All rooms" filter is on.
```

### Tier 2: living and dining variety

| id | Name | Category | Style | W × D × H cm | AED | Retailer |
|---|---|---|---|---|---|---|
| s7 | Sofa bed, 3-seat | sofa | modern | 210 × 95 × 85 | 2,300 | Dunes Living |
| s8 | Chaise sofa, right-hand | sofa | minimalist | 240 × 155 × 80 | 3,100 | Saffron Home |
| s9 | Curved boucle sofa | sofa | modern | 230 × 100 × 75 | 3,600 | Dunes Living |
| a5 | Recliner armchair | chair | modern | 85 × 95 × 100 | 1,450 | Dunes Living |
| a6 | Upholstered ottoman | chair | minimalist | 80 × 80 × 42 | 450 | Saffron Home |
| a7 | Moroccan leather pouf | chair | arabic | 50 × 50 × 40 | 280 | Majlis House |
| a8 | Counter stool (pair) | chair | industrial | 90 × 45 × 90 | 520 | Saffron Home |
| d4 | 8-seat dining set | dining | arabic | 220 × 100 × 76 | 4,200 | Majlis House |
| d5 | Extendable dining table, 4 to 6 | dining | scandinavian | 140 × 85 × 75 | 1,690 | Palm & Oak |
| d6 | Dining bench | dining | scandinavian | 140 × 35 × 45 | 480 | Palm & Oak |
| x1 | Buffet cabinet | storage | modern | 180 × 45 × 80 | 1,750 | Dunes Living |
| t3 | TV wall unit with shelves | tv | modern | 240 × 40 × 180 | 2,100 | Dunes Living |

```
Build the three sofas from Tier 2 (s7 sofa bed, s8 chaise sofa, s9 curved boucle sofa). Reuse sofa()
and cornerSofa() where you can: s8 is a cornerSofa variant with a chaise instead of a full return, and s9
needs a gently curved back built from short segments. Keep everything inside its footprint.
```

```
Build a5, a6, a7 and a8 from Tier 2. a8 is a pair of stools side by side in one 90 x 45 footprint.
Then build d4, d5 and d6, and x1 and t3. For d5, add an "extended" option later (see Part 2, variants);
for now model it closed.
```

### Tier 3: Arabic and Majlis depth (the style that sets Arcasa apart)

| id | Name | Category | Style | W × D × H cm | AED | Retailer |
|---|---|---|---|---|---|---|
| m1 | Majlis corner set, L-shaped | sofa | arabic | 400 × 300 × 45 | 5,400 | Majlis House |
| m2 | Majlis back cushion set (wall) | sofa | arabic | 300 × 30 × 55 | 900 | Majlis House |
| m3 | Mashrabiya room divider | divider (new) | arabic | 150 × 4 × 180 | 1,350 | Majlis House |
| m4 | Mother-of-pearl side table | sidetable | arabic | 45 × 45 × 55 | 980 | Majlis House |
| m5 | Dallah coffee station | storage | arabic | 100 × 45 × 90 | 1,250 | Majlis House |
| m6 | Arched bookcase | storage | arabic | 90 × 35 × 190 | 1,450 | Majlis House |
| r3 | Persian-style rug, 200 × 300 | rug | arabic | 200 × 300 × 1 | 2,900 | Majlis House |
| r4 | Round wool rug, 200 | rug | minimalist | 200 × 200 × 1 | 950 | Saffron Home |

```
Build the Tier 3 Arabic pieces m1 to m6 in docs/NEXT-MODELS-AND-FEATURES.md. m3 is a lattice screen:
build the lattice as a canvas texture with transparency (alphaTest), not thousands of meshes. m5 is a
sideboard with a small brass dallah and cups on top. m6 reuses the arch() helper. Then add rugs r3
(make a new canvas texture with a border and centre medallion, like juteTex and kilimTex) and r4 (round,
which needs a circular rug mesh; the fit check still uses its square footprint).
```

### Tier 4: kids, work and small spaces

| id | Name | Category | Style | W × D × H cm | AED | Retailer |
|---|---|---|---|---|---|---|
| b5 | Single bed, 90 × 200 | bed | scandinavian | 98 × 208 × 90 | 890 | Palm & Oak |
| b6 | Bunk bed | bed | minimalist | 100 × 208 × 160 | 1,650 | Saffron Home |
| b7 | Cot, 60 × 120 | bed | scandinavian | 66 × 126 × 90 | 750 | Palm & Oak |
| b8 | Daybed with trundle | bed | modern | 98 × 208 × 80 | 1,850 | Dunes Living |
| k4 | Standing desk | desk | modern | 140 × 70 × 75 | 1,450 | Dunes Living |
| k5 | Corner desk | desk | minimalist | 140 × 120 × 75 | 990 | Saffron Home |
| k6 | Wall-mounted fold desk | desk | minimalist | 80 × 30 × 60 | 390 | Saffron Home |
| w9 | Toy storage unit | storage | scandinavian | 105 × 40 × 85 | 420 | Palm & Oak |

```
Build the Tier 4 pieces b5 to b8, k4 to k6 and w9. The bunk bed's ladder must stay inside the 100 x 208
footprint. Add a "Kids" style chip only if you think it helps the filter; otherwise keep these in their
existing styles.
```

### Tier 5: lighting, plants and finishing touches

These are small, but they make the 3D room look lived-in.

| id | Name | Category | Style | W × D × H cm | AED |
|---|---|---|---|---|---|
| l1 | Arc floor lamp | lighting (new) | modern | 40 × 40 × 190 | 450 |
| l2 | Rattan floor lamp | lighting | scandinavian | 35 × 35 × 150 | 380 |
| l3 | Brass lantern, floor | lighting | arabic | 30 × 30 × 70 | 520 |
| p1 | Olive tree in pot | decor (new) | minimalist | 50 × 50 × 160 | 390 |
| p2 | Snake plant, large | decor | modern | 35 × 35 × 90 | 180 |
| p3 | Full-length mirror | decor | modern | 60 × 4 × 170 | 450 |

```
Add categories "lighting" and "decor" and build l1 to l3 and p1 to p3. Each lamp should also add a dim
warm PointLight in the 3D view (no shadows, low intensity) so the room glows a little. Keep the total
number of lights in a room capped at 6.
```

### Upgrades to models you already have

Colour variants are done (s1, s2, a2, b2 and r1, three colours each; COLORS in catalog.js). Size variants are next.

```
Add colour variants to existing pieces: let a catalog row carry "colors": [{ name, hex }]. The catalog
card shows small swatches under the name; picking one before tapping + places the piece in that colour
(saved as the item's finish colour, the same way "Match photo" saves one). Start with s1, s2, a2, b2 and r1,
with 3 colours each, all fictional but realistic. The fit and price don't change with colour.
```

```
Add size variants: a catalog row can list sizes ([{ label, w, d, h, price }]). Use it for beds (single,
queen, king), wardrobes (2, 3 or 4 doors) and the dining sets. The card shows the size as a chip row,
and fit is checked for the selected size. Models must read the size from the piece they're given,
which they already do.
```

---

## Part 2: features and options

Ordered by how much they help someone deciding what to buy.

### 1. Real furniture drawings on the 2D plan

The catalog, list and inspector now show 3D renders, but the plan still draws each piece as a flat
coloured box.

```
On the 2D plan, draw each piece as a top-down render instead of a flat box. Add a top-down mode to
public/js/preview.js (camera straight down, orthographic, transparent background, cached per piece and
colour) and use it as an <image> inside each piece on the plan, rotated with the piece. Keep the box
outline, the selection outline, the status dashes and the labels exactly as they are. Fall back to the
box if the 3D library isn't loaded.
```

### 2. "Will it get through the door?" (delivery check)

UAE flats have narrow lifts and doors, and this is the classic way furniture purchases go wrong.

```
Add a delivery check. Each home gets optional entrance measurements: front door width and height, and
lift door width, height and depth (in a "Getting it in" section of the home's settings). For every piece,
check whether it can pass, tilted if needed, using its smallest two dimensions and the diagonal. Show a
new status in the inspector ("Won't fit through the lift door: 82 cm needed, 80 cm available") and a
warning on the shopping list. It's a warning, never a "too big" fit result, and it never changes ordering.
```

### 3. Clearance zones

```
Show recommended clearances as soft hatched zones on the plan: 60 cm walkway in front of sofas and
beds' sides, 75 cm behind dining chairs, 90 cm in front of wardrobes with hinged doors. Add a "Show
clearances" switch above the plan. A piece in another piece's zone gets a "tight" status with the
reason ("Only 45 cm to pull out dining chairs"). Put the zone sizes in geometry.js so the server
fit check uses them too, and add tests.
```

### 4. Auto-furnish a room

```
Add "Furnish this room for me". The user picks a style and a budget, and Arcasa fills the room with
pieces that fit: the main piece for the room type first (bed, sofa, dining set or desk), then supporting
pieces, then a rug. Place them with freeSpot() plus simple rules (bed head against a wall, sofa facing the
TV wall). Show it as a preview the user can accept or discard. Fit and price decide the choice, never
commission.
```

### 5. Room shapes and wall items

```
Support L-shaped rooms: a room can have a rectangular cut-out from one corner (width and depth). The
plan, the 3D view, the scanner result and the fit check all respect it. Then add wall items that don't use
floor space: curtains on windows, wall art, mirrors and a wall-mounted TV, placed along a wall with an
offset and height. They show in 3D and on the layout sheet but don't count in floor fit.
```

### 6. Editing comforts

```
Add undo and redo (Ctrl+Z / Ctrl+Shift+Z, and two buttons in the inspector area on phones), keeping the
last 50 changes per home. Then add: duplicate a piece, snap to the nearest wall when within 10 cm (with a
short highlight on the wall), and a measuring tool that shows the distance between two tapped points.
```

### 7. Catalog search, sort and favourites

```
Add a search box above the style chips (searches name, retailer and style, English and Arabic). Add a
sort menu: Best fit (default), Price low to high, Price high to low, Smallest first. Add a heart button
on each card to save favourites, with a "Saved" filter chip. Favourites save with the account (and on the
device for guests).
```

### 8. Layout versions

```
Let a room hold up to 3 layout versions ("Layout A, B, C") with a switcher above the plan. Duplicate the
current layout to start a new one. The layout sheet can print all versions side by side, and the list
shows the price difference between them.
```

### 9. Comments on shared plans (partner mode)

```
On a shared link, let viewers who enter a name leave comments pinned to a piece ("Can this be in grey?").
The owner sees them in the inspector and can mark them done. Store them under shares/<token>/comments in
Netlify Blobs with validation in server/validate.mjs and tests.
```

### 10. A first-person walk-through (built: "Step inside", with the 3D Walk as its fallback)

```
"Step inside": walk through the planned room with the phone, as in VR. The phone's motion tracking moves you
through the room at its real size; the camera's picture isn't shown and nothing is tapped to line it up: the
room is laid round the phone at the start (roomwalk.js), you a step in from its door, looking into it. The floor's
height is found by itself (or taken as 145 cm under the phone until then). Tapping the floor on screen jumps
there and turn buttons turn on the spot, for when the real room runs out; "Back to the door" starts again. A
small map shows where you are; pointing at a piece shows its name, size and fit; walking out through a wall is
noticed. iPhone app: ARWalkViewController (the room goes across as plain meshes from meshpack.js). Android:
walkxr.js through WebXR in Chrome. Without them (Safari, a computer), the 3D view's Walk mode (walk.js) is the
walk-through: eye height (160 cm), drag to look, tap the floor to walk there.
```

### 11. Native-only features for the iOS app

These are what App Store guideline 4.2 needs (native value beyond the website).

```
For the Capacitor iOS app: (1) export a placed piece or the whole room as USDZ and open it in AR Quick Look,
so it can be seen at real size in the real room; (2) plan the RoomPlan plugin interface so the native
scanner returns the same room object the sandbox scanner builds. Write the plan in IOS.md first and show
it to me before writing Swift.
```

---

## Part 3: front-end follow-ups

The December redesign (3D product renders, grouped catalog, stat strip, roomier layout, split welcome
screen) leaves a few things that would take it further:

```
1. Catalog loading: while renders are still being drawn, show the woven band weaving in each empty tile
   instead of the footprint, then fade the render in.
2. Product detail sheet: tapping a catalog card (not the + button) opens a bottom sheet with a large
   render you can turn by dragging, all three dimensions, the fit result explained, and "Place in room".
3. Homes page: when a home has furniture, show a small row of its pieces' renders under the plan thumbnail.
4. 3D view: a "Dusk" lighting preset (warm, low sun, lamps on) to match the brand, alongside "Day".
```
