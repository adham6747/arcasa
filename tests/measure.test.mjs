// The maths behind the AR measuring tools (public/js/measure.js). Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { distance, floorDistance, height, polygon, squareUp, wallLine, cornerFromWalls, circleFrom3, boxHits, placedBox, doorSizes, roundThing, tilt, toRoom, sizeBetween, tappedRoom, openingEnds, setWall } from "../public/js/measure.js";
import { issues, isShaped, fitsGap, fitsUnder } from "../public/js/geometry.js";
import { CATALOG } from "../public/js/catalog.js";
import { validateHome } from "../server/validate.mjs";

/* Points as a phone sends them: cm, y up. A room is described on its plan (x right, y down), then turned by `turn`
   degrees and moved, because the phone's own axes start wherever the user was standing. FLOOR is where its floor is. */
const FLOOR = -142;
const at = (x, z, y = FLOOR) => ({ x, y, z });
const seen = (pts, { turn = 0, ox = 0, oz = 0, y = FLOOR } = {}) => {
  const c = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180);
  return pts.map(([x, z]) => at(ox + x * c - z * s, oz + x * s + z * c, y));
};
const near = (got, want, tol = 0.01, msg = "") => assert.ok(Math.abs(got - want) <= tol, `${msg} ${got} should be ${want} (±${tol})`);
const angles = (pts) => polygon(pts).angles;
const RECT = [[0, 0], [400, 0], [400, 300], [0, 300]];
const L = [[0, 0], [600, 0], [600, 300], [350, 300], [350, 500], [0, 500]];
/** Every corner moved by up to `by` cm each way, the same way on every run. */
const wobble = (pts, by, seed) => { let n = seed; const r = () => { n = (n * 16807) % 2147483647; return (n / 2147483647 - 0.5) * 2 * by; }; return pts.map(([x, z]) => [x + r(), z + r()]); };

test("lengths: straight, along the floor, and straight up", () => {
  const a = at(0, 0, 0), b = at(30, 40, 120);
  assert.equal(distance(a, b), 130);
  assert.equal(floorDistance(a, b), 50);
  assert.equal(height(a, b), 120);
  assert.equal(height(b, a), 120);
});

test("a 4 × 3 m rectangle: perimeter, area and corners, whichever way round it was tapped", () => {
  for (const pts of [RECT, [...RECT].reverse()]) {
    const p = polygon(seen(pts, { turn: 37, ox: 210, oz: -95 }));
    near(p.perimeter, 1400); near(p.area, 12);
    assert.equal(p.angles.length, 4);
    p.angles.forEach((a) => near(a, 90));
  }
});

test("an L: its inside corner is 270°", () => {
  const p = polygon(seen(L, { turn: -20 }));
  near(p.area, 25); near(p.perimeter, 2200);
  p.angles.forEach((a, i) => near(a, i === 3 ? 270 : 90));
});

test("tapping the first corner again shows how far the outline is from closing", () => {
  const p = polygon(seen([...RECT, [4, 3]]), { closed: true });
  near(p.gap, 5); near(p.area, 12);
  assert.equal(p.angles.length, 4, "the closing tap is no corner of its own");
  near(polygon(seen(RECT)).gap, 300, 0.01, "without it, the gap is the last wall");
});

test("a corner tapped twice counts once", () => {
  assert.equal(polygon(seen([RECT[0], RECT[0], ...RECT.slice(1)])).angles.length, 4);
  assert.equal(squareUp(seen([...RECT, RECT[3]])).length, 4);
});

test("corners within 5° of square come out exactly square, with the walls about as long as measured", () => {
  for (const [name, plan] of [["rectangle", RECT], ["L", L]]) {
    for (let seed = 1; seed <= 40; seed++) {
      const tapped = seen(wobble(plan, 3, seed), { turn: seed * 9, ox: 50, oz: 80 }), out = squareUp(tapped);
      angles(out).forEach((a, i) => near(a, name === "L" && i === 3 ? 270 : 90, 1e-6, `${name} ${seed}`));
      out.forEach((p, i) => {
        assert.ok(floorDistance(p, tapped[i]) < 9, `${name} ${seed}: corner ${i} moved ${floorDistance(p, tapped[i])} cm`);
        assert.equal(p.y, FLOOR);
        const next = (i + 1) % out.length, real = Math.hypot(plan[next][0] - plan[i][0], plan[next][1] - plan[i][1]);
        near(floorDistance(p, out[next]), real, 7, `${name} ${seed} wall ${i}`);
      });
    }
  }
});

