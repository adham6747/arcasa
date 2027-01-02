// Apple RoomPlan scans turned into Arcasa rooms, rescans, and the server keeping what a scan adds. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { convertRoomPlan, applyRescan, rescanChanges, copyPiece, floorArea, guessRoom, RP_VARIANTS } from "../public/js/roomplan.js";
import { OWN, ownProduct, ownModel } from "../public/js/catalog.js";
import { issues, footprintOf } from "../public/js/geometry.js";
import { hasBoth } from "../public/js/i18n.js";
import { validateHome } from "../server/validate.mjs";
import { sampleHome } from "../public/js/sample.js";

/* ---------- fixtures: what the phone would send ----------
   A room is described on its plan (x right, y down, (0,0) its top-left corner), then turned by `turn` degrees and
   moved to (ox, oz), as RoomPlan's world coordinates would have it. */
const rad = (deg) => (deg * Math.PI) / 180;
function scanOf(w, d, { turn = 0, ox = 0, oz = 0, doors = [], windows = [], openings = [], objects = [], floor = null, walls = null, h = 265, doorsAt = [], windowsAt = [] } = {}) {
  const c = Math.cos(rad(turn)), s = Math.sin(rad(turn));
  const at = (x, y) => { const lx = x - w / 2, ly = y - d / 2; return { cx: ox + lx * c - ly * s, cz: oz + lx * s + ly * c }; };
  const surf = (x, y, yaw, len) => ({ ...at(x, y), yaw: yaw + rad(turn), w: len, h });
  // A door or window `wd` wide, `off` from the top-left end of its wall.
  const on = ([wall, off, wd]) => ({
    N: surf(off + wd / 2, 0, 0, wd), S: surf(off + wd / 2, d, Math.PI, wd),
    W: surf(0, off + wd / 2, Math.PI / 2, wd), E: surf(w, off + wd / 2, -Math.PI / 2, wd),
  })[wall];
  // A piece whose footprint's top-left is (x, y) at quarter turn rot; `yaw` overrides the direction RoomPlan gives.
  const piece = ({ category, x, y, w: pw, d: pd, h: ph = 80, rot = 0, yaw, confidence = "high" }) => {
    const turned = rot % 180 !== 0, bw = turned ? pd : pw, bd = turned ? pw : pd;
    const dir = yaw ?? { 0: 0, 90: -Math.PI / 2, 180: Math.PI, 270: Math.PI / 2 }[rot];
    return { category, ...at(x + bw / 2, y + bd / 2), yaw: dir + rad(turn), w: pw, d: pd, h: ph, confidence };
  };
  return {
    walls: walls ? walls.map(([x, y, yaw, len]) => surf(x, y, yaw, len))
      : [surf(w / 2, 0, 0, w), surf(w, d / 2, -Math.PI / 2, d), surf(w / 2, d, Math.PI, w), surf(0, d / 2, Math.PI / 2, d)],
    // doorsAt and windowsAt place them anywhere on the plan: [x, y, yaw, width] of their middle.
    doors: [...doors.map(on), ...doorsAt.map(([x, y, yaw, len]) => surf(x, y, yaw, len))],
    windows: [...windows.map(on), ...windowsAt.map(([x, y, yaw, len]) => surf(x, y, yaw, len))], openings: openings.map(on),
    objects: objects.map(piece),
    floors: floor ? [floor.map(([x, y]) => { const p = at(x, y); return [p.cx, p.cz]; })] : [],
  };
}
const RECT = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]];

test("a plain rectangular room comes out at its size, with its ceiling, door, window and outline", () => {
  const r = convertRoomPlan(scanOf(520, 410, { doors: [["W", 300, 90]], windows: [["N", 150, 220]] }));
  assert.deepEqual(r, {
    name: "Room", w: 520, d: 410, h: 265,
    doors: [{ wall: "W", off: 300, w: 90 }], windows: [{ wall: "N", off: 150, w: 220 }],
    outline: RECT(520, 410), source: "roomplan", items: [],
  });
  const sq = convertRoomPlan(scanOf(400, 400));
  assert.equal(sq.w, 400); assert.equal(sq.d, 400); assert.deepEqual(sq.outline, RECT(400, 400));
});

