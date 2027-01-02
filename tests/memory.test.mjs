// Memory and start-up speed (docs/ANIMATIONS.md section 4): three.js loads on first need, the finish preview frees
// its WebGL context, shadows redraw only on change, and the photo texture cache is smaller.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), "utf8");

// A stand-in page: scripts "load" on the next tick, or fail when told to.
const added = [];
let failNext = false;
globalThis.window = {};
globalThis.document = {
  createElement: () => ({ remove() { this.gone = true; } }),
  head: {
    append(s) {
      added.push(s);
      setTimeout(() => {
        if (failNext) { failNext = false; s.onerror(); } else { window.THREE = { REVISION: "128" }; s.onload(); }
      }, 0);
    },
  },
};
const { needThree } = await import("../public/js/three-load.js");

test("three.js loads once on first need, and tries again after a failure", async () => {
  failNext = true;
  assert.equal(await needThree(), false, "offline on a first visit: false");
  assert.equal(added[0].gone, true, "the failed script is removed");
  const a = needThree(), b = needThree();
  assert.equal(a, b, "two calls while loading share one load");
  assert.equal(await a, true);
  assert.equal(added.length, 2, "one retry, one script");
  assert.equal(added[1].src, "/vendor/three.min.js");
  assert.equal(await needThree(), true);
  assert.equal(added.length, 2, "already there: nothing more is added");
});

test("the page no longer loads three.js up front, and the offline copy stays", () => {
  assert.doesNotMatch(read("index.html"), /<script[^>]+three\.min\.js/);
  const sw = read("sw.js");
  assert.match(sw, /"\/vendor\/three\.min\.js"/);
  assert.match(sw, /"\/js\/three-load\.js"/);
});

test("every way into 3D, the scanner and AR waits for three.js", () => {
  for (const f of ["js/app.js", "js/finishdlg.js", "js/preview.js", "js/xrsession.js", "js/measuretools.js"]) {
    assert.match(read(f), /import \{ needThree \} from "\.\/three-load\.js";/, f);
  }
  const app = read("js/app.js");
  assert.match(app, /function setView\(v\) \{\n  if \(v !== "2d" && !window\.THREE\)/, "the 3D and Walk buttons load it first");
  assert.match(app, /await needThree\(\);[^\n]*\n  openScanner\(/, "the camera scanner loads it first");
  assert.match(read("js/xrsession.js"), /await needThree\(\)\) && window\.THREE/, "AR loads it after asking for the session");
});

test("the finish preview frees its WebGL context when the dialog closes", () => {
  const f = read("js/finishdlg.js");
  assert.match(f, /function closed\(\) \{[\s\S]*?freePreview\(\);[\s\S]*?\n\}/);
  assert.match(f, /PV\.r\.dispose\(\); PV\.r\.forceContextLoss\(\);/);
});

test("the 3D view redraws shadows only on change, and draws lighter while moving", () => {
  const app = read("js/app.js");
  assert.match(app, /shadowMap\.autoUpdate = false/);
  assert.match(app, /addLights\(T\.scene, \{ shadowSize: 1024 \}\)/);
  assert.ok((app.match(/shadowMap\.needsUpdate = true/g) || []).length >= 3, "build, a piece moving, walls changing");
  assert.match(app, /T\.r\.setPixelRatio\(1\.25\)/);
  assert.ok((app.match(/moving\(\); draw3D\(\)/g) || []).length >= 5, "orbit, pinch, drag, wheel, look, walk");
});

test("fewer photo textures are kept, and off-screen cards aren't drawn", () => {
  const m = read("js/models.js");
  assert.match(m, /PHOTO\.size > 24/);
  assert.match(m, /visibilitychange/);
  assert.match(read("css/app.css"), /\.prod,\.idea\{content-visibility:auto;contain-intrinsic-block-size:auto 300px\}/);
});