test("a room that is already square isn't moved", () => {
  const pts = seen(L, { turn: 12 });
  squareUp(pts).forEach((p, i) => near(floorDistance(p, pts[i]), 0, 1e-6));
});

test("corners that aren't square are left alone", () => {
  // A corner cut off at 45°: the two cut corners stay at 135°, the other three are squared.
  const cut = squareUp(seen([[0, 0], [400, 4], [500, 100], [498, 400], [-3, 398]]));
  const a = angles(cut);
  [0, 3, 4].forEach((i) => near(a[i], 90, 1e-6));
  [1, 2].forEach((i) => near(a[i], 135, 4));
  // Six degrees off is outside the 5°, unless asked for.
  const slanted = seen([[0, 0], [400, 0], [400 + 300 * Math.tan((6 * Math.PI) / 180), 300], [0, 300]]);
  squareUp(slanted).forEach((p, i) => near(floorDistance(p, slanted[i]), 0, 1e-6));
  angles(squareUp(slanted, 7)).forEach((x) => near(x, 90, 1e-6));
  // A triangle has at most one.
  squareUp(seen([[0, 0], [300, 0], [150, 260]])).forEach((p, i) => near(p.x, [0, 300, 150][i], 1e-6));
});

test("one corner that is clearly not square is never forced square by the others", () => {
  // 94°, 94°, 94° and 78°: squaring all three would drag the fourth 12°.
  const pts = seen([[0, 0], [400, 0], [420.93, 299.27], [73.97, 348.03]]), before = angles(pts), out = angles(squareUp(pts));
  [78, 94, 94, 94].forEach((a, i) => near(before[i], a, 0.1));
  near(out[0], 78, 5);
  assert.equal(out.filter((a) => Math.abs(a - 90) < 1e-6).length, 2);
});

test("a corner behind a wardrobe is where the two walls' lines cross, even tapped along the ceiling", () => {
  const [a, b] = seen([[60, 0], [310, 0]], { turn: 25, y: 120 }), [c, d] = seen([[400, 80], [400, 260]], { turn: 25 });
  const hidden = cornerFromWalls(wallLine(a, b), wallLine(c, d), FLOOR), [real] = seen([[400, 0]], { turn: 25 });
  near(distance(hidden, real), 0);
  // Walls that run almost the same way don't meet at a corner worth using, and two taps close together give no direction.
  assert.equal(cornerFromWalls(wallLine(at(0, 0), at(300, 0)), wallLine(at(0, 200), at(300, 210))), null);
  assert.equal(wallLine(at(0, 0), at(6, 0)), null);
  assert.equal(cornerFromWalls(null, wallLine(at(0, 0), at(300, 0))), null);
});

test("a round table from three taps on its edge", () => {
  const rim = (deg, r = 60) => at(150 + r * Math.cos((deg * Math.PI) / 180), -40 + r * Math.sin((deg * Math.PI) / 180), -68);
  const c = circleFrom3(rim(10), rim(130), rim(250));
  near(c.d, 120); near(c.x, 150); near(c.z, -40); near(c.y, -68);
  near(circleFrom3(rim(0), rim(40), rim(80)).d, 120);
  // In a line, or two of them almost together: the size would be a guess.
  assert.equal(circleFrom3(at(0, 0), at(50, 0), at(100, 0)), null);
  assert.equal(circleFrom3(rim(0), rim(3), rim(180)), null);
  assert.equal(circleFrom3(rim(0), rim(0), rim(180)), null);
});

