// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";
import { sampleHome } from "../public/js/sample.js";

function memoryStore() {
  const m = new Map();
  return {
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null; },
    async setJSON(k, v) { m.set(k, structuredClone(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }; },
  };
}

function client() {
  const app = createApp({ store: memoryStore(), getSecret: async () => "test-secret" });
  let token = null;
  const call = async (method, path, body, auth = true) => {
    const headers = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (auth && token) headers.authorization = "Bearer " + token;
    const res = await app(new Request("http://localhost/api" + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };
  return { call, setToken: (t) => (token = t) };
}

test("health and catalog", async () => {
  const { call } = client();
  assert.equal((await call("GET", "/health")).body.ok, true);
  const cat = await call("GET", "/catalog?style=arabic");
  assert.ok(cat.body.items.length > 0);
  assert.ok(cat.body.items.every((p) => p.style === "arabic"));
  const sim = await call("GET", "/catalog/s1/similar");
  assert.ok(sim.body.cheaper.every((q) => q.price < 2450 && q.cat === "sofa"));
  assert.equal((await call("GET", "/catalog/nope/similar")).status, 404);
});

test("signup, login and session", async () => {
  const c = client();
  assert.equal((await c.call("POST", "/auth/signup", { email: "bad", password: "12345678" })).status, 400);
  assert.equal((await c.call("POST", "/auth/signup", { email: "a@b.co", password: "short" })).status, 400);
  const s = await c.call("POST", "/auth/signup", { email: "Adham@Example.com", password: "correct horse", name: "Adham" });
  assert.equal(s.status, 201);
  assert.equal(s.body.user.email, "adham@example.com");
  assert.equal(s.body.user.hash, undefined);
  assert.equal((await c.call("POST", "/auth/signup", { email: "adham@example.com", password: "another one" })).status, 409);
  assert.equal((await c.call("POST", "/auth/login", { email: "adham@example.com", password: "wrong pass" })).status, 401);
  const l = await c.call("POST", "/auth/login", { email: "ADHAM@example.com", password: "correct horse" });
  assert.equal(l.status, 200);
  assert.equal((await c.call("GET", "/me")).status, 401);
  c.setToken(l.body.token);
  assert.equal((await c.call("GET", "/me")).body.user.name, "Adham");
  c.setToken(l.body.token.slice(0, -2) + "xx");
  assert.equal((await c.call("GET", "/me")).status, 401);
});

test("homes: create, list, update with versions, share, delete", async () => {
  const c = client();
  const s = await c.call("POST", "/auth/signup", { email: "h@x.io", password: "password1" });
  c.setToken(s.body.token);

  const created = await c.call("POST", "/homes", sampleHome());
  assert.equal(created.status, 201);
  const home = created.body.home;
  assert.equal(home.version, 1);
  assert.equal(home.rooms.length, 3);
  assert.equal(home.nameAr, "شقة بغرفة نوم، أبراج بحيرات جميرا");

  const list = await c.call("GET", "/homes");
  assert.equal(list.body.homes.length, 1);
  assert.equal(list.body.homes[0].items, 8);
  assert.equal(list.body.homes[0].issues, 0);

  home.name = "Renamed flat";
  const up = await c.call("PUT", "/homes/" + home.id, home);
  assert.equal(up.status, 200);
  assert.equal(up.body.home.version, 2);

  const stale = await c.call("PUT", "/homes/" + home.id, { ...home, version: 1 });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.home.name, "Renamed flat");

  const badRoom = structuredClone(up.body.home);
  badRoom.rooms[0].doors[0].off = 9999;
  assert.equal((await c.call("PUT", "/homes/" + home.id, badRoom)).status, 400);

  const sh = await c.call("POST", `/homes/${home.id}/share`);
  assert.ok(sh.body.token);
  const pub = await c.call("GET", "/share/" + sh.body.token, undefined, false);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.home.readOnly, true);
  assert.equal(pub.body.home.shareToken, undefined);

  // Client edits must not wipe the share token.
  const again = await c.call("PUT", "/homes/" + home.id, { ...up.body.home, shareToken: null });
  assert.equal(again.status, 200);
  assert.equal((await c.call("GET", "/share/" + sh.body.token, undefined, false)).status, 200);

  await c.call("DELETE", `/homes/${home.id}/share`);
  assert.equal((await c.call("GET", "/share/" + sh.body.token, undefined, false)).status, 404);

  assert.equal((await c.call("DELETE", "/homes/" + home.id)).status, 200);
  assert.equal((await c.call("GET", "/homes/" + home.id)).status, 404);
});

