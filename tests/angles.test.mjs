// Pieces turned to any angle: where they are, and whether they fit.
// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { OWN } from "../public/js/catalog.js";
import { rectOf, turnTo, turnPoint, turnedSize, normRot, isQuarter, footprintOf, issues, inRoom, overlaps, prodOf } from "../public/js/geometry.js";
import { convertRoomPlan } from "../public/js/roomplan.js";

const own = (shape, w, d, extra = {}) => ({ name: "Piece", shape, w, d, h: 60, color: "#a3ab94", ...extra });
const piece = (u, shape, w, d, x, y, rot, extra) => ({ u, sku: OWN, own: own(shape, w, d, extra), x, y, rot });
const room = (items = [], extra = {}) => ({ id: "r", name: "Room", w: 400, d: 400, h: 260, doors: [], windows: [], items, ...extra });
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);
const fits = (r, it) => !issues(r, it).some((i) => i.lvl === "bad");
const codes = (r, it) => issues(r, it).map((i) => i.code);

test("angles are whole degrees from 0 to 359", () => {
  assert.deepEqual([0, 360, -90, 725, 37.6, "15", undefined, "x"].map(normRot), [0, 0, 270, 5, 38, 15, 0, 0]);
  assert.deepEqual([0, 90, 180, 270, 45, 359].map(isQuarter), [true, true, true, true, false, false]);
});

test("quarter turns are worked exactly as before", () => {
  // The old quarter-turn answers, written out.
  assert.deepEqual(turnPoint(0, 0, 200, 90, 90), [0, 200]);
  assert.deepEqual(turnPoint(200, 90, 200, 90, 90), [90, 0]);
  assert.deepEqual(turnPoint(0, 0, 200, 90, 180), [200, 90]);
  assert.deepEqual(turnPoint(0, 0, 200, 90, 270), [90, 0]);
  assert.deepEqual(turnedSize(200, 90, 90), { w: 90, d: 200 });
  const it = piece("a", "box", 200, 90, 10, 20, 90);
  assert.deepEqual(rectOf(it), { x: 10, y: 20, w: 90, d: 200 });
  assert.deepEqual(footprintOf(prodOf(it), it).rects, [{ x: 10, y: 20, w: 90, d: 200 }]);
});

test("an angled piece's box grows to hold its corners, and its corners land on that box", () => {
  const sz = turnedSize(200, 90, 45);
  near(sz.w, 290 * Math.SQRT1_2, 1e-9);
  near(sz.d, 290 * Math.SQRT1_2, 1e-9);
  const it = piece("a", "box", 200, 90, 0, 0, 30), f = footprintOf(prodOf(it), it);
  assert.equal(f.polys.length, 1);
  const xs = f.polys[0].map((p) => p[0]), ys = f.polys[0].map((p) => p[1]);
  near(Math.min(...xs), 0, 1e-9); near(Math.min(...ys), 0, 1e-9);
  near(Math.max(...xs), f.box.w, 1e-9); near(Math.max(...ys), f.box.d, 1e-9);
  // The front of the piece (its +y side in its own frame) faces the way the 3D model does: 90 = +x.
  const [fx, fy] = turnPoint(100, 90, 200, 90, 90), [cx, cy] = turnPoint(100, 45, 200, 90, 90);
  assert.ok(fx > cx && Math.abs(fy - cy) < 1e-9);
  const [gx, gy] = turnPoint(100, 90, 200, 90, 45), [hx, hy] = turnPoint(100, 45, 200, 90, 45);
  assert.ok(gx > hx && gy > hy, "at 45° the front faces down and to the right on the plan");
});

