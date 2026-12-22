# Real room scanning: plan

Status (22 Dec 2026): Phase 1 (RoomPlan) is built. Earlier note (14 Dec 2026): the iPhone app builds on GitHub's Macs (`.github/workflows/ios-build.yml`) and installs
from Windows with Sideloadly (see IOS.md). There is no Mac, so Swift is only ever checked by that build.
The owner tests on an iPhone 17 Pro (has LiDAR).

Two phases, in order. Do Phase 1, get it working on the phone, then Phase 2.

- **Phase 1:** phones with LiDAR use Apple's RoomPlan.
- **Phase 2:** AR measuring tools for every phone, LiDAR or not (ARKit on iPhone, WebXR in Chrome on Android): measure a gap, height, tap the corners to scan a room, "Will it fit here?", door and lift sizes, round tables.

Both phases produce the same room format, so the app doesn't care which one made the room.
The sandbox scanner stays for the website and for phones with neither.

---

## What a scan must produce (both phases)

Arcasa rooms are rectangles in centimetres. (0,0) is the top-left of the plan, x goes right, y goes down,
and walls are N (top), S (bottom), W (left) and E (right). A scan returns this object to `onDone` in app.js,
the same as the sandbox scanner does today:

```js
{
  name: "Living room",          // the user can rename it on the review card
  w: 520, d: 410, h: 265,       // h = ceiling height, new but optional
  doors:   [{ wall: "W", off: 300, w: 90 }],   // off = from the top-left end of that wall
  windows: [{ wall: "N", off: 150, w: 220 }],
  outline: [[0,0],[520,0],[520,410],[0,410]],  // new: the real floor outline in cm, kept for later L-shaped rooms
  source: "roomplan" | "corners" | "sandbox",  // new
  items: [                      // furniture already in the room, as the user's own pieces
    { sku: "own", own: { name: "Sofa", shape: "box", w: 210, d: 90, h: 80, color: "#8a7f72" },
      x: 160, y: 300, rot: 180, scanned: true }
  ]
}
```

Rules:
- Detected furniture becomes **own pieces** (`sku: OWN`, see catalog.js and `openOwn` in app.js), never catalog products.
  The plan then shows "what you already have" separately from "what you're buying".
- `rot` is 0, 90, 180 or 270. Snap the real angle to the nearest.
- Clamp sizes to `OWN_LIMITS` and keep doors and windows inside their wall.
- `addRoom()` in app.js currently copies only `sku, x, y, rot` from each item, so it drops `own`. Keep `own` and `scanned`.
- Check that `server/validate.mjs` accepts `h`, `outline`, `source` and `scanned` (or strips them cleanly), and add tests.

---

## Phase 1: RoomPlan (LiDAR)

### 1.1 Do the maths in JavaScript, not Swift

There's no Mac, so Swift can't be unit-tested. Keep the Swift side thin: it sends back the raw RoomPlan
result, and a new **`public/js/roomplan.js`** turns that into the room object above. That file is plain
maths and can be tested with `npm test`.

