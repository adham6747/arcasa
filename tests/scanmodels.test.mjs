// Furniture a room scan finds is drawn with the library's 3D model of its kind, at its measured size. Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { OWN, OWN_KINDS, ownModel, ownProduct } from "../public/js/catalog.js";
import { MODEL_TYPES } from "../public/js/models.js";
import { convertRoomPlan, copyPiece } from "../public/js/roomplan.js";
import { validateHome } from "../server/validate.mjs";

const piece = (kind, w, d, h, shape = "box", extra = {}) => ({ name: kind, shape, w, d, h, color: "#a3ab94", ...(kind && { kind }), ...extra });

test("each kind of scanned furniture gets the library model that suits its size", () => {
  const cases = [
    [piece("sofa", 210, 90, 82), "sofa-plain"],
    [piece("sofa", 280, 240, 80, "L", { seat: 90 }), "sofa-corner"],
    [piece("chair", 78, 80, 85), "chair-accent"],
    [piece("chair", 45, 50, 90), "chair-dining"],
    [piece("table", 120, 60, 42), "coffee-table-steel-frame"],
    [piece("table", 180, 90, 75), "table-dining"],
    [piece("table", 90, 90, 40, "round"), "coffee-table-round-wood"],
    [piece("table", 120, 70, 40, "round"), "coffee-table-oval"],
    [piece("bed", 160, 205, 110), "bed-channel-headboard"],
    [piece("bed", 160, 205, 45), "bed-low-platform"],
    [piece("storage", 150, 60, 210), "wardrobe-3-door"],
    [piece("storage", 100, 60, 200), "wardrobe-2-door"],
    [piece("storage", 45, 40, 55), "nightstand-oak-drawer"],
    [piece("storage", 160, 45, 80), "sideboard-wood"],
  ];
  for (const [o, model] of cases) {
    assert.equal(ownModel(o), model, JSON.stringify(o));
    assert.ok(MODEL_TYPES.includes(model), model + " is a library model");
  }
});

test("a piece too small or odd for its kind's model, or of no kind, stays a plain block", () => {
  for (const [o, model] of [
    [piece("sofa", 60, 50, 70), "own-box"], // narrower than a sofa's two arms
    [piece("sofa", 200, 90, 30), "own-box"],
    [piece("chair", 20, 20, 40), "own-box"],
    [piece("chair", 60, 60, 80, "round"), "own-round"],
    [piece("table", 100, 60, 8), "own-box"],
    [piece("bed", 60, 120, 50), "own-box"],
    [piece("storage", 100, 40, 20), "own-box"],
    [piece("storage", 100, 100, 100, "L", { seat: 40 }), "own-l"],
    [piece(null, 210, 90, 82), "own-box"],
    [piece("television", 120, 10, 70), "own-box"],
  ]) assert.equal(ownModel(o), model, JSON.stringify(o));
  // Every model a kind can pick is in the library.
  for (const k of OWN_KINDS) for (const w of [40, 80, 160, 300]) for (const h of [20, 50, 75, 100, 200]) for (const shape of ["box", "round", "L"])
    assert.ok(MODEL_TYPES.includes(ownModel(piece(k, w, w * 0.8, h, shape, { seat: 30 }))));
});

test("a scanned piece is still the user's own: no price, its own size, off the shopping list", () => {
  const p = ownProduct(piece("sofa", 210, 90, 82));
  assert.deepEqual([p.id, p.own, p.cat, p.price, p.w, p.d, p.h, p.model, p.kind], [OWN, true, "own", 0, 210, 90, 82, "sofa-plain", "sofa"]);
  assert.equal(ownProduct(piece(null, 50, 50, 50)).kind, undefined);
});

test("a scan names its sofas, chairs, tables, beds and storage, and the kind survives a copy and the server", () => {
  const raw = {
    walls: [[250, 0, 0, 500], [500, 200, -Math.PI / 2, 400], [250, 400, Math.PI, 500], [0, 200, Math.PI / 2, 400]].map(([x, z, yaw, w]) => ({ cx: x, cz: z, yaw, w, h: 260 })),
    doors: [], windows: [], openings: [], floors: [],
    objects: [["sofa", 120, 60, 210, 90, 82], ["bed", 350, 250, 160, 205, 110], ["television", 250, 380, 120, 10, 70], ["storage", 470, 60, 50, 40, 55]]
      .map(([category, cx, cz, w, d, h]) => ({ category, cx, cz, yaw: 0, w, d, h, confidence: "high" })),
  };
  const r = convertRoomPlan(raw);
  assert.deepEqual(r.items.map((i) => [i.own.name, i.own.kind]), [["Sofa", "sofa"], ["Bed", "bed"], ["TV", undefined], ["Storage", "storage"]]);
  assert.deepEqual(r.items.map((i) => ownProduct(i.own).model), ["sofa-plain", "bed-channel-headboard", "own-box", "nightstand-oak-drawer"]);
  const items = r.items.map((it, i) => copyPiece(it, "i" + i));
  assert.equal(items[0].own.kind, "sofa");
  const saved = validateHome({ name: "Flat", rooms: [{ id: "r1", ...r, items }] }).rooms[0].items;
  assert.deepEqual(saved.map((i) => i.own.kind), ["sofa", "bed", undefined, "storage"]);
  assert.throws(() => validateHome({ name: "Flat", rooms: [{ id: "r1", ...r, items: [{ ...items[0], own: { ...items[0].own, kind: "piano" } }] }] }), /unknown kind/);
});
