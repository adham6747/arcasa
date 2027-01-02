// Auto Scan (docs/AUTOSCAN-PLAN.md, steps 1 and 2): a room's walls from what the phone saw while the user walked round
// it, with nothing tapped. The iPhone app (ARAutoScanViewController in ios/App/App/ARMeasurePlugin.swift) only gathers
// what ARKit sees; everything here turns that into the room, so `npm test` covers it (tests/autoscan.test.mjs).
//
// The trick: furniture stops at about 2 m, so the top of every wall is in view even when a wardrobe hides its corner.
// The walls are found as straight lines in that top strip, squared up to the room's two main directions, and the
// corners are made where the lines cross. Which lines are the room is worked out by a minimum cut: the room is the
// part of the plan round where the phone went whose edge runs along seen wall as much as possible.
//
// What the phone sends, in centimetres with y up; seen from above x runs across and z down (as in measure.js):
//   { floorY, ceilingY?,                        the floor's height, and the ceiling's when ARKit found it
//     points: [x, y, z, x, y, z, ...],          ARKit's feature points, one per small cube
//     planes: [{ kind, a: [x, z], b: [x, z], y0, y1 }],   upright planes, from end to end on the floor and from their
//                                               lowest to highest point; kind is "wall", "door", "window", "none" or "other"
//     trail: [x, z, x, z, ...] }                where the phone went, which is always inside the room
import { convertRoomPlan } from "./roomplan.js";
import { ROOM_LIMITS } from "./geometry.js";

const fin = Number.isFinite;
const RAD = Math.PI / 180;
export const BAND = 190; // cm above the floor: furniture stops below this, the top of the wall goes on above it
const TOL = 5; // cm: how far a point can be off its wall
const CELL = 2; // cm: the grid the points are gathered on, seen from above
const JOIN = 30; // cm: seen parts of one wall closer than this count as seen all the way
const JOIN_MOST = 90; // cm: as far as that goes where the points are few and far between
const MIN_RUN = 40; // cm of a wall seen in one stretch before it counts as one
const SHORT_RUN = 15; // cm: a shorter wall still counts when it joins two others, as a column's side does
const DENSE = 0.35; // a stretch of wall has to be at least this dense, against the scan's clearest walls
const PATCHED = 0.2; // or have this much weight of ARKit's wall patches on it per cm (one patch along it gives 0.4–0.75)
const LEAST_WEIGHT = 3; // and weigh at least this (three points; an upright plane counts more)
const THIN = 0.65; // of the spots near a wall's line, at least this share is on it: a lamp or a plant is a blob, not a line
const THIN_SHORT = 0.75; // and more for a short one, where a few spots decide it
const SHORT_STEP = 120; // cm: how deep a step can be when its inner half is a short wall
const STEP_GAP = 120; // cm: how far apart the seen ends of a stepped wall's two halves can be
const LEANS = 4.5 * RAD; // a square line whose spots drift across it at more than this is a piece of a wall at an angle
// (a wall at up to SNAP is squared up all the same, by the search for walls at an angle, which finds it whole)
const LEAN_SURE = 1; // how sure of a lean, in its uncertainties, away from a line's ends
const MERGE = 15; // cm: two parallel walls closer than this are one
const SNAP = 8; // degrees: a wall this close to the room's main directions is squared up to them
const ANGLED_RUN = 100; // cm: a wall at an angle seen this long in one stretch is kept
const ANGLED_SHORT = 25; // cm: a shorter one only when it joins two other walls, as an angled entrance does
const MEETS = 40; // cm: how near a wall's seen end has to come to another wall for the two to meet
const BRIDGE = 120; // cm: how far a short angled wall's seen stretch can be from the unseen corner it cuts off
const STEP_MOST = 250; // cm: two parallel walls this far apart, one ending where the other starts, are joined by a wall
const IN_FRONT = 150; // cm: a line this close in front of a taller wall, along it, is furniture against that wall
const TALLER = 15; // cm: how much higher the wall behind has to be seen
const ROOMY = 0.0005; // a little for every cm² of floor, so when two outlines cost the same the bigger room wins
const MARGIN = 15; // cm round everything seen: a wall never seen ends up out here
const REACH = 600; // cm past where the phone went: anything farther was seen through a door or a window
const SEED_CLEAR = 20; // cm: where the phone went, this near a wall, isn't taken as inside the room
const DEFAULT_H = 270; // cm: the ceiling, until it's seen
const BEHIND = 15; // cm: what a mirror shows is more than this behind its wall (docs/AUTOSCAN-MATH.md §13)
const MIRROR_PAST = 30; // cm: a mirror's wall is at least this far past anywhere the phone went
const MIRROR_NEAR = 6; // cm: how near a spot behind it, reflected back, has to come to a spot seen in front
const MIRROR_MATCH = 0.5; // of the weight behind it, at least this share reflects back onto what's in front
const MIRROR_LEAST = 0.1; // and there's at least this share of all the weight behind it, and 10 × LEAST_WEIGHT
const MIRROR_RUN = 100; // cm along the wall that what lands back in front covers: a room's worth, not a corner's
const ACROSS = 0.1; // a pile the other way a tenth as heavy as the heaviest is a wall across
const MOST_LINES = 30;
const WEIGHT = { wall: 3, window: 2, door: 2, none: 1.5 }; // per sample every 4 cm along an upright plane
// How sure the scan is of each wall (docs/AUTOSCAN-MATH.md §14). Feature points: as sure as their spread across the wall
// over the square root of how many there are. An ARKit wall patch is one measurement, however many 4 cm samples it's
// sampled into, so its share doesn't get surer with length: it's taken to be off by PATCH_SD (an allowance: how far
// ARKit's patches sit from the real wall hasn't been measured yet).
const PATCH_SD = 1.5; // cm
const SE_MIN = 0.3; // cm: never surer of a wall than this
// ARKit's own measuring: how far off its distances are, as a share of the length (one standard deviation). Not measured
// yet, so this is an allowance until scanned rooms are checked against a tape measure (docs/AUTOSCAN-PLAN.md §6).
export const SCALE = 0.01;

/* ---------- what was seen ---------- */

/** The ceiling's height above the floor from the points alone: the highest layer of them dense enough to be real. */
function ceilingLayer(P, floor) {
  const top = ROOM_LIMITS.h[1], bin = 4, n = Math.ceil((top - 200) / bin), count = new Float64Array(n), sum = new Float64Array(n);
  let all = 0;
  for (let i = 0; i + 2 < P.length; i += 3) {
    const h = P[i + 1] - floor;
    if (!(h > 200 && h < top)) continue;
    const b = Math.min(n - 1, Math.floor((h - 200) / bin));
    count[b]++; sum[b] += h; all++;
  }
  if (all < 20) return null;
  const need = Math.max(8, all * 0.05);
  for (let b = n - 1; b >= 0; b--) {
    let c = 0, s = 0;
    for (let k = Math.max(0, b - 1); k <= Math.min(n - 1, b + 1); k++) { c += count[k]; s += sum[k]; }
    if (c >= need) { const h = s / c; return h >= 230 ? h : null; } // lower than that, it's the top of a door frame
  }
  return null;
}