What Swift sends back (all in centimetres, on the floor plane, with RoomPlan's x and z axes):

```js
{
  walls:    [{ cx, cz, yaw, w, h }],               // centre, rotation round the vertical axis (radians), length, height
  doors:    [{ cx, cz, yaw, w, h, isOpen }],
  windows:  [{ cx, cz, yaw, w, h }],
  openings: [{ cx, cz, yaw, w, h }],               // doorways with no door: treat as doors
  objects:  [{ category, cx, cz, yaw, w, d, h, confidence }],
  floor:    [[x, z], ...]                          // floor outline if RoomPlan gives one (iOS 17+), else []
}
```

`roomplan.js` then:
1. Finds the room's main direction from the longest wall (yaw modulo 90°) and rotates everything so the walls run straight across and down.
2. Takes the outline from the floor polygon or the wall endpoints. The room's `w` and `d` are its bounding box, and `outline` keeps the real shape.
3. Moves everything so the top-left corner is (0,0). x → plan x, z → plan y.
4. Puts each door, window and opening on the nearest of N, S, E or W and works out `off` along that wall.
5. Turns each object into an own piece: footprint, snapped `rot`, and `x, y` of the footprint's top-left corner.
   Names come from the category, in English and Arabic through i18n:
   sofa, bed, table, chair, storage, television, refrigerator, oven, stove, sink, dishwasher,
   washerDryer, toilet, bathtub, fireplace, stairs. Skip any whose confidence is low.
6. Gets `h` from the tallest wall.

Write `tests/roomplan.test.mjs` with hand-made fixtures:
- a square room;
- a room turned 37°;
- a door on each wall;
- a sofa turned 90°;
- an L-shaped room (outline kept, bounding box used);
- junk (empty arrays, NaN).

### 1.2 The Swift plugin

- Write `ios/App/App/RoomScanPlugin.swift`. It's a Capacitor 8 plugin (`CAPPlugin`, `CAPBridgedPlugin`, jsName `RoomScan`) with two methods:
  - `isSupported()` returns `RoomCaptureSession.isSupported`.
  - `scan()` presents a full-screen view controller holding a `RoomCaptureView`, with **Done** and **Cancel**
    buttons and a short hint ("Walk slowly round the room. Point at each wall, door and window").
    On Done, stop the session, wait for the processed `CapturedRoom` and resolve with the JSON in 1.1.
    On Cancel, reject with `"cancelled"`. On an error, reject with a plain sentence.
- Register it as a local plugin. Add `ios/App/App/MainViewController.swift` (a subclass of `CAPBridgeViewController`
  that registers `RoomScanPlugin()` in `capacitorDidLoad()`), and point the view controller in `Main.storyboard` at it.
- **There's no Xcode to add files**, so add both Swift files to the App target in
  `ios/App/App.xcodeproj/project.pbxproj` by hand:
  - a PBXFileReference;
  - a PBXBuildFile;
  - the App group's children;
  - the App target's Sources build phase.

  Use new unique 24-character hex IDs. Get this right first time, because a mistake only shows up as a failed cloud build.
- Leave `CapApp-SPM/Package.swift` alone, because Capacitor manages it. Don't add LiDAR to `UIRequiredDeviceCapabilities`:
  phones without LiDAR must still install the app.
- Check that the camera permission text in Info.plist mentions scanning rooms.

### 1.3 Wire it into the app

- There's no bundler, so reach the plugin through `window.Capacitor`:
  `const RoomScan = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.registerPlugin("RoomScan") : null`.
- Change **Scan with camera**:
  - If RoomScan exists and `isSupported()` is true, run the native scan, convert it with `roomplan.js`, and
    show the same review card the sandbox uses. That card shows the size, ceiling, doors, windows and the furniture found,
    with the "Keep my furniture in the plan" switch and the room name. Then use the existing `onDone`.
  - Otherwise, open the sandbox scanner as now. The website must behave exactly as before.

### 1.4 Rescanning a room that already has things in it

Add **Rescan this room** to a room's inspector or menu. After the scan, show a short comparison:

```
Width 452 → 458 cm · Depth 380 → 377 cm · Doors 1 → 1 · Windows 1 → 2 · Furniture found: 5
```

Then offer **Update room** or **Keep the old one**. Update means:
- New size, ceiling, doors, windows and outline.
- Pieces from the earlier scan (`scanned: true`) are replaced by the new ones. Own pieces the user added by hand stay.
- **Catalog pieces the user planned always stay where they were.** Rerun the fit checks; anything now outside
  the room or overlapping gets the usual warning, never a silent move.

### 1.5 Debugging without Xcode

There's no Xcode console. Add a hidden **Scan details** button to the review card (show it when the URL or
settings has `debug=1`). It copies the raw JSON from 1.1 and the converted room to the clipboard, so the owner
can paste them back to you. Show native errors as toasts with the real message.

### 1.6 Build, install, test

1. Run `npm test` (all must pass) and commit.
2. Push. Then `gh run watch` for the **iOS build**. If it fails, `gh run download --name build-log-<n>`, read the `error:` lines, fix and push again.
3. Tell the owner when it's green. They install with Sideloadly and scan a real, furnished room. Ask them for:
   - a tape-measured width and depth to compare;
   - what it found;
   - the Scan details JSON if anything looks wrong.

Stop after Phase 1 and wait for the owner's results.

---

## Phase 2: AR measuring tools for every phone (no LiDAR needed)

Phase 1 is built: `RoomScanPlugin.swift`, `MainViewController.swift`, `public/js/nativescan.js` and
`public/js/roomplan.js`. Phase 2 adds a second native plugin, **ARMeasure**, that works on any iPhone with
ARKit (iPhone XS or later), LiDAR or not. It also brings the same tools to Android phones through Chrome
(WebXR), with no Android app.

The tools are inspired by measuring apps such as Measure Tools, but they're Arcasa's own:
- **Never copy** another app's code, name, icons, screens or wording.
- **Every measurement must do something in the planner.** It feeds the room plan, a catalog filter, a fit
  check or the delivery check. Plain measuring apps stop at the number.

### How it works (the same on every platform)

Without LiDAR, a phone still has three abilities, from the camera and motion sensors:
1. **World tracking:** it knows where it is in the room.
2. **Plane detection:** it finds the floor and tables quickly, and walls more slowly.
3. **Raycasting:** it turns the screen's centre crosshair into a 3D point on a surface.

