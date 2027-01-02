# Auto Scan: open the camera, walk the room, done

**For phones without LiDAR.** Replaces the tap-the-corners flow in `SCANNER-PLAN.md` phase 2 as the main way to scan.
The AR measure tools from phase 2 stay, but only as an optional "fix one measurement" tool. Nobody has to use them.

The user does three things: opens the camera, walks slowly around the room pointing at the walls, and taps Done when
the ring is full (or it finishes by itself). No corner tapping. Arcasa works out the walls, the doors, windows and balcony
door, and the furniture, and hands the result to the editor in the same format as a LiDAR RoomPlan scan.

---

## 1. Why tapping corners fails, and the trick that fixes it

Corners are where furniture lives: wardrobes, beds and sofas sit in them, so the corner you're asked to tap is hidden.
**But the top of every wall is almost never blocked.** Furniture stops around 2 m. The strip between the furniture and the
ceiling, and the line where wall meets ceiling, are visible in nearly every room.

So Auto Scan doesn't look for corners at all. It finds **wall lines** (from that top strip, from ARKit's vertical planes,
and from depth), extends them, and **makes the corners by intersecting the lines**. A corner behind a wardrobe comes out
right because the two walls on either side of it are visible above the wardrobe.

---

## 2. What the phone can already do without LiDAR (iOS)

| Piece | What it gives | Notes |
|---|---|---|
| ARKit world tracking | The phone's exact position and direction, in metres | Real scale: no reference object needed |
| ARKit plane detection, horizontal + vertical | Floor, walls, table tops, as flat patches in metres | Needs textured surfaces; plain white walls are slow |
| ARKit plane classification | Labels planes: wall, floor, ceiling, table, seat, door, window | Check `ARPlaneAnchor.isClassificationSupported` first |
| ARKit feature points | A sparse 3D point cloud of the room | Free, every frame |
| Depth Anything V2 (Core ML, from Apple) | A depth picture for every camera frame | ~50 MB (Float16), about 31–34 ms per frame on iPhone 12 Pro Max / 15 Pro Max. Apache 2.0 licence |
| Vision / Core ML object detector | Boxes around beds, sofas, wardrobes, mirrors, TVs… | Needs an indoor-trained model (step 4) |

Not available without LiDAR: `ARMeshClassification` (bed, seat… on a mesh) and RoomPlan. Those stay on the LiDAR path.

---

## 3. The capture (what the user sees)

1. **Open:** "Stand in the room and point at a wall." The floor is found within a second or two (ARKit), which fixes
   height and scale.