/** Everything the walls can be found from, as weighted spots on a 2 cm grid seen from above. Null without a floor. */
function evidence(raw) {
  if (!raw || typeof raw !== "object" || !fin(raw.floorY)) return null;
  const floor = raw.floorY;
  const P = Array.isArray(raw.points) ? raw.points : [];
  const T = Array.isArray(raw.trail) ? raw.trail : [];
  const trail = [];
  for (let i = 0; i + 1 < T.length; i += 2) if (fin(T[i]) && fin(T[i + 1])) trail.push([T[i], T[i + 1]]);

  const [hLow, hHigh] = ROOM_LIMITS.h;
  let height = fin(raw.ceilingY) && raw.ceilingY - floor >= hLow && raw.ceilingY - floor <= hHigh ? raw.ceilingY - floor : ceilingLayer(P, floor);
  const sure = height !== null;
  if (!sure) height = DEFAULT_H;
  // The strip above the furniture. While the ceiling hasn't been seen, it may be higher than the guess.
  const lo = floor + Math.min(BAND, height - 40), hi = floor + (sure ? height - 8 : 320);

  let box = null;
  if (trail.length) {
    const xs = trail.map((p) => p[0]), zs = trail.map((p) => p[1]);
    box = [Math.min(...xs) - REACH, Math.max(...xs) + REACH, Math.min(...zs) - REACH, Math.max(...zs) + REACH];
  }
  const grid = new Map();
  const add = (x, z, w, top, plane = false) => {
    if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3])) return;
    const key = (Math.floor(x / CELL) + 5e5) * 1e6 + (Math.floor(z / CELL) + 5e5);
    let c = grid.get(key);
    if (!c) grid.set(key, (c = { x: 0, z: 0, w: 0, pw: 0, top: -Infinity }));
    c.x += x * w; c.z += z * w; c.w += w; c.top = Math.max(c.top, top);
    if (plane) c.pw += w;
  };
  for (let i = 0; i + 2 < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    if (fin(x) && fin(y) && fin(z) && y >= lo && y <= hi) add(x, z, 1, y - floor);
  }
  for (const pl of Array.isArray(raw.planes) ? raw.planes : []) {
    const w = pl && WEIGHT[pl.kind];
    const a = pl && pl.a, b = pl && pl.b;
    if (!w || !Array.isArray(a) || !Array.isArray(b) || ![a[0], a[1], b[0], b[1]].every(fin)) continue;
    if (pl.kind === "none" && !(fin(pl.y1) && pl.y1 >= floor + 150)) continue; // low and unnamed: the side of a piece
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)), top = fin(pl.y1) ? pl.y1 - floor : height;
    for (let k = 0; k <= n; k++) add(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, w, top, true);
  }
  // pw: how much of a spot's weight is ARKit's wall patches, which count as wall however few points are on them.
  const cells = [...grid.values()].map((c) => ({ x: c.x / c.w, z: c.z / c.w, w: c.w, pw: c.pw, top: c.top }));
  return { floor, height, sure, cells, trail };
}

/* ---------- the walls ---------- */

/**
 * The room's main direction, in radians from 0 up to a quarter turn: the turn at which the seen spots pile up most
 * sharply on lines both ways (most rooms are rectangles or made of them). 0 with too little seen.
 */
export function mainDirection(cells) {
  if (cells.length < 4) return 0;
  let mx = 0, mz = 0, W = 0;
  for (const p of cells) { mx += p.x * p.w; mz += p.z * p.w; W += p.w; }
  mx /= W; mz /= W;
  let R = 0;
  for (const p of cells) R = Math.max(R, Math.abs(p.x - mx), Math.abs(p.z - mz));
  R = R * 1.5 + 10; // turned, the spots reach up to √2 as far
  const score = (deg, bin) => {
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), n = Math.ceil((2 * R) / bin) + 2;
    const hu = new Float64Array(n), hv = new Float64Array(n);
    for (const p of cells) {
      const x = p.x - mx, z = p.z - mz;
      hu[Math.floor((x * c + z * s + R) / bin)] += p.w;
      hv[Math.floor((z * c - x * s + R) / bin)] += p.w;
    }
    let t = 0;
    for (let i = 0; i < n; i++) t += hu[i] * hu[i] + hv[i] * hv[i];
    return t;
  };
  let best = 0, top = -1;
  for (let d = 0; d < 90; d++) { const v = score(d, 4); if (v > top) { top = v; best = d; } }
  let fine = best;
  top = -1;
  for (let k = -10; k <= 10; k++) { const d = best + k / 10, v = score(d, 2); if (v > top) { top = v; fine = d; } }
  return ((((fine % 90) + 90) % 90) * RAD);
}

/**
 * A wall's line: n·p = c, with d along it. cover is what was seen of it, as [from, to] along d, with the weight of the
 * spots in each stretch and whether that stretch is dense enough to be wall (valid); best is the longest valid stretch,
 * long its length. thin and thinRoom say how much it looks like a wall rather than a blob, lean how much its spots
 * drift across it; top is how high up it was seen (most of its spots are lower), in cm above the floor. `scale` is how
 * densely this scan saw its walls, from findLines.
 */
function measureLine(pts, n, c, scale = PLAIN) {
  const d = [n[1], -n[0]], along = [], tops = [];
  let w = 0, pw = 0, so = 0, pso = 0, psoo = 0;
  for (const p of pts) {
    const o = n[0] * p.u + n[1] * p.v - c;
    if (Math.abs(o) > TOL) continue;
    along.push([d[0] * p.u + d[1] * p.v, p.w, p.pw || 0]);
    tops.push(p.top);
    w += p.w;
    pw += p.pw || 0;
    so += o * p.w;
    const k = p.w - (p.pw || 0); // the spot's feature points
    pso += o * k; psoo += o * o * k;
  }
  tops.sort((a, b) => a - b);
  along.sort((a, b) => a[0] - b[0]);
  const cover = [], weight = [], patch = [];
  for (const [a, aw, apw] of along) {
    const last = cover[cover.length - 1], k = weight.length - 1;
    if (last && a - CELL / 2 - last[1] <= scale.join) { last[1] = Math.max(last[1], a + CELL / 2); weight[k] += aw; patch[k] += apw; }
    else { cover.push([a - CELL / 2, a + CELL / 2]); weight.push(aw); patch.push(apw); }
  }
  // Its stretches dense enough to be wall (a few stray spots in a row aren't one), and the longest of them. ARKit's
  // wall patches over much of a stretch make it wall; else its points have to be nearly as dense as on the clearest.
  const valid = cover.map(([lo, hi], i) => weight[i] >= LEAST_WEIGHT
    && (patch[i] >= PATCHED * (hi - lo) || weight[i] - patch[i] >= DENSE * scale.D * (hi - lo)));
  let long = 0, best = null;
  cover.forEach(([lo, hi], i) => { if (valid[i] && hi - lo > long) { long = hi - lo; best = [lo, hi]; } });
  // How thin it is there, away from its ends (where the walls it meets are): the share of the spots near it on it. And
  // it has to be seen there too, not only where it crosses the walls at its ends. thinRoom counts only the room's side
  // of it, where that's clear: what's seen beyond a long wall (through a door, a window) isn't the wall's business.
  let thin = 0, thinRoom = 0, lean = 0;
  if (best) {
    const m0 = best[0] + 0.2 * long, m1 = best[1] - 0.2 * long, side = sideOf({ n, c, d, best }, scale.inside || []);
    let on = 0, near = 0, beyond = 0;
    const all = drift(), mid = drift();
    for (const p of pts) {
      const o = n[0] * p.u + n[1] * p.v - c, t = d[0] * p.u + d[1] * p.v;
      if (Math.abs(o) <= TOL && t >= best[0] && t <= best[1]) all.add(t, o, p.w);
      if (Math.abs(o) > 4 * TOL || t < m0 || t > m1) continue;
      near += p.w;
      if (Math.abs(o) <= TOL) { on += p.w; mid.add(t, o, p.w); }
      else if (side && Math.sign(o) !== side) beyond += p.w;
    }
    const seen = on >= Math.max(1, DENSE * scale.D * (m1 - m0));
    thin = near && seen ? on / near : 0;
    thinRoom = near && seen ? on / (near - beyond) : 0;
    // How its spots drift across it: along all its stretch, and (as clearly as a few spots can show it) away from its
    // ends, where the spots of the walls it meets can hide a drift.
    lean = Math.max(all.lean(0), mid.lean(LEAN_SURE));
  }
  // How far apart its points usually are (the wall patches' samples aren't points: they're 4 cm apart whatever was seen).
  const spots = along.filter(([, aw, apw]) => aw > apw), gaps = [];
  for (let i = 1; i < spots.length; i++) gaps.push(spots[i][0] - spots[i - 1][0]);
  const k = (f) => (along.length ? along[Math.min(along.length - 1, Math.floor(along.length * f))][0] : 0);
  return { n, c, d, cover, valid, weight, join: scale.join, run: cover.reduce((t, [lo, hi]) => t + hi - lo, 0), long, best, thin, thinRoom, lean,
    top: tops.length ? tops[Math.floor(tops.length * 0.8)] : 0, w, pw, gap: median(gaps), spread: k(0.95) - k(0.05), se: sure(w, pw, so, pso, psoo) };
}