test("a box against the walls and doors that were measured", () => {
  const walls = [{ a: at(0, 0), b: at(400, 0) }, { a: at(400, 0), b: at(400, 300) }, { a: at(100, 0), b: at(190, 0), door: true }];
  const box = (x, z, yaw = 0) => ({ x, z, w: 200, d: 90, yaw: (yaw * Math.PI) / 180 });
  assert.deepEqual(boxHits(box(295, 200), walls), { walls: [], doors: [] });
  assert.deepEqual(boxHits(box(300, 200), walls), { walls: [], doors: [] }, "touching a wall is fine");
  assert.deepEqual(boxHits(box(310, 200), walls), { walls: [1], doors: [] });
  assert.deepEqual(boxHits(box(295, 40), walls), { walls: [0], doors: [] });
  assert.deepEqual(boxHits(box(250, 60), walls), { walls: [], doors: [2] }, "in the way of the door");
  assert.deepEqual(boxHits(box(145, 136), walls), { walls: [], doors: [] }, "just past where the door swings");
  assert.deepEqual(boxHits(box(345, 150, 90), walls), { walls: [], doors: [] }, "turned, its short side is to the wall");
  assert.deepEqual(boxHits(box(345, 150, 45), walls), { walls: [1], doors: [] });
  // Turned 30° one way it clears a short wall by its corner; turned 30° the other way it doesn't.
  const post = [{ a: at(95, 80), b: at(95, 120) }];
  assert.deepEqual(boxHits(box(0, 0, 30), post), { walls: [], doors: [] });
  assert.deepEqual(boxHits(box(0, 150, -30), post), { walls: [0], doors: [] });
  // A door opens into the room the box is in, on either side of the wall.
  assert.deepEqual(boxHits(box(145, -60), walls), { walls: [], doors: [2] });
});

test("a round table from the camera: its diameter rounded up, and how high it is when the floor was found", () => {
  // Three taps round a table 91.4 cm across, its top 74.6 cm above the floor.
  const R = 45.7, top = FLOOR + 74.6, edge = (deg) => at(30 + R * Math.cos(deg * Math.PI / 180), -20 + R * Math.sin(deg * Math.PI / 180), top);
  const taps = [edge(10), edge(130), edge(250)];
  assert.deepEqual(roundThing({ mode: "circle", points: taps, ground: FLOOR }), { d: 92, h: 75, onFloor: false });
  assert.deepEqual(roundThing({ points: taps }), { d: 92, h: null, onFloor: null }, "without the floor, no height");
  // Round a pillar's foot, 40 cm across.
  const foot = (deg) => at(20 * Math.cos(deg * Math.PI / 180), 20 * Math.sin(deg * Math.PI / 180), FLOOR + 1);
  assert.deepEqual(roundThing({ points: [foot(0), foot(100), foot(220)], ground: FLOOR }), { d: 40, h: null, onFloor: true });
});

test("a round thing from junk, bunched or lined-up taps, or one out of range, gives nothing", () => {
  const ring = (R) => [0, 120, 240].map((deg) => at(R * Math.cos(deg * Math.PI / 180), R * Math.sin(deg * Math.PI / 180)));
  for (const raw of [null, {}, { points: ring(40).slice(0, 2) }, { points: [at(0, 0), at(50, 0), at(100, 0)] },
    { points: [at(0, 0), at(1, 0), at(0, 80)] }, { points: [at(0, 0), at(50, 0), at(0, NaN)] }, { points: ring(4) }, { points: ring(400) }]) {
    assert.equal(roundThing(raw), null, JSON.stringify(raw));
  }
});

test("the level reads a phone lying flat as a bubble that floats to the high side", () => {
  const is = (got, want) => { assert.equal(got.flat, want.flat, JSON.stringify(got)); for (const k of ["angle", "x", "y", "turn"]) if (k in want) near(got[k], want[k], 0.01, k); };
  is(tilt(0, 0), { flat: true, angle: 0, x: 0, y: 0 });
  is(tilt(2, 0), { flat: true, angle: 2, x: 0, y: -2 }); // the top edge raised 2°: the bubble goes up
  is(tilt(0, 3), { flat: true, angle: 3, x: -3, y: 0 }); // the right edge lowered 3°: the bubble goes left
  // With the screen turned a quarter (landscape), the phone's top is the screen's left: the bubble goes left.
  is(tilt(2, 0, 90), { flat: true, x: -2, y: 0 });
  assert.equal(tilt(NaN, 0), null);
  assert.equal(tilt(null, 4), null);
});

