// The delivery check (public/js/delivery.js), and the entrance sizes a home keeps. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { rectFits, deliveryIssue } from "../public/js/delivery.js";
import { CATALOG, OWN } from "../public/js/catalog.js";
import { validateHome } from "../server/validate.mjs";

/** Whether p × q fits in a × b at some angle, by trying angles a tenth of a degree apart. */
function bySteps(p, q, a, b) {
  for (let i = 0; i <= 900; i++) {
    const r = (i / 10) * (Math.PI / 180), c = Math.cos(r), s = Math.sin(r);
    if (p * c + q * s <= a + 1e-9 && p * s + q * c <= b + 1e-9) return true;
  }
  return false;
}

test("a rectangle fits in another, turned if need be, just as trying every angle says", () => {
  assert.equal(rectFits(80, 40, 90, 200), true, "straight through");
  assert.equal(rectFits(12, 1, 10, 10), true, "a thin stick across a square's diagonal");
  assert.equal(rectFits(14.5, 0.1, 10, 10), false, "longer than the diagonal");
  assert.equal(rectFits(11, 5, 10, 10), false, "too thick to go across");
  assert.equal(rectFits(88, 82, Infinity, 80), false, "a side that wasn't measured still has the other");
  for (const junk of [[0, 1, 2, 3], [NaN, 1, 2, 3], [1, 1, -2, 3]]) assert.equal(rectFits(...junk), false);
  // Thousands of random cases agree with trying every angle, apart from ones too close to the edge to call.
  let seed = 7, checked = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 4000; n++) {
    const p = 1 + rnd() * 300, q = 1 + rnd() * 120, a = 1 + rnd() * 250, b = 1 + rnd() * 250;
    const want = bySteps(p, q, a, b);
    if (want !== bySteps(p * 1.01, q * 1.01, a, b) || want !== bySteps(p * 0.99, q * 0.99, a, b)) continue;
    assert.equal(rectFits(p, q, a, b), want, `${p} × ${q} in ${a} × ${b}`);
    checked++;
  }
  assert.ok(checked > 3500, `only ${checked} cases checked`);
});

const sofa = { w: 214, d: 88, h: 82 }; // like a catalog piece: two smallest sizes 82 and 88

test("a piece too thick for the front door is flagged with what it needs and what there is", () => {
  assert.deepEqual(deliveryIssue(sofa, { doorW: 80, doorH: 205 }), { at: "door", need: 82, have: 80 });
  assert.equal(deliveryIssue(sofa, { doorW: 90, doorH: 205 }), null);
  assert.deepEqual(deliveryIssue(sofa, { doorW: 80 }), { at: "door", need: 82, have: 80 }, "with no height typed, the width still counts");
  assert.equal(deliveryIssue(sofa, { doorH: 150 }), null, "a height alone isn't checked");
});

test("a flat piece goes through a doorway at a slant, unless it's too thick for that", () => {
  const headboard = { w: 230, d: 5, h: 210 }; // taller than the door, but thin
  assert.equal(deliveryIssue(headboard, { doorW: 90, doorH: 205 }), null);
  const panel = { w: 230, d: 30, h: 215 };
  assert.equal(bySteps(215, 30, 205, 90), false);
  assert.deepEqual(deliveryIssue(panel, { doorW: 90, doorH: 205 }), { at: "door", need: null, have: null });
});

test("in a lift a piece has to pass its door and fit inside, stood on end at a slant if need be", () => {
  const lift = { liftW: 100, liftH: 230, liftD: 150 };
  const long = { w: 200, d: 85, h: 80 };
  assert.equal(deliveryIssue(long, lift), null, "stood on its end");
  // Taller than the lift door, it fits stood on end only if the lift is that tall inside, which may be so.
  assert.deepEqual(deliveryIssue(sofa, { liftW: 90, liftH: 210, liftD: 140 }), { at: "lift", need: 214, have: 210 });
  assert.equal(deliveryIssue(sofa, { liftW: 90, liftH: 215, liftD: 140 }), null);
  // Too big for the lift's floor, no height would do.
  assert.deepEqual(deliveryIssue({ w: 200, d: 150, h: 90 }, { liftW: 100, liftH: 210, liftD: 120 }), { at: "lift", need: null, have: null });
  assert.equal(deliveryIssue(sofa, { liftW: 110, liftH: 220, liftD: 220 }), null, "lying flat");
  assert.deepEqual(deliveryIssue(sofa, { liftW: 78, liftH: 210, liftD: 300 }), { at: "liftDoor", need: 82, have: 78 });
  assert.equal(deliveryIssue(sofa, { liftW: 90, liftH: 210 }), null, "with no depth, only the lift's door is checked");
  // The front door is checked first.
  assert.deepEqual(deliveryIssue(sofa, { doorW: 80, doorH: 205, liftW: 78, liftH: 210 }).at, "door");
});

test("only catalog pieces are checked, and only against sizes that were given", () => {
  assert.equal(deliveryIssue({ ...sofa, own: true, sku: OWN }, { doorW: 50 }), null, "the user's own piece is in the home already");
  assert.equal(deliveryIssue({ ...sofa, shape: "L" }, { doorW: 50 }), null, "an L-shaped sofa comes in parts");
  for (const e of [null, undefined, {}, "80", { doorW: "wide" }]) assert.equal(deliveryIssue(sofa, e), null, JSON.stringify(e));
  assert.equal(deliveryIssue({ w: NaN, d: 1, h: 1 }, { doorW: 50 }), null);
  assert.equal(CATALOG.filter((p) => deliveryIssue(p, { doorW: 300, doorH: 400 })).length, 0, "the widest door lets everything in");
  assert.ok(CATALOG.filter((p) => deliveryIssue(p, { doorW: 70, doorH: 200 })).length > 0, "a narrow door stops something");
});

test("a home keeps its entrance sizes in whole cm within limits, and leaves blanks out", () => {
  const home = (entrance) => validateHome({ name: "Flat", rooms: [], entrance });
  assert.deepEqual(home({ doorW: 82.4, doorH: "205", liftW: null, liftH: "", liftD: 140 }).entrance, { doorW: 82, doorH: 205, liftD: 140 });
  assert.equal("entrance" in home(undefined), false);
  assert.equal("entrance" in home({}), false);
  assert.deepEqual(home({ doorW: 90, extra: "<b>" }).entrance, { doorW: 90 }, "unknown sizes are dropped");
  assert.throws(() => home({ doorW: 20 }), /Front door width must be between 40 and 300/);
  assert.throws(() => home({ liftD: "deep" }), /Lift depth must be a number/);
  assert.throws(() => home("80 x 205"), /entrance sizes are not valid/);
});