/**
 * How sure a wall's line is of where it is, in cm (one standard deviation). The line sits at the weighted middle of its
 * spots, feature points (weight 1 each) and wall patch samples together, so its error is theirs in that mix: the points'
 * spread over the square root of how many there are, and PATCH_SD for the patches, which doesn't shrink with more
 * samples of the same patch. Plus how far the line sits from the spots' middle, if it isn't there.
 */
function sure(w, pw, so, pso, psoo) {
  if (!w) return TOL;
  const np = w - pw, pm = np ? pso / np : 0, spread2 = np ? Math.max(0, psoo / np - pm * pm) : 0;
  // A spread from one or two points says little: as sure as TOL then.
  const pointVar = np >= 3 ? np * spread2 : np * TOL * TOL;
  const mean = so / w;
  return Math.max(SE_MIN, Math.sqrt((pointVar + pw * pw * PATCH_SD * PATCH_SD) / (w * w) + mean * mean));
}
const spreadOf = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
const PLAIN = { join: JOIN, D: 0, inside: [] };
const FAR_APART = { ...PLAIN, join: JOIN_MOST };

/**
 * How spots drift across a line along it, by least squares: lean(k) is the angle of the drift, less k times how
 * uncertain it is, so a few spots on a short wall don't seem to lean by chance.
 */
function drift() {
  let sw = 0, st = 0, so = 0, stt = 0, sto = 0, soo = 0;
  return {
    add(t, o, w) { sw += w; st += t * w; so += o * w; stt += t * t * w; sto += t * o * w; soo += o * o * w; },
    lean(k) {
      if (sw < 4) return 0;
      const vt = stt / sw - (st / sw) ** 2;
      if (vt <= 1) return 0;
      const slope = (sto / sw - (st / sw) * (so / sw)) / vt, vo = soo / sw - (so / sw) ** 2;
      const err = Math.sqrt(Math.max(0, vo - slope * slope * vt) / (vt * Math.max(1, sw - 2)));
      return Math.atan(Math.max(0, Math.abs(slope) - k * err));
    },
  };
}

/**
 * Which side of L the room is on near its stretch of wall (1 or -1), from where the phone went there; 0 when that
 * isn't clear, as for a line across the middle of the room.
 */
function sideOf(L, inside) {
  const [s0, s1] = L.best || [-Infinity, Infinity];
  let sum = 0, count = 0;
  for (const [u, v] of inside) {
    const t = L.d[0] * u + L.d[1] * v, o = L.n[0] * u + L.n[1] * v - L.c;
    if (t < s0 - 50 || t > s1 + 50 || Math.abs(o) > 400) continue;
    sum += Math.sign(o); count++;
  }
  return count && Math.abs(sum) >= 0.6 * count ? Math.sign(sum) : 0;
}

/** Of these spots, the ones in the heaviest run along d, where no two in a row are more than `join` apart. */
function heaviestRun(spots, d, join) {
  const at = spots.map((r) => [d[0] * r.u + d[1] * r.v, r]).sort((a, b) => a[0] - b[0]);
  let best = [], bestW = 0, run = [], w = 0;
  at.forEach(([t, r], i) => {
    if (i && t - at[i - 1][0] > join) { run = []; w = 0; }
    run.push(r); w += r.w;
    if (w > bestW) { bestW = w; best = run; }
  });
  return best;
}

/** The line at offset c0 along n, moved to the middle of the spots on it. */
function lineAt(pts, n, c0, scale) {
  let sw = 0, sc = 0;
  for (const p of pts) {
    const o = n[0] * p.u + n[1] * p.v;
    if (Math.abs(o - c0) <= TOL) { sw += p.w; sc += o * p.w; }
  }
  return sw ? measureLine(pts, n, sc / sw, scale) : null;
}

/**
 * Where a wall's spots say it is, robustly (Tukey's biweight, docs/AUTOSCAN-MATH.md §3): from c, the middle of the
 * spots within TOL of it, each counting less the farther off it is, worked out again from where that lands until it
 * stays put. A plain mean of the spots within TOL leans towards where it started, and towards a stray spot or two.
 */
function robustAt(pts, n, c) {
  for (let it = 0; it < 8; it++) {
    let sw = 0, sc = 0;
    for (const p of pts) {
      const o = n[0] * p.u + n[1] * p.v, r = (o - c) / TOL;
      if (Math.abs(r) >= 1) continue;
      const b = p.w * (1 - r * r) ** 2;
      sw += b; sc += o * b;
    }
    if (!sw) return c;
    const next = sc / sw, moved = Math.abs(next - c);
    c = next;
    if (moved < 0.01) break;
  }
  return c;
}

/** Where along one direction the spots pile up: the tops of a smoothed histogram, biggest first. */
function piles(vals, ws) {
  let lo = Infinity, hi = -Infinity;
  for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const n = Math.floor((hi - lo) / CELL) + 1, h = new Float64Array(n + 4), g = new Float64Array(n + 4);
  vals.forEach((v, i) => { h[Math.floor((v - lo) / CELL) + 2] += ws[i]; });
  for (let i = 2; i < n + 2; i++) g[i] = (h[i - 2] + 2 * h[i - 1] + 3 * h[i] + 2 * h[i + 1] + h[i + 2]) / 9;
  let top = 0;
  for (const v of g) top = Math.max(top, v);
  const out = [];
  for (let i = 2; i < n + 2; i++) {
    const v = g[i];
    if (v >= Math.max(1, top * 0.02) && v > g[i - 1] && v >= g[i + 1] && v > g[i - 2] && v >= g[i + 2]) out.push({ at: lo + (i - 2 + 0.5) * CELL, v });
  }
  return out.sort((a, b) => b.v - a.v).slice(0, 60).map((p) => p.at);
}

/** A small fixed random sequence, so the same scan always gives the same room. */
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
const onLine = (L, p, off) => {
  if (Math.abs(L.n[0] * p.u + L.n[1] * p.v - L.c) > off) return false;
  const s = L.d[0] * p.u + L.d[1] * p.v, j = L.join || JOIN;
  return L.cover.some(([lo, hi]) => s >= lo - j && s <= hi + j);
};
const parallel = (A, B) => Math.abs(A.n[0] * B.n[0] + A.n[1] * B.n[1]) > 0.999;
/** Where two lines cross, or null when they nearly run the same way. */
function cross(A, B) {
  const det = A.n[0] * B.n[1] - A.n[1] * B.n[0];
  if (Math.abs(det) < 0.05) return null;
  return [(A.c * B.n[1] - B.c * A.n[1]) / det, (A.n[0] * B.c - B.n[0] * A.c) / det];
}
const alongOf = (L, p) => L.d[0] * p[0] + L.d[1] * p[1];
const nearCover = (L, s, by) => L.cover.some(([lo, hi]) => s >= lo - by && s <= hi + by);
/**
 * Whether both ends of L's stretch of wall come up to other walls, seen where they meet it: L joins them. Only that
 * stretch: a line across the room picks up a spot or two on every wall it crosses, which doesn't make it a wall.
 */
function joins(L, others) {
  if (!L.best) return false;
  const [s0, s1] = L.best;
  const meets = (end, dir) => others.filter((M) => {
    if (M === L || parallel(L, M)) return false;
    const X = cross(L, M);
    if (!X) return false;
    const off = (alongOf(L, X) - end) * dir; // how far past the seen end the other wall is
    return off >= -10 && off <= MEETS && nearCover(M, alongOf(M, X), MEETS);
  });
  const a = meets(s0, -1), b = meets(s1, 1);
  return a.some((M) => b.some((K) => K !== M));
}
/**
 * Whether L, a wall at an angle, bridges a corner nobody saw: past each end of its stretch it meets a wall that was
 * seen up to somewhere near there but not where L meets it. An angled entrance seen only in its middle.
 */