test("the level reads a phone stood on an edge as a line, on whichever edge it stands", () => {
  const is = (got, want) => { assert.equal(got.flat, want.flat, JSON.stringify(got)); for (const k of ["angle", "turn"]) if (k in want) near(got[k], want[k], 0.01, k); };
  is(tilt(90, 0), { flat: false, angle: 0, turn: 0 });
  // Upright and turned 4° clockwise, so its right side is low: the world's level line turns 4° anticlockwise.
  is(tilt(86, 90), { flat: false, angle: 4, turn: -4 });
  // Stood on its right edge (top pointing left), 1.5° off.
  const side = tilt(1.5, 90);
  is(side, { flat: false, angle: 1.5 });
  near(Math.abs(side.turn), 88.5, 0.01, "turn");
});

test("a door from the camera: its width along the floor, its height, and a lift's depth from the door's line", () => {
  // A doorway 82 cm wide seen at a slant, its top 205.3 cm up, and a lift's back wall 140 cm in.
  const o = { turn: 30, ox: 50, oz: -20 };
  const [a, b] = seen([[0, 0], [82, 0]], o), [back] = seen([[20, 140]], o), top = { ...b, y: FLOOR + 205.3 };
  assert.deepEqual(doorSizes({ points: [a, b, top] }), { w: 82, h: 205, d: null });
  assert.deepEqual(doorSizes({ mode: "door", points: [a, b, top, back] }), { w: 82, h: 205, d: 140 });
  assert.equal(doorSizes({ points: [{ ...a, y: FLOOR + 3 }, b, top] }).w, 82, "a side tapped a little higher still measures along the floor");
});

test("a door with junk, missing or same-spot points gives no sizes", () => {
  for (const raw of [null, {}, { points: [at(0, 0), at(80, 0)] }, { points: [at(0, 0), at(0, 0), at(0, 0, FLOOR + 200)] },
    { points: [at(0, 0), at(80, 0), at(80, 0)] }, { points: [at(0, 0), at(80, 0), at(80, 0, NaN)] },
    { points: [at(0, 0), at(80, 0), at(80, 0, FLOOR + 200), at(40, 0)] }]) {
    assert.equal(doorSizes(raw), null, JSON.stringify(raw));
  }
});

test("a box placed with the camera fits unless it runs into a wall the phone found, with 5 cm to spare", () => {
  const walls = [{ a: at(0, 0), b: at(400, 0) }, { a: at(400, 0), b: at(400, 300) }, { a: at(100, 0), b: at(190, 0), door: true }];
  const sent = (x, z, yaw = 0) => ({ mode: "box", box: { x, z, yaw: (yaw * Math.PI) / 180, w: 200, d: 90, h: 80 }, walls, floorY: FLOOR });
  const fits = (x, z, yaw) => placedBox(sent(x, z, yaw)).fits;
  assert.deepEqual(placedBox(sent(250, 200)), { box: { x: 250, z: 200, yaw: 0, w: 200, d: 90, h: 80 }, hits: { walls: [], doors: [] }, walls: 3, fits: true });
  assert.equal(fits(300, 200), true, "standing against the wall");
  assert.equal(fits(304, 200), true, "4 cm into it: the camera can be that far out");
  assert.equal(fits(306, 200), false, "6 cm into it");
  assert.deepEqual(placedBox(sent(320, 200)).hits, { walls: [1], doors: [] });
  // Square on it runs into the side wall; turned a quarter, its short side faces the wall and it fits.
  assert.equal(fits(330, 200), false);
  assert.equal(fits(330, 200, 90), true);
  assert.equal(fits(330, 200, 45), false);
  // In front of the door it still fits, with the door to warn about.
  assert.deepEqual(placedBox(sent(145, 60)).hits, { walls: [], doors: [2] });
  assert.equal(fits(145, 60), true);
});