Every tool below is those three plus maths.

**LiDAR features stay off in this plugin** (no `sceneReconstruction`, no `sceneDepth`). Then the owner's
17 Pro behaves like a phone without LiDAR, and what he tests is what everyone gets. A later option can turn
LiDAR on for better accuracy, but not in this phase.

### 2.1 The maths in JavaScript first, with tests

As in Phase 1, keep Swift thin and put the maths in **`public/js/measure.js`**, tested with `npm test`
(`tests/measure.test.mjs`). Points arrive from native code in **centimetres** as `{x, y, z}`, with y up and
the floor at the height the plugin reports.

The file holds plain functions, one per job:
- **`distance(a, b)`:** the straight line between two points.
- **`floorDistance(a, b)`:** the distance along the floor, with heights ignored.
- **`height(base, top)`:** vertical only.
- **`polygon(points)`:** perimeter, area in m² (shoelace formula), the angle at each corner, and the gap
  between the first and last point.
- **`squareUp(points, tolerance = 5)`:** snaps corners within 5° of 90° to exactly 90°, keeping lengths
  where it can.
- **`wallLine(p1, p2)` and `cornerFromWalls(lineA, lineB)`:** the corner where two wall lines cross. This is
  what lets a hidden corner be measured.
- **`circleFrom3(a, b, c)`:** the centre and diameter of a round table or pillar.
- **`boxHits(box, walls)`:** whether a placed box overlaps a measured wall or blocks a doorway.
- **`toRoom(polygon, openings, height)`:** turns a tapped outline into the Arcasa room format above, using
  the same `w`, `d`, `h`, `outline`, `doors`, `windows` and `items` fields, with `source: "corners"`.
  Reuse `roomplan.js` helpers where they fit (rotating so the longest wall runs straight, putting openings
  on walls).

Tests to write:
- a 4 × 3 m rectangle;
- an L-shaped room;
- a corner made from two wall lines;
- corners snapped to 90° and corners left alone;
- the circle through three points;
- a box that hits a wall and one that doesn't;
- junk input (NaN, fewer than 3 points).

### 2.2 The iPhone plugin: ARMeasure

Add **`ios/App/App/ARMeasurePlugin.swift`**, a `CAPPlugin` and `CAPBridgedPlugin` with jsName `ARMeasure`:
- `isSupported()` returns `ARWorldTrackingConfiguration.isSupported`.
- `measure({ mode, options })` opens a full-screen AR view and resolves with plain numbers, or rejects with
  `"cancelled"` or a plain sentence.

Setup:
- **Register it** in `MainViewController.capacitorDidLoad()` next to `RoomScanPlugin`.
- **Add the file to the App target** in `project.pbxproj` exactly as Phase 1 did for `RoomScanPlugin.swift`:
  a PBXFileReference, a PBXBuildFile, the group's children and the Sources build phase, with new unique
  24-character hex IDs.

The AR view (`ARSCNView` or RealityKit `ARView`, whichever builds most simply):
- **Tracking:** world tracking with horizontal and vertical plane detection.
- **Coaching:** Apple's `ARCoachingOverlayView`, so first-time users are told to move the phone.
- **Crosshair:** a centre crosshair that raycasts each frame (`.estimatedPlane`, then `.existingPlaneGeometry`)
  and shows a dot where it lands.
- **Buttons:** big **Add point**, **Undo**, **Done** and **Cancel** buttons, with a live readout of the
  current length.
- **Tracking warnings:** when tracking is limited, show "Move slowly", "Too dark" or "Aim at a spot with some
  texture" from `ARCamera.TrackingState`.
- **Output:** every point goes back to JavaScript in centimetres. Do no measuring maths in Swift beyond
  turning metres into cm.

Build the modes one at a time, each its own small step with its own cloud build and phone test.

| Mode | What the user does | What comes back | What Arcasa does with it |
|---|---|---|---|
| `distance` | Taps two points | 2 points | Shows the length, with **Find furniture that fits this gap** |
| `floor` | Taps two points; the first locks the floor height so later points land "through" furniture onto the floor | 2 floor points | Same as distance, along the floor |
| `height` | Taps a floor point, then raises the phone; the height follows a vertical line from that point | base + top point | Ceiling height for a room, or a "max height" catalog filter |
| `corners` | Taps each floor corner, or two points along a wall's bottom or **top edge** where furniture hides the corner; taps the ceiling for height; taps both sides of each door and window | points, wall lines, openings, height | Becomes a room through `toRoom()`, then the same review card and rescan flow as Phase 1 (`nativescan.js`) |
| `box` | Places a see-through box at a given size (a product's, an own piece's or typed in), drags and turns it on the floor | the box's position and turn, plus any walls it touches | Shows **fits** or **doesn't fit here**, with the product's price and an Add to plan button |
| `door` | Measures a door's (or lift's) width and height, and a lift's depth | width, height, depth | Saves them as the home's entrance sizes for the delivery check (NEXT-MODELS-AND-FEATURES.md, Part 2, item 2) |
| `circle` | Taps three points around a round table or pillar | 3 points | Diameter via `circleFrom3()`, used as a round own piece or an obstacle |

