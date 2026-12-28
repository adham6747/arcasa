import { test } from "node:test";
import assert from "node:assert/strict";
import { keepInside, walkPath, startSpot, lookDir, yawToward, lookBy, walkFov, walkTime, ease, eyeHeight, CLEAR, LOOK_DOWN, PITCH } from "../public/js/walk.js";
import { wallsOf, roomPoly, pointInPoly, segDist } from "../public/js/geometry.js";

const box = { w: 400, d: 300, doors: [], windows: [] };
// An L with its bottom-right quarter missing: its inside corner is at (200, 200).
const ell = { w: 400, d: 400, outline: [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], doors: [], windows: [] };
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);
const clearOf = (r, p) => Math.min(...wallsOf(r).map((wl) => segDist(p.x, p.y, [wl.x1, wl.y1], [wl.x2, wl.y2])));
const fine = (r, p) => { assert.ok(pointInPoly(p.x, p.y, roomPoly(r)), `(${p.x}, ${p.y}) is outside`); assert.ok(clearOf(r, p) >= CLEAR - 0.1, `(${p.x}, ${p.y}) is ${clearOf(r, p)} from a wall`); };

test("keepInside leaves the middle alone and keeps clear of the walls", () => {
  assert.deepEqual(keepInside(box, 200, 150), { x: 200, y: 150 });
  const a = keepInside(box, 10, 150); near(a.x, 30); near(a.y, 150);
  const b = keepInside(box, -50, 150); near(b.x, 30); near(b.y, 150); // beyond the wall, through a doorway
  const c = keepInside(box, -50, -80); near(c.x, 30); near(c.y, 30); // a corner
  const d = keepInside(box, 900, 700); near(d.x, 370); near(d.y, 270);
});

test("keepInside goes round an L's inside corner, and out of the missing quarter", () => {
  for (const [x, y] of [[190, 210], [210, 190], [199, 199], [300, 300], [205, 395], [395, 205], [-20, 500], [150, 150]]) fine(ell, keepInside(ell, x, y));
  const p = keepInside(ell, 190, 210); // 14 cm from the corner: it stays in the arm it was in
  assert.ok(p.x < 200 && p.y > 200); assert.ok(Math.hypot(p.x - 190, p.y - 210) < 30);
  assert.ok(!pointInPoly(300, 300, roomPoly(ell)), "the missing quarter is outside");
});

test("walkPath stops at the walls, and short of an L's inside corner", () => {
  const a = walkPath(box, { x: 100, y: 100 }, { x: 1000, y: 100 }); near(a.x, 370); near(a.y, 100);
  const from = { x: 100, y: 350 }, end = walkPath(ell, from, { x: 350, y: 100 });
  fine(ell, end);
  for (let k = 0; k <= 1; k += 0.02) assert.ok(pointInPoly(from.x + (end.x - from.x) * k, from.y + (end.y - from.y) * k, roomPoly(ell)), "the way there leaves the room");
  assert.ok(end.y > 200 && end.x < 200, "it got round the corner by going through the wall");
  const ok = walkPath(ell, { x: 100, y: 350 }, { x: 100, y: 50 }); near(ok.x, 100); near(ok.y, 50); // a clear way is walked in full
});

test("you start a step inside the door, facing the middle of the room", () => {
  const living = { w: 520, d: 410, doors: [{ wall: "W", off: 300, w: 90 }], windows: [] };
  const s = startSpot(living);
  near(s.x, 60); near(s.y, 345); near(s.pitch, LOOK_DOWN, 1e-9);
  const d = lookDir(s.yaw, 0), want = { x: 260 - 60, z: 205 - 345 }, l = Math.hypot(want.x, want.z);
  near(d.x, want.x / l, 1e-9); near(d.z, want.z / l, 1e-9);
  // No door: a step in from the middle of the longest wall, looking at the middle.
  const n = startSpot(box); near(n.x, 200); near(n.y, 60); near(lookDir(n.yaw, 0).z, 1, 1e-9);
  fine(ell, startSpot({ ...ell, doors: [{ edge: 3, off: 50, w: 90 }] }));
});

test("looking: the heading, dragging, and the field of view", () => {
  // Heading 0 looks up the plan (−z); toward +x is a right turn, so a smaller angle.
  near(lookDir(0, 0).z, -1, 1e-9); near(lookDir(yawToward(1, 0), 0).x, 1, 1e-9); assert.ok(yawToward(1, 0) < 0);
  near(lookDir(0, 0.5).y, Math.sin(0.5), 1e-9);
  const frame = { w: 400, h: 400, fov: Math.PI / 3 }, v = { yaw: 0, pitch: 0 };
  // Dragging right pulls the room right, so you turn left; a whole frame's width turns by the field of view.
  near(lookBy(v, 400, 0, frame).yaw, Math.PI / 3, 1e-9);
  assert.ok(lookDir(lookBy(v, 100, 0, frame).yaw, 0).x < 0);
  assert.ok(lookBy(v, 0, 100, frame).pitch > 0, "dragging down looks up");
  near(lookBy(v, 0, 99999, frame).pitch, PITCH, 1e-9); near(lookBy(v, 0, -99999, frame).pitch, -PITCH, 1e-9);
  near(walkFov(1), 75, 1e-9); near(walkFov(3), 50, 1e-9);
  const tall = walkFov(0.9); assert.ok(tall <= 75 && tall >= 50);
});

test("the ease, the time a walk takes, and eye height", () => {
  assert.equal(ease(0), 0); assert.equal(ease(1), 1); assert.equal(ease(-1), 0); assert.equal(ease(2), 1);
  let last = 0;
  for (let u = 0.05; u < 1; u += 0.05) { const e = ease(u); assert.ok(e > last && e < 1); last = e; }
  near(ease(0.5), 0.972, 0.01); // most of the way in the first half: it settles
  assert.equal(walkTime(0), 350); assert.equal(walkTime(10000), 900); assert.ok(walkTime(300) > walkTime(100));
  assert.equal(eyeHeight({}), 160); assert.equal(eyeHeight({ h: 300 }), 160); assert.equal(eyeHeight({ h: 170 }), 150);
});
