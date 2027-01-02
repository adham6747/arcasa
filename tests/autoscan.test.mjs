// Auto Scan: walls from what the phone saw (public/js/autoscan.js), on made-up scans of rooms whose real shape is known.
import { test } from "node:test";
import assert from "node:assert/strict";
import { solveRoom, liveView, autoRoom, mainDirection, findLines, closeOutline, MOST_MISSING, SCALE } from "../public/js/autoscan.js";

const RAD = Math.PI / 180;
function rng(seed) {
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
}

/**
 * A scan of a room with this outline (cm, seen from above), turned by `turn` and moved to `at`, as ARKit would give it:
 * feature points on every wall at all heights (a few cm off, and some strays), the floor, the ceiling, and a walk
 * round the middle. `hide` takes parts of walls out of view at every height; `low` adds points on furniture.
 */
function scanOf(outline, { turn = 0, at = [0, 0], floor = -140, ceiling = 260, seed = 1, noise = 1.5, step = 6, hide = [],
  ceilingSeen = true, top = null, strays = 300, planes = [], pointsOn = true, extra = [] } = {}) {
  const R = rng(seed), c = Math.cos(turn), s = Math.sin(turn);
  const W = ([x, z]) => [at[0] + x * c - z * s, at[1] + x * s + z * c];
  const off = () => (R() + R() + R() - 1.5) * noise * 1.4;
  const points = [];
  const high = top ?? ceiling - 10;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len;
    if (!pointsOn) return;
    for (let t = 0; t <= len; t += step) {
      if (hide.some((h) => h.wall === i && t >= h.from && t <= h.to)) continue;
      for (const y of [floor + 30 + R() * 150, floor + 195 + R() * (high - 195)]) {
        const e = off(), [x, z] = W([p[0] + ux * t - uz * e, p[1] + uz * t + ux * e]);
        points.push(x, y, z);
      }
    }
  });
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  for (let k = 0; k < strays; k++) {
    const [x, z] = W([x0 + R() * (x1 - x0), z0 + R() * (z1 - z0)]);
    points.push(x, floor + R() * ceiling, z);
  }
  for (const [px, y, pz] of extra) { const [x, z] = W([px, pz]); points.push(x, floor + y, z); }
  // The walk: spots in the room at least 60 cm from its walls, from the middle out.
  const inRoom = (x, z) => outline.reduce((inn, p, i) => { const q = outline[(i + 1) % outline.length];
    return (p[1] > z) !== (q[1] > z) && x < p[0] + ((z - p[1]) * (q[0] - p[0])) / (q[1] - p[1]) ? !inn : inn; }, false);
  const clear = (x, z) => outline.every((p, i) => { const q = outline[(i + 1) % outline.length], dx = q[0] - p[0], dz = q[1] - p[1];
    const k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - p[0] - k * dx, z - p[1] - k * dz) >= 60; });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, spots = [];
  for (let x = x0; x <= x1; x += 30) for (let z = z0; z <= z1; z += 30) if (inRoom(x, z) && clear(x, z)) spots.push([x, z]);
  spots.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz));
  const trail = spots.filter((_, i) => i % 3 === 0).slice(0, 12).flatMap((p) => W(p));
  return {
    floorY: floor, ...(ceilingSeen && { ceilingY: floor + ceiling }), points, trail,
    planes: planes.map((pl) => ({ ...pl, a: W(pl.a), b: W(pl.b), y0: floor + (pl.y0 ?? 20), y1: floor + (pl.y1 ?? 240) })),
  };
}
const corners = (outline, turn = 0, at = [0, 0]) => outline.map(([x, z]) => [at[0] + x * Math.cos(turn) - z * Math.sin(turn), at[1] + x * Math.sin(turn) + z * Math.cos(turn)]);
/** How far the worst true corner is from the nearest found one, and the other way round. */
function worst(found, truth) {
  const d = (p, list) => Math.min(...list.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
  return Math.max(...truth.map((p) => d(p, found)), ...found.map((p) => d(p, truth)));
}

const RECT = [[0, 0], [420, 0], [420, 350], [0, 350]];

test("a rectangular room, turned and moved: its corners within 3 cm, closed, and the ceiling's height", () => {
  const turn = 17 * RAD, at = [123, -45];
  const s = solveRoom(scanOf(RECT, { turn, at }));
  assert.ok(s.closed);
  assert.equal(s.outline.length, 4);
  assert.ok(worst(s.outline, corners(RECT, turn, at)) < 3, `off by ${worst(s.outline, corners(RECT, turn, at))}`);
  assert.equal(Math.round(s.height), 260);
  assert.equal(s.sureHeight, true);
  assert.deepEqual(s.gaps, []);
});

test("the main direction is the room's own, whatever way it was scanned", () => {
  for (const deg of [0, 9, 33, 61, 88]) {
    const raw = scanOf(RECT, { turn: deg * RAD, seed: deg + 3 });
    const s = solveRoom(raw);
    const got = s.phi / RAD, diff = Math.abs(((got - deg + 45) % 90 + 90) % 90 - 45);
    assert.ok(diff < 0.4, `${deg}° came out as ${got.toFixed(2)}°`);
  }
  assert.equal(mainDirection([]), 0);
});

test("an L-shaped room: six corners, all in place", () => {
  const L = [[0, 0], [500, 0], [500, 300], [300, 300], [300, 450], [0, 450]], turn = -32 * RAD;
  const s = solveRoom(scanOf(L, { turn, seed: 4 }));
  assert.ok(s.closed);
  assert.equal(s.outline.length, 6);
  assert.ok(worst(s.outline, corners(L, turn)) < 3, `off by ${worst(s.outline, corners(L, turn))}`);
});

test("a corner behind a wardrobe comes out right: the walls are seen above it, and the wardrobe's front isn't a wall", () => {
  // The wardrobe stands in the first corner, 120 cm along one wall and 60 deep, 205 high: its front is seen up to 205.
  const extra = [];
  for (let t = 0; t <= 120; t += 4) for (let y = 30; y <= 205; y += 25) extra.push([t, y, 60]);
  for (let t = 0; t <= 60; t += 4) for (let y = 30; y <= 205; y += 25) extra.push([120, y, t]);
  // Behind it the walls are hidden up to its top, so only the strip above is seen there.
  const raw = scanOf(RECT, { seed: 9, extra });
  const s = solveRoom(raw);
  assert.ok(s.closed);
  assert.ok(worst(s.outline, RECT) < 3, `off by ${worst(s.outline, RECT)}`);
});

test("a corner nobody saw at all is made where its two walls' lines cross", () => {
  const hide = [{ wall: 0, from: 0, to: 70 }, { wall: 3, from: 280, to: 350 }];
  const s = solveRoom(scanOf(RECT, { hide, seed: 12, turn: 5 * RAD }));
  assert.ok(s.closed);
  assert.ok(worst(s.outline, corners(RECT, 5 * RAD)) < 3);
});

test("a wall that's mostly glass or never quite in view still closes the room, as long as some of it was seen", () => {
  // Only 60 cm at one end and 60 at the other: the rest is a window.
  const s = solveRoom(scanOf(RECT, { hide: [{ wall: 1, from: 60, to: 290 }], seed: 2 }));
  assert.ok(s.closed);
  assert.ok(worst(s.outline, RECT) < 3);
});

test("a wall never seen: not closed, and the side that's missing is where that wall is", () => {
  const s = solveRoom(scanOf(RECT, { hide: [{ wall: 2, from: -1, to: 999 }], seed: 5 }));
  assert.equal(s.closed, false);
  assert.equal(s.gaps.length, 1);
  const [x1, z1, x2, z2] = s.gaps[0];
  assert.ok(Math.abs((z1 + z2) / 2 - 350) < 40, `the gap is at z ${(z1 + z2) / 2}`);
  assert.ok(Math.abs(x2 - x1) > 300);
  // Still offered as a room, with that side to check: one side missing of four.
  const { room, closed } = autoRoom(scanOf(RECT, { hide: [{ wall: 2, from: -1, to: 999 }], seed: 5 }));
  assert.equal(closed, false);
  assert.ok(room && room.w >= 410 && room.w <= 430);
});

test("too little seen: no room, and nothing breaks", () => {
  const few = scanOf(RECT, { hide: [0, 1, 2].map((wall) => ({ wall, from: -1, to: 999 })), seed: 6 });
  assert.equal(autoRoom(few).room, null);
  for (const raw of [null, undefined, 3, "x", {}, { floorY: NaN }, { floorY: 0 }, { floorY: 0, points: ["a", null, {}], planes: [null, { kind: "wall", a: [1] }], trail: [NaN, 3] }]) {
    assert.doesNotThrow(() => solveRoom(raw));
    assert.doesNotThrow(() => liveView(raw));
    assert.equal(autoRoom(raw).room, null);
  }
});

test("a wall a few degrees off square is squared up; a long wall at a real angle is kept", () => {
  // A wall drawn 4° off: the room still comes out square.
  const skew = [[0, 0], [420, 0], [420 + 350 * Math.tan(4 * RAD), 350], [0, 350]];
  const s = solveRoom(scanOf(skew, { seed: 8 }));
  assert.ok(s.closed);
  const O = s.outline;
  for (let i = 0; i < O.length; i++) {
    const p = O[i], q = O[(i + 1) % O.length], deg = Math.atan2(q[1] - p[1], q[0] - p[0]) / RAD;
    assert.ok(Math.abs(deg - 90 * Math.round(deg / 90)) < 0.5, `a side at ${deg.toFixed(1)}°`);
  }
  // A corner cut off at 45°, 170 cm long: five sides.
  const cut = [[0, 0], [300, 0], [420, 120], [420, 350], [0, 350]];
  const t = solveRoom(scanOf(cut, { seed: 10, step: 4 }));
  assert.ok(t.closed);
  assert.equal(t.outline.length, 5);
  assert.ok(worst(t.outline, cut) < 4, `off by ${worst(t.outline, cut)}`);
});

test("plain white walls: upright planes alone find the room", () => {
  const planes = [
    { kind: "wall", a: [40, 0], b: [300, 0] }, { kind: "wall", a: [420, 60], b: [420, 250] },
    { kind: "none", a: [380, 350], b: [90, 350] }, { kind: "window", a: [0, 300], b: [0, 120] },
    { kind: "none", a: [150, 120], b: [260, 120], y1: 80 }, // a low one, mid-room: the side of a sofa
    { kind: "other", a: [100, 200], b: [300, 200] }, // a table, which isn't upright anyway
  ];
  const s = solveRoom(scanOf(RECT, { planes, pointsOn: false, strays: 0, seed: 11 }));
  assert.ok(s.closed);
  assert.ok(worst(s.outline, RECT) < 2);
});

test("the ceiling: ARKit's when seen, else the top of the points, else unknown", () => {
  const seen = solveRoom(scanOf(RECT, { ceiling: 285 }));
  assert.equal(Math.round(seen.height), 285);
  const layer = solveRoom(scanOf(RECT, { ceiling: 265, ceilingSeen: false, top: 262 }));
  assert.ok(layer.sureHeight && Math.abs(layer.height - 262) < 6, `got ${layer.height}`);
  const none = scanOf(RECT, { ceilingSeen: false, top: 205, strays: 0 }); // nothing seen higher than a door frame
  const s = solveRoom(none);
  assert.equal(s.sureHeight, false);
  assert.ok(s.closed);
  assert.equal(autoRoom(none).room.h, undefined); // left for the user to fill in, not guessed
});

test("things far through a window don't move the walls", () => {
  const extra = [];
  for (let t = 0; t < 400; t += 3) extra.push([t, 230, 1400], [1300, 240, t]); // a building across the road
  const s = solveRoom(scanOf(RECT, { extra, seed: 13 }));
  assert.ok(s.closed);
  assert.ok(worst(s.outline, RECT) < 3);
});

test("the room it makes: the same as a LiDAR scan's, marked as an Auto Scan", () => {
  const turn = 23 * RAD;
  const { room, closed } = autoRoom(scanOf(RECT, { turn, at: [80, 900], seed: 14 }), { roomName: () => "Room" });
  assert.equal(closed, true);
  assert.equal(room.source, "autoscan");
  assert.equal(room.name, "Room");
  assert.ok(Math.abs(room.w - 420) <= 3 && Math.abs(room.d - 350) <= 3, `${room.w} × ${room.d}`);
  assert.equal(room.h, 260);
  assert.deepEqual(room.doors, []);
  assert.deepEqual(room.items, []);
  const L = [[0, 0], [500, 0], [500, 300], [300, 300], [300, 450], [0, 450]];
  const shaped = autoRoom(scanOf(L, { turn: 40 * RAD, seed: 15 })).room;
  assert.equal(shaped.outline.length, 6);
  assert.ok(Math.abs(shaped.w - 500) <= 3 && Math.abs(shaped.d - 450) <= 3);
  assert.ok(MOST_MISSING > 0 && MOST_MISSING < 0.5);
});

test("the live view: whole centimetres, walls as segments, and the outline once there is one", () => {
  const v = liveView(scanOf(RECT, { seed: 16 }));
  assert.equal(v.closed, true);
  assert.ok(v.walls.length >= 4 && v.walls.every((w) => w.length === 4 && w.every(Number.isInteger)));
  assert.equal(v.outline.length, 4);
  assert.ok(v.outline.every((p) => p.length === 2 && p.every(Number.isInteger)));
  assert.deepEqual(v.gaps, []);
  // Early on, with one wall seen: that wall, and the rest of the outline as gaps.
  const early = liveView(scanOf(RECT, { hide: [1, 2, 3].map((wall) => ({ wall, from: -1, to: 999 })), strays: 0, seed: 17 }));
  assert.equal(early.closed, false);
  assert.ok(early.walls.length >= 1 && early.gaps.length >= 1);
});

test("lines and outline on their own: two crossing pairs make a box", () => {
  const cells = [];
  for (let t = 0; t <= 300; t += 2) cells.push({ x: t, z: 0, w: 1 }, { x: t, z: 200, w: 1 });
  for (let t = 0; t <= 200; t += 2) cells.push({ x: 0, z: t, w: 1 }, { x: 300, z: t, w: 1 });
  const lines = findLines(cells, 0);
  assert.equal(lines.length, 4);
  const shape = closeOutline(lines, [[150, 100]], [0, 0, 300, 200]);
  assert.ok(shape.closed);
  assert.ok(worst(shape.outline, [[0, 0], [300, 0], [300, 200], [0, 200]]) < 0.5);
  assert.equal(closeOutline(lines, [[5000, 5000]], [0, 0, 300, 200]), null); // nowhere the phone went
});

test("many scans of several shapes, turned every way, with more or less noise: all closed, every corner within 4 cm", () => {
  const shapes = { RECT, L: [[0, 0], [500, 0], [500, 300], [300, 300], [300, 450], [0, 450]], small: [[0, 0], [260, 0], [260, 240], [0, 240]],
    U: [[0, 0], [600, 0], [600, 400], [420, 400], [420, 180], [180, 180], [180, 400], [0, 400]] };
  const bad = [];
  for (const [name, O] of Object.entries(shapes)) for (let seed = 1; seed <= 12; seed++) {
    const R = rng(seed * 31 + name.length), turn = R() * Math.PI * 2, noise = 1 + R() * 2.5, step = 4 + R() * 9, strays = Math.floor(R() * 700);
    const s = solveRoom(scanOf(O, { turn, seed, noise, step, strays }));
    const err = s && s.closed && s.outline.length === O.length ? worst(s.outline, corners(O, turn)) : Infinity;
    if (!(err < 4)) bad.push(`${name} #${seed}: ${s && s.outline ? s.outline.length : "-"} corners, off by ${err.toFixed(1)}`);
  }
  assert.deepEqual(bad, []);
});

/* ---------- shaped rooms: walls that turn in, step, and meet at an angle ---------- */
/** Every scan of `O` closed, with the same number of corners, each within `most` cm; else what went wrong with each. */
function shapesRight(O, scans, most) {
  const bad = [];
  for (const { turn = 0, ...o } of scans) {
    const s = solveRoom(scanOf(O, { turn, ...o }));
    const err = s && s.closed && s.outline.length === O.length ? worst(s.outline, corners(O, turn)) : Infinity;
    if (!(err < most)) bad.push(`seed ${o.seed}: ${s && s.outline ? s.outline.length : "-"} corners, ${s && s.closed ? "closed" : "open"}, off by ${err.toFixed(1)}`);
  }
  return bad;
}
const turns = (n, every, first = 0) => Array.from({ length: n }, (_, i) => ({ seed: first + i + 1, turn: ((i + 1) * every) * RAD }));

test("short walls that join two others are walls: a boxed pillar, a wall that steps in, an alcove", () => {
  // A pillar 60 wide standing 25 out of a wall; a wall stepping in by 30; an alcove 40 deep.
  const pillar = [[0, 0], [450, 0], [450, 120], [425, 120], [425, 180], [450, 180], [450, 380], [0, 380]];
  const stepped = [[0, 0], [450, 0], [450, 200], [420, 200], [420, 380], [0, 380]];
  const alcove = [[0, 0], [450, 0], [450, 120], [490, 120], [490, 240], [450, 240], [450, 380], [0, 380]];
  assert.deepEqual(shapesRight(pillar, turns(4, 37), 4), []);
  assert.deepEqual(shapesRight(stepped, turns(4, 37, 10), 4), []);
  assert.deepEqual(shapesRight(alcove, turns(4, 37, 20), 4), []);
  // The pillar's corners hidden (behind a plant, say): its sides are still joined up to the wall.
  const hide = [{ wall: 1, from: 90, to: 120 }, { wall: 3, from: 0, to: 20 }, { wall: 5, from: 0, to: 30 }];
  assert.deepEqual(shapesRight(pillar, turns(3, 19, 80).map((o) => ({ ...o, hide })), 8), []);
});

test("an angled entrance under a metre long, with its door open, is kept at its angle", () => {
  const k = 65, angled = [[0, 0], [450 - k, 0], [450, k], [450, 380], [0, 380]];
  // The door's leaf, open at right angles to the entrance into the room: 80 wide and 205 high, so its top is in view.
  const extra = [];
  for (let t = 0; t <= 80; t += 3) for (let y = 30; y <= 205; y += 15) extra.push([450 - k + 8 / Math.SQRT2 - t / Math.SQRT2, y, 8 / Math.SQRT2 + t / Math.SQRT2]);
  const scans = [1, 2, 3, 4].map((i) => ({ seed: i + 30, turn: (i * 23 + 5) * RAD, extra }));
  assert.deepEqual(shapesRight(angled, scans, 8), []);
});

test("a wall at 10° is kept at its angle, and a lamp hanging in the room isn't a wall", () => {
  const trap = [[0, 0], [450, 0], [450, 380], [0, 300]];
  const scans = [1, 2, 3].map((i) => {
    const R = rng(i), extra = [];
    for (let k = 0; k < 60; k++) extra.push([200 + R() * 30, 230 + R() * 15, 160 + R() * 30]);
    return { seed: i + 70, turn: (i * 31) * RAD, extra };
  });
  assert.deepEqual(shapesRight(trap, scans, 6), []);
});

test("a sparse scan: a spot every 40 cm on some walls, only ARKit's wall patches on the plain ones", () => {
  const planes = [{ kind: "wall", a: [20, 350], b: [400, 350] }, { kind: "none", a: [0, 330], b: [0, 30] }];
  const sparse = { step: 40, strays: 150, noise: 2 };
  assert.deepEqual(shapesRight(RECT, [1, 2, 3, 4].map((i) => ({ ...sparse, planes, seed: i + 40, turn: (i * 41) * RAD })), 4), []);
  const L = [[0, 0], [500, 0], [500, 300], [300, 300], [300, 450], [0, 450]];
  assert.deepEqual(shapesRight(L, [1, 2, 3, 4].map((i) => ({ ...sparse, seed: i + 45, turn: (i * 41) * RAD })), 4), []);
});

test("big and narrow rooms: a hall 10 m by 7, and a corridor 2.4 m by 9", () => {
  assert.deepEqual(shapesRight([[0, 0], [1000, 0], [1000, 700], [0, 700]], turns(3, 29, 50).map((o) => ({ ...o, step: 8, strays: 600 })), 3), []);
  assert.deepEqual(shapesRight([[0, 0], [240, 0], [240, 900], [0, 900]], turns(3, 29, 60), 3), []);
});

test("quick enough to run while the user walks: a big scan in well under a second", () => {
  const raw = scanOf([[0, 0], [700, 0], [700, 500], [300, 500], [300, 650], [0, 650]], { step: 1, strays: 4000, seed: 18 });
  assert.ok(raw.points.length / 3 > 8000);
  const t0 = performance.now();
  const s = solveRoom(raw);
  const ms = performance.now() - t0;
  assert.ok(s.closed);
  assert.ok(ms < 900, `${Math.round(ms)} ms`);
});

/* ---------- how sure a scan is (docs/AUTOSCAN-MATH.md §14) ---------- */

test("how sure a scan is: each side from the walls at its ends, and the room's sizes within about twice that, ARKit's scale included", () => {
  const raw = scanOf(RECT, { turn: 0.3, at: [50, -20], seed: 5 }), s = solveRoom(raw);
  assert.ok(s.closed);
  assert.equal(s.sd.length, s.outline.length);
  for (const sd of s.sd) assert.ok(sd > 0 && sd < 1.5, `a side's spread: ${sd}`);
  // The longest side (420 cm) sets it: ARKit's allowance alone is twice SCALE of it, and the fit adds a little.
  const least = Math.ceil(2 * SCALE * 420);
  assert.ok(s.acc >= least && s.acc <= least + 2, `±${s.acc} cm`);
  assert.equal(autoRoom(raw).room.acc, s.acc);
  // A side never seen: the room is still offered, with that side to check, but with no ± (that length is a guess).
  const open = autoRoom(scanOf(RECT, { hide: [{ wall: 2, from: -1, to: 999 }], seed: 5 }));
  assert.equal(open.closed, false);
  assert.equal(open.solved.acc, null);
  assert.ok(open.room && !("acc" in open.room));
});

test("fewer points, or only ARKit's wall patches, make a scan less sure of its walls", () => {
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const dense = solveRoom(scanOf(RECT, { step: 4, seed: 3 })), sparse = solveRoom(scanOf(RECT, { step: 24, noise: 3, seed: 3 }));
  assert.ok(dense.closed && sparse.closed);
  assert.ok(med(sparse.sd) > med(dense.sd), `sparse ${med(sparse.sd)} cm, dense ${med(dense.sd)} cm`);
  // Each patch is one measurement, however long: walls found from patches alone are no surer than a patch is.
  const planes = [[[0, 0], [420, 0]], [[420, 0], [420, 350]], [[420, 350], [0, 350]], [[0, 350], [0, 0]]].map(([a, b]) => ({ kind: "wall", a, b }));
  const flat = solveRoom(scanOf(RECT, { planes, pointsOn: false, strays: 0, seed: 11 }));
  assert.ok(flat.closed);
  for (const sd of flat.sd) assert.ok(sd >= 1.5, `a side's spread from patches alone: ${sd}`);
});

test("the real lengths are within twice the spread it gives nearly every time", () => {
  const L = [[0, 0], [500, 0], [500, 300], [300, 300], [300, 450], [0, 450]];
  let sides = 0, within = 0;
  for (const O of [RECT, L]) for (let seed = 1; seed <= 20; seed++) {
    const R = rng(seed * 17 + O.length), turn = R() * Math.PI * 2;
    const s = solveRoom(scanOf(O, { turn, seed, noise: 1 + R() * 2, step: 5 + R() * 8, strays: Math.floor(R() * 500) }));
    if (!s.closed || s.outline.length !== O.length) continue;
    const truth = corners(O, turn);
    const near = (x) => truth.reduce((b, c) => (Math.hypot(c[0] - x[0], c[1] - x[1]) < Math.hypot(b[0] - x[0], b[1] - x[1]) ? c : b));
    s.outline.forEach((p, i) => {
      const q = s.outline[(i + 1) % s.outline.length], a = near(p), b = near(q);
      const e = Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]));
      sides++;
      if (e <= 2 * s.sd[i]) within++;
    });
  }
  // 92% when written (the bench's own scans: 86–96% by kind); it should never fall far.
  assert.ok(sides >= 150, `${sides} sides`);
  assert.ok(within / sides >= 0.85, `${within} of ${sides}`);
});