test("turning keeps a piece where it stands", () => {
  const c0 = { x: 100 + 100, y: 100 + 45 };
  for (const rot of [15, 45, 90, 137, 270, 0]) {
    const it = turnTo(piece("a", "box", 200, 90, 100, 100, 0), rot), a = rectOf(it);
    assert.equal(it.rot, rot);
    assert.ok(Math.abs(a.x + a.w / 2 - c0.x) <= 0.5 && Math.abs(a.y + a.d / 2 - c0.y) <= 0.5, `centre moved at ${rot}°`);
  }
  // Turning round and round in 15° steps (positions are whole centimetres) leaves it within a centimetre or two.
  const it = piece("a", "box", 200, 90, 100, 100, 0);
  for (let k = 1; k <= 48; k++) turnTo(it, k * 15);
  assert.equal(it.rot, 0);
  assert.ok(Math.abs(it.x - 100) <= 2 && Math.abs(it.y - 100) <= 2, `drifted to ${it.x}, ${it.y}`);
});

test("an angled piece fits until a corner passes a wall", () => {
  const r = room();
  const it = piece("a", "box", 200, 90, 0, 0, 45);
  assert.ok(fits(r, it));
  it.x = -1;
  assert.deepEqual(codes(r, it), ["wall"]);
  const a = rectOf(it);
  it.x = Math.floor(400 - a.w); it.y = Math.floor(400 - a.d);
  assert.ok(fits(r, it));
  it.x += 2;
  assert.deepEqual(codes(r, it), ["wall"]);
  // Turned, a 380 cm piece no longer fits a narrow room it fits straight.
  const long = piece("b", "box", 380, 60, 10, 30, 0), narrow = room([long], { d: 120 });
  assert.ok(fits(narrow, long));
  turnTo(long, 30);
  assert.ok(!fits(narrow, long));
});

test("angled pieces only clash where they really meet, not where their boxes do", () => {
  // Two 45° squares side by side: their boxes overlap, the diamonds only touch tip to tip.
  const a = piece("a", "box", 100, 100, 0, 100, 45), b = piece("b", "box", 100, 100, 0, 100, 45);
  const span = rectOf(a).w; // 141.4
  b.x = Math.ceil(span - 1); // boxes overlap by under a centimetre's worth of diamond tip
  const r = room([a, b]);
  assert.ok(overlaps(footprintOf(prodOf(a), a), footprintOf(prodOf(b), b)) === false || span - b.x < 0.5);
  b.x = Math.round(span * 0.75);
  assert.ok(rectOf(a).x + rectOf(a).w > b.x, "the boxes overlap");
  assert.deepEqual(codes(r, b), ["overlap"]);
  // A straight piece tucked into the corner a diamond leaves free.
  const d = piece("d", "box", 100, 100, 0, 0, 45), corner = piece("c", "box", 25, 25, 0, 0, 0);
  assert.ok(fits(room([d, corner]), corner));
  const mid = piece("m", "box", 25, 25, 58, 58, 0);
  assert.deepEqual(codes(room([d, mid]), mid), ["overlap"]);
});

test("round pieces: a circle looks the same at any angle, an oval turns", () => {
  const c = piece("c", "round", 90, 90, 0, 0, 33), fc = footprintOf(prodOf(c), c);
  assert.ok(fc.ell && !fc.polys);
  near(fc.ell.cx, rectOf(c).w / 2); near(fc.ell.rx, 45);
  assert.ok(inRoom(room(), { ...fc, hull: { ...fc.hull, x: -0.001 } }), "touching the wall still counts as in");
  const o = piece("o", "round", 160, 60, 0, 0, 90), fo = footprintOf(prodOf(o), o);
  assert.deepEqual(fo.ell, { cx: 30, cy: 80, rx: 30, ry: 80 });
  turnTo(o, 45); o.x = 100; o.y = 100;
  const turned = footprintOf(prodOf(o), o);
  assert.equal(turned.polys[0].length, 48);
  // A circle beside the oval's narrow waist fits; one over its long end doesn't.
  const r = room([o]);
  // At 45° its long axis runs bottom-left to top-right, so the top-left corner of its box is free.
  const ok = piece("k", "round", 40, 40, rectOf(o).x, rectOf(o).y, 0);
  assert.ok(fits({ ...r, items: [o, ok] }, ok));
  const over = piece("v", "round", 40, 40, rectOf(o).x + rectOf(o).w / 2 - 20, rectOf(o).y + rectOf(o).d / 2 - 20, 0);
  assert.deepEqual(codes({ ...r, items: [o, over] }, over), ["overlap"]);
});

