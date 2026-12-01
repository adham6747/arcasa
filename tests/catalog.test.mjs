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

test("colour options start with the catalog colour and are distinct", async () => {
  const { colorOption } = await import("../public/js/catalog.js");
  const withColours = CATALOG.filter((p) => p.colors);
  assert.deepEqual(withColours.map((p) => p.id), ["s1", "s2", "a2", "b2", "r1"]);
  for (const p of withColours) {
    assert.equal(p.colors[0].hex, p.color, `${p.id}: first colour is the catalog colour`);
    assert.equal(new Set(p.colors.map((c) => c.hex)).size, p.colors.length, `${p.id}: distinct colours`);
    for (const c of p.colors) { assert.match(c.hex, /^#[0-9a-f]{6}$/); assert.ok(c.name); assert.equal(colorOption(p, c.hex.toUpperCase()), c); }
  }
  assert.equal(colorOption(CATALOG.find((p) => p.id === "s1"), "#123456"), null);
  assert.equal(colorOption(CATALOG.find((p) => p.id === "c1"), "#b98a55"), null);
});

test("every category has pieces, and balcony pieces are their own category", () => {
  for (const c of Object.keys(CATS)) assert.ok(CATALOG.some((p) => p.cat === c), `no pieces in ${c}`);
  assert.deepEqual(CATALOG.filter((p) => p.cat === "outdoor").map((p) => p.id), ["o1", "o2", "o3"]);
});

test("every piece, category and colour has an Arabic name", async () => {
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../public/js/i18n.js", import.meta.url), "utf8");
  const block = (name) => src.slice(src.indexOf(`const ${name} = {`), src.indexOf("};", src.indexOf(`const ${name} = {`)));
  const names = block("NAME_AR"), cats = block("CAT_AR"), colours = block("COLOUR_AR");
  for (const p of CATALOG) assert.ok(names.includes(` ${p.id}: "`), `NAME_AR.${p.id}`);
  for (const c of Object.keys(CATS)) assert.ok(cats.includes(` ${c}: "`), `CAT_AR.${c}`);
  for (const c of CATALOG.flatMap((p) => p.colors || [])) assert.ok(colours.includes(`"${c.name}":`) || colours.includes(` ${c.name}:`), `COLOUR_AR ${c.name}`);
});
