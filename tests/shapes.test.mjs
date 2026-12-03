// Furniture shapes (round, oval, L) and pieces entered by size. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAT, OWN, ownProduct } from "../public/js/catalog.js";
import { issues, freeSpot, footOf, homeSummary, similar, rectOf } from "../public/js/geometry.js";

const room = (items, extra = {}) => ({ id: "r", name: "Test", w: 500, d: 400, doors: [], windows: [], items, ...extra });
const codes = (r, u) => issues(r, r.items.find((i) => i.u === u)).map((i) => i.code);

test("round pieces only overlap where their circles do, not their boxes' corners", () => {
  // Two 90 cm round coffee tables placed diagonally: their boxes overlap by 20 x 20 cm at a corner,
  // but the circles are 99 cm apart centre to centre, more than the 90 cm that would make them touch.
  const r = room([{ u: "a", sku: "c1", x: 100, y: 100, rot: 0 }, { u: "b", sku: "c1", x: 170, y: 170, rot: 0 }]);
  assert.deepEqual(codes(r, "a"), []);
  // Closer together, the circles overlap.
  r.items[1].x = 140; r.items[1].y = 140;
  assert.deepEqual(codes(r, "a"), ["overlap"]);
});

test("an oval leaves the corners of its box free", () => {
  // The 130 x 75 oval coffee table, with a small 15 x 10 box in its box's bottom-right corner, outside the curve.
  const own = { name: "Plant stand", shape: "box", w: 15, d: 10, h: 60, color: "#5d6b4e" };
  const r = room([{ u: "o", sku: "c6", x: 100, y: 100, rot: 0 }, { u: "s", sku: OWN, own, x: 215, y: 165, rot: 0 }]);
  assert.deepEqual(codes(r, "o"), []);
  r.items[1].x = 200; r.items[1].y = 150; // now over the oval itself
  assert.deepEqual(codes(r, "o"), ["overlap"]);
});

test("an L piece leaves its open corner free, and flipping moves the corner", () => {
  // The corner sofa (260 x 170): a 90 cm back run along the top and a 90 cm return down the right.
  const sofa = { u: "s", sku: "s4", x: 0, y: 0, rot: 0 };
  const table = { u: "t", sku: "e1", x: 20, y: 110, rot: 0 }; // bottom-left, below the back run
  const r = room([sofa, table]);
  assert.deepEqual(codes(r, "t"), [], "the open corner is free");
  sofa.flip = true; // the return moves to the left, onto the table
  assert.deepEqual(codes(r, "t"), ["overlap"]);
  const f = footOf(sofa);
  assert.equal(f.side, "left");
  assert.deepEqual(f.rects[1], { x: 0, y: 90, w: 90, d: 80 });
});

test("an L piece's return turns with it", () => {
  const at = (rot) => footOf({ sku: "s4", x: 0, y: 0, rot }).rects[1];
  assert.deepEqual(at(0), { x: 170, y: 90, w: 90, d: 80 }, "front faces down: return bottom-right");
  assert.deepEqual(at(180), { x: 0, y: 0, w: 90, d: 80 }, "turned round: return top-left");
  assert.deepEqual(rectOf({ sku: "s4", x: 0, y: 0, rot: 90 }), { x: 0, y: 0, w: 170, d: 260 });
  const r90 = at(90);
  assert.equal(r90.w, 80); assert.equal(r90.d, 90);
});

test("a free spot can use the corner an L sofa leaves open", () => {
  const r = room([{ u: "s", sku: "s4", x: 0, y: 0, rot: 0 }], { w: 270, d: 180 });
  const spot = freeSpot(r, CAT.e1);
  assert.ok(spot, "a 45 cm side table fits in the corner");
  assert.ok(spot.x + 45 <= 170 && spot.y >= 90, JSON.stringify(spot));
});

test("similar for less keeps to the same shape", () => {
  for (const q of similar(CAT.c1)) assert.equal(q.shape, "round", q.id);
  assert.deepEqual(similar(ownProduct({ name: "Mine", shape: "box", w: 100, d: 50, h: 40, color: "#aabbcc" })), []);
});

test("own pieces are checked for fit but cost nothing", () => {
  const own = { name: "My bookshelf", shape: "box", w: 80, d: 30, h: 180, color: "#8a6a4e" };
  const r = room([{ u: "m", sku: OWN, own, x: 0, y: 0, rot: 0 }, { u: "c", sku: "c1", x: 40, y: 0, rot: 0 }]);
  assert.deepEqual(codes(r, "m"), ["overlap"]);
  const i = issues(r, r.items[1]).find((x) => x.code === "overlap");
  assert.equal(i.withName, "My bookshelf");
  const sum = homeSummary({ id: "h", name: "H", rooms: [r] });
  assert.equal(sum.total_aed, CAT.c1.price);
  assert.equal(sum.items, 2);
  assert.deepEqual(issues(room([{ u: "x", sku: OWN, x: 0, y: 0, rot: 0 }]), { u: "x", sku: OWN, x: 0, y: 0 })[0].code, "gone");
});

test("the server keeps valid own pieces and flips, and refuses broken ones", async () => {
  const { validateHome } = await import("../server/validate.mjs");
  const home = (it) => ({ name: "H", rooms: [{ id: "r", name: "Room", w: 400, d: 300, items: [{ u: "p", x: 0, y: 0, rot: 0, ...it }] }] });
  const ok = validateHome(home({ sku: OWN, own: { name: " Sofa from home ", shape: "L", w: 240, d: 160, h: 80, seat: 85, color: "#AABBCC", extra: 1 }, flip: true }));
  assert.deepEqual(ok.rooms[0].items[0].own, { name: "Sofa from home", shape: "L", w: 240, d: 160, h: 80, color: "#aabbcc", seat: 85 });
  assert.equal(ok.rooms[0].items[0].flip, true);
  assert.equal("flip" in validateHome(home({ sku: "s4", flip: "yes" })).rooms[0].items[0], false);
  for (const [own, msg] of [
    [undefined, /missing its size/],
    [{ name: "A", shape: "star", w: 50, d: 50, h: 50, color: "#aabbcc" }, /needs a shape/],
    [{ name: "A", shape: "box", w: 5, d: 50, h: 50, color: "#aabbcc" }, /width must be between/],
    [{ name: "A", shape: "round", w: 50, d: 50, h: 50, color: "red" }, /needs a colour/],
    [{ name: "", shape: "box", w: 50, d: 50, h: 50, color: "#aabbcc" }, /name is required/],
    [{ name: "A", shape: "L", w: 200, d: 100, h: 50, seat: 95, color: "#aabbcc" }, /seat depth/],
  ]) assert.throws(() => validateHome(home({ sku: OWN, own })), msg, JSON.stringify(own));
});