function bridges(L, others) {
  if (!L.best) return false;
  const [s0, s1] = L.best;
  const meets = (end, dir) => others.filter((M) => {
    if (M === L || parallel(L, M)) return false;
    const X = cross(L, M);
    if (!X) return false;
    const off = (alongOf(L, X) - end) * dir;
    if (off < -10 || off > BRIDGE) return false;
    const t = alongOf(M, X), seen = M.cover.filter((iv, k) => M.valid[k]);
    return !seen.some(([lo, hi]) => t > lo + 10 && t < hi - 10) && seen.some(([lo, hi]) => t >= lo - BRIDGE && t <= hi + BRIDGE);
  });
  const a = meets(s0, -1), b = meets(s1, 1);
  return a.some((M) => b.some((K) => K !== M));
}
/** The line n·p = c with n pointing the positive way, so walls that run the same way compare easily. */
const upright = (n, c) => (n[0] < -1e-9 || n[1] < -1e-9 ? [[-n[0] || 0, -n[1] || 0], -c] : [n, c]);

/**
 * The walls, as lines in the room's own frame: turned by -phi, so u runs along the main direction and v across it.
 * What counts as wall is scaled to the scan: a stretch has to be nearly as dense as the scan's clearest walls (or be
 * covered by ARKit's wall patches), thin like a wall rather than a blob, and not drift across its line.
 * First the walls that run either main way, from where the spots pile up; short ones only where they join two others.
 * Then, from what's left, walls at an angle: long ones, short ones joining two walls, or short ones cutting off a
 * corner nobody saw (an angled entrance seen only in its middle). One a few degrees off the main ways is squared up to
 * them. Last, where a wall steps in or out (one ends where a parallel one starts, with the room on the same side of
 * both), the short wall between them, whether or not it was seen. `inside` is where the phone went, in the same frame.
 */
export function findLines(cells, phi, inside = []) {
  const c = Math.cos(phi), s = Math.sin(phi);
  const pts = cells.map((p) => ({ u: p.x * c + p.z * s, v: p.z * c - p.x * s, w: p.w, pw: p.pw || 0, top: fin(p.top) ? p.top : 0 }));
  if (pts.length < 2) return [];
  const found = [];
  for (const n of [[0, 1], [1, 0]]) {
    const offs = pts.map((p) => n[0] * p.u + n[1] * p.v);
    for (const at of piles(offs, pts.map((p) => p.w))) { const L = lineAt(pts, n, at, PLAIN); if (L) found.push(L); }
  }
  // This scan's clearest walls, the ones most spots are on: how densely a wall is seen, and how far apart its spots
  // usually are. A stretch of wall has to be nearly as dense, and where the spots are sparse a longer gap is still wall.
  // Only lines that look like walls (thin) and weigh about as much as the heaviest: not lines through stray spots.
  // Points only: the wall patches count by themselves. When hardly any wall shows up, the spots may just be far apart:
  // then they're looked at again, joined across longer gaps.
  const clearOf = (lines) => {
    const thinOnes = lines.filter((L) => L.spread >= 100 && L.thin >= THIN && L.w - L.pw > 0).sort((a, b) => (b.w - b.pw) - (a.w - a.pw));
    return thinOnes.filter((L) => L.w - L.pw >= Math.max(LEAST_WEIGHT * 2, 0.3 * (thinOnes[0].w - thinOnes[0].pw))).slice(0, 6);
  };
  let clear = clearOf(found);
  if (clear.length < 2) clear = clearOf(found.map((L) => measureLine(pts, L.n, L.c, FAR_APART)));
  const scale = clear.length
    ? { D: median(clear.map((L) => (L.w - L.pw) / L.spread)), join: Math.min(JOIN_MOST, Math.max(JOIN, 3 * median(clear.map((L) => L.gap)))), inside }
    : { ...PLAIN, inside };
  const need = Math.max(LEAST_WEIGHT, DENSE * scale.D * MIN_RUN);
  const lines = [];
  const parallelNear = (L) => lines.some((M) => parallel(M, L) && Math.abs(M.c * (M.n[0] * L.n[0] + M.n[1] * L.n[1]) - L.c) < MERGE);
  const measured = found.map((L) => ({ ...measureLine(pts, L.n, L.c, scale), pile: true })).sort((a, b) => b.w - a.w);
  for (const L of measured) if (L.long >= MIN_RUN && L.thinRoom >= THIN && L.lean <= LEANS && !parallelNear(L)) lines.push(L);
  // Short ones: kept if they join two walls, or held back in case they turn out to be one half of a stepped wall.
  const maybe = [];
  for (const L of measured) {
    if (!(L.long >= SHORT_RUN && L.long < MIN_RUN && L.thin >= THIN && L.lean <= LEANS) || parallelNear(L)) continue;
    if (joins(L, lines)) lines.push(L); else if (L.thin >= THIN_SHORT) maybe.push(L);
  }

  // What no wall so far explains: walls at an angle, found by trying lines through pairs of spots.
  let rest = pts.filter((p) => !lines.some((L) => onLine(L, p, TOL * 1.5)));
  const rnd = seeded(7);
  for (let round = 0; round < 8 && rest.length >= 6; round++) {
    // Scored by the spots on it less those just beside it: a line through a blob (a light, a plant) scores nothing.
    let best = null;
    for (let it = 0; it < 500; it++) {
      const p = rest[Math.floor(rnd() * rest.length)], q = rest[Math.floor(rnd() * rest.length)];
      const du = q.u - p.u, dv = q.v - p.v, len = Math.hypot(du, dv);
      if (len < 20 || len > 250) continue;
      const n = [-dv / len, du / len], c0 = n[0] * p.u + n[1] * p.v;
      let w = 0, side = 0;
      for (const r of rest) {
        const o = Math.abs(n[0] * r.u + n[1] * r.v - c0);
        if (o <= TOL) w += r.w; else if (o <= 3 * TOL) side += r.w;
      }
      const score = w - side;
      if (!best || score > best.score) best = { n, c0, w, score };
    }
    if (!best || best.score < need) break;
    // The best line through its own spots (weighted least squares across it), fitted again to the spots on that, a
    // few times: two spots a few cm apart only give its direction roughly. Only its heaviest run of spots, as stray
    // spots far along the line would tilt it.
    let fn = best.n, fc = best.c0, mu = 0, mv = 0, th = 0;
    for (let k = 0; k < 4; k++) {
      const on = heaviestRun(rest.filter((r) => Math.abs(fn[0] * r.u + fn[1] * r.v - fc) <= TOL), [fn[1], -fn[0]], scale.join);
      let W = 0, u0 = 0, v0 = 0;
      for (const r of on) { W += r.w; u0 += r.u * r.w; v0 += r.v * r.w; }
      if (!W) break;
      mu = u0 / W; mv = v0 / W;
      let suu = 0, suv = 0, svv = 0;
      for (const r of on) { const a = r.u - mu, b = r.v - mv; suu += a * a * r.w; suv += a * b * r.w; svv += b * b * r.w; }
      th = 0.5 * Math.atan2(2 * suv, suu - svv);
      fn = [-Math.sin(th), Math.cos(th)]; fc = fn[0] * mu + fn[1] * mv;
    }
    // Then the direction, within a few degrees, that puts the most spots nearby closest to it: a short wall's spots
    // are too few for least squares to give its direction well.
    {
      const near = rest.filter((r) => Math.hypot(r.u - mu, r.v - mv) <= 80);
      let top = -1, pick = th;
      for (let k = -16; k <= 16; k++) {
        const a = th + (k * 0.5 * RAD), m = [-Math.sin(a), Math.cos(a)], c1 = m[0] * mu + m[1] * mv;
        let w = 0;
        for (const r of near) if (Math.abs(m[0] * r.u + m[1] * r.v - c1) <= TOL / 2) w += r.w;
        if (w > top + 1e-9 || (Math.abs(w - top) <= 1e-9 && Math.abs(k) < Math.abs((pick - th) / (0.5 * RAD)))) { top = w; pick = a; }
      }
      th = pick;
    }
    const deg = ((((th / RAD) % 90) + 90) % 90);
    let L = null;
    if (Math.min(deg, 90 - deg) <= SNAP) {
      const n = Math.abs(Math.cos(th)) >= Math.abs(Math.sin(th)) ? [0, 1] : [1, 0];
      // Measured on every spot, unless that makes it lean: then it runs into a wall at an angle, whose spots aren't its.
      L = measureLine(pts, n, n[0] * mu + n[1] * mv, scale);
      if (L.lean > LEANS) L = measureLine(rest, n, L.c, scale);
      if (!(L.thin >= THIN && (L.long >= MIN_RUN || (L.long >= SHORT_RUN && joins(L, lines))))) L = null;
    } else {
      // Only from what no other wall explains: a line across the room picks up a little of every wall it crosses.
      const [n, c1] = upright([-Math.sin(th), Math.cos(th)], -Math.sin(th) * mu + Math.cos(th) * mv);
      L = measureLine(rest, n, c1, scale);
      if (!(L.thin >= THIN && (L.long >= ANGLED_RUN || (L.long >= ANGLED_SHORT && joins(L, lines)) || (L.long >= SHORT_RUN && bridges(L, lines))))) L = null;
    }
    if (L && !parallelNear(L)) lines.push(L);
    rest = rest.filter((r) => Math.abs(best.n[0] * r.u + best.n[1] * r.v - best.c0) > TOL);
  }
  const walls = lines.sort((a, b) => b.w - a.w).slice(0, MOST_LINES);

  // Where a wall steps in or out: one wall's seen stretch ends where a parallel one's starts. The wall between them
  // is there whether or not it was seen, so it's added, as seen from one to the other.
  const square = [...walls, ...maybe].filter((L) => L.n[0] === 0 || L.n[1] === 0);
  const kept = new Set(walls);
  // Which side of a wall the room is on: where most of the phone's path was.
  const roomSide = (L) => Math.sign(inside.reduce((t, [u, v]) => t + Math.sign(L.n[0] * u + L.n[1] * v - L.c), 0));
  const steps = [];
  for (const A of square) for (const B of square) {
    if (A === B || !parallel(A, B) || !kept.has(A)) continue;
    const gap = B.c - A.c;
    if (Math.abs(gap) <= MERGE || Math.abs(gap) > STEP_MOST) continue;
    // Facing the room from the same side, as both halves of a stepped wall do; the room's two opposite walls don't.
    const sa = roomSide(A);
    if (!sa || sa !== roomSide(B)) continue;
    for (let i = 0; i < A.cover.length; i++) for (let j = 0; j < B.cover.length; j++) {
      const [aLo, e] = A.cover[i], [f, bHi] = B.cover[j];
      // Both have to be real stretches of wall there, not a spot or two, and one has to end about where the other
      // starts, not run alongside it. A short one is only trusted as half of a shallow step.
      // (A wall already kept needs only a little of it seen there, two spots will do; a short one held back needs more.)
      const least = (L) => (kept.has(L) ? 4 * CELL : SHORT_RUN), ok = (L, k) => L.valid[k] || (kept.has(L) && L.weight[k] >= 2);
      if (!ok(A, i) || !ok(B, j) || e - aLo < least(A) || bHi - f < least(B) || f < e - MEETS / 2 || f > e + STEP_GAP) continue;
      if (!kept.has(B) && Math.abs(gap) > SHORT_STEP) continue;
      // Neither seen again in between: else they run alongside each other there.
      if (A.cover.some(([lo, hi], k) => ok(A, k) && k !== i && hi > e && lo < f) || B.cover.some(([lo, hi], k) => ok(B, k) && k !== j && hi > e && lo < f)) continue;
      // Where it is: from the spots between the two walls there, even one. Else, when the two ends are close, halfway;
      // when they're far apart, where the inner of the two (the one nearer the middle of the room) was last seen, which
      // is what makes the room largest that fits what was seen.
      const lo = Math.min(A.c, B.c) + 3, hi = Math.max(A.c, B.c) - 3, near = [];
      for (const p of pts) {
        const o = A.n[0] * p.u + A.n[1] * p.v, t = A.d[0] * p.u + A.d[1] * p.v;
        if (o > lo && o < hi && t >= Math.min(e, f) - MEETS / 2 && t <= Math.max(e, f) + MEETS / 2) near.push(t);
      }
      const innerIsA = sa * A.c > sa * B.c;
      const at = near.length ? Math.max(Math.min(e, f) - 10, Math.min(Math.max(e, f) + 10, median(near)))
        : f - e <= MEETS * 1.5 ? (e + f) / 2 : innerIsA ? e : f;
      if (!kept.has(B)) { kept.add(B); walls.push(B); } // a short wall, now known to be half of a stepped one
      const [n, c0] = upright(A.d, at);
      if ([...walls, ...steps].some((M) => parallel(M, { n }) && Math.abs(M.c * (M.n[0] * n[0] + M.n[1] * n[1]) - c0) < 10)) continue;
      const R = measureLine(pts, n, c0, scale), X = cross(R, A), Y = cross(R, B);
      if (!X || !Y) continue;
      // How sure its place is: from the spots between the two halves when there are some (a median's spread), else it
      // could be anywhere in the gap between where the two were last seen, guessed halfway or at the inner one's end.
      R.se = near.length >= 3 ? Math.max(SE_MIN, (1.25 * spreadOf(near)) / Math.sqrt(near.length)) : near.length ? TOL / Math.sqrt(near.length)
        : Math.max(SE_MIN, Math.abs(f - e) / Math.sqrt(f - e <= MEETS * 1.5 ? 12 : 3));
      // Seen from one to the other, so the outline takes it as readily as a wall that was seen.
      const [s0, s1] = [alongOf(R, X), alongOf(R, Y)].sort((p, q) => p - q);
      R.cover = [...R.cover, [s0, s1]].sort((p, q) => p[0] - q[0]).reduce((out, iv) => {
        const last = out[out.length - 1];
        if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]); else out.push([...iv]);
        return out;
      }, []);
      R.run = R.cover.reduce((t, [p, q]) => t + q - p, 0);
      R.step = true;
      steps.push(R);
      if (steps.length >= 16) break;
    }
  }
  // Each square wall found where the spots piled up, put where its spots most surely say. The search above decides
  // which walls there are with each at the plain middle of its spots, as a move of a cm or less tips a wall on the edge
  // of counting one way or the other; this only moves the ones it kept, by about that.
  return [...walls.map((L) => (L.pile ? measureLine(pts, L.n, robustAt(pts, L.n, L.c), scale) : L)), ...steps];
}