/* ---------- doors and windows from ARKit's named patches ---------- */

test("doors and windows: ARKit's patches in a wall become that wall's, one door even from two patches", () => {
  // RECT is 420 × 350, seen from above with z down: the wall along z = 0 is north, the one at x = 420 east.
  const planes = [
    { kind: "door", a: [80, -2], b: [112, -2], y0: 2, y1: 205 }, // one door from 80 to 165 cm, in two patches (one too short to
    { kind: "door", a: [108, -3], b: [165, -3], y0: 5, y1: 200 }, // be a door by itself), set back in its wall
    { kind: "window", a: [422, 100], b: [422, 250], y0: 90, y1: 210 },
  ];
  const { room } = autoRoom(scanOf(RECT, { planes, seed: 4 }));
  assert.ok(room);
  assert.equal(room.doors.length, 1);
  const [door] = room.doors, [win] = room.windows;
  assert.equal(door.wall, "N");
  assert.ok(Math.abs(door.off - 80) <= 4 && Math.abs(door.w - 85) <= 4, JSON.stringify(door));
  assert.equal(room.windows.length, 1);
  assert.equal(win.wall, "E");
  assert.ok(Math.abs(win.off - 100) <= 4 && Math.abs(win.w - 150) <= 4, JSON.stringify(win));
});

