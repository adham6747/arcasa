import { test } from "node:test";
import assert from "node:assert/strict";
import { alignWalls, alignment, wallsDisagree, toRoom, nudge, turn, arrow, planCard, STEP } from "../public/js/arwalk.js";

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);
const nearP = (p, q, tol = 1e-6) => { near(p.x, q.x, tol); near(p.z, q.z, tol); if ("y" in q) near(p.y, q.y, tol); };
const living = { w: 520, d: 410, doors: [{ wall: "W", off: 300, w: 90 }], windows: [] };
const ell = { w: 400, d: 400, outline: [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], doors: [], windows: [] };

test("the walls to line up with: longest first, left end then right end as you face them", () => {
  const w = alignWalls(living);
  assert.deepEqual(w.map((x) => x.length), [520, 520, 410, 410]);
  // Facing the top wall (north) from inside, its left end is the top-left corner.
  const north = w.find((x) => x.a[1] === 0 && x.b[1] === 0);
  assert.deepEqual([north.a, north.b], [[0, 0], [520, 0]]);
  // Facing the bottom wall (south), you look down the plan: its left end is the bottom-right corner.
  const south = w.find((x) => x.a[1] === 410 && x.b[1] === 410);
  assert.deepEqual([south.a, south.b], [[520, 410], [0, 410]]);
  // Facing the left wall (west), left is down the plan.
  const west = w.find((x) => x.a[0] === 0 && x.b[0] === 0);
  assert.deepEqual([west.a, west.b], [[0, 410], [0, 0]]);
  // An outline drawn the other way round gives the same ends.
  const back = alignWalls({ ...ell, outline: [...ell.outline].reverse() }), fwd = alignWalls(ell);
  const key = (x) => `${x.a}|${x.b}`;
  assert.deepEqual(new Set(back.map(key)), new Set(fwd.map(key)));
  // The inside corner of the L: facing the short wall at y = 200 from the room (from above it), left is x = 400.
  const inner = fwd.find((x) => x.a[1] === 200 && x.b[1] === 200);
  assert.deepEqual([inner.a, inner.b], [[400, 200], [200, 200]]);
});

test("two taps put the plan's corners on them, turned and moved", () => {
  const north = alignWalls(living).find((x) => x.a[1] === 0 && x.b[1] === 0);
  // The real wall runs from (100, -140, -300) towards -z: the plan is turned a quarter anticlockwise from above.
  const a = { x: 100, y: -140, z: -300 }, b = { x: 100, y: -140, z: -820 }, t = alignment(north, a, b);
  near(t.yaw, Math.PI / 2);
  nearP(toRoom(t, 0, 0), a); nearP(toRoom(t, 520, 0), b);
  assert.equal(t.measured, 520); assert.equal(t.off, 0); assert.ok(!wallsDisagree(t));
  // The room's far corner lands where the walls say: 410 cm into the room from the north wall, to its right... seen from above.
  const far = toRoom(t, 520, 410); nearP(far, { x: 100 + 410, y: -140, z: -820 });
  // Floor height comes from the first tap; heights stand up from it.
  near(toRoom(t, 10, 10, 75).y, -140 + 75);
  // Any heading and place: both ends always land on the taps.
  for (const yaw of [0, 0.3, 2, -2.5]) {
    const A = { x: 7, y: 0, z: 11 }, B = { x: 7 + 520 * Math.cos(yaw), y: 0, z: 11 - 520 * Math.sin(yaw) }, u = alignment(north, A, B);
    nearP(toRoom(u, 0, 0), A, 1e-6); nearP(toRoom(u, 520, 0), B, 1e-6);
  }
});

test("a wall that measures far from the plan is flagged, past 10 cm", () => {
  const north = alignWalls(living)[0];
  const t = alignment(north, { x: 0, y: 0, z: 0 }, { x: 505, y: 0, z: 0 });
  assert.equal(t.off, -15); assert.ok(wallsDisagree(t));
  assert.ok(!wallsDisagree(alignment(north, { x: 0, y: 0, z: 0 }, { x: 528, y: 0, z: 0 })));
});

test("nudges and turns move the whole plan, and turning keeps the pivot still", () => {
  const north = alignWalls(living)[0], t = alignment(north, { x: 0, y: 0, z: 0 }, { x: 520, y: 0, z: 0 });
  nearP(toRoom(nudge(t, 2, -2), 0, 0), { x: 2, z: -2 });
  const turned = turn(t, 90, 0, 0);
  nearP(toRoom(turned, 0, 0), { x: 0, z: 0 }); // the pivot stays
  nearP(toRoom(turned, 520, 0), { x: 0, z: -520 }); // anticlockwise from above: +x turns towards -z
  nearP(toRoom(turn(t, 90, 260, 0), 260, 0), { x: 260, z: 0 });
  // Arrows follow the phone: looking down -z, right is +x and away is -z.
  const look = { x: 0, y: -0.5, z: -1 };
  assert.deepEqual(arrow("right", look), { dx: STEP, dz: 0 });
  near(arrow("away", look).dz, -STEP); near(arrow("left", look).dx, -STEP); near(arrow("near", look).dz, STEP);
  const side = arrow("right", { x: 1, y: 0, z: 0 }); near(side.dx, 0); near(side.dz, STEP); // looking along +x, right is +z
});

test("the plan card marks the wall and its two ends", () => {
  const wall = alignWalls(living)[0], svg = planCard(living, wall);
  assert.match(svg, /^<svg[^>]+viewBox=/);
  assert.equal((svg.match(/<circle/g) || []).length, 2);
  assert.match(svg, />1<\/text>/); assert.match(svg, />2<\/text>/);
  assert.match(svg, new RegExp(`x1="${wall.a[0]}" y1="${wall.a[1]}" x2="${wall.b[0]}" y2="${wall.b[1]}" stroke="#d3a96c"`));
  assert.equal((svg.match(/stroke="#191714"/g) || []).length, 1); // the door's gap
});