test("a room scanned at an angle is turned square, wherever it was in the world", () => {
  const plain = convertRoomPlan(scanOf(452, 380, { doors: [["S", 40, 85]], windows: [["E", 120, 150]] }));
  for (const turn of [37, -37, 12.5, 89]) {
    const r = convertRoomPlan(scanOf(452, 380, { turn, ox: 310, oz: -145, doors: [["S", 40, 85]], windows: [["E", 120, 150]] }));
    // Turned by more than 45°, the room comes out on its side: the same room, its width and depth swapped.
    const sideways = turn === 89;
    assert.deepEqual([r.w, r.d], sideways ? [380, 452] : [452, 380], `turned ${turn}°`);
    if (!sideways) { assert.deepEqual(r.doors, plain.doors, `turned ${turn}°`); assert.deepEqual(r.windows, plain.windows, `turned ${turn}°`); }
    assert.equal(r.outline.length, 4);
  }
});

test("doors go on the right wall, measured from its top-left end; doorways count as doors", () => {
  const r = convertRoomPlan(scanOf(500, 400, {
    doors: [["S", 300, 100], ["N", 50, 90], ["W", 20, 85]], openings: [["E", 100, 80]], windows: [["E", 250, 120], ["N", 300, 150]],
  }));
  assert.deepEqual(r.doors, [{ wall: "N", off: 50, w: 90 }, { wall: "E", off: 100, w: 80 }, { wall: "S", off: 300, w: 100 }, { wall: "W", off: 20, w: 85 }]);
  assert.deepEqual(r.windows, [{ wall: "N", off: 300, w: 150 }, { wall: "E", off: 250, w: 120 }]);
  // A door that pokes past the corner is kept on its wall, and its width stays inside what the server allows.
  const edge = convertRoomPlan(scanOf(300, 300, { doors: [["N", 260, 90]], windows: [["S", 10, 20]] }));
  assert.deepEqual(edge.doors, [{ wall: "N", off: 210, w: 90 }]);
  assert.deepEqual(edge.windows, [{ wall: "S", off: 0, w: 40 }]);
  // At most 6 doors and 8 windows: the widest are kept.
  const many = convertRoomPlan(scanOf(1200, 1000, { doors: Array.from({ length: 8 }, (_, i) => ["N", i * 140, 60 + i * 5]) }));
  assert.equal(many.doors.length, 6);
  assert.deepEqual(many.doors.map((o) => o.w), [70, 75, 80, 85, 90, 95]);
});

test("furniture becomes the user's own pieces, turned the way it stands and facing into the room", () => {
  const sofa = { category: "sofa", x: 10, y: 120, w: 210, d: 90, h: 82, rot: 90 }; // back to the west wall, facing east
  const r = convertRoomPlan(scanOf(520, 410, { objects: [sofa] }));
  assert.deepEqual(r.items, [{ sku: OWN, own: { name: "Sofa", shape: "box", w: 210, d: 90, h: 82, color: "#a3ab94", kind: "sofa" }, x: 10, y: 120, rot: 90, scanned: true }]);
  // RoomPlan doesn't say which side is the front: given the opposite direction, the sofa still faces into the room.
  const back = convertRoomPlan(scanOf(520, 410, { objects: [{ ...sofa, yaw: Math.PI / 2 }] }));
  assert.equal(back.items[0].rot, 90);
  // Against the north wall it faces south (0); against the south wall, north (180); against the east wall, west (270).
  const north = convertRoomPlan(scanOf(520, 410, { objects: [{ category: "bed", x: 170, y: 0, w: 180, d: 210, rot: 0, yaw: Math.PI }] }));
  assert.equal(north.items[0].rot, 0);
  const south = convertRoomPlan(scanOf(520, 410, { objects: [{ category: "sofa", x: 160, y: 315, w: 210, d: 95, rot: 0 }] }));
  assert.equal(south.items[0].rot, 180);
  const east = convertRoomPlan(scanOf(520, 410, { objects: [{ category: "storage", x: 460, y: 100, w: 150, d: 60, rot: 90 }] }));
  assert.equal(east.items[0].rot, 270);
  assert.deepEqual([east.items[0].x, east.items[0].y], [460, 100]);
  // Still a little crooked (8°), it snaps to the nearest quarter turn, in a room that is itself at an angle.
  const crooked = convertRoomPlan(scanOf(520, 410, { turn: 37, objects: [{ ...sofa, yaw: -Math.PI / 2 + rad(8) }] }));
  assert.equal(crooked.items[0].rot, 90);
  assert.deepEqual([crooked.items[0].x, crooked.items[0].y], [10, 120]);
});

