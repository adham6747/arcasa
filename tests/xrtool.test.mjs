// The camera tools for Chrome on Android (public/js/xrtool.js), driven as WebXR would drive them. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeTool, toFloor, wallHit, XR_MODES } from "../public/js/xrtool.js";
import { sizeBetween, tappedRoom } from "../public/js/measure.js";

// WebXR's "local" space: metres, y up, the phone starts at the origin, so the floor is about 1.4 m below.
const FLOOR = -1.4;
const UP = { x: 0, y: 1, z: 0 }, FACING = { x: 0, y: 0, z: 1 };
const near = (got, want, tol, msg = "") => assert.ok(Math.abs(got - want) <= tol, `${msg} ${got} should be ${want} (±${tol})`);
/** One frame with the phone at `eye` aimed at `target`; `hit` is what WebXR's hit test found under the crosshair. */
const look = (tool, eye, target, hit = null) => tool.look({ eye, dir: { x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z }, hit });

test("the tools that work in Chrome on Android, and no others", () => {
  assert.deepEqual(XR_MODES, ["distance", "floor", "corners"]);
  for (const m of ["height", "box", "door", "circle", "level", "nonsense"]) assert.equal(makeTool(m), null, m);
});

test("a gap: two points on any surface, the straight line between them", () => {
  const tool = makeTool("distance"), eye = { x: 0, y: 0, z: 0 };
  look(tool, eye, { x: 0, y: 0, z: -2 });
  assert.equal(tool.hint(), "starting", "before WebXR has found any surface");
  const a = { x: -1, y: 0, z: -2 }, b = { x: 1, y: 0.5, z: -2 };
  look(tool, eye, a, { position: a, normal: FACING });
  assert.equal(tool.hint(), "first");
  assert.equal(tool.add(), true);
  look(tool, eye, b, { position: b, normal: FACING });
  assert.equal(tool.hint(), "second");
  assert.equal(tool.readout(), 206);
  assert.deepEqual(tool.buttons(), { add: true, undo: true, done: false, doneSays: "done", kinds: false });
  tool.add();
  assert.equal(tool.hint(), "ready");
  look(tool, eye, a, { position: a, normal: FACING });
  assert.equal(tool.add(), false, "two points are all a gap has");
  const sent = tool.next();
  assert.deepEqual(sent, { mode: "distance", source: "webxr", lidar: false, points: [{ x: -100, y: 0, z: -200, on: "plane" }, { x: 100, y: 50, z: -200, on: "plane" }] });
  assert.equal(sizeBetween(sent.points, "distance"), 206, "measure.js reads it as it reads the iPhone's");
});

test("a gap along the floor: the first point must be on the floor, and the second lands on it through a sofa", () => {
  const tool = makeTool("floor"), eye = { x: 0, y: 0, z: 0 };
  const wall = { x: 0, y: -0.5, z: -3 }, table = { x: 0, y: -0.2, z: -0.6 }, floor = { x: 0, y: FLOOR, z: -1.5 };
  assert.equal(look(tool, eye, wall, { position: wall, normal: FACING }), null, "a wall isn't the floor");
  assert.equal(look(tool, eye, table, { position: table, normal: UP }), null, "a surface just below the eye is a table");
  assert.equal(look(tool, eye, floor, { position: floor, normal: UP }).on, "plane");
  tool.add();
  // Aimed past the top of a sofa: the hit test finds the sofa, the point lands on the floor behind it.
  const behind = { x: 1.2, y: FLOOR, z: -2.5 }, sofa = { x: 1.0, y: -0.95, z: -2.1 };
  const aim = look(tool, eye, behind, { position: sofa, normal: UP });
  assert.equal(aim.on, "floor");
  near(aim.at.x, 1.2, 1e-9); near(aim.at.z, -2.5, 1e-9);
  tool.add();
  const sent = tool.next();
  assert.equal(sent.floorY, -140);
  assert.equal(sizeBetween(sent.points, "floor"), 156);
});

