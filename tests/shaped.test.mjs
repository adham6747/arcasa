// Rooms with their real shape from a scan (an L, a corner cut off, a U): fit checks against the real walls,
// doors on any wall, and the server keeping it all. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { OWN } from "../public/js/catalog.js";
import { issues, freeSpot, catFit, inRoom, footprintOf, isShaped, roomPoly, wallsOf, openingSeg, doorZone, floorArea, homeSummary, offsetPoly, prodOf } from "../public/js/geometry.js";
import { validateHome } from "../server/validate.mjs";

// An L: the bottom-right corner (x over 350, y over 300) isn't part of the room.
const L = [[0, 0], [600, 0], [600, 300], [350, 300], [350, 500], [0, 500]];
// A room with its top-right corner cut off at 45°.
const CUT = [[0, 0], [400, 0], [500, 100], [500, 400], [0, 400]];
// A U: the middle of the top (x 150 to 350, y under 300) isn't part of the room.
const U = [[0, 0], [150, 0], [150, 300], [350, 300], [350, 0], [500, 0], [500, 500], [0, 500]];
const room = (outline, w, d, extra = {}) => ({ id: "r", name: "Room", w, d, outline, doors: [], windows: [], items: [], ...extra });
const box = (u, x, y, w, d, rot = 0) => ({ u, sku: OWN, own: { name: "Box " + u, shape: "box", w, d, h: 50, color: "#a3ab94" }, x, y, rot });
const round = (u, cx, cy, dia) => ({ u, sku: OWN, own: { name: "Round " + u, shape: "round", w: dia, d: dia, h: 50, color: "#a3ab94" }, x: cx - dia / 2, y: cy - dia / 2, rot: 0 });
const codes = (r, it) => issues({ ...r, items: [...r.items, it] }, it).map((i) => i.code);

test("a room knows its shape: shaped only when its outline isn't just its rectangle", () => {
  assert.equal(isShaped(room(L, 600, 500)), true);
  assert.equal(isShaped(room([[0, 0], [600, 0], [600, 500], [0, 500]], 600, 500)), false);
  assert.equal(isShaped(room(undefined, 600, 500)), false);
  assert.equal(isShaped(room([[0, 0], [1, 1]], 600, 500)), false);
  assert.deepEqual(roomPoly(room(undefined, 400, 300)), [[0, 0], [400, 0], [400, 300], [0, 300]]);
  assert.equal(floorArea(room(L, 600, 500)), 600 * 300 + 350 * 200);
  assert.equal(floorArea(room(undefined, 400, 300)), 120000);
  assert.equal(homeSummary({ id: "h", name: "H", rooms: [room(L, 600, 500)] }).area_m2, 25);
  // Walls run corner to corner, each with the normal pointing into the room.
  const w = wallsOf(room(L, 600, 500));
  assert.equal(w.length, 6);
  assert.deepEqual([w[2].len, w[2].nx, w[2].ny], [250, -0, -1]); // the notch's top: the room is above it
  assert.deepEqual([w[3].len, w[3].nx, w[3].ny], [200, -1, 0]); // the notch's side: the room is to its left
});

test("a piece in the corner an L doesn't have sticks out past a wall", () => {
  const r = room(L, 600, 500);
  assert.deepEqual(codes(r, box("a", 450, 380, 100, 60)), ["wall"]); // wholly in the missing corner
  assert.deepEqual(codes(r, box("b", 300, 250, 100, 100)), ["wall"]); // across the inside corner
  assert.deepEqual(codes(r, box("c", 250, 400, 100, 100)), []); // flush with the notch's side and the bottom wall
  assert.deepEqual(codes(r, box("d", 400, 200, 100, 100)), []); // flush with the notch's top
  assert.deepEqual(codes(r, round("e", 390, 340, 80)), ["wall"]); // a round table in the missing corner
  assert.deepEqual(codes(r, round("f", 310, 340, 80)), []); // touching the notch's side
  assert.deepEqual(codes(r, round("g", 320, 330, 80)), ["wall"]); // through it
  assert.deepEqual(codes(r, box("h", 590, 10, 20, 20)), ["wall"]); // past the outer wall, as in any room
});

test("an angled wall is a wall too, and a door in it swings over the floor in front of it", () => {
  const r = room(CUT, 500, 400);
  assert.deepEqual(codes(r, box("a", 380, 10, 100, 50)), ["wall"]); // its corner pokes through the cut
  assert.deepEqual(codes(r, box("b", 300, 0, 80, 60)), []);
  const withDoor = { ...r, doors: [{ edge: 1, off: 25, w: 90 }] };
  const sg = openingSeg(withDoor, withDoor.doors[0]);
  assert.ok(Math.abs(sg.x1 - 417.68) < 0.01 && Math.abs(sg.y1 - 17.68) < 0.01);
  assert.ok(sg.nx < 0 && sg.ny > 0, "the swing goes down and left, into the room");
  assert.deepEqual(codes(withDoor, box("c", 403, 66, 30, 30)), ["door"]);
  assert.deepEqual(codes(withDoor, box("d", 100, 300, 60, 60)), []);
  assert.deepEqual(codes(withDoor, round("e", 418, 120, 30)), ["door"]);
  // A rectangle's doors swing exactly where they always did.
  const rect = room(undefined, 400, 300);
  assert.deepEqual(doorZone(rect, { wall: "S", off: 50, w: 80 }), { x: 50, y: 220, w: 80, d: 80 });
  assert.deepEqual(doorZone(rect, { wall: "E", off: 30, w: 90 }), { x: 310, y: 30, w: 90, d: 90 });
  assert.deepEqual(doorZone(rect, { wall: "W", off: 30, w: 90 }), { x: 0, y: 30, w: 90, d: 90 });
  assert.deepEqual(doorZone(rect, { wall: "N", off: 30, w: 90 }), { x: 30, y: 0, w: 90, d: 90 });
});

