// Why a fit badge says what it says (public/js/fitwhy.js): the same checks geometry.js makes, with its numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitReport, roomReport, roomOrigin, scanAccuracy } from "../public/js/fitwhy.js";
import { CAT, CATALOG } from "../public/js/catalog.js";
import { catFit, SPOT_MARGIN } from "../public/js/geometry.js";
import { sampleHome } from "../public/js/sample.js";
import { IDEAS, ideaRoom } from "../public/js/ideas.js";

const room = (w, d, extra = {}) => ({ id: "r1", name: "Room", w, d, doors: [], windows: [], items: [], ...extra });
const state = (rep, key) => (rep.checks.find((c) => c.key === key) || {}).state;
const keys = (rep) => rep.checks.map((c) => c.key).join(",");

test("a room's sizes come from a scan, the sample flat or a room idea, or were typed", () => {
  for (const r of sampleHome("en").rooms) assert.equal(roomOrigin(r), "sample", r.name);
  for (const r of sampleHome("ar").rooms) assert.equal(roomOrigin(r), "sample", r.name);
  for (const o of IDEAS) assert.equal(roomOrigin(ideaRoom(o)), "sample", o.id);
  assert.equal(roomOrigin({ ...room(520, 410), source: "roomplan" }), "lidar");
  assert.equal(roomOrigin({ ...room(520, 410), source: "autoscan" }), "autoscan");
  assert.equal(roomOrigin({ ...room(520, 410), source: "corners" }), "corners");
  assert.equal(roomOrigin({ ...room(520, 410), source: "sandbox" }), "scan");
  assert.equal(roomOrigin(room(420, 400)), "typed", "an example's size without its doors is someone's own room");
  const moved = sampleHome("en").rooms[0]; moved.doors[0].off += 10;
  assert.equal(roomOrigin(moved), "typed", "an example room changed is the user's now");
});

test("a catalog piece that fits: every check passes, with the room it has to spare", () => {
  const rep = fitReport(room(400, 300, { doors: [{ wall: "S", off: 300, w: 80 }] }), CAT.s1);
  assert.equal(rep.verdict, "fits");
  assert.equal(keys(rep), "room,floor,pieces,doors,way");
  assert.deepEqual(rep.checks.slice(0, 4).map((c) => c.state), ["ok", "ok", "ok", "ok"]);
  assert.equal(rep.checks[1].gap, SPOT_MARGIN);
  assert.deepEqual(rep.checks[3].doors, [80]);
  assert.deepEqual(rep.spare, { across: 400 - 214, deep: 300 - 88 });
});

test("too big: by how much, whichever way it turns", () => {
  const rep = fitReport(room(200, 150), CAT.b1); // 172 × 212: 62 cm too deep one way, 22 cm too wide the other
  assert.equal(rep.verdict, "big");
  assert.equal(keys(rep), "room,way");
  assert.equal(rep.checks[0].state, "bad");
  assert.equal(rep.checks[0].over, 22);
  assert.equal(rep.spare, null);
});

test("tight against the walls: less than the margin the check keeps", () => {
  const rep = fitReport(room(220, 100), CAT.s1); // 214 × 88: 6 cm spare across
  assert.equal(rep.verdict, "tight");
  assert.equal(keys(rep), "room,floor,way", "the furniture and doors aren't what stops it");
  assert.equal(state(rep, "floor"), "bad");
  assert.deepEqual(rep.spare, { across: 6, deep: 12 });
});

test("tight because of the furniture, or the door swing, or both together", () => {
  const furn = fitReport(room(300, 200, { doors: [{ wall: "N", off: 250, w: 40 }], items: [{ u: "a", sku: "s2", x: 50, y: 60, rot: 0 }] }), CAT.s1);
  assert.equal(furn.verdict, "tight");
  assert.deepEqual([state(furn, "pieces"), state(furn, "doors")], ["bad", "ok"]);

  const door = fitReport(room(230, 100, { doors: [{ wall: "N", off: 100, w: 80 }] }), CAT.s1);
  assert.equal(door.verdict, "tight");
  assert.deepEqual([state(door, "pieces"), state(door, "doors")], ["ok", "bad"]);

  const both = fitReport(room(300, 110, { doors: [{ wall: "N", off: 0, w: 60 }], items: [{ u: "a", sku: "c2", x: 225, y: 20, rot: 0 }] }), CAT.s1);
  assert.equal(both.verdict, "tight");
  assert.deepEqual([state(both, "pieces"), state(both, "doors")], ["bad", "bad"]);
  assert.equal(both.checks.find((c) => c.key === "pieces").together, true);
});

