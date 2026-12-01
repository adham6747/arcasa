// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOG, CATS, STYLES } from "../public/js/catalog.js";
import { MODEL_TYPES } from "../public/js/models.js";

test("every catalog piece names a model that exists", () => {
  const missing = CATALOG.filter((p) => !MODEL_TYPES.includes(p.model)).map((p) => `${p.id} → ${p.model}`);
  assert.deepEqual(missing, []);
});

test("catalog rows are complete and within sensible sizes", () => {
  const ids = new Set();
  for (const p of CATALOG) {
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`); ids.add(p.id);
    assert.ok(CATS[p.cat], `${p.id}: unknown category ${p.cat}`);
    assert.ok(STYLES[p.style], `${p.id}: unknown style ${p.style}`);
    assert.match(p.color, /^#[0-9a-f]{6}$/, `${p.id}: colour`);
    for (const k of ["w", "d", "h", "price"]) assert.ok(Number.isFinite(p[k]) && p[k] > 0, `${p.id}: ${k}`);
    assert.ok(p.w <= 600 && p.d <= 600 && p.h <= 300, `${p.id}: size`);
  }
});