test("pieces through a wall are nudged in, ones in the next room or barely seen are left out, sizes stay in range", () => {
  const r = convertRoomPlan(scanOf(500, 400, {
    objects: [
      { category: "storage", x: -6, y: 50, w: 120, d: 60, rot: 0 }, // 6 cm through the west wall
      { category: "table", x: 600, y: 100, w: 100, d: 100 }, // seen through the door: in the next room
      { category: "chair", x: 200, y: 200, w: 50, d: 50, confidence: "low" },
      { category: "chair", x: 300, y: 200, w: 50, d: 50, confidence: "medium" },
      { category: "television", x: 150, y: 300, w: 4, d: 8, h: 900 }, // too thin and too tall for an own piece
      { category: "spaceship", x: 50, y: 300, w: 60, d: 60 },
    ],
  }));
  assert.deepEqual(r.items.map((i) => i.own.name), ["Storage", "Chair", "TV", "Piece"]);
  assert.deepEqual([r.items[0].x, r.items[0].y], [0, 50]);
  assert.deepEqual([r.items[2].own.w, r.items[2].own.d, r.items[2].own.h], [10, 10, 300]);
  // Every scanned piece fits the room it was found in.
  const room = { ...r, items: r.items.map((it, i) => copyPiece(it, "s" + i)) };
  for (const it of room.items.slice(0, 2)) assert.deepEqual(issues(room, it).filter((x) => x.code === "wall"), []);
});

test("names come in the user's language, and the room is named from what's in it", () => {
  const ar = { sofa: "كنبة", television: "تلفزيون" };
  const r = convertRoomPlan(scanOf(520, 410, { objects: [{ category: "sofa", x: 10, y: 120, w: 210, d: 90, rot: 90 }, { category: "television", x: 480, y: 150, w: 120, d: 30, rot: 270 }] }),
    { pieceName: (c) => ar[c], roomName: (k) => ({ living: "غرفة المعيشة" })[k] });
  assert.equal(r.name, "غرفة المعيشة");
  assert.deepEqual(r.items.map((i) => i.own.name), ["كنبة", "تلفزيون"]);
  assert.equal(guessRoom(["bed", "sofa"]), "bedroom");
  assert.equal(guessRoom(["table", "chair", "chair", "chair"]), "dining");
  assert.equal(guessRoom(["table", "chair"]), "room");
  assert.equal(guessRoom(["refrigerator", "sink"]), "kitchen");
});

test("an L-shaped room keeps its outline and uses the box around it", () => {
  const L = [[0, 0], [600, 0], [600, 300], [350, 300], [350, 500], [0, 500]];
  const walls = [[300, 0, 0, 600], [600, 150, -Math.PI / 2, 300], [475, 300, Math.PI, 250], [350, 400, -Math.PI / 2, 200], [175, 500, Math.PI, 350], [0, 250, Math.PI / 2, 500]];
  // From the floor outline (iOS 17 and later), at an angle.
  const r = convertRoomPlan(scanOf(600, 500, { turn: 25, floor: L, walls }));
  assert.deepEqual([r.w, r.d], [600, 500]);
  assert.deepEqual(r.outline, L);
  assert.equal(floorArea(r), 600 * 300 + 350 * 200);
  // From the walls alone (iOS 16), listed in any order, each slid a little along itself and a little too long.
  const slide = (i, flat) => (flat ? [(i % 3) * 4, 0] : [0, (i % 3) * -4]);
  const jumbled = [walls[3], walls[0], walls[5], walls[2], walls[4], walls[1]].map(([x, y, yaw, len], i) => {
    const [dx, dy] = slide(i, Math.abs(Math.cos(yaw)) > 0.5);
    return [x + dx, y + dy, yaw, len + 6];
  });
  const w = convertRoomPlan(scanOf(600, 500, { walls: jumbled }));
  assert.deepEqual([w.w, w.d], [600, 500]);
  assert.deepEqual(w.outline, L);
  // A floor outline with near-misses and a corner on a straight wall tidies up.
  const rough = convertRoomPlan(scanOf(600, 500, { floor: [[1, 0], [300, 1], [600, 0], [599, 299], [349, 301], [351, 500], [0, 499]], walls }));
  assert.deepEqual(rough.outline, L);
});