test("no doors marked: nothing to check for door swings", () => {
  assert.equal(state(fitReport(room(400, 300), CAT.s1), "doors"), "na");
});

test("a rug only has to fit the floor: furniture can stand on it and doors swing over it", () => {
  const rep = fitReport(room(400, 350, { items: [{ u: "a", sku: "s1", x: 100, y: 100, rot: 0 }], doors: [{ wall: "S", off: 100, w: 90 }] }), CAT.r1);
  assert.equal(rep.rug, true);
  assert.equal(keys(rep), "room,floor,way");
  assert.equal(rep.verdict, "fits");
});

test("a placed piece: inside the walls, clear of the others, clear of the door swing", () => {
  const r = room(400, 300, { doors: [{ wall: "N", off: 0, w: 90 }], items: [{ u: "a", sku: "s1", x: 150, y: 150, rot: 0 }, { u: "b", sku: "c2", x: 200, y: 180, rot: 0 }, { u: "c", sku: "c3", x: 10, y: 10, rot: 0 }, { u: "d", sku: "s2", x: 300, y: 250, rot: 0 }] });
  const sofa = fitReport(r, CAT.s1, r.items[0]);
  assert.equal(sofa.verdict, "big");
  assert.deepEqual([state(sofa, "walls"), state(sofa, "pieces"), state(sofa, "doors")], ["ok", "bad", "ok"]);
  assert.deepEqual(sofa.checks.find((c) => c.key === "pieces").with, ["c2"]);
  assert.deepEqual(sofa.spare, { across: 400 - 214, deep: 300 - 88 });
  const table = fitReport(r, CAT.c3, r.items[2]);
  assert.equal(table.verdict, "tight");
  assert.equal(state(table, "doors"), "warn");
  const out = fitReport(r, CAT.s2, r.items[3]);
  assert.equal(out.verdict, "big");
  assert.equal(state(out, "walls"), "bad");
});

test("the way in: checked once the entrance has sizes, and said so when it hasn't", () => {
  const r = room(500, 400);
  assert.equal(state(fitReport(r, CAT.s1), "way"), "na");
  assert.equal(state(fitReport(r, CAT.s1, null, { doorW: 90, doorH: 210 }), "way"), "ok");
  const narrow = fitReport(r, CAT.s1, null, { doorW: 60, doorH: 70 });
  assert.equal(state(narrow, "way"), "warn");
  assert.ok(narrow.checks.find((c) => c.key === "way").issue);
});

test("what the sheet says always agrees with the badge, for every piece in every sample and idea room", () => {
  const rooms = [...sampleHome("en").rooms, ...IDEAS.map((o) => ideaRoom(o)), room(150, 120), room(260, 90, { doors: [{ wall: "S", off: 40, w: 90 }] })];
  for (const r of rooms) for (const p of CATALOG) {
    const rep = fitReport(r, p), bad = rep.checks.filter((c) => c.key !== "way" && c.state === "bad").map((c) => c.key);
    const label = `${p.id} in ${r.name} ${r.w}×${r.d}`;
    assert.equal(rep.verdict, catFit(r, p), label);
    if (rep.verdict === "fits") assert.deepEqual(bad, [], label);
    if (rep.verdict === "tight") assert.ok(bad.length && !bad.includes("room"), label);
    if (rep.verdict === "big") assert.ok(bad.includes("room") || (rep.shaped && bad.includes("floor")), label);
  }
});

test("a room's pieces, the ones needing attention first", () => {
  const r = room(400, 300, { items: [{ u: "a", sku: "c3", x: 300, y: 200, rot: 0 }, { u: "b", sku: "s1", x: 350, y: 10, rot: 0 }] });
  const rep = roomReport(r);
  assert.deepEqual(rep.rows.map((x) => [x.it.u, x.verdict]), [["b", "big"], ["a", "fits"]]);
  assert.equal(rep.origin, "typed");
});

test("the accuracy line: an Auto Scan room says how sure it is; every other room keeps the general line", () => {
  assert.equal(scanAccuracy(room(420, 350, { source: "autoscan", acc: 9 })), 9);
  for (const r of [room(420, 350), room(420, 350, { source: "roomplan", acc: 9 }), room(420, 350, { source: "autoscan" }), room(420, 350, { source: "autoscan", acc: "9" }), null])
    assert.equal(scanAccuracy(r), null, JSON.stringify(r));
});
