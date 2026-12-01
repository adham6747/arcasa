// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { finishFromPixels, findPiece, dropBackdrop } from "../public/js/finish.js";

/** An RGBA image w x h filled by fn(x, y) -> [r, g, b] (alpha 255). */
function image(w, h, fn) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = fn(x, y); d.set([r, g, b, 255], (y * w + x) * 4); }
  return d;
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test("a plain colour comes back as itself", () => {
  const { color, pixels } = finishFromPixels(image(32, 32, () => [58, 107, 111]), 32, 32);
  assert.equal(color, "#3a6b6f");
  assert.ok(near([...pixels.slice(0, 3)], [58, 107, 111], 1));
});

test("shadows and highlights don't change the colour", () => {
  // Velvet-green fabric with a dark seam and a bright glint across it.
  const d = image(40, 40, (x) => (x < 4 ? [10, 12, 10] : x > 36 ? [250, 250, 250] : [63, 107, 111]));
  assert.ok(near(rgb(finishFromPixels(d, 40, 40).color), [63, 107, 111], 2));
});

test("lighting falling across the photo is taken out of the texture", () => {
  // A weave (alternating stripes) lit brightly on the left and dimly on the right.
  const w = 96, h = 96;
  const d = image(w, h, (x, y) => { const light = 1.3 - (0.6 * x) / w, v = ((x >> 1) + (y >> 1)) % 2 ? 150 : 120; return [v * light, v * 0.8 * light, v * 0.6 * light]; });
  const { pixels } = finishFromPixels(d, w, h);
  const bright = (x0) => { let s = 0, n = 0; for (let y = 20; y < 76; y++) for (let x = x0; x < x0 + 16; x++) { s += pixels[(y * w + x) * 4]; n++; } return s / n; };
  const before = (x0) => { let s = 0, n = 0; for (let y = 20; y < 76; y++) for (let x = x0; x < x0 + 16; x++) { s += d[(y * w + x) * 4]; n++; } return s / n; };
  // Left was about 1.6 times brighter than right before; after, they are within 10% of each other.
  assert.ok(before(8) / before(72) > 1.4);
  assert.ok(Math.abs(bright(8) / bright(72) - 1) < 0.1);
  // The weave itself survives: neighbouring stripes still differ.
  const at = (x, y) => pixels[(y * w + x) * 4];
  assert.ok(Math.abs(at(48, 48) - at(50, 48)) > 10);
});

test("a rug keeps its pattern as photographed", () => {
  const d = image(20, 10, (x) => (x < 10 ? [200, 40, 30] : [30, 40, 120]));
  const { pixels } = finishFromPixels(d, 20, 10, { flatten: false });
  assert.deepEqual([...pixels.slice(0, 4)], [200, 40, 30, 255]);
  assert.deepEqual([...pixels.slice(19 * 4, 19 * 4 + 4)], [30, 40, 120, 255]);
});

test("transparent pixels are not part of the piece", () => {
  const d = image(10, 10, () => [200, 100, 50]);
  for (let i = 0; i < 50; i++) d.set([0, 0, 0, 0], i * 4);
  assert.equal(finishFromPixels(d, 10, 10).color, "#c86432");
});

test("finds the piece on a shop photo's plain backdrop", () => {
  // A sofa-shaped block on white, off to the right.
  const w = 200, h = 120;
  const d = image(w, h, (x, y) => (x >= 100 && x < 180 && y >= 40 && y < 100 ? [90, 110, 120] : [252, 252, 250]));
  const p = findPiece(d, w, h);
  assert.ok(p);
  assert.ok(Math.abs(p.cx - 0.7) < 0.03 && Math.abs(p.cy - 0.58) < 0.03);
  assert.ok(Math.abs(p.w - 0.4) < 0.03 && Math.abs(p.h - 0.5) < 0.03);
  assert.deepEqual(p.bg, [252, 252, 250]);
});

test("a close-up with no backdrop is left to the person", () => {
  const d = image(100, 100, (x, y) => ((x * 7 + y * 13) % 50 > 25 ? [120, 80, 50] : [90, 60, 40]));
  assert.equal(findPiece(d, 100, 100), null);
});

test("a sample straying onto the backdrop still reads the piece", () => {
  // A third of the sample is the shop's white backdrop.
  const d = image(30, 30, (x) => (x < 10 ? [252, 252, 250] : [63, 107, 111]));
  assert.equal(dropBackdrop(d, [252, 252, 250]), 300);
  assert.ok(near(rgb(finishFromPixels(d, 30, 30).color), [63, 107, 111], 1));
});

test("a white piece on a white backdrop is kept", () => {
  const d = image(30, 30, (x, y) => ((x + y) % 7 ? [245, 244, 240] : [228, 226, 220]));
  assert.equal(dropBackdrop(d, [250, 250, 248]), 0);
  assert.ok(near(rgb(finishFromPixels(d, 30, 30).color), [243, 242, 238], 4));
});