test("in a shaped room, doors and windows go on their real wall, and furniture outside the walls is left out", () => {
  const L = [[0, 0], [600, 0], [600, 300], [350, 300], [350, 500], [0, 500]];
  const walls = [[300, 0, 0, 600], [600, 150, -Math.PI / 2, 300], [475, 300, Math.PI, 250], [350, 400, -Math.PI / 2, 200], [175, 500, Math.PI, 350], [0, 250, Math.PI / 2, 500]];
  const r = convertRoomPlan(scanOf(600, 500, {
    turn: 25, floor: L, walls,
    doorsAt: [[350, 395, Math.PI / 2, 90], [0, 250, -Math.PI / 2, 90]], // in the notch's side wall; in the west wall
    windowsAt: [[475, 300, 0, 150], [200, 0, Math.PI, 120]], // in the notch's top; in the north wall
    objects: [{ category: "table", x: 420, y: 370, w: 60, d: 60 }, { category: "sofa", x: 10, y: 120, w: 210, d: 90, rot: 90 }],
  }));
  assert.deepEqual(r.outline, L);
  assert.deepEqual(r.doors, [{ edge: 3, off: 50, w: 90 }, { edge: 5, off: 205, w: 90 }]);
  assert.deepEqual(r.windows, [{ edge: 0, off: 140, w: 120 }, { edge: 2, off: 50, w: 150 }]);
  assert.deepEqual(r.items.map((i) => i.own.name), ["Sofa"]); // the table stood in the corner the room doesn't have
  assert.doesNotThrow(() => validateHome({ name: "Flat", rooms: [{ id: "r1", ...r, items: r.items.map((it, i) => copyPiece(it, "i" + i)) }] }));
});

test("junk scans give no room, and junk inside a good scan is skipped", () => {
  for (const raw of [null, undefined, 3, "room", {}, { walls: [] }, { walls: [{ cx: NaN, cz: 0, yaw: 0, w: 300 }] }, { walls: "lots" }]) {
    assert.equal(convertRoomPlan(raw), null, JSON.stringify(raw));
  }
  const raw = scanOf(400, 300, { doors: [["N", 100, 90]] });
  raw.doors.push({ cx: NaN, cz: 0, yaw: 0, w: 90 }, null, { cx: 1, cz: 1, yaw: 0 });
  raw.objects = [{ category: "sofa", cx: Infinity, cz: 0, yaw: 0, w: 200, d: 90 }, "chair", { category: "chair", cx: 0, cz: 0, yaw: 0, w: 50 }];
  raw.floors = [[["a", "b"], [1]], "floor", [[0, 0], [1, 1], [2, 2]]];
  raw.walls.push({ cx: 0, cz: 0, yaw: 0, w: -10 });
  raw.walls[0].h = NaN;
  const r = convertRoomPlan(raw);
  assert.deepEqual([r.w, r.d, r.h], [400, 300, 265]);
  assert.deepEqual(r.doors, [{ wall: "N", off: 100, w: 90 }]);
  assert.deepEqual(r.items, []);
  assert.deepEqual(r.outline, RECT(400, 300));
  // A sliver of a scan still makes a room the server accepts, at the smallest size it allows.
  const tiny = convertRoomPlan({ walls: [{ cx: 0, cz: 0, yaw: 0, w: 30, h: 50 }] });
  assert.deepEqual([tiny.w, tiny.d, tiny.h], [100, 100, 150]);
  assert.doesNotThrow(() => validateHome({ name: "Home", rooms: [{ id: "r1", ...tiny }] }));
});

