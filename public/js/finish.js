// Photo finishes: the colour and surface texture of a piece, taken from a photo of it.
// Pure pixel maths on RGBA arrays, with no DOM, so the same code runs in the app and in tests.
// The photo itself never leaves the device; only the small sample this produces is saved.

/** A texture sample is TILE px square; a rug's photo keeps its shape, RUG px on its long side. */
export const TILE = 128, RUG = 256;
/** Saved samples are JPEG data URLs no longer than this, and a home keeps at most MAX_PHOTO of them
    (the server checks the same limits). Colour-only finishes have no limit. */
export const MAX_TEX = 40000, MAX_PHOTO = 24;

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i));
const hex = (r, g, b) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
const luma = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

/** The value below which a share q of the histogram lies. */
function quantile(hist, total, q) {
  let acc = 0;
  for (let v = 0; v < hist.length; v++) { acc += hist[v]; if (acc >= total * q) return v; }
  return hist.length - 1;
}

/** Box blur of a w x h single-channel image, radius r, edges clamped. Run twice it is close to a Gaussian. */
function blur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += src[y * w + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / n;
      s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/**
 * The finish in an RGBA sample: its main colour, and (with flatten) the texture with the photo's
 * lighting taken out, so the 3D view can light it again. Shadows (darkest 15%) and highlights
 * (brightest 8%) are left out of the colour; it is averaged in linear light, as paint mixes.
 * Returns { color: "#rrggbb", pixels } where pixels is a new RGBA array the same size as the input.
 */
export function finishFromPixels(data, w, h, { flatten = true } = {}) {
  const n = w * h, L = new Float32Array(n), hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3] < 128) { L[i] = -1; continue; } // transparent: not part of the piece
    L[i] = luma(data, i * 4);
    hist[Math.round(L[i])]++; total++;
  }
  if (!total) return { color: "#808080", pixels: new Uint8ClampedArray(data) };
  const lo = quantile(hist, total, 0.15), hi = quantile(hist, total, 0.92);
  let r = 0, g = 0, b = 0, k = 0;
  for (let i = 0; i < n; i++) {
    const l = Math.round(L[i]);
    if (L[i] < 0 || l < lo || l > hi) continue;
    r += LIN[data[i * 4]]; g += LIN[data[i * 4 + 1]]; b += LIN[data[i * 4 + 2]]; k++;
  }
  if (!k) { for (let i = 0; i < n; i++) if (L[i] >= 0) { r += LIN[data[i * 4]]; g += LIN[data[i * 4 + 1]]; b += LIN[data[i * 4 + 2]]; k++; } }
  const color = hex(srgb(r / k), srgb(g / k), srgb(b / k));

  const pixels = new Uint8ClampedArray(data.length);
  if (!flatten) { pixels.set(data); for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255; return { color, pixels }; }
  // Light falling across the photo shows up as slow changes in brightness; dividing each pixel by the
  // blurred brightness around it keeps the weave or grain and drops the shading.
  let mean = 0;
  const filled = new Float32Array(n);
  for (let i = 0; i < n; i++) mean += L[i] < 0 ? 0 : L[i];
  mean /= total;
  for (let i = 0; i < n; i++) filled[i] = L[i] < 0 ? mean : L[i];
  const rad = Math.max(2, Math.round(Math.min(w, h) / 7));
  const soft = blur(blur(filled, w, h, rad), w, h, rad);
  for (let i = 0; i < n; i++) {
    const gain = L[i] < 0 ? 1 : Math.min(2, Math.max(0.5, mean / Math.max(1, soft[i])));
    for (let c = 0; c < 3; c++) pixels[i * 4 + c] = L[i] < 0 ? parseInt(color.slice(1 + c * 2, 3 + c * 2), 16) : data[i * 4 + c] * gain;
    pixels[i * 4 + 3] = 255;
  }
  return { color, pixels };
}

/**
 * Where the piece probably is in a product photo: shop photos stand the piece on a plain backdrop,
 * so the backdrop colour is read from the border and everything clearly different is the piece.
 * Returns the piece's centre and size as shares of the image { cx, cy, w, h }, or null if the
 * photo has no plain backdrop (a close-up of fabric, say), in which case the middle is a fine start.
 */
export function findPiece(data, w, h) {
  const edge = [];
  const step = Math.max(1, Math.round((w + h) / 200));
  for (let x = 0; x < w; x += step) edge.push(x * 4, ((h - 1) * w + x) * 4);
  for (let y = 0; y < h; y += step) edge.push(y * w * 4, (y * w + w - 1) * 4);
  const ch = (c) => { const v = edge.map((i) => data[i + c]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bg = [ch(0), ch(1), ch(2)];
  const far = (i) => Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]) > 60;
  // A backdrop is plain: nearly all of the border matches it.
  if (edge.filter(far).length > edge.length * 0.2) return null;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, sx = 0, sy = 0, k = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    if (!far((y * w + x) * 4)) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x; sy += y; k++;
  }
  if (k < 20) return null;
  return { cx: sx / k / w, cy: sy / k / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h, bg };
}

/**
 * Leaves the photo's backdrop out of a sample: pixels within tol of the backdrop colour become
 * transparent, so a square that strays off the edge of the piece still reads the piece. If most of the
 * sample matches the backdrop (a white sofa on a white backdrop), it is all the piece and is kept.
 * Changes data in place and returns how many pixels it dropped.
 */
export function dropBackdrop(data, bg, tol = 24, keepIfOver = 0.6) {
  const n = data.length / 4, near = [];
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]) < tol) near.push(o);
  }
  if (near.length > n * keepIfOver) return 0;
  for (const o of near) data[o + 3] = 0;
  return near.length;
}