2. **Walk:** "Walk slowly along the walls. Keep the top of the wall in view." A ring at the bottom of the screen fills
   in as each direction is covered (by the phone's heading, in 15° slices). Walls appear live as thin bronze lines on a
   mini plan in the corner, so the user sees the room drawing itself.
3. **Hints, only when needed:**
   - moving too fast → "Slower";
   - too close → "Step back a little";
   - plain white wall not locking → "Point at something on the wall: a switch, a frame, the ceiling edge";
   - ring has a gap → an arrow pointing to the missing side.
4. **Finish:** automatic when the ring is ≥ 90 % full and every wall line found has an intersection on both ends, or
   the user taps Done. Then: "Building your room…" (a few seconds) → straight into the editor.

No taps in the AR view at any point.

---

## 4. The pipeline (what the app does)

Everything in steps 4.1–4.5 runs **on the phone**. Step 4.6 is optional and server-side.

### 4.1 Keyframes
Every time the heading moves 15° or the phone moves 0.5 m, save a **keyframe**: the image (downscaled to 512 px),
the camera pose and intrinsics, and the ARKit feature points and planes visible at that moment. A room is 40–120
keyframes. Drop blurred frames (check sharpness) and frames taken while tracking is "limited".

### 4.2 Depth with real scale
Run Depth Anything V2 on each keyframe. Its depth is **relative**, so fix its scale per frame with what ARKit already
knows in metres: fit a scale (and shift) so the depth matches the ARKit feature points and plane hits in that frame
(least squares, ignoring outliers). Now every keyframe gives metric 3D points.

**Skip glass and mirrors.** Depth models see *into* mirrors and *through* windows. Mask out any area the detector (4.4)
marks as mirror, window or glass door before using its depth.

### 4.3 Walls and the room outline (the core)
1. Put all points (depth points + ARKit points + vertical plane patches) on a **top-down grid**, 2 cm cells.
2. Keep only points **between 1.9 m and 0.1 m below the ceiling** (the ceiling height comes from ARKit's ceiling plane
   or the highest dense layer of points; default 2.7 m if it isn't seen). This is the strip above the furniture.
3. Find straight lines in that grid (RANSAC line fitting), weighted by ARKit's vertical planes classified as **wall**.
4. **Square it up:** find the room's two main directions and snap lines within ±8° to them (most rooms are rectangular
   or L-shaped). Keep genuinely angled walls if they are long and well supported.
5. **Close the outline:** intersect neighbouring lines to make the corners, including the hidden ones. Merge lines that
   are the same wall. Reject the outline if it doesn't close or is self-intersecting; then show "Walk along the side
   that's missing" and keep scanning.
6. Room height = ceiling minus floor.

### 4.4 Doors, windows, balcony doors, mirrors
- **From ARKit:** vertical planes classified **door** or **window** give the opening's position on the wall and its width.
- **From the detector:** run a small indoor object/segmentation model on keyframes. Classes: door, window, balcony/glass
  door, mirror, wardrobe/closet, bed, sofa, armchair, table, desk, chair, TV, shelf, dresser, fridge.
- **Place each one on a wall:** project the detection's left and right edges through its keyframe pose onto the wall
  line it faces → start and end along that wall, in metres. Height from the top and bottom edges.
- **Balcony door:** a door or window detection that reaches the floor, where the view through it is outdoors (bright,
  sky or no depth) → label **balcony door**.
- **Mirror:** stays a wall item (like a window), never a hole in the wall. Its depth is ignored (4.2).
- Merge the same object seen from several keyframes (same wall, overlapping span).

### 4.5 Furniture footprints
For each furniture detection, take the metric depth points inside its mask, from every keyframe that sees it, and fit a
**footprint rectangle aligned to the nearest wall** (width × depth) plus height. Snap pieces against walls when they're
within 10 cm. Each piece gets a confidence score; low-confidence pieces are shown faded with "Is this a wardrobe?" in
the editor (one tap: yes / something else / remove). That's the only question the user ever gets, and it's optional.

### 4.6 Optional: second opinion from the server
For awkward rooms, upload the keyframes (with consent) and run a **360° room-layout network** (HorizonNet, LGT-Net or a
newer one) on a panorama stitched from the keyframes. These networks are trained to predict the whole room outline from
one panorama, including walls they can't fully see, but they still struggle when **several corners in a row** are
hidden. Use it only to confirm or fill gaps in 4.3, never to override strong on-device walls. This needs a GPU host
(Netlify Functions can't run it); leave it for later.

### 4.7 Output
Write the result in **the same JSON shape `roomplan.js` already turns into a room** (walls, openings, objects with
size and category). The editor, fit check, 3D view and everything else then work unchanged. Mark the room
`source: "autoscan"` and store each item's confidence.

---

## 5. Android

Same capture and same steps. ARCore's **Depth API** creates depth from motion on phones **without** a depth sensor
(not on every ARCore phone, so check support). Where it's available, use it instead of the depth model in 4.2. The app
on Android is the web app in Chrome (WebXR), so do iOS first and Android second, by reusing the same solver code
(4.3–4.5 written once, in JS or WebAssembly, so both platforms share it).

---

## 6. Accuracy: what to expect and how to prove it

Honest expectation: good enough to plan furniture (within a few centimetres per wall in a normal bedroom), not
LiDAR-perfect. Plain white rooms, mirrors and big windows are the hard cases.

Test before shipping:
- Pick 6 rooms (a bedroom with a wardrobe in a corner, a living room, a kitchen, an L-shaped room, a white empty room, a
  room with a mirror wardrobe). Measure each with a tape.
- Scan each three times. Record every wall length, room height, and each door and window position.
- **Pass:** median wall error ≤ 3 %, worst wall ≤ 6 %, every door and window found, ≥ 80 % of furniture found with the
  right label. If the 17 Pro (LiDAR) scan of the same room is available, compare against it too.
- Keep the numbers in `tests/autoscan-accuracy.md` so each change can be compared.

---

## 7. Build order (each step works on its own)

1. **Capture UI + keyframes** (`AutoScanPlugin.swift`, `autoscan.js`): the ring, the hints, saving keyframes. No ML.
2. **Walls from ARKit only:** vertical planes + feature points above 1.9 m → lines → outline. This alone already beats
   corner tapping in furnished rooms. Ship it behind a setting and test.
3. **Depth Anything V2:** add depth with metric scale (4.2) to fill walls ARKit misses (plain white walls).
4. **Openings:** ARKit door/window planes first, then the detector.
5. **Furniture footprints** + the optional "Is this a…?" check in the editor.
6. **Android** with ARCore depth / WebXR.
7. **Server second opinion** (4.6), only if testing shows it's needed.

Keep the tap-corners tool as "Fix a wall" inside the editor for the rare case the scan gets one wrong.

---

## 8. Things to check before writing code

- **Model licences:** Depth Anything V2 *Small* is Apache 2.0 (fine for a commercial app). Larger variants and some
  detector models (for example Ultralytics YOLO, which is AGPL) have stricter licences. Check each model before
  shipping it.
- **App size:** two models add roughly 60–80 MB. Download them on first scan instead of bundling, if size matters.
- **Privacy:** keyframes stay on the phone unless the user agrees to 4.6. Say so on the scan screen and in the App Store
  privacy label. Delete uploaded frames after processing.
- **Older iPhones:** test speed on the oldest phone you support; drop depth to every second keyframe if it's slow.

---

## 9. Status: steps 1 and 2 (December 2026), and shaped rooms after the first phone test

Built, not yet tried on a real phone. The iPhone part compiles only on the GitHub build, so it's unchecked until a push.

- **Where:** the capture screen is `ARAutoScanViewController` in `ios/App/App/ARMeasurePlugin.swift` (mode
  `autoscan`). The maths is `public/js/autoscan.js`, with no page code, tested by `tests/autoscan.test.mjs`. The page
  glue is `autoScan()` in `public/js/measuretools.js` and `walkScan()` in `public/js/app.js`.
- **The setting:** "Try Auto Scan (new)" in Add a room, iPhone app only, off by default (`arcasa.autoscan` in local
  storage). On a phone without LiDAR it takes the place of tapping the corners; on a LiDAR phone it replaces the second
  button, so LiDAR phones can test it too. Tapping the corners and the LiDAR scanner are unchanged.
- **The height band:** section 4.3 and the build order disagreed. Built as: from 1.9 m above the floor (lower when the
  ceiling is under 2.3 m) up to just under the ceiling. Without a ceiling, up to 3.2 m.
- **The ceiling:** from ARKit's ceiling plane when it finds one (1.5 to 6 m up), else the highest dense layer of
  points, if that's at least 2.3 m up. With neither, the room is left without a height, as a skipped ceiling is in the
  corner tool.
- **Walls:** the main direction comes from the points' histogram. Lines within 8° of it are squared up; others (a
  chamfer, a bay) are kept if they're at least a metre long. A line needs 40 cm of wall seen in one stretch, so stray
  points don't make walls. Since the first phone test (shaped rooms came out as rectangles), what counts as wall is
  scaled to each scan and shorter walls count where they belong (next point).
- **Shaped rooms (December 2026, after the first phone test):**
  - *Scaled to the scan.* A stretch of wall has to be at least 35% as dense as the scan's clearest walls (feature points
    only), or be mostly covered by ARKit's wall patches, which count however few points are on them. Where the points
    are far apart, the gap that still counts as one wall grows with them (30 to 90 cm).
  - *A wall, not a blob.* Most of the points near a line, away from its ends, have to be on it (65%; for a long wall,
    counting only the room's side of it, as things seen through a door are behind it). A lamp or a plant is a blob.
    A square line whose points drift across it by more than 4.5° is a piece of a wall at an angle, which is then found
    whole.
  - *Short walls.* A wall from 15 cm long counts when both its ends meet other walls (a pillar's sides, a recess's
    returns). Where one wall's seen part ends and a parallel one's starts, with the room on the same side of both, the
    short wall between them is added even if it wasn't seen (placed by the points between them, else where the inner of
    the two was last seen).
  - *Angled entrances.* From 25 cm long when both ends meet walls, or from 15 cm when it cuts off a corner nobody saw
    (an entrance seen only in its middle, its door open in front of it). The search for them skips blobs, and fits
    their direction to the points on them.
  - *Measured with* `scripts/autoscan-bench.mjs`: 53 rooms (rectangles from 2.2 m to 10 m, recesses 18 to 100 cm deep,
    steps, boxed corners, angled entrances with and without a door, L, U, a bay, a trapezoid, a vestibule), each
    scanned five ways (dense, normal and sparse points, sparse points with wall patches, wall patches alone), 12 scans
    of each: 3,180 scans. Right (same corners, each within 6 cm): 30% before, 62% after. By shape: recesses 19% → 53%,
    angled entrances 21% → 57%, steps 29% → 64%, boxed corners 26% → 59%, the trapezoid 7% → 68%, rectangles 66% →
    81%. By scan: dense 54% → 89%, normal 36% → 68%, sparse 6% → 38% (closed 14% → 93%), wall patches with few points
    23% → 54%. What's left wrong is mostly sparse scans that missed a feature altogether, and the U, bay and vestibule
    (53%, 35%, 27%).