test("a scanned room goes through the server with its ceiling, outline, source and scanned pieces", () => {
  const scan = convertRoomPlan(scanOf(600, 500, {
    floor: [[0, 0], [600, 0], [600, 300], [350, 300], [350, 500], [0, 500]], doors: [["W", 20, 85]],
    objects: [{ category: "sofa", x: 10, y: 120, w: 210, d: 90, rot: 90 }],
  }));
  const room = { id: "r1", ...scan, items: scan.items.map((it, i) => copyPiece(it, "i" + i)) };
  const out = validateHome({ name: "Flat", rooms: [room] }).rooms[0];
  assert.equal(out.h, 265);
  assert.equal(out.source, "roomplan");
  assert.deepEqual(out.outline, scan.outline);
  assert.equal(out.items[0].scanned, true);
  assert.deepEqual(out.items[0].own, scan.items[0].own);
  // Rooms without them stay as they were.
  const plain = validateHome(sampleHome("en")).rooms[0];
  for (const k of ["h", "outline", "source", "acc"]) assert.equal(k in plain, false, k);
  assert.equal(plain.items.some((it) => "scanned" in it), false);
});

test("the server keeps an outline inside its room and refuses broken scan fields", () => {
  const home = (extra) => ({ name: "Flat", rooms: [{ id: "r1", name: "Room", w: 400, d: 300, doors: [], windows: [], items: [], ...extra }] });
  assert.deepEqual(validateHome(home({ outline: [[-5, 0], [404.4, 0.2], [400, 310], [0, 300]] })).rooms[0].outline, RECT(400, 300));
  const refuse = {
    outline: [{ outline: "square" }, { outline: [[0, 0], [1, 1]] }, { outline: Array.from({ length: 65 }, (_, i) => [i, i]) }, { outline: [[0, 0], [400, 0], ["400", 300]] }, { outline: [[0, 0], [400, 0], [400, NaN]] }, { outline: [[0, 0], [400, 0], [400, 300, 1]] }],
    "scan source": [{ source: "lidar" }, { source: 3 }],
    "ceiling height": [{ h: 90 }, { h: 900 }, { h: "tall" }],
    "scan accuracy": [{ acc: 0 }, { acc: 500 }, { acc: "close" }],
  };
  for (const [what, cases] of Object.entries(refuse)) for (const c of cases) assert.throws(() => validateHome(home(c)), new RegExp(what === "outline" ? "outline" : what), JSON.stringify(c));
  for (const source of ["roomplan", "autoscan", "corners", "sandbox"]) assert.equal(validateHome(home({ source })).rooms[0].source, source);
  // An Auto Scan room keeps how sure it is of its sizes.
  assert.equal(validateHome(home({ source: "autoscan", acc: 9 })).rooms[0].acc, 9);
  assert.equal(validateHome(home({ source: "autoscan", acc: 8.6 })).rooms[0].acc, 9, "rounded, as every size is");
  // Only a real true marks a piece as scanned.
  const it = { u: "a", sku: "c1", x: 0, y: 0, rot: 0 };
  assert.equal("scanned" in validateHome(home({ items: [{ ...it, scanned: "yes" }] })).rooms[0].items[0], false);
});

/* ---------- rescanning ---------- */

const old = {
  id: "r1", name: "Living room", type: "living", w: 452, d: 380, h: 260, source: "roomplan",
  doors: [{ wall: "W", off: 200, w: 90 }], windows: [{ wall: "N", off: 100, w: 180 }], outline: RECT(452, 380),
  items: [
    { u: "cat", sku: "c1", x: 180, y: 160, rot: 0 }, // planned from the catalog
    { u: "mine", sku: OWN, own: { name: "Plant stand", shape: "box", w: 30, d: 30, h: 90, color: "#a3ab94" }, x: 20, y: 20, rot: 0 }, // added by hand
    { u: "old1", sku: OWN, own: { name: "Sofa", shape: "box", w: 210, d: 90, h: 80, color: "#a3ab94" }, x: 10, y: 100, rot: 90, scanned: true },
  ],
};

test("a rescan says what would change", () => {
  const scan = convertRoomPlan(scanOf(458, 377, { windows: [["N", 100, 180], ["E", 50, 120]], doors: [["W", 200, 90]], objects: [{ category: "sofa", x: 10, y: 100, w: 210, d: 90, rot: 90 }] }));
  assert.deepEqual(rescanChanges(old, scan), { w: [452, 458], d: [380, 377], h: [260, 265], doors: [1, 1], windows: [1, 2], found: 1 });
  assert.deepEqual(rescanChanges({ ...old, h: undefined, doors: undefined }, scan).h, [null, 265]);
});

