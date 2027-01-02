// White and Black (docs/whitemode.md): Auto follows the phone, every colour has a value in both, and no navy is left.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { resolveTheme, themeChoice, THEMES } from "../public/js/theme.js";

const read = (f) => readFile(new URL("../" + f, import.meta.url), "utf8");
const props = (block) => new Set([...block.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));

test("Auto is Black when the phone is dark and White otherwise; White and Black stay put", () => {
  assert.equal(resolveTheme("auto", true), "black");
  assert.equal(resolveTheme("auto", false), "white");
  assert.equal(resolveTheme("white", true), "white");
  assert.equal(resolveTheme("black", false), "black");
  assert.equal(resolveTheme("nonsense", false), "white");
  assert.deepEqual(THEMES, ["auto", "white", "black"]);
  assert.equal(themeChoice(), "auto"); // no storage here: the default
});

test("every colour White sets, Black sets too, and Black sets nothing White lacks", async () => {
  const css = await read("public/css/app.css");
  const white = css.match(/\n:root\{([\s\S]*?)\n\}/)[1];
  const black = css.match(/:root\[data-theme="black"\]\{([\s\S]*?)\n\}/)[1];
  const w = props(white), b = props(black);
  // Type, spacing and motion don't change, and the camera, AR and walk screens are dark in both.
  const same = /^--(font|fs-|r$|r-l|pad|tab-h|ease|dark)/;
  const missing = [...w].filter((p) => !same.test(p) && !b.has(p));
  assert.deepEqual(missing, [], "colours with no Black value");
  assert.deepEqual([...b].filter((p) => !w.has(p)), [], "Black colours with no White value");
  assert.match(black, /color-scheme:dark/);
});

test("Black is for screens only: the layout sheet always prints White", async () => {
  const css = await read("public/css/app.css");
  assert.match(css, /@media screen\{\s*:root\[data-theme="black"\]\{/);
});

test("no navy is left in the app, its scripts or its native screens", async () => {
  const files = ["public/css/app.css", "public/index.html"];
  for (const f of await readdir(new URL("../public/js/", import.meta.url))) if (f.endsWith(".js")) files.push("public/js/" + f);
  for (const f of await readdir(new URL("../ios/App/App/", import.meta.url))) if (f.endsWith(".swift")) files.push("ios/App/App/" + f);
  for (const f of files) {
    const s = await read(f);
    assert.doesNotMatch(s, /#1E2A4A|#9DB2E6|rgba\(30,42,74|rgba\(23,28,40|0\.616, green: 0\.698/i, f);
  }
});

test("the page sets its appearance before the stylesheet paints, and Account offers all three", async () => {
  const html = await read("public/index.html");
  const script = html.indexOf('localStorage.getItem("arcasa.theme")'), sheet = html.indexOf('href="/css/app.css"');
  assert.ok(script > 0 && script < sheet, "the theme is set before the stylesheet");
  for (const t of THEMES) assert.match(html, new RegExp(`data-theme-pick="${t}"`));
  const sw = await read("public/sw.js");
  assert.match(sw, /"\/js\/theme\.js"/, "theme.js works offline");
});

test("the iPhone app registers Appearance, so its status bar follows", async () => {
  const swift = await read("ios/App/App/MainViewController.swift");
  assert.match(swift, /registerPluginInstance\(AppearancePlugin\(\)\)/);
  assert.match(swift, /jsName = "Appearance"/);
  assert.match(swift, /case "white": return \.light/);
  assert.match(swift, /case "black": return \.dark/);
  // A forced Light in Info.plist would pin the web page to light, so Auto could never turn Black on the iPhone.
  const plist = await read("ios/App/App/Info.plist");
  assert.doesNotMatch(plist, /UIUserInterfaceStyle/);
});
