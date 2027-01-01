// Every word the app shows has its English and its Arabic text (public/js/i18n.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hasBoth } from "../public/js/i18n.js";

const read = (f) => readFile(new URL("../public/" + f, import.meta.url), "utf8");

test("every data-i18n key in the page has both languages", async () => {
  const html = await read("index.html"), keys = new Set();
  for (const [, k] of html.matchAll(/data-i18n="([\w]+)"/g)) keys.add(k);
  for (const [, pairs] of html.matchAll(/data-i18n-attr="([^"]+)"/g)) for (const p of pairs.split(",")) keys.add(p.split(":")[1].trim());
  assert.ok(keys.size > 50);
  const missing = [...keys].filter((k) => !hasBoth(k));
  assert.deepEqual(missing, [], "keys without both languages");
});

test("every t(\"key\") the app calls by name has both languages", async () => {
  const src = await read("js/app.js"), keys = new Set();
  for (const [, k] of src.matchAll(/\bt\("(\w+)"/g)) keys.add(k);
  assert.ok(keys.size > 100);
  const missing = [...keys].filter((k) => !hasBoth(k));
  assert.deepEqual(missing, [], "keys without both languages");
});