test("an open door's leaf, a wardrobe's doors, a cupboard and things seen past the room aren't doors or windows", () => {
  const planes = [
    { kind: "door", a: [3, 335], b: [88, 335], y0: 2, y1: 205 }, // a leaf hinged 15 cm from a corner: along the south wall, in front of it
    { kind: "door", a: [300, 347], b: [300, 262], y0: 2, y1: 205 }, // a leaf square to the south wall
    { kind: "door", a: [150, 200], b: [250, 200], y0: 2, y1: 215 }, // a wardrobe's doors, in the middle of the room
    { kind: "door", a: [200, -1], b: [260, -1], y0: 140, y1: 220 }, // a cupboard high on the north wall: it doesn't reach down
    { kind: "window", a: [60, 351], b: [90, 351], y0: 100, y1: 180 }, // 30 cm of glass on the south wall: too narrow for a window
    { kind: "window", a: [440, -30], b: [520, -30], y0: 90, y1: 200 }, // seen through the window, past the room
  ];
  const { room, closed } = autoRoom(scanOf(RECT, { planes, seed: 4 }));
  assert.ok(room && closed);
  assert.ok(Math.abs(room.w - 420) <= 4 && Math.abs(room.d - 350) <= 4, `${room.w} × ${room.d}`);
  assert.deepEqual([room.doors, room.windows], [[], []]);
});