test("a door on a straight wall of a shaped room swings into the room", () => {
  const r = room(L, 600, 500, { doors: [{ edge: 3, off: 50, w: 90 }] }); // in the notch's side, x = 350, y 350 to 440
  assert.deepEqual(doorZone(r, r.doors[0]), { x: 260, y: 350, w: 90, d: 90 });
  assert.deepEqual(codes(r, box("a", 280, 370, 40, 40)), ["door"]);
});

test("a free spot in a shaped room is inside its walls, rugs included", () => {
  const sofa = { id: "x", cat: "sofa", shape: "box", w: 220, d: 95, h: 80, color: "#a3ab94" };
  const r = room(L, 600, 500, { items: [box("big", 0, 0, 600, 290)] }); // the top arm is full
  const spot = freeSpot(r, sofa);
  assert.ok(spot, "there is room in the bottom arm");
  assert.equal(inRoom(r, footprintOf(sofa, spot)), true);
  assert.ok(spot.x + (spot.rot ? sofa.d : sofa.w) <= 350 || spot.y + (spot.rot ? sofa.w : sofa.d) <= 300);
  // A U's middle is outside it, so a rug goes into one of its arms.
  const rug = { id: "y", cat: "rug", shape: "box", w: 120, d: 80, h: 1, color: "#c9b89c" };
  const u = room(U, 500, 500);
  const at = freeSpot(u, rug);
  assert.equal(inRoom(u, footprintOf(rug, at)), true);
  // In a rectangle a rug still goes in the middle.
  assert.deepEqual(freeSpot(room(undefined, 500, 400), rug), { x: 190, y: 160, rot: 0 });
});

test("a piece no arm of an L can take is too big for it, however wide the room is overall", () => {
  const T = [[0, 0], [600, 0], [600, 120], [120, 120], [120, 500], [0, 500]]; // two 120 cm wide arms
  const bed = { id: "b", cat: "bed", shape: "box", w: 160, d: 200, h: 100, color: "#c9b89c" };
  const shelf = { id: "s", cat: "storage", shape: "box", w: 100, d: 40, h: 180, color: "#5e3d24" };
  assert.equal(catFit(room(T, 600, 500), bed), "big");
  assert.equal(catFit(room(T, 600, 500), shelf), "fits");
  assert.equal(catFit(room(T, 600, 500, { items: [box("x", 0, 0, 600, 120), box("y", 0, 120, 120, 380)] }), shelf), "tight");
  assert.equal(catFit(room(undefined, 600, 500), bed), "fits");
});

test("the wall band round an outline is mitred at every corner", () => {
  assert.deepEqual(offsetPoly([[0, 0], [100, 0], [100, 50], [0, 50]], 10).map((p) => p.map(Math.round)), [[-10, -10], [110, -10], [110, 60], [-10, 60]]);
  const out = offsetPoly(L, 10).map((p) => p.map(Math.round));
  assert.deepEqual(out[3], [360, 310]); // the inside corner of the L
  const cut = offsetPoly(CUT, 10).map((p) => p.map((v) => Math.round(v * 10) / 10));
  assert.deepEqual(cut[1], [404.1, -10]);
});

test("the server keeps doors on a shaped room's walls, and refuses ones on walls it hasn't got", () => {
  const home = (extra) => ({ name: "Flat", rooms: [room(L, 600, 500, extra)] });
  const ok = validateHome(home({ doors: [{ edge: 3, off: 50, w: 90 }], windows: [{ edge: 0, off: 100, w: 200 }, { wall: "N", off: 10, w: 60 }] })).rooms[0];
  assert.deepEqual(ok.doors, [{ edge: 3, off: 50, w: 90 }]);
  assert.deepEqual(ok.windows, [{ edge: 0, off: 100, w: 200 }, { wall: "N", off: 10, w: 60 }]);
  const refuse = [
    [{ doors: [{ edge: 6, off: 0, w: 90 }] }, /wall the room doesn't have/],
    [{ doors: [{ edge: 1.5, off: 0, w: 90 }] }, /wall the room doesn't have/],
    [{ doors: [{ edge: -1, off: 0, w: 90 }] }, /wall the room doesn't have/],
    [{ doors: [{ edge: 3, off: 150, w: 90 }] }, /does not fit on its wall \(200 cm long\)/],
    [{ doors: [{ edge: 3, off: 0, w: 20 }] }, /width/],
    [{ outline: undefined, doors: [{ edge: 0, off: 0, w: 90 }] }, /wall the room doesn't have/],
  ];
  for (const [extra, re] of refuse) assert.throws(() => validateHome(home(extra)), re, JSON.stringify(extra));
  // A piece checked by the server is checked against the real walls too.
  const h = validateHome(home({ items: [box("a", 450, 380, 100, 60)] }));
  assert.equal(homeSummary(h).issues, 1);
  assert.ok(prodOf(h.rooms[0].items[0]));
});