test("users cannot see each other's homes", async () => {
  const a = client();
  const sa = await a.call("POST", "/auth/signup", { email: "a@x.io", password: "password1" });
  a.setToken(sa.body.token);
  const h = (await a.call("POST", "/homes", sampleHome())).body.home;
  const sb = await a.call("POST", "/auth/signup", { email: "b@x.io", password: "password1" });
  a.setToken(sb.body.token);
  assert.equal((await a.call("GET", "/homes/" + h.id)).status, 404);
  assert.equal((await a.call("GET", "/homes")).body.homes.length, 0);
});

test("account deletion removes the user, homes and share links", async () => {
  const c = client();
  const s = await c.call("POST", "/auth/signup", { email: "gone@x.io", password: "password1" });
  c.setToken(s.body.token);
  const h = (await c.call("POST", "/homes", sampleHome())).body.home;
  const share = (await c.call("POST", `/homes/${h.id}/share`)).body.token;

  assert.equal((await c.call("DELETE", "/me", { password: "wrong one" })).status, 403);
  assert.equal((await c.call("DELETE", "/me", {})).status, 403);
  assert.equal((await c.call("GET", "/me")).status, 200);

  assert.equal((await c.call("DELETE", "/me", { password: "password1" })).status, 200);
  assert.equal((await c.call("GET", "/me")).status, 401);
  assert.equal((await c.call("GET", "/share/" + share, undefined, false)).status, 404);
  assert.equal((await c.call("POST", "/auth/login", { email: "gone@x.io", password: "password1" }, false)).status, 401);
  // The same email can sign up again afterwards.
  assert.equal((await c.call("POST", "/auth/signup", { email: "gone@x.io", password: "password2" }, false)).status, 201);
});

test("CORS: the iOS app origin is allowed, other origins are not", async () => {
  const app = createApp({ store: memoryStore(), getSecret: async () => "test-secret" });
  const pre = await app(new Request("http://localhost/api/homes", { method: "OPTIONS", headers: { origin: "capacitor://localhost" } }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "capacitor://localhost");
  assert.match(pre.headers.get("access-control-allow-headers"), /authorization/);

  const get = await app(new Request("http://localhost/api/health", { headers: { origin: "capacitor://localhost" } }));
  assert.equal(get.headers.get("access-control-allow-origin"), "capacitor://localhost");

  const evil = await app(new Request("http://localhost/api/health", { headers: { origin: "https://evil.example" } }));
  assert.equal(evil.headers.get("access-control-allow-origin"), null);
  assert.equal((await app(new Request("http://localhost/api/homes", { method: "OPTIONS", headers: { origin: "https://evil.example" } }))).status, 403);
});

test("fit check flags overlaps, walls and doors", async () => {
  const { call } = client();
  const room = { id: "r", name: "Box", w: 300, d: 300, doors: [{ wall: "S", off: 0, w: 90 }], windows: [],
    items: [{ u: "a", sku: "c1", x: 10, y: 10, rot: 0 }, { u: "b", sku: "c1", x: 50, y: 50, rot: 0 }, { u: "c", sku: "w5", x: 260, y: 100, rot: 0 }, { u: "d", sku: "c3", x: 5, y: 225, rot: 0 }] };
  const r = await call("POST", "/fit", { room });
  const byId = Object.fromEntries(r.body.items.map((i) => [i.u, i.issues.map((x) => x.msg).join("|")]));
  assert.match(byId.a, /Overlaps/);
  assert.match(byId.c, /wall/);
  assert.match(byId.d, /door/);
});

test("pieces keep all four facings; other angles snap to the nearest quarter turn", async () => {
  const { validateHome } = await import("../server/validate.mjs");
  const home = sampleHome("en");
  const angles = [0, 90, 180, 270, 360, -90, 100, "270", undefined, "x"];
  const room = home.rooms[0];
  room.items = angles.map((rot, i) => ({ u: "p" + i, sku: "s1", x: 0, y: 0, rot }));
  const out = validateHome(home).rooms[0].items.map((i) => i.rot);
  assert.deepEqual(out, [0, 90, 180, 270, 0, 270, 90, 270, 0, 0]);
});