test("updating a room after a rescan replaces scanned pieces and leaves planned ones where they were", () => {
  const scan = convertRoomPlan(scanOf(440, 300, { doors: [["S", 50, 80]], objects: [{ category: "sofa", x: 10, y: 100, w: 200, d: 88, rot: 90 }, { category: "table", x: 200, y: 120, w: 100, d: 60 }] }));
  const before = structuredClone(old);
  let n = 0;
  const r = applyRescan(old, scan, () => "new" + ++n);
  assert.deepEqual(old, before, "the old room is left alone");
  assert.deepEqual([r.id, r.name, r.type], ["r1", "Living room", "living"]);
  assert.deepEqual([r.w, r.d, r.h, r.source], [440, 300, 265, "roomplan"]);
  assert.deepEqual(r.doors, [{ wall: "S", off: 50, w: 80 }]);
  assert.deepEqual(r.windows, []);
  assert.deepEqual(r.outline, RECT(440, 300));
  assert.deepEqual(r.items.map((i) => i.u), ["cat", "mine", "new1", "new2"]);
  assert.deepEqual(r.items[0], old.items[0]);
  assert.deepEqual(r.items[1], old.items[1]);
  assert.deepEqual(r.items.slice(2).map((i) => [i.own.name, i.scanned]), [["Sofa", true], ["Table", true]]);
  // The scan's own objects aren't shared with the room.
  r.items[2].own.w = 1; r.outline[0][0] = 9;
  assert.equal(scan.items[0].own.w, 200); assert.equal(scan.outline[0][0], 0);
  // A catalog piece the smaller room no longer holds is flagged, not moved.
  const tooFar = applyRescan({ ...old, items: [{ u: "far", sku: "c1", x: 400, y: 200, rot: 0 }] }, scan, () => "x");
  assert.deepEqual([tooFar.items[0].x, tooFar.items[0].y], [400, 200]);
  assert.ok(issues(tooFar, tooFar.items[0]).some((i) => i.code === "wall"));
  // A scan with no ceiling or outline (an older room format) drops the old ones rather than keeping stale values.
  const bare = applyRescan(old, { w: 400, d: 300, doors: [], windows: [], items: [] }, () => "x");
  for (const k of ["h", "outline", "source", "acc"]) assert.equal(k in bare, false, k);
  // How sure an Auto Scan is goes with its sizes: a new Auto Scan brings its own, a LiDAR rescan drops the old one.
  const auto = applyRescan(old, { ...scan, source: "autoscan", acc: 8 }, () => "x");
  assert.deepEqual([auto.source, auto.acc], ["autoscan", 8]);
  assert.equal("acc" in applyRescan(auto, scan, () => "x"), false);
});

test("a piece copied from a scan keeps its size and mark, and nothing else", () => {
  assert.deepEqual(copyPiece({ sku: "s2", x: 1, y: 2, rot: 180, junk: 1 }, "a"), { u: "a", sku: "s2", x: 1, y: 2, rot: 180 });
  const own = { name: "Sofa", shape: "box", w: 200, d: 90, h: 80, color: "#a3ab94" };
  const c = copyPiece({ sku: OWN, own, x: 0, y: 0, scanned: true }, "b");
  assert.deepEqual(c, { u: "b", sku: OWN, own, x: 0, y: 0, rot: 0, scanned: true });
  assert.notEqual(c.own, own);
});

/* ---------- LiDAR scan 2.0, steps 1 and 2 (docs/LIDAR-SCAN-PLAN.md): optional fields, old scans unchanged ---------- */
// A 500 x 400 room. `more` adds the new optional fields to the objects, by index.
const ROOM = (objects, more = {}, opts = {}) => {
  const raw = scanOf(500, 400, { objects, ...opts });
  for (const [i, f] of Object.entries(more)) Object.assign(raw.objects[i], f);
  return raw;
};
// A point on the plan of the unturned 500 x 400 room, where RoomPlan would put it.
const W0 = (x, y) => ({ cx: x - 250, cz: y - 200 });
const footOfItem = (it) => footprintOf(ownProduct(it.own), it);
const covers = (f, x, y) => f.rects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.d);

