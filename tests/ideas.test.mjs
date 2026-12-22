// Room ideas are real plans: every piece exists, fits, and blocks no door. Every catalog piece has its photo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { IDEAS, ideaRoom } from "../public/js/ideas.js";
import { CATALOG, CAT } from "../public/js/catalog.js";
import { issues } from "../public/js/geometry.js";

const img = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "img");

for (const o of IDEAS) test(`idea room ${o.id} fits and has its photo`, async () => {
  const r = ideaRoom(o);
  for (const i of r.items) {
    assert.ok(CAT[i.sku], `${i.sku} is in the catalog`);
    assert.deepEqual(issues(r, i), [], `${i.sku} in ${o.id}`);
    if (i.finish) assert.ok(CAT[i.sku].colors.some((c) => c.hex === i.finish.color), `${i.sku} comes in ${i.finish.color}`);
  }
  await access(join(img, "rooms", `${o.id}.webp`));
});

test("every catalog piece has a photo in each colour, and L pieces on each side", async () => {
  for (const p of CATALOG) {
    await access(join(img, "products", `${p.id}.webp`));
    for (const c of p.colors || []) if (c.hex.toLowerCase() !== p.color.toLowerCase()) await access(join(img, "products", `${p.id}_${c.hex.slice(1).toLowerCase()}.webp`));
    if (p.side) await access(join(img, "products", `${p.id}_${p.side === "left" ? "right" : "left"}.webp`));
  }
});