- **Save scan file:** the Auto Scan review cards (and the card when no room was found) can save what the phone
  measured as a JSON file through the share sheet (`ARMeasure.shareFile`), without the pictures. Run
  `node scripts/autoscan-bench.mjs --files <folder>` on saved files to see what the current `autoscan.js` makes of
  them; add `"truth": [[x, z], ...]` (the real corners, in the scan's frame) to score one.
- **Furniture:** a wardrobe front with a taller wall behind it isn't a wall. A **full-height** built-in wardrobe still
  looks like one: the room comes out smaller by its depth.
- **Closing the outline:** the walls cut the floor into pieces; the room is the pieces round where the phone walked,
  chosen so that the edges not seen are as short as possible. Sides never seen are "gaps": shown dashed on the plan, and
  the review card says to check their length.
- **Live:** every 1.5 s the phone sends what it has seen and the page sends back the walls, drawn on the small plan.
  The scan finishes by itself when the ring is 90% full and the outline is closed; Done finishes it once the floor is found
  (tapped twice when a side is missing).
- **Keyframes:** 512 px JPEGs with their camera pose and intrinsics, in the app's Caches folder (`autoscan/scan-…`,
  with `frames.json`). Only the latest scan's are kept; a cancelled scan's are deleted. Nothing is uploaded.