test("a room tapped corner by corner, with its ceiling, a door and a window, becomes the same room as on the iPhone", () => {
  const tool = makeTool("corners"), eye = { x: 0, y: 0, z: 0.5 };
  const C = [{ x: -2, z: -1 }, { x: 2, z: -1 }, { x: 2, z: 2 }, { x: -2, z: 2 }].map((p) => ({ ...p, y: FLOOR }));
  look(tool, eye, C[0], { position: C[0], normal: UP });
  assert.equal(tool.hint(), "cFirst");
  tool.add();
  for (const c of C.slice(1)) { look(tool, eye, c); assert.equal(tool.hint(), "cNext"); assert.equal(tool.add(), true); }
  // Back near the first corner, it's that corner, and adding it closes the outline.
  const aim = look(tool, eye, { x: -1.9, y: FLOOR, z: -1.05 });
  assert.equal(aim.on, "first");
  assert.equal(tool.hint(), "cClose");
  tool.add();
  assert.equal(tool.step, "ceiling");
  assert.equal(tool.buttons().doneSays, "skip");
  // Where the far wall meets a 2.6 m ceiling.
  look(tool, eye, { x: 0.5, y: FLOOR + 2.6, z: -1 });
  assert.equal(tool.aim.on, "above");
  assert.equal(tool.readout(), 260);
  tool.add();
  assert.equal(tool.step, "openings");
  assert.equal(tool.buttons().kinds, true);
  // A 90 cm door on the right wall, then a 1.2 m window on the back wall.
  look(tool, eye, { x: 2, y: FLOOR + 1, z: 0 }); tool.add();
  assert.equal(tool.hint(), "cOpeningEnd");
  assert.equal(tool.buttons().done, false, "an opening needs its other side first");
  look(tool, eye, { x: 2, y: FLOOR + 1, z: 0.9 }); tool.add();
  tool.setKind("window");
  look(tool, eye, { x: 1, y: FLOOR + 1.2, z: 2 }); tool.add();
  look(tool, eye, { x: -0.2, y: FLOOR + 1.2, z: 2 }); tool.add();
  const sent = tool.next();
  assert.equal(sent.mode, "corners");
  assert.equal(sent.height, 260);
  assert.deepEqual(sent.corners[2], { x: 200, y: -140, z: 200 });
  const room = tappedRoom(sent);
  assert.equal(room.corners.length, 4);
  assert.equal(room.height, 260);
  near(room.drift, 11.2, 0.1, "drift");
  assert.equal(room.openings.length, 2);
  const [door, win] = room.openings;
  assert.equal(door.kind, "door"); assert.equal(door.wall, 1); near(door.off, 100, 0.01); near(door.w, 90, 0.01);
  assert.equal(win.kind, "window"); assert.equal(win.wall, 2); near(win.off, 100, 0.01); near(win.w, 120, 0.01);
});

test("undo goes back a tap or a step, as on the iPhone, and Skip leaves the ceiling out", () => {
  const tool = makeTool("corners"), eye = { x: 0, y: 0, z: 0.5 };
  const C = [{ x: -2, z: -1 }, { x: 2, z: -1 }, { x: 2, z: 2 }].map((p) => ({ ...p, y: FLOOR }));
  assert.equal(tool.next(), null);
  look(tool, eye, C[0], { position: C[0], normal: UP }); tool.add();
  look(tool, eye, { x: -1.97, y: FLOOR, z: -1 });
  assert.equal(tool.add(), false, "a corner 3 cm from the last one is the same corner");
  look(tool, eye, C[1]); tool.add();
  assert.equal(tool.next(), null); assert.equal(tool.step, "corners", "Next needs three corners");
  look(tool, eye, C[2]); tool.add();
  tool.next(); assert.equal(tool.step, "ceiling");
  tool.undo(); assert.equal(tool.step, "corners"); assert.equal(tool.count, 3);
  tool.next(); tool.next(); assert.equal(tool.step, "openings", "Skip");
  look(tool, eye, { x: 0, y: FLOOR + 1, z: -1 }); tool.add();
  look(tool, eye, { x: 0.2, y: FLOOR + 1, z: -1 });
  assert.equal(tool.add(), false, "narrower than any door or window");
  tool.undo(); assert.equal(tool.buttons().done, true, "the half-done opening is gone");
  tool.undo(); assert.equal(tool.step, "ceiling");
  tool.next();
  const sent = tool.next();
  assert.equal("height" in sent, false);
  assert.equal("close" in sent, false, "finished with Next, not by tapping the first corner again");
  assert.deepEqual(sent.openings, []);
  assert.equal(tappedRoom(sent).drift, null);
});

test("while tracking is lost nothing can be added, and the words say why", () => {
  const tool = makeTool("distance");
  tool.look({ tracking: false });
  assert.equal(tool.hint(), "starting");
  assert.equal(tool.add(), false);
  const p = { x: 0, y: 0, z: -1 };
  look(tool, { x: 0, y: 0, z: 0 }, p, { position: p, normal: FACING });
  tool.look({ eye: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: -1 }, tracking: false });
  assert.equal(tool.hint(), "slowly");
  tool.look({ eye: { x: NaN, y: 0, z: 0 }, dir: { x: 0, y: 0, z: -1 } });
  assert.equal(tool.aim, null);
});

test("the line of sight meets the floor ahead, never behind or too far, and meets the nearest wall", () => {
  assert.deepEqual(toFloor({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: -1 }, FLOOR), { x: 0, y: FLOOR, z: -1.4 });
  assert.equal(toFloor({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: -1 }, FLOOR), null, "pointing up");
  assert.equal(toFloor({ x: 0, y: 0, z: 0 }, { x: 0, y: -0.01, z: -1 }, FLOOR), null, "too far to trust");
  const C = [{ x: -2, y: FLOOR, z: -1 }, { x: 2, y: FLOOR, z: -1 }, { x: 2, y: FLOOR, z: 2 }, { x: -2, y: FLOOR, z: 2 }];
  const hit = wallHit({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, C);
  assert.equal(hit.wall, 0); near(hit.at.z, -1, 1e-9);
  assert.equal(wallHit({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, C).wall, 1);
  assert.equal(wallHit({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, C.slice(0, 2)), null, "two corners aren't a room");
});