/**
 * Takes out the lines that are furniture standing against a wall: a line with a parallel one close behind it (seen
 * from `from`, inside the room), along most of its length, that was seen higher up. A wardrobe's front stops at its
 * top; the wall above it goes on to the ceiling.
 */
export function againstWalls(lines, from) {
  return lines.filter((A) => {
    if (A.step) return true;
    const side = A.n[0] * from[0] + A.n[1] * from[1] - A.c;
    return !lines.some((B) => {
      if (B === A || B.step) return false;
      const dot = A.n[0] * B.n[0] + A.n[1] * B.n[1];
      if (Math.abs(dot) < 0.999) return false;
      const gap = B.c * dot - A.c; // where B is, measured as A's offset
      if (Math.abs(gap) <= MERGE || Math.abs(gap) > IN_FRONT || Math.sign(gap) === Math.sign(side)) return false;
      const cover = dot > 0 ? B.cover : B.cover.map(([lo, hi]) => [-hi, -lo]);
      const shared = A.cover.reduce((t, [lo, hi]) => t + overlap(lo, hi, cover), 0);
      return shared >= 0.5 * A.run && B.top >= A.top + TALLER;
    });
  });
}

/* ---------- closing the outline ---------- */

const EPS = 1e-6;
const area2 = (P) => P.reduce((t, p, i) => { const q = P[(i + 1) % P.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
const cutAt = (p, q, a, b) => { const t = a / (a - b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };

/** A convex cell cut in two by line k, each part keeping which line (or side of the box) each of its edges is on. */
function split(cell, L, k) {
  const { poly, tags } = cell, m = poly.length, sd = poly.map((p) => L.n[0] * p[0] + L.n[1] * p[1] - L.c);
  if (sd.every((v) => v >= -EPS) || sd.every((v) => v <= EPS)) return [cell];
  const side = (sgn) => {
    const P = [], G = [];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, a = sgn * sd[i], b = sgn * sd[j];
      if (a >= -EPS) {
        if (b < -EPS) {
          if (a <= EPS) { P.push(poly[i]); G.push(k); } // on the line: the edge goes on along it
          else { P.push(poly[i]); G.push(tags[i]); P.push(cutAt(poly[i], poly[j], sd[i], sd[j])); G.push(k); }
        } else { P.push(poly[i]); G.push(tags[i]); }
      } else if (b > EPS) { P.push(cutAt(poly[i], poly[j], sd[i], sd[j])); G.push(tags[i]); }
    }
    return { poly: P, tags: G };
  };
  const A = side(1), B = side(-1);
  return Math.abs(area2(A.poly)) < 0.02 || Math.abs(area2(B.poly)) < 0.02 ? [cell] : [A, B];
}

const inside = (poly, p) => {
  const sg = Math.sign(area2(poly));
  return poly.every((a, i) => { const b = poly[(i + 1) % poly.length]; return sg * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= -EPS; });
};
const overlap = (lo, hi, cover) => cover.reduce((t, [a, b]) => t + Math.max(0, Math.min(hi, b) - Math.max(lo, a)), 0);

/** The largest flow from s to t, and with it which nodes stay on s's side of the cheapest cut (Edmonds–Karp). */
function minCut(count, s, t, arcs) {
  const head = new Int32Array(count).fill(-1), to = [], cap = [], next = [];
  const add = (a, b, c, back) => {
    to.push(b); cap.push(c); next.push(head[a]); head[a] = to.length - 1;
    to.push(a); cap.push(back); next.push(head[b]); head[b] = to.length - 1;
  };
  for (const [a, b, c, back] of arcs) add(a, b, c, back);
  const via = new Int32Array(count), queue = new Int32Array(count);
  const reach = () => {
    via.fill(-1);
    via[s] = -2;
    let qh = 0, qt = 0;
    queue[qt++] = s;
    while (qh < qt) {
      const a = queue[qh++];
      for (let e = head[a]; e >= 0; e = next[e]) if (cap[e] > 1e-9 && via[to[e]] === -1) { via[to[e]] = e; queue[qt++] = to[e]; }
    }
  };
  for (let guard = 0; guard < 100000; guard++) {
    reach();
    if (via[t] === -1) break;
    let f = Infinity;
    for (let v = t; v !== s; v = to[via[v] ^ 1]) f = Math.min(f, cap[via[v]]);
    for (let v = t; v !== s; v = to[via[v] ^ 1]) { cap[via[v]] -= f; cap[via[v] ^ 1] += f; }
  }
  reach();
  return Array.from(via, (v) => v !== -1);
}

/**
 * The room's outline from its walls' lines (in the room's own frame), round the spots where the phone went. The plan is
 * cut into cells by every line; the room is the set of cells round the phone whose edge costs least, where an edge
 * along seen wall is nearly free and any other edge costs its length. A side never seen ends up on the box round
 * everything, and comes back in `gaps`.
 */
export function closeOutline(lines, seeds, bounds) {
  const [u0, v0, u1, v1] = [bounds[0] - MARGIN, bounds[1] - MARGIN, bounds[2] + MARGIN, bounds[3] + MARGIN];
  let cells = [{ poly: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], tags: ["b0", "b1", "b2", "b3"] }];
  lines.forEach((L, k) => { cells = cells.flatMap((cell) => split(cell, L, k)); });

  const N = cells.length, S = N, T = N + 1, arcs = [], pieces = [];
  const byLine = lines.map(() => []), boxEdges = [];
  cells.forEach((cell, i) => {
    const P = cell.poly, g = P.reduce((m, p) => [m[0] + p[0] / P.length, m[1] + p[1] / P.length], [0, 0]);
    P.forEach((p, j) => {
      const q = P[(j + 1) % P.length], tag = cell.tags[j];
      if (typeof tag === "string") { boxEdges.push({ cell: i, p, q, tag }); return; }
      const L = lines[tag], a = L.d[0] * p[0] + L.d[1] * p[1], b = L.d[0] * q[0] + L.d[1] * q[1];
      byLine[tag].push({ cell: i, lo: Math.min(a, b), hi: Math.max(a, b), side: L.n[0] * g[0] + L.n[1] * g[1] > L.c });
    });
  });
  const shared = [];
  byLine.forEach((edges, k) => {
    for (const A of edges) {
      if (!A.side) continue;
      for (const B of edges) {
        if (B.side) continue;
        const lo = Math.max(A.lo, B.lo), hi = Math.min(A.hi, B.hi);
        if (hi - lo > 0.05) shared.push({ a: A.cell, b: B.cell, k, lo, hi, seen: overlap(lo, hi, lines[k].cover) });
      }
    }
  });
  const cost = (len, seen) => len - seen + 0.05 * seen;
  for (const e of shared) { const c = cost(e.hi - e.lo, e.seen); arcs.push([e.a, e.b, c, c]); }
  for (const e of boxEdges) arcs.push([e.cell, T, Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]), 0]);
  let seeded = 0;
  for (const p of seeds) {
    const i = cells.findIndex((cell) => inside(cell.poly, p));
    if (i >= 0) { arcs.push([S, i, 1e15, 0]); seeded++; }
  }
  if (!seeded) return null;
  cells.forEach((cell, i) => arcs.push([S, i, (ROOMY * Math.abs(area2(cell.poly))) / 2, 0]));
  const room = minCut(N + 2, S, T, arcs).slice(0, N);

  // The room's edge, as pieces of line between a cell in it and one outside, chained into loops.
  const at = (k, s) => { const L = lines[k]; return [L.n[0] * L.c + L.d[0] * s, L.n[1] * L.c + L.d[1] * s]; };
  for (const e of shared) if (room[e.a] !== room[e.b]) pieces.push({ p: at(e.k, e.lo), q: at(e.k, e.hi), tag: e.k, seen: e.seen });
  for (const e of boxEdges) if (room[e.cell]) pieces.push({ p: e.p, q: e.q, tag: e.tag, seen: 0 });
  const near = (a, b) => Math.abs(a[0] - b[0]) < 0.5 && Math.abs(a[1] - b[1]) < 0.5;
  const used = pieces.map(() => false), loops = [];
  for (let s0 = 0; s0 < pieces.length; s0++) {
    if (used[s0]) continue;
    used[s0] = true;
    const chain = [pieces[s0]];
    let end = pieces[s0].q;
    while (!near(end, chain[0].p)) {
      let found = -1, flip = false;
      for (let i = 0; i < pieces.length && found < 0; i++) {
        if (used[i]) continue;
        if (near(pieces[i].p, end)) found = i;
        else if (near(pieces[i].q, end)) { found = i; flip = true; }
      }
      if (found < 0) break;
      used[found] = true;
      const pc = pieces[found];
      chain.push(flip ? { ...pc, p: pc.q, q: pc.p } : pc);
      end = chain[chain.length - 1].q;
    }
    if (near(end, chain[0].p) && chain.length >= 3) loops.push(chain);
  }
  if (!loops.length) return null;
  const outer = loops.reduce((a, b) => (Math.abs(area2(b.map((pc) => pc.p))) > Math.abs(area2(a.map((pc) => pc.p))) ? b : a));
  // Pieces on the same line make one side.
  const sides = [];
  for (const pc of outer) {
    const last = sides[sides.length - 1];
    if (last && last.tag === pc.tag) { last.q = pc.q; last.seen += pc.seen; } else sides.push({ ...pc });
  }
  if (sides.length > 1 && sides[0].tag === sides[sides.length - 1].tag) {
    const last = sides.pop();
    sides[0] = { ...sides[0], p: last.p, seen: sides[0].seen + last.seen };
  }
  const outline = sides.map((sd) => sd.p);
  if (outline.length < 3) return null;
  const gaps = sides.filter((sd) => typeof sd.tag === "string").map((sd) => [sd.p, sd.q]);
  const len = (sd) => Math.hypot(sd.q[0] - sd.p[0], sd.q[1] - sd.p[1]);
  const perimeter = sides.reduce((t, sd) => t + len(sd), 0), missing = gaps.reduce((t, [p, q]) => t + Math.hypot(q[0] - p[0], q[1] - p[1]), 0);
  return {
    outline, gaps, tags: sides.map((sd) => sd.tag),
    seen: sides.map((sd) => (typeof sd.tag === "string" ? 0 : Math.min(1, sd.seen / Math.max(1, len(sd))))),
    missing: perimeter ? missing / perimeter : 1,
    closed: !gaps.length && Math.abs(area2(outline)) / 2 >= 15000,
  };
}

