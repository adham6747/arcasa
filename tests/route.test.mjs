// Addresses for the app's screens (public/js/route.js): each screen has one, and each address opens its screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { routePath, parseRoute } from "../public/js/route.js";

test("each screen has its address", () => {
  assert.equal(routePath({ view: "start" }), "/");
  assert.equal(routePath(null), "/");
  assert.equal(routePath({ view: "home", id: "h1", room: "r9", tab: "plan" }), "/home/h1/r9/plan");
  assert.equal(routePath({ view: "home", id: "h1", room: "r9", tab: "cat" }), "/home/h1/r9/furniture");
  assert.equal(routePath({ view: "home", id: "h1", room: "r9", tab: "list" }), "/home/h1/r9/list");
  assert.equal(routePath({ view: "home", id: "h1", room: "r9", tab: "rooms" }), "/home/h1/r9/rooms");
  assert.equal(routePath({ view: "home", id: "h1", room: null, tab: "rooms" }), "/home/h1", "a home with no rooms yet");
  assert.equal(routePath({ view: "home", id: "h1", room: null, tab: "cat" }), "/home/h1/furniture");
});

test("each address opens its screen", () => {
  assert.deepEqual(parseRoute("/"), { view: "start" });
  assert.deepEqual(parseRoute("/home/h1"), { view: "home", id: "h1", room: null, tab: "rooms" });
  assert.deepEqual(parseRoute("/home/h1/"), { view: "home", id: "h1", room: null, tab: "rooms" });
  assert.deepEqual(parseRoute("/home/h1/list"), { view: "home", id: "h1", room: null, tab: "list" });
  assert.deepEqual(parseRoute("/home/h1/r9"), { view: "home", id: "h1", room: "r9", tab: "rooms" });
  assert.deepEqual(parseRoute("/home/h1/r9/furniture"), { view: "home", id: "h1", room: "r9", tab: "cat" });
  assert.deepEqual(parseRoute("/home/h1/r9/nonsense"), { view: "home", id: "h1", room: "r9", tab: "rooms" });
});

test("anything else is the start", () => {
  for (const p of ["", "/home", "/home/", "/homes", "/home/a/b/c/d", "/privacy", "/home/%E0%A4%A", "/share/x"]) assert.deepEqual(parseRoute(p), { view: "start" }, p);
});

test("a screen survives the round trip, whatever its ids hold", () => {
  const screens = [
    { view: "home", id: "aZ0_-9xY8w7v", room: "r0123456789abcdef", tab: "plan" },
    { view: "home", id: "g1", room: "غرفة 1/2", tab: "list" },
    { view: "home", id: "a b", room: null, tab: "cat" },
    { view: "home", id: "h", room: null, tab: "rooms" },
  ];
  for (const s of screens) assert.deepEqual(parseRoute(routePath(s)), s, routePath(s));
});

test("a refresh on any home address gets the app, on Netlify and on the local server", async () => {
  const toml = await readFile(new URL("../netlify.toml", import.meta.url), "utf8");
  assert.match(toml, /from = "\/home\/\*"\s+to = "\/index\.html"\s+status = 200/);
  const local = await readFile(new URL("../scripts/local-server.mjs", import.meta.url), "utf8");
  assert.match(local, /path\.startsWith\("home\/"\)/);
});