test("old scans load exactly as before, and junk in the new fields changes nothing", () => {
  const objects = [{ category: "sofa", x: 10, y: 20, w: 210, d: 90 }, { category: "chair", x: 300, y: 250, w: 50, d: 50 }, { category: "table", x: 120, y: 200, w: 100, d: 60 }];
  const plain = convertRoomPlan(ROOM(objects));
  const junk = convertRoomPlan(ROOM(objects, {
    0: { attributes: null, shape: "hexagon", parts: "two", facing: NaN, id: 7 },
    1: { attributes: { chair: "<b>x</b>", sofa: 12 }, facing: "north" },
    2: { attributes: { tableShape: "triangle" }, shape: "rect", parts: [{ cx: 0 }] },
  }));
  assert.deepEqual(junk, plain);
  assert.ok(plain.items.every((i) => i.own.shape === "box" && !("flip" in i) && !("seat" in i.own)));
});

test("RoomPlan's attributes name the piece: dining chair, stool, office chair, shelves, cabinet", () => {
  const kinds = [["chair", { chair: "dining" }, "Dining chair"], ["chair", { chair: "stool" }, "Stool"], ["chair", { chair: "swivel" }, "Office chair"],
    ["storage", { storage: "shelf" }, "Shelves"], ["storage", { storage: "cabinet" }, "Cabinet"], ["chair", { chair: "unidentified" }, "Chair"],
    ["sofa", { sofa: "rectangular" }, "Sofa"], ["table", { table: "coffee" }, "Table"]];
  const r = convertRoomPlan(ROOM(kinds.map(([category], i) => ({ category, x: 20 + i * 55, y: 150, w: 50, d: 45 })), Object.fromEntries(kinds.map(([, attributes], i) => [i, { attributes }]))));
  assert.deepEqual(r.items.map((i) => i.own.name), kinds.map((k) => k[2]));
  // The app names them in the user's language: every variant has its English and Arabic.
  for (const v of Object.keys(RP_VARIANTS)) assert.ok(hasBoth("rp_" + v), `rp_${v} needs both languages`);
});

test("a round table (RoomPlan's table shape, or the phone's own circle) is round, and drawn with a round model", () => {
  const r = convertRoomPlan(ROOM([{ category: "table", x: 200, y: 150, w: 100, d: 100 }, { category: "table", x: 50, y: 250, w: 120, d: 80 }, { category: "storage", x: 350, y: 20, w: 60, d: 60 }],
    { 0: { attributes: { tableShape: "circularElliptic" } }, 1: { shape: "circle" }, 2: { attributes: { tableShape: "circularElliptic" } } }));
  assert.deepEqual(r.items.map((i) => [i.own.name, i.own.shape]), [["Round table", "round"], ["Round table", "round"], ["Storage", "box"]]);
  assert.deepEqual(r.items.slice(0, 2).map((i) => ownModel(i.own)), ["coffee-table-round-wood", "coffee-table-oval"]);
});

test("an L-sofa RoomPlan gives as one box sits in its corner: back to the wall, return against the nearer side wall", () => {
  const r = convertRoomPlan(ROOM([{ category: "sofa", x: 0, y: 0, w: 260, d: 180 }, { category: "sofa", x: 240, y: 300, w: 250, d: 90 }],
    { 0: { attributes: { sofa: "lShaped" } }, 1: { attributes: { sofa: "lShaped" } } }));
  const [L, long] = r.items;
  assert.deepEqual({ ...L.own, color: 0 }, { name: "Corner sofa", shape: "L", w: 260, d: 180, h: 80, color: 0, kind: "sofa", seat: 90 });
  assert.deepEqual([L.x, L.y, L.rot, L.flip], [0, 0, 0, true]);
  const f = footOfItem(L);
  assert.ok(covers(f, 5, 5) && covers(f, 255, 5) && covers(f, 5, 175), "along the top wall and down the left one");
  assert.ok(!covers(f, 255, 175), "the open corner faces into the room");
  assert.equal(ownModel(L.own), "sofa-corner");
  // 90 cm deep can't be an L: it stays the long run it is (its short side wasn't found).
  assert.deepEqual([long.own.shape, long.own.name, long.flip], ["box", "Sofa", undefined]);
});