/* ---------- the room ---------- */

/**
 * What a scan comes to: the walls seen so far (as segments, x1 z1 x2 z2), the outline and the sides of it never seen,
 * all in cm on the floor as the phone sent them; whether the outline is closed; and the ceiling's height, with whether
 * it was really seen. Null when there's nothing to go on.
 */
/**
 * What a mirror shows (docs/AUTOSCAN-MATH.md §13). ARKit puts what it sees in a mirror where it seems to be: this room,
 * turned over, behind the mirror's wall. The glass itself shows next to nothing, so that wall may not be found at all;
 * but reflected back across it (p' = p − 2(n·p − c)·n), most of what's behind lands on spots seen in front, which
 * a real room behind a wall, or what's seen through a door, doesn't. Tried at each place the spots pile up (both
 * ways) past anywhere the phone went, where a little of a wall was seen. Walls that run across it land on themselves
 * across any line, so they're left out of the test; and the heaviest wall behind it that runs its way has to land on
 * one in front too: the room's far wall, in a mirror. The best such place on each side wins. Returns the indexes of
 * the spots behind the mirrors, and each mirror's wall: halfway between the spots behind and where they land in
 * front, across as far along as they go ({ k: 0 when it runs along v, 1 along u, c, t0, t1 }).
 */
function mirrored(uv, cells, seeds) {
  const out = new Set(), walls = [];
  if (!seeds.length) return { out, walls };
  const ws = cells.map((p) => p.w);
  for (const k of [0, 1]) {
    const o = uv.map((p) => p[k]), t = uv.map((p) => p[1 - k]);
    // The walls that run across (the heaviest pile the other way, and any ACROSS as heavy): left out, as spots to test
    // and as spots to land on.
    const runs = piles(t, ws).map((at) => [at, t.reduce((s, b, i) => s + (Math.abs(b - at) <= TOL ? ws[i] : 0), 0)]);
    const heaviest = Math.max(0, ...runs.map((r) => r[1])), across = runs.filter((r) => r[1] >= ACROSS * heaviest).map((r) => r[0]);
    const mine = t.map((b) => !across.some((at) => Math.abs(b - at) <= TOL));
    const total = ws.reduce((s, w, i) => s + (mine[i] ? w : 0), 0);
    let lo = Infinity, hi = -Infinity;
    for (const s of seeds) { lo = Math.min(lo, s[k]); hi = Math.max(hi, s[k]); }
    const key = (a, b) => (Math.floor(a / MIRROR_NEAR) + 5e5) * 1e6 + (Math.floor(b / MIRROR_NEAR) + 5e5), grid = new Map();
    o.forEach((a, i) => { const q = key(a, t[i]), g = grid.get(q); if (g) g.push(i); else grid.set(q, [i]); });
    const nearest = (a, b) => { // the spot nearest (a, b), within MIRROR_NEAR, not on a wall across; -1 when there's none
      const ga = Math.floor(a / MIRROR_NEAR), gb = Math.floor(b / MIRROR_NEAR);
      let best = -1, bd = MIRROR_NEAR;
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
        const g = grid.get((ga + x + 5e5) * 1e6 + (gb + y + 5e5));
        if (g) for (const j of g) { const dd = Math.hypot(o[j] - a, t[j] - b); if (mine[j] && dd <= bd) { bd = dd; best = j; } }
      }
      return best;
    };
    const best = {};
    for (const c of piles(o, ws)) {
      const side = c > hi + MIRROR_PAST ? 1 : c < lo - MIRROR_PAST ? -1 : 0;
      if (!side) continue;
      let on = 0, behind = 0, back = 0;
      const idx = [], mids = [], hit = new Set();
      o.forEach((a, i) => {
        if (!mine[i]) return;
        const off = (a - c) * side;
        if (Math.abs(off) <= TOL) on += ws[i];
        else if (off > BEHIND) {
          idx.push(i); behind += ws[i];
          const j = nearest(2 * c - a, t[i]);
          if (j >= 0) { back += ws[i]; hit.add(i); mids.push([(a + o[j]) / 2, ws[i], t[i]]); }
        }
      });
      if (!(on >= LEAST_WEIGHT && behind >= Math.max(10 * LEAST_WEIGHT, MIRROR_LEAST * total) && back >= MIRROR_MATCH * behind)) continue;
      if (best[side] && best[side].back >= back) continue;
      // The heaviest wall behind that runs the mirror's way lands on one in front.
      const far = piles(idx.map((i) => o[i]), idx.map((i) => ws[i]))[0];
      if (far === undefined) continue;
      let farW = 0, farBack = 0;
      for (const i of idx) if (Math.abs(o[i] - far) <= TOL) { farW += ws[i]; if (hit.has(i)) farBack += ws[i]; }
      if (!(farW > 0 && farBack >= MIRROR_MATCH * farW)) continue;
      mids.sort((p, q) => p[0] - q[0]);
      let acc = 0, mid = mids[0][0];
      for (const [m, w] of mids) { acc += w; if (acc >= back / 2) { mid = m; break; } }
      const ts = mids.map((p) => p[2]);
      if (Math.max(...ts) - Math.min(...ts) < MIRROR_RUN) continue;
      best[side] = { back, idx, wall: { k, c: mid, t0: Math.min(...ts), t1: Math.max(...ts) } };
    }
    for (const b of Object.values(best)) { for (const i of b.idx) out.add(i); walls.push(b.wall); }
  }
  return { out, walls };
}