- **How sure (January 2027, `docs/AUTOSCAN-MATH.md` §14):** each wall's position gets a standard deviation: its
  feature points' spread over the square root of how many there are, and for ARKit's wall patches an allowance of
  1.5 cm (`PATCH_SD`) that doesn't shrink with more samples of the same patch, since a patch is one measurement. A
  side's length is as sure as the two walls at its ends. A room seen all round gets `acc`: twice its least sure side's
  spread (about 95%), with ARKit's own scale error on top, taken as 1% of the length (`SCALE`). That 1% is an allowance,
  not a measurement: the tape test in section 6 should replace it. The review cards show "Accuracy ±N cm", and the fit
  sheet says "Auto Scan measured this room to within about ±N cm" instead of the general line. The server keeps `acc`
  (1–100) and now accepts `source: "autoscan"`, which it used to refuse, so signed-in users couldn't save these rooms.
  On the bench, with no scale error in its made-up scans, the real length of a side is within twice its spread for
  94% (dense), 90% (normal), 86% (sparse) and 96% (wall patches) of the sides of rooms that came out right. A typical
  4.5 m room shows about ±10 cm, nearly all of it the 1% allowance: the fit itself adds well under 2 cm.
- **Doors and windows, from ARKit (step 4's first half, January 2027, `docs/AUTOSCAN-MATH.md` §7, §8, §11):** a patch
  ARKit names door or window becomes one where it lies along a wall of the outline, turned its way (within 15°), in
  it: up to 25 cm behind it (a closed door is often set back) and at most 6 cm in front. Its ends are put on that wall,
  and patches of one kind on one wall that overlap or come within 10 cm are joined, as ARKit often makes one door out
  of two patches; only what they make together has to be 40 cm wide, the app's narrowest opening. A door's patch has to reach from below 80 cm to above 150 cm; higher up and not reaching down, it's a
  cupboard. An open door's leaf and a wardrobe's doors stand in the room, so they aren't taken for doors, and nothing
  past the room is either. They go through the same conversion as a LiDAR scan's, so the plan draws them and the fit
  check keeps the door's swing clear. On the bench (which now gives the rooms with doors and windows ARKit's patches
  for them, closed doors, open leaves and windows, drawn from their own random numbers), every door and window ARKit
  named was found where it is, its middle within 15 cm and its width within 20: 49 of 49 with some feature points, 44
  of 44 with patches only, and none found that isn't there. Still to do: doors ARKit doesn't name (the detector, or a
  gap in the wall with the floor going on through it), an open door seen only as its leaf, and balcony doors.