test("a placed box with no walls found, or junk around it, still gets an answer; a junk box gets none", () => {
  const box = { x: 10, z: -20, yaw: 0.3, w: 8, d: 6 };
  assert.deepEqual(placedBox({ box }), { box: { ...box, h: null }, hits: { walls: [], doors: [] }, walls: 0, fits: true }, "smaller than 10 cm");
  assert.equal(placedBox({ box, walls: [null, { a: at(0, 0) }, { a: at(NaN, 0), b: at(1, 1) }] }).walls, 0);
  for (const raw of [null, {}, { box: null }, { box: { ...box, x: NaN } }, { box: { ...box, w: 0 } }, { box: { ...box, yaw: "0" } }]) {
    assert.equal(placedBox(raw), null, JSON.stringify(raw));
  }
});

test("tapped corners become a room, turned square, with its doors, window and ceiling", () => {
  const openings = (o) => [
    { kind: "door", a: seen([[0, 210]], o)[0], b: seen([[0, 120]], o)[0] },
    { kind: "window", a: seen([[100, 0]], { ...o, y: -40 })[0], b: seen([[250, 0]], { ...o, y: -38 })[0] },
  ];
  for (const turn of [0, 37, -30]) {
    const o = { turn, ox: 310, oz: -145 };
    assert.deepEqual(toRoom(seen(RECT, o), openings(o), 265), {
      name: "Room", w: 400, d: 300, h: 265,
      doors: [{ wall: "W", off: 120, w: 90 }], windows: [{ wall: "N", off: 100, w: 150 }],
      outline: RECT, source: "corners", items: [],
    }, `turned ${turn}°`);
  }
  assert.equal(toRoom(seen(RECT), [], null, { roomName: () => "غرفة" }).name, "غرفة");
});

test("an L keeps its shape, and a door goes on the wall it was tapped on", () => {
  const o = { turn: 20, ox: -80, oz: 60 }, [a, b] = seen([[350, 340], [350, 430]], o);
  const r = toRoom(seen(L, o), [{ kind: "door", a, b }], 280);
  assert.deepEqual([r.w, r.d, r.h], [600, 500, 280]);
  assert.deepEqual(r.outline, L);
  assert.ok(isShaped(r));
  assert.deepEqual(r.doors, [{ edge: 3, off: 40, w: 90 }]);
});

test("a room follows its longest wall, so one slanted wall doesn't tilt the rest", () => {
  const plan = [[0, 0], [500, 0], [500, 250], [240, 400], [0, 400]];
  assert.deepEqual(toRoom(seen(plan, { turn: 8 }), []).outline, plan);
});

test("shaky taps, squared up, make a plain rectangular room the server accepts", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const o = { turn: seed * 17, ox: 40 }, r = toRoom(squareUp(seen(wobble([[0, 0], [452, 0], [452, 380], [0, 380]], 2, seed), o)), [], 262);
    assert.ok(!isShaped(r), `seed ${seed}: ${JSON.stringify(r.outline)}`);
    const [w, d] = [r.w, r.d].sort((p, q) => q - p);
    near(w, 452, 4); near(d, 380, 4);
    const saved = validateHome({ name: "H", rooms: [{ id: "r1", ...r, items: [{ u: "s", sku: "s1", x: 20, y: 20, rot: 0 }] }] }).rooms[0];
    assert.deepEqual([saved.source, saved.h, saved.outline], ["corners", 262, r.outline]);
    assert.deepEqual(issues(saved, saved.items[0]), []);
  }
});

test("a ceiling height that can't be right is left out, not changed to one that could", () => {
  for (const h of [null, undefined, NaN, 0, 40, 900, "265"]) assert.equal("h" in toRoom(seen(RECT), [], h), false, String(h));
});