export function solveRoom(raw) {
  const ev = evidence(raw);
  if (!ev || ev.cells.length < 3) return null;
  const phi = mainDirection(ev.cells), c = Math.cos(phi), s = Math.sin(phi);
  const toUV = ([x, z]) => [x * c + z * s, z * c - x * s], toXZ = ([u, v]) => [u * c - v * s, u * s + v * c];
  let uv = ev.cells.map((p) => toUV([p.x, p.z]));
  let seeds = ev.trail.map(toUV);
  if (!seeds.length) {
    let W = 0, mu = 0, mv = 0;
    ev.cells.forEach((p, i) => { W += p.w; mu += uv[i][0] * p.w; mv += uv[i][1] * p.w; });
    seeds = [[mu / W, mv / W]];
  }
  const middle = seeds.reduce((m, p) => [m[0] + p[0] / seeds.length, m[1] + p[1] / seeds.length], [0, 0]);
  let cells = ev.cells;
  // What a mirror shows isn't in the room; the mirror's wall is, as surely as a wall patch, where the two meet.
  const glass = mirrored(uv, cells, seeds);
  if (glass.out.size) {
    const keep = (_, i) => !glass.out.has(i);
    cells = cells.filter(keep);
    uv = uv.filter(keep);
    for (const { k, c: at, t0, t1 } of glass.walls) {
      const n = Math.max(1, Math.round((t1 - t0) / 4));
      for (let j = 0; j <= n; j++) {
        const t = t0 + ((t1 - t0) * j) / n, p = k === 0 ? [at, t] : [t, at], [x, z] = toXZ(p);
        cells.push({ x, z, w: WEIGHT.wall, pw: WEIGHT.wall, top: ev.height });
        uv.push(p);
      }
    }
  }
  const lines = againstWalls(findLines(cells, phi, seeds), middle);
  const clear = seeds.filter(([u, v]) => !lines.some((L) => onLine(L, { u, v }, SEED_CLEAR)));
  const all = [...uv, ...seeds], bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [u, v] of all) { bounds[0] = Math.min(bounds[0], u); bounds[1] = Math.min(bounds[1], v); bounds[2] = Math.max(bounds[2], u); bounds[3] = Math.max(bounds[3], v); }
  const shape = closeOutline(lines, clear.length ? clear : seeds, bounds);
  const sd = shape ? sideSpread(shape, lines) : [];
  const ends = (L, lo, hi) => [...toXZ([L.n[0] * L.c + L.d[0] * lo, L.n[1] * L.c + L.d[1] * lo]), ...toXZ([L.n[0] * L.c + L.d[0] * hi, L.n[1] * L.c + L.d[1] * hi])];
  return {
    phi, floor: ev.floor, height: ev.height, sureHeight: ev.sure,
    walls: lines.flatMap((L) => L.cover.map(([lo, hi]) => ends(L, lo, hi))),
    outline: shape ? shape.outline.map(toXZ) : null,
    gaps: shape ? shape.gaps.map(([p, q]) => [...toXZ(p), ...toXZ(q)]) : [],
    seen: shape ? shape.seen : [],
    missing: shape ? shape.missing : 1,
    closed: !!(shape && shape.closed),
    sd, acc: shape && shape.closed ? roomAcc(shape.outline, sd) : null,
  };
}

