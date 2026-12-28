import { test } from "node:test";
import assert from "node:assert/strict";
import { placeRoom, inRoom, jumpTo, turnOnSpot, onFloor, outside, heading, mapCard, onMap, HOLD } from "../public/js/roomwalk.js";
import { startSpot, CLEAR } from "../public/js/walk.js";

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not near ${b}`);
const living = { w: 520, d: 410, doors: [{ wall: "W", off: 300, w: 90 }], windows: [] };
const ell = { w: 400, d: 400, outline: [[0, 0], [400, 0], [400, 200], [200, 200], [200, 400], [0, 400]], doors: [], windows: [] };
// The phone's frame: anywhere in the real room, facing anywhere.
const eye = { x: 37, y: 152, z: -88 }, dir = { x: 0.6, y: -0.2, z: -0.8 };
// Where the phone is after a real step of (dx, dz) cm.
const step = (e, dx, dz) => ({ x: e.x + dx, y: e.y, z: e.z + dz });
const ahead = (d, k) => { const l = Math.hypot(d.x, d.z); return [(d.x / l) * k, (d.z / l) * k]; };

test("it starts at the door, looking into the room, wherever the phone is and whichever way it faces", () => {
  const s = startSpot(living), t = placeRoom(living, eye, dir);
  const p = inRoom(t, eye, dir);
  near(p.x, s.x); near(p.y, s.y); near(p.yaw, s.yaw);
  // The floor isn't known yet: the phone is taken to be held HOLD cm up.
  near(p.h, HOLD);
  // Known, it's used.
  near(inRoom(placeRoom(living, eye, dir, 2), eye).h, eye.y - 2);
});

test("a real step is the same step in the room, in the way you face", () => {
  const t = placeRoom(living, eye, dir), s = startSpot(living);
  const [dx, dz] = ahead(dir, 100); // a metre straight ahead
  const p = inRoom(t, step(eye, dx, dz), dir);
  // In the room you face s.yaw: walk.js's lookDir is (-sin, -cos) along the plan.
  near(p.x, s.x - Math.sin(s.yaw) * 100, 1e-6); near(p.y, s.y - Math.cos(s.yaw) * 100, 1e-6);
  // A step to the side and back, and turning the phone, don't move the room.
  const side = inRoom(t, step(eye, -dz * 0.5, dx * 0.5));
  near(Math.hypot(side.x - s.x, side.y - s.y), 50, 1e-6);
  near(inRoom(t, eye, { x: 1, y: 0, z: 0 }).x, s.x);
  // Turning the phone a quarter left turns your view a quarter left in the room.
  const left = { x: dir.z, y: 0, z: -dir.x }; // dir turned 90° anticlockwise seen from above
  near(inRoom(t, eye, left).yaw, Math.atan2(Math.sin(s.yaw + Math.PI / 2), Math.cos(s.yaw + Math.PI / 2)), 1e-9);
});

test("tapping the floor jumps there without moving you in the real room, kept off the walls", () => {
  const t = placeRoom(living, eye, dir);
  const j = jumpTo(living, t, eye, 300, 200);
  const p = inRoom(j, eye, dir);
  near(p.x, 300); near(p.y, 200);
  near(p.yaw, inRoom(t, eye, dir).yaw); // still facing the same way
  // Right by a wall, you land CLEAR from it.
  const w = inRoom(jumpTo(living, t, eye, 510, 200), eye);
  near(w.x, 520 - CLEAR, 1e-6); near(w.y, 200, 1e-6);
  // And walking on from there is walking on in the room.
  const [dx, dz] = ahead(dir, 50), after = inRoom(j, step(eye, dx, dz), dir);
  near(Math.hypot(after.x - 300, after.y - 200), 50, 1e-6);
});

test("turning on the spot keeps you where you are and turns your view", () => {
  const t = placeRoom(living, eye, dir), before = inRoom(t, eye, dir);
  const left = inRoom(turnOnSpot(t, eye, 45), eye, dir);
  near(left.x, before.x); near(left.y, before.y);
  near(left.yaw, before.yaw + Math.PI / 4, 1e-9);
  const back = inRoom(turnOnSpot(turnOnSpot(t, eye, 45), eye, -45), eye, dir);
  near(back.yaw, before.yaw, 1e-9);
  // Eight turns go all the way round.
  let u = t; for (let i = 0; i < 8; i++) u = turnOnSpot(u, eye, 45);
  near(inRoom(u, eye, dir).yaw, before.yaw, 1e-9);
});

test("the floor found, the room drops onto it; walking out through a wall is noticed", () => {
  const t = placeRoom(living, eye, dir), f = onFloor(t, 3);
  near(inRoom(f, eye).h, eye.y - 3);
  near(inRoom(f, eye).x, inRoom(t, eye).x);
  assert.equal(outside(living, 100, 100), false);
  assert.equal(outside(living, 530, 100), true);
  assert.equal(outside(ell, 300, 300), true); // the L's missing corner
  assert.equal(outside(ell, 100, 300), false);
  near(heading(0, -1), 0); near(heading(-1, 0), Math.PI / 2);
});

test("the map: the room fills the card, a door is a gap, and the marker goes where you stand", () => {
  const { svg, frame } = mapCard(living, 112);
  assert.match(svg, /^<svg[^>]*viewBox="0 0 112 112"/);
  assert.match(svg, /class="you"/);
  assert.equal((svg.match(/<path/g) || []).length, 3); // walls, the doorway, and the marker's wedge
  const tl = onMap(frame, 0, 0), br = onMap(frame, 520, 410);
  near(tl.sx, 112 - br.sx, 0.11); // centred across
  assert.ok(tl.sx >= 10 && br.sx <= 102); // inside the padding
  near((br.sx - tl.sx) / (br.sy - tl.sy), 520 / 410, 0.01);
  assert.equal(onMap(frame, 0, 0, Math.PI / 2).transform, `translate(${tl.sx} ${tl.sy}) rotate(-90)`);
  // An L-shaped room's map is its outline.
  assert.match(mapCard(ell).svg, /M[\d. ]+L[\d. ]+L[\d. ]+L[\d. ]+L[\d. ]+L[\d. ]+Z/);
});
