// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { roomType, ROOM_TYPES } from "../public/js/geometry.js";
import { validateHome } from "../server/validate.mjs";
import { sampleHome } from "../public/js/sample.js";

test("a room's chosen type wins over its name", () => {
  assert.equal(roomType({ name: "Bedroom", type: "study" }), "study");
});

test("rooms without a type get one from their name, in English or Arabic", () => {
  const cases = {
    "Living room": "living", "Lounge": "living", "غرفة المعيشة": "living", "الصالة": "living",
    "Bedroom": "bedroom", "Master bedroom": "bedroom", "Guest room": "bedroom", "غرفة النوم": "bedroom",
    "Kids' bedroom": "kids", "Nursery": "kids", "غرفة الأطفال": "kids",
    "Dining room": "dining", "غرفة الطعام": "dining", "Living and dining": "living",
    "Study": "study", "Home office": "study", "المكتب": "study",
    "Majlis": "majlis", "المجلس": "majlis",
    "Balcony": "balcony", "Terrace 2": "balcony", "الشرفة": "balcony", "بلكونة": "balcony",
    "Storeroom": "other", "": "other",
  };
  for (const [name, type] of Object.entries(cases)) assert.equal(roomType({ name }), type, name);
  assert.equal(roomType({ name: "Bedroom", type: "nonsense" }), "bedroom");
});

test("the server keeps a valid room type, refuses an unknown one, and allows none", () => {
  const home = sampleHome("en");
  assert.deepEqual(validateHome(home).rooms.map((r) => r.type), ["living", "bedroom", "study"]);
  for (const t of Object.keys(ROOM_TYPES)) { home.rooms[0].type = t; assert.equal(validateHome(home).rooms[0].type, t); }
  delete home.rooms[0].type;
  assert.equal("type" in validateHome(home).rooms[0], false);
  for (const t of ["garage", "", 3, "__proto__", "toString"]) {
    home.rooms[0].type = t;
    assert.throws(() => validateHome(home), /room type is not valid/, String(t));
  }
});
