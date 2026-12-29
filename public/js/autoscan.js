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
const MIN_RUN = 40; // cm of a wall seen in one stretch before it counts as one
const MIN_WEIGHT = 10; // that many points on it (an upright plane counts more)
const MERGE = 15; // cm: two parallel walls closer than this are one
const SNAP = 8; // degrees: a wall this close to the room's main directions is squared up to them
const ANGLED_RUN = 100; // cm: a wall at an angle has to be seen this long in one stretch to be kept
const IN_FRONT = 150; // cm: a line this close in front of a taller wall, along it, is furniture against that wall
const TALLER = 15; // cm: how much higher the wall behind has to be seen
const ROOMY = 0.0005; // a little for every cm² of floor, so when two outlines cost the same the bigger room wins
const MARGIN = 15; // cm round everything seen: a wall never seen ends up out here
const REACH = 600; // cm past where the phone went: anything farther was seen through a door or a window
const SEED_CLEAR = 20; // cm: where the phone went, this near a wall, isn't taken as inside the room
const DEFAULT_H = 270; // cm: the ceiling, until it's seen
const MOST_LINES = 30;
const WEIGHT = { wall: 3, window: 2, door: 2, none: 1.5 }; // per sample every 4 cm along an upright plane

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
  const add = (x, z, w, top) => {
    if (box && (x < box[0] || x > box[1] || z < box[2] || z > box[3])) return;
    const key = (Math.floor(x / CELL) + 5e5) * 1e6 + (Math.floor(z / CELL) + 5e5);
    let c = grid.get(key);
    if (!c) grid.set(key, (c = { x: 0, z: 0, w: 0, top: -Infinity }));
    c.x += x * w; c.z += z * w; c.w += w; c.top = Math.max(c.top, top);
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
    for (let k = 0; k <= n; k++) add(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, w, top);
  }
  const cells = [...grid.values()].map((c) => ({ x: c.x / c.w, z: c.z / c.w, w: c.w, top: c.top }));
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
 * A wall's line: n·p = c, with d along it. cover is what was seen of it, as [from, to] along d; long its longest stretch
 * seen with at least `need` worth of spots in it (a few stray spots in a row aren't a wall); top how high up it was seen
 * (most of its spots are lower), in cm above the floor.
 */
function measureLine(pts, n, c, need = MIN_WEIGHT) {
  const d = [n[1], -n[0]], along = [], tops = [];
  let w = 0;
  for (const p of pts) {
    if (Math.abs(n[0] * p.u + n[1] * p.v - c) > TOL) continue;
    along.push([d[0] * p.u + d[1] * p.v, p.w]);
    tops.push(p.top);
    w += p.w;
  }
  tops.sort((a, b) => a - b);
  along.sort((a, b) => a[0] - b[0]);
  const cover = [], weight = [];
  for (const [a, pw] of along) {
    const last = cover[cover.length - 1];
    if (last && a - CELL / 2 - last[1] <= JOIN) { last[1] = Math.max(last[1], a + CELL / 2); weight[weight.length - 1] += pw; }
    else { cover.push([a - CELL / 2, a + CELL / 2]); weight.push(pw); }
  }
  return { n, c, d, cover, run: cover.reduce((t, [lo, hi]) => t + hi - lo, 0),
    long: cover.reduce((m, [lo, hi], i) => (weight[i] >= need ? Math.max(m, hi - lo) : m), 0),
    top: tops.length ? tops[Math.floor(tops.length * 0.8)] : 0, w };
}

/** The line at offset c0 along n, moved to the middle of the spots on it. */
function lineAt(pts, n, c0) {
  let sw = 0, sc = 0;
  for (const p of pts) {
    const o = n[0] * p.u + n[1] * p.v;
    if (Math.abs(o - c0) <= TOL) { sw += p.w; sc += o * p.w; }
  }
  return sw ? measureLine(pts, n, sc / sw) : null;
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

const counts = (L) => L.long >= MIN_RUN && L.w >= MIN_WEIGHT;
const onLine = (L, p, off) => {
  if (Math.abs(L.n[0] * p.u + L.n[1] * p.v - L.c) > off) return false;
  const s = L.d[0] * p.u + L.d[1] * p.v;
  return L.cover.some(([lo, hi]) => s >= lo - JOIN && s <= hi + JOIN);
};

/**
 * The walls, as lines in the room's own frame: turned by -phi, so u runs along the main direction and v across it.
 * First the walls that run either main way, from where the spots pile up; then, from what's left, any long wall at an
 * angle. One a few degrees off the main ways is squared up to them.
 */
export function findLines(cells, phi) {
  const c = Math.cos(phi), s = Math.sin(phi);
  const pts = cells.map((p) => ({ u: p.x * c + p.z * s, v: p.z * c - p.x * s, w: p.w, top: fin(p.top) ? p.top : 0 }));
  if (pts.length < 2) return [];
  const lines = [];
  const parallelNear = (L) => lines.some((M) => Math.abs(M.n[0] * L.n[0] + M.n[1] * L.n[1]) > 0.999 && Math.abs(M.c * (M.n[0] * L.n[0] + M.n[1] * L.n[1]) - L.c) < MERGE);
  for (const n of [[0, 1], [1, 0]]) {
    const offs = pts.map((p) => n[0] * p.u + n[1] * p.v);
    for (const at of piles(offs, pts.map((p) => p.w))) {
      const L = lineAt(pts, n, at);
      if (L && counts(L) && !parallelNear(L)) lines.push(L);
    }
  }
  // What no wall so far explains: a long wall at an angle, found by trying lines through pairs of spots.
  let rest = pts.filter((p) => !lines.some((L) => onLine(L, p, TOL * 1.5)));
  const rnd = seeded(7);
  for (let round = 0; round < 4 && rest.length >= 20; round++) {
    let best = null;
    for (let it = 0; it < 300; it++) {
      const p = rest[Math.floor(rnd() * rest.length)], q = rest[Math.floor(rnd() * rest.length)];
      const du = q.u - p.u, dv = q.v - p.v, len = Math.hypot(du, dv);
      if (len < 50) continue;
      const n = [-dv / len, du / len], c0 = n[0] * p.u + n[1] * p.v;
      let w = 0;
      for (const r of rest) if (Math.abs(n[0] * r.u + n[1] * r.v - c0) <= TOL) w += r.w;
      if (!best || w > best.w) best = { n, c0, w };
    }
    if (!best) break;
    // The best line through its own spots (weighted least squares across it).
    const on = rest.filter((r) => Math.abs(best.n[0] * r.u + best.n[1] * r.v - best.c0) <= TOL);
    let W = 0, mu = 0, mv = 0;
    for (const r of on) { W += r.w; mu += r.u * r.w; mv += r.v * r.w; }
    mu /= W; mv /= W;
    let suu = 0, suv = 0, svv = 0;
    for (const r of on) { const a = r.u - mu, b = r.v - mv; suu += a * a * r.w; suv += a * b * r.w; svv += b * b * r.w; }
    const th = 0.5 * Math.atan2(2 * suv, suu - svv), deg = ((((th / RAD) % 90) + 90) % 90);
    let L;
    if (Math.min(deg, 90 - deg) <= SNAP) {
      const n = Math.abs(Math.cos(th)) >= Math.abs(Math.sin(th)) ? [0, 1] : [1, 0];
      L = measureLine(pts, n, n[0] * mu + n[1] * mv);
    } else {
      // Only from what no other wall explains: a line across the room picks up a little of every wall it crosses.
      const n = [-Math.sin(th), Math.cos(th)];
      L = measureLine(rest, n, n[0] * mu + n[1] * mv, 2 * MIN_WEIGHT);
      if (L.long < ANGLED_RUN) L = null;
    }
    if (L && counts(L) && !parallelNear(L)) lines.push(L);
    rest = rest.filter((r) => Math.abs(best.n[0] * r.u + best.n[1] * r.v - best.c0) > TOL);
  }
  return lines.sort((a, b) => b.w - a.w).slice(0, MOST_LINES);
}

/**
 * Takes out the lines that are furniture standing against a wall: a line with a parallel one close behind it (seen
 * from `from`, inside the room), along most of its length, that was seen higher up. A wardrobe's front stops at its
 * top; the wall above it goes on to the ceiling.
 */
export function againstWalls(lines, from) {
  return lines.filter((A) => {
    const side = A.n[0] * from[0] + A.n[1] * from[1] - A.c;
    return !lines.some((B) => {
      if (B === A) return false;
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
    outline, gaps,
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
export function solveRoom(raw) {
  const ev = evidence(raw);
  if (!ev || ev.cells.length < 3) return null;
  const phi = mainDirection(ev.cells), c = Math.cos(phi), s = Math.sin(phi);
  const found = findLines(ev.cells, phi);
  const toUV = ([x, z]) => [x * c + z * s, z * c - x * s], toXZ = ([u, v]) => [u * c - v * s, u * s + v * c];
  const uv = ev.cells.map((p) => toUV([p.x, p.z]));
  let seeds = ev.trail.map(toUV);
  if (!seeds.length) {
    let W = 0, mu = 0, mv = 0;
    ev.cells.forEach((p, i) => { W += p.w; mu += uv[i][0] * p.w; mv += uv[i][1] * p.w; });
    seeds = [[mu / W, mv / W]];
  }
  const middle = seeds.reduce((m, p) => [m[0] + p[0] / seeds.length, m[1] + p[1] / seeds.length], [0, 0]);
  const lines = againstWalls(found, middle);
  const clear = seeds.filter(([u, v]) => !lines.some((L) => onLine(L, { u, v }, SEED_CLEAR)));
  const all = [...uv, ...seeds], bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [u, v] of all) { bounds[0] = Math.min(bounds[0], u); bounds[1] = Math.min(bounds[1], v); bounds[2] = Math.max(bounds[2], u); bounds[3] = Math.max(bounds[3], v); }
  const shape = closeOutline(lines, clear.length ? clear : seeds, bounds);
  const ends = (L, lo, hi) => [...toXZ([L.n[0] * L.c + L.d[0] * lo, L.n[1] * L.c + L.d[1] * lo]), ...toXZ([L.n[0] * L.c + L.d[0] * hi, L.n[1] * L.c + L.d[1] * hi])];
  return {
    phi, floor: ev.floor, height: ev.height, sureHeight: ev.sure,
    walls: lines.flatMap((L) => L.cover.map(([lo, hi]) => ends(L, lo, hi))),
    outline: shape ? shape.outline.map(toXZ) : null,
    gaps: shape ? shape.gaps.map(([p, q]) => [...toXZ(p), ...toXZ(q)]) : [],
    seen: shape ? shape.seen : [],
    missing: shape ? shape.missing : 1,
    closed: !!(shape && shape.closed),
  };
}

/** What the scan screen draws while the user walks: the same as solveRoom, in whole centimetres. */
export function liveView(raw) {
  const r = (a) => a.map((v) => Math.round(v));
  const s = solveRoom(raw);
  if (!s) return { walls: [], outline: [], gaps: [], closed: false };
  return { walls: s.walls.map(r), outline: s.outline ? s.outline.map(r) : [], gaps: s.gaps.map(r), closed: s.closed };
}

/** Most of the outline has to be real wall for the room to be worth offering: one side may be missing, no more. */
export const MOST_MISSING = 0.35;

/**
 * The Arcasa room a scan describes, through the same conversion as a LiDAR scan (roomplan.js), marked as an Auto Scan:
 * { solved, room }. room is null when too little of the outline was seen; closed says whether all of it was.
 */
export function autoRoom(raw, names) {
  const solved = solveRoom(raw);
  if (!solved || !solved.outline || solved.missing > MOST_MISSING) return { solved, room: null, closed: false };
  const O = solved.outline;
  const walls = O.map((p, i) => {
    const q = O[(i + 1) % O.length];
    return { cx: (p[0] + q[0]) / 2, cz: (p[1] + q[1]) / 2, yaw: Math.atan2(q[1] - p[1], q[0] - p[0]), w: Math.hypot(q[0] - p[0], q[1] - p[1]), ...(solved.sureHeight && { h: solved.height }) };
  });
  const room = convertRoomPlan({ walls, floors: [O] }, names);
  return { solved, room: room && { ...room, source: "autoscan" }, closed: solved.closed };
}