### 2.3 Wire it into the app

- **Reach it without a bundler:** `window.Capacitor.Plugins.ARMeasure`, the same pattern as `plugin()` in
  `nativescan.js`. Put the calls in a new `public/js/measuretools.js`.
- **A "Measure" button** in the editor opens a small sheet with the tools:
  - Measure a gap;
  - Measure height;
  - Scan by tapping corners;
  - Will it fit here?;
  - Measure door and lift;
  - Round table.

  English and Arabic text goes through i18n.
- **Which room scanner to offer.** "Add a room" picks it like this:
  - RoomPlan if `canRoomPlan()` is true;
  - otherwise **Tap the corners** (ARMeasure `corners`) if ARMeasure is supported;
  - otherwise the sandbox scanner, as now.

  Debug setting: a hidden switch (behind the existing Scan details debug) forces Tap the corners even on a
  LiDAR phone, so the owner can test it on his 17 Pro.
- **Catalog filters.** A measured gap becomes a filter chip in the Furniture tab ("Fits 182 cm", with an ×
  to clear it), using the existing fit logic. A measured height becomes a "max height" chip in the same way.
- **The 3D box.** In "Will it fit here?", the size comes from the selected catalog piece or own piece, or is
  typed in.
- **Saving.** Save `door` results on the home: `entrance: { doorW, doorH, liftW, liftH, liftD }`. Validate
  them in `server/validate.mjs` and add tests.
- **Bubble level, as a non-AR extra.** It uses device motion only, works on the website too and is cheap.
  Put it in the Measure sheet last. Skip the on-screen ruler.

### 2.4 Android: the same tools on the website through Chrome (WebXR)

Chrome on Android runs AR inside a web page with WebXR `immersive-ar` and the `hit-test` feature, and
three.js renders straight into it. So Android users get the tools on the Netlify site with **no Android
app**.

How to build it:
- **A shared interface.** Add `public/js/measurexr.js` with the same `measure({ mode })` interface as the
  iPhone plugin. It uses a WebXR session with `requiredFeatures: ["hit-test"]`,
  `optionalFeatures: ["dom-overlay", "plane-detection"]`, a reticle at the hit-test point and the same
  buttons in a DOM overlay.
- **Same output.** Return the same points in cm, so `measure.js` and everything after it is shared.
- **Pick the engine automatically:**
  - the iPhone app uses ARMeasure;
  - otherwise use WebXR if `navigator.xr.isSessionSupported("immersive-ar")` is true;
  - otherwise hide the AR tools and keep measuring by hand.
- **Not in iPhone Safari.** iPhone Safari doesn't support this, so the website shows "Open in the Arcasa
  iPhone app" there.
- **Start small.** Begin with `distance`, `floor` and `corners`. `box` comes next, reusing the three.js box.
- **Testing.** The owner may not have an Android phone. Ask before starting this step, and say what you
  couldn't test.

A native Android app (Capacitor Android plus ARCore) comes later, out of scope here. Android apps can be
built on Windows with Android Studio, so it doesn't need a Mac.

### 2.5 Accuracy without LiDAR

Expect a few centimetres across a room in good light with textured surfaces, and worse on bare white walls.
In every mode:
- show the tracking tips from 2.2;
- snap near-right angles (`squareUp`), with a switch to turn snapping off;
- check that an outline closes, and flag a gap over 5 cm;
- let the user tap any length on the review card and type a tape-measured value (the room is rebuilt from
  the corrected lengths);
- record `source` and whether LiDAR was used, so scans can be compared later.

### 2.6 Order, builds and testing

Do these one at a time. After each, run `npm test`, push, watch the iOS build with `gh`, fix it until it's
green, then wait for the owner to test on his phone before the next step.

1. `measure.js` and its tests (2.1).
2. The ARMeasure plugin with `distance` and `floor`, plus the Measure sheet and the gap filter.
3. `height`, plus the max-height filter.
4. `corners` → room, through the Phase 1 review card. This finishes the scan for phones without LiDAR.
5. `box` ("Will it fit here?").
6. `door`, plus saving entrance sizes for the delivery check.
7. `circle` and the bubble level.
8. Android through WebXR (2.4). Ask the owner first.

For each step, write down what the owner should try on the phone, with a tape measure to compare against.