/* ---------- steadier walls, and mirrors ---------- */

test("a wall stays put with a lighter line of spots just in front of it (a rail, a skirting)", () => {
  // A rail 4 cm in front of the east wall, seen about a third as often as the wall. A plain average of the spots near
  // the wall would pull it in by about a centimetre; the robust one doesn't.
  const errs = [];
  for (let seed = 1; seed <= 20; seed++) {
    const extra = [];
    for (let z = 3; z <= 347; z += 16) extra.push([416, 205 + (z % 40), z]);
    const xs = solveRoom(scanOf(RECT, { extra, seed })).outline.map((p) => p[0]);
    errs.push(Math.max(...xs) - Math.min(...xs) - 420);
  }
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  assert.ok(Math.abs(mean) <= 0.3, `pulled in by ${mean.toFixed(2)} cm on average`);
  assert.ok(errs.every((e) => Math.abs(e) <= 1), errs.map((e) => e.toFixed(2)).join(" "));
});

// A mirrored wardrobe on the east wall of RECT, 40 to 300 cm along it and 240 high. Its glass has no points of its
// own, and what it shows (the other three walls, high up) seems to be behind it, as seen from the middle of the room.
function mirrorScan(seed) {
  const extra = [], mid = [210, 175];
  let k = 0;
  for (const [p, q] of [[[0, 0], [420, 0]], [[0, 350], [0, 0]], [[420, 350], [0, 350]]]) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let t = 0; t <= len; t += 6) {
      const x = p[0] + ((q[0] - p[0]) * t) / len, z = p[1] + ((q[1] - p[1]) * t) / len, rx = 840 - x;
      const through = mid[1] + ((z - mid[1]) * (420 - mid[0])) / (rx - mid[0]); // where the sight line meets the glass
      if (through < 40 || through > 300) continue;
      k++;
      extra.push([rx + ((k * 7919) % 13) / 6.5 - 1, 200 + ((k * 31) % 38), z + ((k * 104729) % 11) / 5.5 - 1]);
    }
  }
  return scanOf(RECT, { seed, extra, hide: [{ wall: 1, from: 40, to: 300 }] });
}

test("a mirror: the room it shows behind the wall isn't taken for more room, and the wall is at the glass", () => {
  for (const seed of [1, 2, 3, 4]) {
    const { room, closed, solved } = autoRoom(mirrorScan(seed));
    assert.ok(room && closed, `seed ${seed}`);
    assert.ok(Math.abs(room.w - 420) <= 3 && Math.abs(room.d - 350) <= 3, `seed ${seed}: ${room.w} × ${room.d}`);
    assert.equal(solved.outline.length, 4);
  }
});

test("a plain room the phone only walked half of isn't cut in two where a mirror could have been", () => {
  // A rectangle is its own reflection across its middle: with no wall there, that's no mirror.
  for (const seed of [1, 2, 3]) {
    const raw = scanOf(RECT, { seed });
    raw.trail = [[80, 80], [140, 80], [140, 175], [80, 175], [80, 270], [140, 270]].flat();
    const { room } = autoRoom(raw);
    assert.ok(room && Math.abs(room.w - 420) <= 3 && Math.abs(room.d - 350) <= 3, `seed ${seed}: ${room && room.w} × ${room && room.d}`);
  }
});
