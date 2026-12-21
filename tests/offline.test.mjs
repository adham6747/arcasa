// The app must start with no connection: every file it loads is on its own origin and in the offline list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const shell = async () => {
  const sw = await readFile(join(pub, "sw.js"), "utf8");
  const list = sw.match(/const SHELL = \[([\s\S]*?)\];/);
  assert.ok(list, "sw.js has a SHELL list");
  return new Set([...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]));
};

test("every script the app imports is saved for offline use", async () => {
  const saved = await shell();
  for (const f of await readdir(join(pub, "js"))) {
    if (f.endsWith(".js")) assert.ok(saved.has(`/js/${f}`), `/js/${f} is missing from SHELL in sw.js`);
  }
});

test("every file in the offline list exists", async () => {
  for (const u of await shell()) {
    if (u === "/") continue;
    await assert.doesNotReject(readFile(join(pub, u)), `${u} is in SHELL but not in public/`);
  }
});

test("the page loads no scripts from other sites", async () => {
  const html = await readFile(join(pub, "index.html"), "utf8");
  const saved = await shell();
  for (const [, src] of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    assert.ok(src.startsWith("/"), `${src} is loaded from another site, so it fails offline and inside the iPhone app`);
    assert.ok(saved.has(src), `${src} is missing from SHELL in sw.js`);
  }
});