test("an L-sofa's short side joins its sofa, by RoomPlan's parent id or by touching, at any turn of the room", () => {
  const objects = [{ category: "sofa", x: 0, y: 0, w: 260, d: 90 }, { category: "sofa", x: 0, y: 90, w: 110, d: 90, rot: 90 }, { category: "table", x: 300, y: 250, w: 100, d: 60 }];
  const byId = { 0: { id: "A", attributes: { sofa: "lShaped" } }, 1: { id: "B", parent: "A", attributes: { sofa: "lShapedExtension" } } };
  const touching = { 0: { attributes: { sofa: "lShaped" } }, 1: { attributes: { sofa: "lShapedExtension" } } };
  for (const r of [convertRoomPlan(ROOM(objects, byId, { turn: 30, ox: 100, oz: -50 })), convertRoomPlan(ROOM(objects, touching))]) {
    assert.equal(r.items.length, 2, "the short side isn't a piece of its own");
    const L = r.items[0];
    assert.deepEqual([L.own.name, L.own.shape, L.own.w, L.own.d, L.own.seat, L.x, L.y, L.rot, L.flip], ["Corner sofa", "L", 260, 200, 90, 0, 0, 0, true]);
    const f = footOfItem(L);
    assert.ok(covers(f, 250, 45) && covers(f, 45, 190) && !covers(f, 200, 150));
  }
  // A short side with no sofa near it is just a sofa.
  const alone = convertRoomPlan(ROOM([{ category: "sofa", x: 300, y: 250, w: 110, d: 90 }], { 0: { attributes: { sofa: "lShapedExtension" } } }));
  assert.deepEqual([alone.items[0].own.name, alone.items[0].own.shape], ["Sofa", "box"]);
});

test("an L the phone measured as two parts becomes that L", () => {
  const raw = ROOM([{ category: "sofa", x: 0, y: 0, w: 260, d: 200 }], {
    0: { shape: "L", parts: [{ ...W0(130, 45), yaw: 0, w: 260, d: 90 }, { ...W0(45, 145), yaw: Math.PI / 2, w: 110, d: 90 }] },
  });
  const L = convertRoomPlan(raw).items[0];
  assert.deepEqual([L.own.shape, L.own.w, L.own.d, L.own.seat, L.rot, L.flip], ["L", 260, 200, 90, 0, true]);
});

test("a chair faces the table it's at; one the phone saw the backrest of faces that way; others face into the room", () => {
  const objects = [
    { category: "table", x: 200, y: 300, w: 120, d: 80 },
    { category: "chair", x: 230, y: 240, w: 50, d: 50 }, // above the table
    { category: "chair", x: 140, y: 315, w: 50, d: 50 }, // at its left end (RoomPlan's box says nothing about which way)
    { category: "chair", x: 400, y: 100, w: 50, d: 50 }, // away from it, facing -x by its backrest
    { category: "chair", x: 30, y: 60, w: 50, d: 50 }, // away from it
  ];
  const r = convertRoomPlan(ROOM(objects, { 3: { facing: Math.PI } }));
  assert.deepEqual(r.items.slice(1).map((i) => i.rot), [0, 90, 270, 0]); // down to it, right to it, -x, into the room
});

test("scanned L pieces keep their flip through a rescan and are accepted by the server", () => {
  const scan = convertRoomPlan(ROOM([{ category: "sofa", x: 0, y: 0, w: 260, d: 180 }], { 0: { attributes: { sofa: "lShaped" } } }));
  const copy = copyPiece(scan.items[0], "i1");
  assert.equal(copy.flip, true);
  assert.equal(copy.own.seat, 90);
  assert.doesNotThrow(() => validateHome({ name: "Flat", rooms: [{ id: "r1", ...scan, items: [copy] }] }));
  const out = applyRescan({ id: "r1", ...scan, items: [copy] }, scan, () => "i2");
  assert.deepEqual([out.items[0].flip, out.items[0].own.shape], [true, "L"]);
});

test("Empty room: a rescan with no furniture takes the last scan's out and keeps the planned pieces", () => {
  const first = convertRoomPlan(ROOM([{ category: "sofa", x: 10, y: 20, w: 210, d: 90 }]));
  const room = { id: "r1", ...first, items: [copyPiece(first.items[0], "i1"), { u: "i2", sku: "chair-accent", x: 300, y: 200, rot: 0 }] };
  const again = convertRoomPlan(ROOM([{ category: "sofa", x: 10, y: 20, w: 210, d: 90 }]));
  const out = applyRescan(room, { ...again, items: [] }, () => "i3");
  assert.deepEqual(out.items.map((i) => i.u), ["i2"]);
});
