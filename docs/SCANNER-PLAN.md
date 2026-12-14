# Real room scanning: plan

Status (14 Dec 2026): the iPhone app builds on GitHub's Macs (`.github/workflows/ios-build.yml`) and installs
from Windows with Sideloadly (see IOS.md). There is no Mac, so Swift is only ever checked by that build.
The owner tests on an iPhone 17 Pro (has LiDAR).

Two phases, in order. Do Phase 1, get it working on the phone, then Phase 2.

- **Phase 1:** phones with LiDAR use Apple's RoomPlan.
- **Phase 2:** phones without LiDAR use a guided "tap the corners" scan built on ARKit.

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

## Phase 2: no LiDAR, tap the corners (ARKit)

Do this only after Phase 1 works on the phone.

The same plugin gets `scanCorners()`. It uses ARKit world tracking with horizontal and vertical plane
detection, and **no LiDAR features**: no `sceneReconstruction` and no `sceneDepth`. That way the owner's
17 Pro behaves like a phone without LiDAR. A centre crosshair raycasts to the floor (and to walls and the
ceiling where needed).

### Measuring the outline when furniture hides the corners

1. **Tap a floor corner.** Use this when the corner is visible.
2. **Tap two points along a wall.** Use this when the corner is hidden. Tap two points anywhere along the bottom of a
   wall, or **along the top where the wall meets the ceiling**, which furniture almost never hides. The app
   draws that wall's line and works out each corner where two neighbouring wall lines cross. A wardrobe
   standing in a corner no longer matters.
3. **Ceiling height.** Tap the floor, then the ceiling straight above.

### Doors and windows

Tap the left and right edge of each one on its wall.

### Furniture already in the room

Tap two front corners of a piece on the floor, then a back corner (or type the depth). Pick its type from
a short list, and it becomes an own piece with `scanned: true`. Later, an on-device image model can suggest
the type; for now the user picks it.

### Accuracy helpers

- Show each wall's length live as it's measured.
- Snap near-right angles (within 5°) to 90°.
- Warn when tracking is poor ("Move slowly", "Too dark", "Aim at a textured spot").
- Check that the outline closes, and flag a gap bigger than 5 cm.
- Let the user correct any length by typing a tape measurement.

### Output

The same room object, with `source: "corners"`. It goes through the same review card and rescan flow as Phase 1.

Later, out of scope here:
- the same corner tapping in Chrome on Android through WebXR hit-test;
- a depth-from-camera model for automatic furniture detection.