test("junk gives no answer, never a wrong one", () => {
  const bad = at(NaN, 0), ok = at(0, 0);
  for (const f of [distance, floorDistance, height, wallLine]) for (const [a, b] of [[bad, ok], [ok, null], [undefined, undefined], [{ x: "1", y: 0, z: 0 }, ok]]) assert.equal(f(a, b), null, f.name);
  const lists = [null, undefined, {}, [], [ok], seen(RECT).slice(0, 2), [...seen(RECT), bad], [...seen(RECT), null], [ok, ok, ok, ok]];
  for (const f of [polygon, squareUp, toRoom]) for (const l of lists) assert.equal(f(l), null, `${f.name} ${JSON.stringify(l)}`);
  assert.equal(polygon([...seen(RECT), bad], { closed: true }), null);
  assert.equal(circleFrom3(ok, bad, at(1, 1)), null);
  for (const b of [null, {}, { x: 0, z: 0, w: 0, d: 90, yaw: 0 }, { x: 0, z: NaN, w: 20, d: 90, yaw: 0 }]) assert.equal(boxHits(b, []), null);
  assert.deepEqual(boxHits({ x: 0, z: 0, w: 50, d: 50, yaw: 0 }, [null, {}, { a: ok, b: bad }, { a: ok, b: ok }]), { walls: [], doors: [] });
  // Corners tapped in the wrong order, or too small to be a room.
  assert.equal(toRoom(seen([RECT[0], RECT[2], RECT[1], RECT[3]])), null);
  assert.equal(toRoom(seen([L[0], L[1], L[4], L[3], L[2], L[5]])), null);
  assert.equal(toRoom(seen([[0, 0], [90, 0], [90, 90], [0, 90]])), null);
  // Junk openings are dropped and the room is still made.
  const r = toRoom(seen(RECT), [null, {}, { kind: "door", a: ok, b: bad }, { kind: "door", a: ok, b: ok }]);
  assert.deepEqual([r.doors, r.windows], [[], []]);
  assert.deepEqual(toRoom(seen(RECT), "junk").doors, []);
});

test("a measured gap is whole centimetres, rounded down", () => {
  const gap = (w, dy = 0) => sizeBetween([at(10, 20), at(10 + w, 20, FLOOR + dy)]);
  assert.equal(gap(182.9), 182, "a 183 cm sofa must not be listed for a 182.9 cm gap");
  assert.equal(gap(182), 182);
  assert.equal(gap(181.99), 182, "rounding on the way from the phone doesn't lose a centimetre");
  assert.equal(sizeBetween([at(0, 0), at(-90, -120)]), 150, "in any direction");
});

test("a gap along the floor ignores height; a straight one doesn't", () => {
  const pts = [at(0, 0), at(300, 0, FLOOR + 400)];
  assert.equal(sizeBetween(pts), 500);
  assert.equal(sizeBetween(pts, "floor"), 300);
  assert.equal(sizeBetween([at(0, 0), at(0, 0, FLOOR + 80)], "floor"), null, "one point above the other is no gap");
});

test("a measured height is only how far up, in whole centimetres, rounded down", () => {
  const up = (h, along = 0) => sizeBetween([at(10, 20), at(10 + along, 20, FLOOR + h)], "height");
  assert.equal(up(268.9), 268, "a 269 cm wardrobe must not be listed under a 268.9 cm ceiling");
  assert.equal(up(74.99), 75, "rounding on the way from the phone doesn't lose a centimetre");
  assert.equal(up(80, 60), 80, "not the slanted line");
  assert.equal(up(0, 60), null, "two points on the floor are no height");
});

test("no size from two taps in one spot, one point, or junk", () => {
  for (const bad of [null, undefined, "junk", [], [at(0, 0)], [at(0, 0), at(0.4, 0)], [at(0, 0), at(NaN, 5)], [at(0, 0), null], [at(0, 0), at(5, 0), at(9, 0)]]) {
    for (const mode of ["distance", "floor", "height"]) assert.equal(sizeBetween(bad, mode), null, `${mode} ${JSON.stringify(bad)}`);
  }
});