- **Steadier walls (January 2027, `docs/AUTOSCAN-MATH.md` §3, §4):** each square wall the search keeps is then put at
  a robust middle of its spots (Tukey's biweight within 5 cm, worked out again until it stays put) instead of the plain
  average of the spots within 5 cm of where they piled up. The search itself keeps the plain average: in scans with
  few points, moves of a centimetre or less tip walls on the edge of counting one way or the other (tried: about 180
  scans flipped each way). Bench: corners 0.7 → 0.6 cm (dense) and 1.4 → 1.3 cm (normal), side lengths 0.3 → 0.2 cm
  (dense), sides within twice their spread 94 → 98 % (dense), 89 → 92 % (normal), 88 → 90 % (sparse); rooms right the
  same, within 3 scans of 3,360. Huber's weights and a plain average moved to where it lands did no better. Angled walls
  already took their direction from a principal-axis fit of their spots, so §4 needed nothing new.
- **Mirrors (§13):** ARKit puts what it sees in a mirror where it seems to be, so a mirrored wardrobe shows a second
  room behind its wall, and the room came out twice as big. The glass shows next to nothing itself, so the wall it's on
  often isn't found, and dropping what's more than 15 cm behind a wall can't start from it. Instead, at each place the
  spots pile up past anywhere the phone went, what's behind is reflected back across (p' = p − 2(n·p − c)·n). When
  most of it lands on spots seen in front, and the heaviest wall behind that runs its way lands on one in front too
  (the room's far wall), it's a mirror: what's behind is dropped, and the mirror's wall goes halfway between the
  reflections and what they reflect, as surely as a wall patch. Walls running across the line are left out of the
  test, as they land on themselves across any line; and it takes a little wall at the line itself, because a rectangle
  is its own reflection across its middle and a room the phone only walked half of mustn't be cut there. Bench, two
  new rooms: a mirrored wardrobe (2.6 m of a 3.8 m wall, 2.4 m high) now comes out right in every dense and normal scan
  (before, mostly twice as big) and 9 of 12 sparse ones; a floor-to-ceiling mirror across a whole wall only in dense
  scans, as only 20 cm of wall shows at each end, in the corners. With wall patches and hardly any points, too little
  is reflected to tell, and the room comes out as before. Rooms without mirrors: unchanged.
- **Not done yet:** depth (step 3), the detector's doors and windows (step 4), furniture (step 5), Android (step 6).
- **Unknowns for the phone test:** how many usable points ARKit gives high on plain white walls; whether the page's
  JavaScript keeps running behind the full-screen camera (if not, the plan stays on ARKit's planes, the scan still
  finishes with Done, and the walls are found afterwards); floor-to-ceiling glass, which becomes a gap.

---

## Prompt for Claude Code

> Read `docs/AUTOSCAN-PLAN.md`. Build step 1 (capture UI and keyframes) and step 2 (walls from ARKit planes and
> feature points above furniture height, squared up and closed into an outline, output in the same format `roomplan.js`
> reads). Don't remove the existing scanner or measure tools. Add a setting to switch between the old scanner and Auto
> Scan. Write unit tests for the line fitting, squaring and outline-closing code in `tests/`.
