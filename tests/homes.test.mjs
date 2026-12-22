// Saving homes (public/js/homes.js) against the real API: nothing the user did may be lost, and "saved" means saved.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";

/* The browser parts homes.js needs: storage with a size limit, and a network that can be cut or held up. */
const kept = new Map();
let room = Infinity, network = "ok", held = null, app;
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
define("window", {});
define("localStorage", {
  getItem: (k) => (kept.has(k) ? kept.get(k) : null),
  setItem(k, v) {
    const others = [...kept].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
    if (others + v.length > room) throw new Error("QuotaExceededError");
    kept.set(k, v);
  },
  removeItem: (k) => kept.delete(k),
});
define("fetch", async (url, opts) => {
  if (network === "offline") throw new TypeError("Failed to fetch");
  if (held) await held;
  const res = await app(new Request("http://localhost" + url, opts));
  if (network === "answer lost") throw new TypeError("Failed to fetch"); // it arrived, but the reply never did
  return res;
});
const { repo, createSaver, unsaved } = await import("../public/js/homes.js");
const { api, session } = await import("../public/js/api.js");

function memoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null; },
    async setJSON(k, v) { m.set(k, structuredClone(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
  };
}
beforeEach(() => { kept.clear(); room = Infinity; network = "ok"; held = null; app = createApp({ store: memoryStore(), getSecret: async () => "test-secret" }); });

const signUp = async () => { const s = await api("/auth/signup", { method: "POST", body: { email: "h@x.io", password: "password1" } }); session.set({ token: s.token, user: s.user }); };
const flat = (name = "Flat") => ({ name, partner: { on: false, name: "" }, rooms: [] });
/** Saves from another phone or laptop, straight to the API. */
const otherDevice = async (id, change) => { const { home } = await api("/homes/" + id); return (await api("/homes/" + id, { method: "PUT", body: { ...home, ...change } })).home; };
const names = async () => (await api("/homes")).homes.map((h) => h.name).sort();
const saver = () => { const log = []; return { log, ...createSaver({ onSaved: (h, copied) => log.push(copied ? "copied" : "saved"), onFailed: (h, e, waiting) => log.push(waiting ? "waiting" : "lost") }) }; };

test("edits made while a save is running are saved too, even after leaving that home", async () => {
  await signUp();
  const a = await repo.create(flat("A")), b = await repo.create(flat("B")), s = saver();
  let release; held = new Promise((r) => (release = r));
  a.name = "A, first edit"; s.save(a);
  await new Promise((r) => setTimeout(r, 10)); // the first save is on its way
  a.name = "A, second edit"; s.save(a);
  b.name = "B, edited"; s.save(b); // the user has already opened another home
  release(); held = null;
  await s.idle();
  assert.deepEqual(await names(), ["A, second edit", "B, edited"]);
  assert.deepEqual(s.log, ["saved", "saved", "saved"]);
});

test("offline edits wait on the device and are saved when it is back online", async () => {
  await signUp();
  const h = await repo.create(flat()), s = saver();
  network = "offline"; h.name = "Edited offline"; await s.save(h);
  assert.deepEqual(s.log, ["waiting"]);
  assert.ok(unsaved(h.id));
  network = "ok";
  const again = await repo.get(h.id);
  assert.equal(again.name, "Edited offline");
  await s.save(again);
  assert.deepEqual(await names(), ["Edited offline"]);
  assert.ok(!unsaved(h.id));
});

test("offline edits are kept as a second home when another device saved first", async () => {
  await signUp();
  const h = await repo.create(flat("Flat")), s = saver();
  network = "offline"; h.name = "Flat, from my phone"; await s.save(h);
  network = "ok"; await otherDevice(h.id, { name: "Flat, from my laptop" });

  const mine = await repo.get(h.id);
  assert.equal(mine.name, "Flat, from my phone", "opening the home shows the edits made here");
  await s.save(mine);
  assert.deepEqual(s.log, ["waiting", "copied"]);
  assert.deepEqual(await names(), ["Flat, from my laptop", "Flat, from my phone (copy)"]);
  assert.notEqual(mine.id, h.id);
  assert.ok(!unsaved(h.id) && !unsaved(mine.id));

  // Later edits go on in the copy, and never touch the other device's version.
  mine.name = "My version"; await s.save(mine);
  assert.deepEqual(await names(), ["Flat, from my laptop", "My version"]);
});

test("edits stay on the device when the second home can't be created", async () => {
  await signUp();
  const h = await repo.create(flat("Flat")), s = saver();
  for (let i = 1; i < 50; i++) await api("/homes", { method: "POST", body: flat("Other " + i) });
  await otherDevice(h.id, { name: "From my laptop" });
  h.name = "From my phone"; await s.save(h);
  assert.deepEqual(s.log, ["waiting"]);
  assert.equal((await repo.get(h.id)).name, "From my phone");
  await repo.remove((await api("/homes")).homes.find((x) => x.name === "Other 1").id);
  await s.save(h);
  assert.ok((await names()).includes("From my phone (copy)"));
});

test("a save whose answer was lost isn't taken for another device's change", async () => {
  await signUp();
  const h = await repo.create(flat()), s = saver();
  network = "answer lost"; h.name = "First edit"; await s.save(h);
  network = "offline"; h.name = "Second edit"; await s.save(h);
  network = "ok"; await s.save(await repo.get(h.id));
  assert.deepEqual(s.log, ["waiting", "waiting", "saved"]);
  assert.deepEqual(await names(), ["Second edit"]);
});

test("a long home name still fits when its copy is named", async () => {
  await signUp();
  const h = await repo.create(flat("x".repeat(80))), s = saver();
  await otherDevice(h.id, { name: "Laptop" });
  await s.save(h);
  assert.deepEqual(s.log, ["copied"]);
  assert.ok(h.name.length <= 80 && h.name.endsWith("(copy)"));
});

test("a guest's home is only called saved when the device stored it", async () => {
  const h = await repo.create(flat("Before")), s = saver();
  h.name = "Stored"; await s.save(h);
  assert.deepEqual(s.log, ["saved"]);
  room = 0; h.name = "Too big to store"; await s.save(h);
  assert.deepEqual(s.log, ["saved", "lost"]);
  assert.equal((await repo.get(h.id)).name, "Stored");
  room = Infinity; await s.save(h);
  assert.equal((await repo.get(h.id)).name, "Too big to store");
});

test("a new guest home the device had no space for counts as unsaved", async () => {
  room = 0;
  assert.ok(unsaved((await repo.create(flat())).id));
  room = Infinity;
  assert.ok(!unsaved((await repo.create(flat())).id));
});

test("offline edits aren't called saved when the device is full", async () => {
  await signUp();
  const h = await repo.create(flat()), s = saver();
  network = "offline"; room = 0; h.name = "Edited"; await s.save(h);
  assert.deepEqual(s.log, ["lost"]);
});

test("when the session ends, an account's edits wait for the next sign-in and don't become a guest home", async () => {
  await signUp();
  const h = await repo.create(flat()), s = saver();
  session.set(null); h.name = "Edited"; await s.save(h);
  assert.deepEqual(s.log, ["waiting"]);
  assert.deepEqual(await repo.list(), []);
});