test("the gap filter keeps the pieces whose width fits, and all of them with no gap", () => {
  const listed = (gap) => CATALOG.filter((p) => fitsGap(p, gap));
  const gap = 182, kept = listed(gap);
  assert.ok(kept.length > 0 && kept.length < CATALOG.length, "a 182 cm gap takes some of the catalog");
  assert.equal(CATALOG.filter((p) => p.w <= gap).length, kept.length);
  assert.ok(fitsGap({ w: 182, d: 90 }, 182), "exactly as wide as the gap");
  assert.ok(!fitsGap({ w: 183, d: 90 }, 182), "not turned sideways to squeeze in");
  for (const none of [0, undefined, null, NaN, "junk"]) assert.equal(listed(none).length, CATALOG.length, `no gap: ${none}`);
});

test("the height filter keeps the pieces low enough, and all of them with no height", () => {
  const listed = (high) => CATALOG.filter((p) => fitsUnder(p, high));
  const kept = listed(75);
  assert.ok(kept.length > 0 && kept.length < CATALOG.length, "a 75 cm sill takes some of the catalog");
  assert.ok(kept.every((p) => p.h <= 75) && kept.some((p) => p.h === 75), "up to exactly that high");
  for (const none of [0, undefined, null, NaN, "junk"]) assert.equal(listed(none).length, CATALOG.length, `no height: ${none}`);
});

/* What the phone sends for a tapped room. */
const tapped = (plan, o, extra = {}) => ({ mode: "corners", corners: seen(plan, o), openings: [], ...extra });
const lens = (P) => P.map((p, i) => Math.round(floorDistance(p, P[(i + 1) % P.length])));

test("a tapped room: a hidden corner comes from its walls, and doors stay on theirs", () => {
  const o = { turn: 25, ox: 60 }, box = [[0, 0], [400, 0], [400, 300], [0, 300]], on = (list) => seen(list, o);
  const raw = tapped(box, o, { height: 265.4, close: on([[3, 4]])[0] });
  // The third corner is behind a sofa: the phone's own guess is off, the four taps on its walls are not.
  raw.corners[2] = { ...raw.corners[2], x: raw.corners[2].x + 30, walls: on([[400, 60], [400, 200], [320, 300], [90, 300]]) };
  const [a, b] = on([[90, 0], [10, 0]]), [c, d] = on([[400, 100], [400, 220]]);
  raw.openings = [{ kind: "door", wall: 0, a, b }, { kind: "window", wall: 1, a: c, b: d }, { kind: "door", wall: 9, a, b }, null];
  const got = tappedRoom(raw);
  assert.deepEqual(lens(got.corners), [400, 300, 400, 300]);
  assert.equal(Math.round(got.drift), 5);
  assert.deepEqual(got.openings.map((p) => [p.kind, p.wall, Math.round(p.off), Math.round(p.w)]), [["door", 0, 10, 80], ["window", 1, 100, 120]]);
  const r = toRoom(got.corners, got.openings.map((p) => { const [s, e] = openingEnds(got.corners, p); return { kind: p.kind, a: s, b: e }; }), got.height);
  assert.deepEqual([r.w, r.d, r.h, r.doors.length, r.windows.length, r.source], [400, 300, 265, 1, 1, "corners"]);
  for (const bad of [null, {}, { corners: [] }, { corners: [at(0, 0), at(5, 0)] }, { corners: [at(0, 0), at(NaN, 0), at(5, 5)] }]) assert.equal(tappedRoom(bad), null);
});

test("a wall typed over from a tape keeps the corners square", () => {
  assert.deepEqual(lens(setWall(seen([[0, 0], [400, 0], [400, 300], [0, 300]], { turn: 33 }), 0, 412)), [412, 300, 412, 300]);
  const ell = [[0, 0], [500, 0], [500, 200], [300, 200], [300, 400], [0, 400]];
  for (let i = 0; i < ell.length; i++) {
    const P = seen(ell, { turn: 12 }), Q = setWall(P, i, lens(P)[i] + 15);
    assert.equal(lens(Q)[i], lens(P)[i] + 15, `wall ${i + 1}`);
    assert.ok(polygon(Q).angles.every((g) => Math.min(Math.abs(g - 90), Math.abs(g - 270)) < 0.01), `square after wall ${i + 1}`);
  }
  for (const bad of [0, -5, NaN, 9999]) assert.equal(setWall(seen(ell), 0, bad), null);
});