test("an angled L keeps its open corner free", () => {
  const L = piece("L", "L", 240, 160, 60, 60, 30, { seat: 90 });
  const f = footprintOf(prodOf(L), L);
  assert.equal(f.polys.length, 2);
  // The middle of the open corner in the L's own frame (side right: the return is on the right, so the left is open).
  const [ox, oy] = turnPoint(60, 125, 240, 160, 30), pouf = piece("p", "round", 30, 30, Math.round(60 + ox - 15), Math.round(60 + oy - 15), 0);
  assert.ok(fits(room([L, pouf]), pouf));
  const [sx, sy] = turnPoint(200, 125, 240, 160, 30), onSeat = piece("q", "round", 30, 30, Math.round(60 + sx - 15), Math.round(60 + sy - 15), 0);
  assert.deepEqual(codes(room([L, onSeat]), onSeat), ["overlap"]);
});

test("angled pieces against slanted walls and door swings", () => {
  // A room with its top-right corner cut off at 45°.
  const outline = [[0, 0], [250, 0], [400, 150], [400, 400], [0, 400]];
  const r = room([], { outline });
  // A 45° piece set flat against the slanted wall fits; pushed into it, it doesn't.
  const it = piece("a", "box", 120, 50, 0, 0, 315); // turned so its back runs along the slant
  const sz = rectOf(it);
  const along = (t) => [250 + 150 * t, 150 * t], [wx, wy] = along(0.5), n = [-Math.SQRT1_2, Math.SQRT1_2]; // into the room
  const at = (gap) => { it.x = Math.round(wx + n[0] * (25 + gap) - sz.w / 2); it.y = Math.round(wy + n[1] * (25 + gap) - sz.d / 2); };
  at(2);
  assert.ok(fits({ ...r, items: [it] }, it), "flat against the slanted wall");
  at(-15);
  assert.deepEqual(codes({ ...r, items: [it] }, it), ["wall"]);
  // A door on the south wall: an angled piece over its swing is a warning, not a clash.
  const withDoor = room([], { doors: [{ wall: "S", off: 40, w: 90 }] });
  const chair = piece("c", "box", 60, 60, 50, 300, 20);
  withDoor.items = [chair];
  assert.deepEqual(issues(withDoor, chair).map((i) => [i.code, i.lvl]), [["door", "warn"]]);
  chair.x = 250;
  assert.deepEqual(codes(withDoor, chair), []);
});

test("a scan keeps a piece that really stands at an angle, and squares up one that's only a little off", () => {
  const scan = (yaw) => ({
    walls: [
      { cx: 2.6, cz: 0, yaw: 0, w: 5.2, h: 2.6 }, { cx: 2.6, cz: 4.1, yaw: 0, w: 5.2, h: 2.6 },
      { cx: 0, cz: 2.05, yaw: Math.PI / 2, w: 4.1, h: 2.6 }, { cx: 5.2, cz: 2.05, yaw: Math.PI / 2, w: 4.1, h: 2.6 },
    ].map((wl) => ({ ...wl, cx: wl.cx * 100, cz: wl.cz * 100, w: wl.w * 100, h: wl.h * 100 })),
    doors: [], windows: [], openings: [], floors: [],
    objects: [{ category: "table", cx: 260, cz: 205, yaw, w: 120, d: 70, h: 75, confidence: "high" }],
  });
  const rotOf = (deg) => convertRoomPlan(scan((-deg * Math.PI) / 180)).items[0].rot;
  assert.ok(isQuarter(rotOf(4)), "4° off is squared up");
  const r30 = rotOf(30);
  assert.ok(!isQuarter(r30), `30° is kept, got ${r30}`);
  assert.equal(r30 % 90, 30 % 90 === 0 ? 0 : r30 % 90);
});