/**
 * How sure each side's length is, in cm (one standard deviation, from the fit alone): a side runs between the walls at
 * its two ends, so it's as sure as they are, more so where they cross it square. Null for a side by one never seen.
 */
function sideSpread({ tags }, lines) {
  const m = tags.length, seen = (k) => typeof k !== "string";
  return tags.map((k, i) => {
    const a = tags[(i - 1 + m) % m], b = tags[(i + 1) % m];
    if (!seen(k) || !seen(a) || !seen(b)) return null;
    const L = lines[k], end = (M) => M.se / Math.max(0.2, Math.abs(L.n[0] * M.n[1] - L.n[1] * M.n[0]));
    return Math.hypot(end(lines[a]), end(lines[b]));
  });
}

/**
 * The room's sizes are within about ±acc cm, in whole cm: twice the spread of its least sure side (95%), the fit and
 * ARKit's own measuring (SCALE of the side's length) together. Only asked for a room seen all round.
 */
function roomAcc(outline, sd) {
  let top = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    if (sd[i] !== null) top = Math.max(top, 2 * Math.hypot(sd[i], SCALE * Math.hypot(q[0] - p[0], q[1] - p[1])));
  });
  return Math.max(1, Math.ceil(top));
}

/** What the scan screen draws while the user walks: the same as solveRoom, in whole centimetres. */
export function liveView(raw) {
  const r = (a) => a.map((v) => Math.round(v));
  const s = solveRoom(raw);
  if (!s) return { walls: [], outline: [], gaps: [], closed: false };
  return { walls: s.walls.map(r), outline: s.outline ? s.outline.map(r) : [], gaps: s.gaps.map(r), closed: s.closed };
}

/* ---------- doors and windows (docs/AUTOSCAN-MATH.md §7, §8 and §11, from ARKit's named patches) ---------- */

const OPEN_NEAR = 25; // cm: how far behind the outline's wall ARKit's door or window patch can be (set back in the wall)
const OPEN_IN = 6; // cm: and how far in front of it, in the room: farther, it's an open leaf or a wardrobe standing there
const OPEN_TURN = 0.26; // sin 15°: how far it can be turned from that wall
const DOOR_TALL = 150; // cm above the floor a door's patch reaches up to at least, and
const DOOR_LOW = 80; // cm it comes down to at most: higher up and not reaching down, it's a cupboard
const OPEN_JOIN = 10; // cm: patches of one kind on one wall this close are one door or window
const OPEN_PIECE = 20; // cm: a shorter patch's direction can't be trusted; longer ones are kept even when short of a
//                         door, as ARKit can cut one door into pieces, and only what they make together has to be wide enough

/**
 * The doors and windows ARKit named, on the outline's walls, as RoomPlan's are ({ cx, cz, yaw, w, h }, cm on the floor).
 * A patch that lies along a wall, turned its way and in it (a closed door is often set back into its wall, by more when
 * it opens away from the room), becomes a stretch of that wall, and stretches of one kind that overlap or nearly touch
 * are one: ARKit often makes one door out of two patches. An open door's leaf and a wardrobe's doors stand in the room,
 * even when a leaf hinged by a corner runs along the next wall, so neither is taken for a door in a wall.
 */
export function openingsOf(raw, outline) {
  const out = { doors: [], windows: [] };
  if (!raw || !Array.isArray(raw.planes) || !Array.isArray(outline) || outline.length < 3 || !fin(raw.floorY)) return out;
  const turn = Math.sign(area2(outline)) || 1; // which way round the outline goes, so which side of each wall is the room
  const sides = outline.map((p, i) => {
    const q = outline[(i + 1) % outline.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    return { p, len, u, inward: [-u[1] * turn, u[0] * turn] };
  });
  const found = new Map(); // "side kind" → [[from, to, height]], cm along the side
  for (const pl of raw.planes) {
    if (!pl || (pl.kind !== "door" && pl.kind !== "window")) continue;
    const { a, b } = pl;
    if (!Array.isArray(a) || !Array.isArray(b) || ![a[0], a[1], b[0], b[1]].every(fin)) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < OPEN_PIECE) continue;
    if (pl.kind === "door" && !(fin(pl.y0) && fin(pl.y1) && pl.y1 - raw.floorY >= DOOR_TALL && pl.y0 - raw.floorY <= DOOR_LOW)) continue;
    const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let best = null;
    sides.forEach((s, i) => {
      if (Math.abs(dir[0] * s.u[1] - dir[1] * s.u[0]) > OPEN_TURN) return;
      const into = (mid[0] - s.p[0]) * s.inward[0] + (mid[1] - s.p[1]) * s.inward[1], off = Math.abs(into);
      if (into > OPEN_IN || into < -OPEN_NEAR) return;
      const ta = (a[0] - s.p[0]) * s.u[0] + (a[1] - s.p[1]) * s.u[1], tb = (b[0] - s.p[0]) * s.u[0] + (b[1] - s.p[1]) * s.u[1];
      const lo = Math.max(0, Math.min(ta, tb)), hi = Math.min(s.len, Math.max(ta, tb));
      if (hi - lo < Math.max(0.5 * len, OPEN_PIECE)) return; // mostly past the end of this wall
      if (!best || off < best.off) best = { i, off, lo, hi };
    });
    if (!best) continue;
    const key = `${best.i} ${pl.kind}`, h = fin(pl.y0) && fin(pl.y1) && pl.y1 > pl.y0 ? pl.y1 - pl.y0 : 0;
    if (!found.has(key)) found.set(key, []);
    found.get(key).push([best.lo, best.hi, h]);
  }
  for (const [key, list] of found) {
    const [i, kind] = key.split(" "), s = sides[+i], merged = [];
    list.sort((x, y) => x[0] - y[0]);
    for (const sp of list) {
      const last = merged[merged.length - 1];
      if (last && sp[0] <= last[1] + OPEN_JOIN) { last[1] = Math.max(last[1], sp[1]); last[2] = Math.max(last[2], sp[2]); } else merged.push([...sp]);
    }
    for (const [lo, hi, h] of merged) {
      if (hi - lo < ROOM_LIMITS.opening[0]) continue;
      const t = (lo + hi) / 2;
      out[kind === "door" ? "doors" : "windows"].push({ cx: s.p[0] + s.u[0] * t, cz: s.p[1] + s.u[1] * t, yaw: Math.atan2(s.u[1], s.u[0]), w: hi - lo, ...(h && { h }) });
    }
  }
  return out;
}

/** Most of the outline has to be real wall for the room to be worth offering: one side may be missing, no more. */
export const MOST_MISSING = 0.35;

/**
 * The Arcasa room a scan describes, through the same conversion as a LiDAR scan (roomplan.js), marked as an Auto Scan,
 * with the doors and windows ARKit named: { solved, room }. room is null when too little of the outline was seen;
 * closed says whether all of it was.
 */
export function autoRoom(raw, names) {
  const solved = solveRoom(raw);
  if (!solved || !solved.outline || solved.missing > MOST_MISSING) return { solved, room: null, closed: false };
  const O = solved.outline;
  const walls = O.map((p, i) => {
    const q = O[(i + 1) % O.length];
    return { cx: (p[0] + q[0]) / 2, cz: (p[1] + q[1]) / 2, yaw: Math.atan2(q[1] - p[1], q[0] - p[0]), w: Math.hypot(q[0] - p[0], q[1] - p[1]), ...(solved.sureHeight && { h: solved.height }) };
  });
  const { doors, windows } = openingsOf(raw, O);
  const room = convertRoomPlan({ walls, floors: [O], doors, windows }, names);
  return { solved, room: room && { ...room, source: "autoscan", ...(solved.acc && { acc: solved.acc }) }, closed: solved.closed };
}
