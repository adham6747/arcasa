// The animations in docs/ANIMATIONS.md section 2: what they may animate, how long, and that reduced motion and a
// hidden app stop them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), "utf8");
const css = read("css/app.css"), app = read("js/app.js");
const keyframes = [...css.matchAll(/@keyframes ([\w-]+)\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map(([, name, body]) => ({ name, body }));

test("keyframes animate only transform, opacity, stroke-dashoffset (and the tick's clip)", () => {
  assert.ok(keyframes.length >= 15);
  for (const { name, body } of keyframes) {
    for (const [, prop] of body.matchAll(/([a-z-]+)\s*:/g)) {
      const ok = ["transform", "opacity", "stroke-dashoffset"].includes(prop) || (name === "tick" && prop === "clip-path");
      assert.ok(ok, `@keyframes ${name} animates ${prop}`);
    }
  }
});

test("the tab bar has one sliding dot, placed by --ti and mirrored in Arabic", () => {
  assert.doesNotMatch(css, /\.tabbar button::after/);
  assert.match(css, /\.tabbar::before\{[^}]*transform:translateX\(calc\(var\(--ti,0\) \* 100%\)\)/);
  assert.match(css, /\[dir="rtl"\] \.tabbar::before\{[^}]*translateX\(calc\(var\(--ti,0\) \* -100%\)\)/);
  assert.match(css, /\.tabbar\.slides::before\{transition:transform \.2s var\(--ease\)\}/);
  assert.match(app, /tb\.style\.setProperty\("--ti"/);
});

test("loading is the blue dot breathing, 100% to 45% over 1.6 s, and loops pause in the background", () => {
  assert.match(app, /<span class="loaddot" aria-hidden="true"><\/span>/);
  assert.doesNotMatch(css, /\.loadbar/);
  assert.match(css, /@keyframes breathe\{0%,100%\{opacity:1\}50%\{opacity:\.45\}\}/);
  assert.match(css, /\.loaddot\{[^}]*animation:breathe 1\.6s ease-in-out infinite/);
  assert.match(css, /\.app-hidden \*[^{]*\{animation-play-state:paused!important\}/);
  assert.match(app, /classList\.toggle\("app-hidden", document\.visibilityState === "hidden"\)/);
});

test("fit answers back: the tick draws, tight nudges twice, too big pulses twice", () => {
  assert.match(css, /\.fit\.now:not\(\.tight\):not\(\.big\)::before\{animation:tick \.2s/);
  assert.match(css, /\.fit\.tight\.now\{animation:nudge \.12s ease-in-out var\(--fxd,0ms\) 2\}/);
  assert.match(css, /#plan \.pulse\{opacity:0;animation:pulse2 \.3s ease-in-out 2/);
  assert.match(app, /Mid-drag the check waits/, "pieces passed over while dragging don't pulse");
});

test("pieces lift, land and drop in within 200 ms, carrying on across redraws", () => {
  assert.match(css, /#plan \.pc\.lift\{transform:scale\(1\.02\)\}/);
  assert.match(css, /@keyframes land\{from\{transform:scale\(1\.02\)\}to\{transform:none\}\}/);
  assert.match(css, /@keyframes place\{from\{opacity:0;transform:scale\(1\.03\)\}/);
  assert.match(app, /animation-delay:-\$\{fx\.delay\}ms/);
});

test("screens cross-fade only for taps, and the theme opens as a circle, never under reduced motion", () => {
  assert.match(app, /function crossFade\(update\) \{\n  if \(!document\.startViewTransition \|\| calm\(\)/);
  assert.match(app, /\.tabbar"\)\.addEventListener\("click", \(e\) => \{[^\n]*crossFade\(/);
  assert.doesNotMatch(app.replace(/function crossFade[\s\S]*?\n\}/, ""), /function setMTab[\s\S]{0,400}startViewTransition/);
  assert.match(css, /::view-transition-old\(root\),::view-transition-new\(root\)\{animation-duration:\.32s/);
  assert.match(app, /pseudoElement: "::view-transition-new\(root\)"/);
  assert.match(app, /if \(next === html\.dataset\.theme \|\| !document\.startViewTransition \|\| calm\(\)\) return pick\(\);/);
});

test("every script-driven animation checks reduced motion itself (CSS can't reach it)", () => {
  assert.match(app, /const bump = \(el\) => \{ if \(el && el\.animate && !calm\(\)\)/);
  assert.match(app, /function riseWalls\(\) \{\n  if \(calm\(\) \|\| !T\.walls\) return;/);
  assert.match(read("js/scanner.js"), /const lock = \(o\) => \{ if \(window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return;/);
});

test("a new room's walls rise once, over 600 ms, and the 3D view goes back to drawing on change", () => {
  assert.match(app, /U\.rise = id;/);
  assert.match(app, /if \(U\.rise === r\.id && !U\.walk\) \{ U\.rise = null; riseWalls\(\); \}/);
  assert.match(app, /const u = Math\.min\(1, \(now - t0\) \/ 600\);/);
  assert.match(app, /if \(u < 1\) requestAnimationFrame\(step\);/);
});

test("dialogs close with the reverse, faster, only where the browser can keep them up meanwhile", () => {
  assert.match(css, /@supports \(overlay:auto\)\{\r?\n  dialog:not\(\[open\]\)\{opacity:0;transform:translateY\(20px\);transition:opacity \.2s/);
});
