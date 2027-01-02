// Auto Scan's test bench (public/js/autoscan.js): harsher than tests/autoscan.test.mjs, and slower, so not part of
// `npm test`. Many shapes and sizes (rectangles small to large, walls that turn in or out, steps, boxed corners, angled
// entrances with and without doors, L, U, bays, trapezoids), each scanned several ways: dense, normal and sparse
// feature points, ARKit's wall patches with few points, and wall patches alone. A room comes out right when it has as
// many corners as the real one and each is within 6 cm. For the rooms that come out right, it also checks how sure
// Auto Scan says each side's length is (the fit alone: these made-up scans have no ARKit scale error in them): the
// real length should be within twice that nearly every time.
//
//   node scripts/autoscan-bench.mjs [name filter] [--seeds=N] [--list] [--no-openings]
//     the table; --list lists every room that came out wrong; --no-openings leaves out ARKit's door and window patches
//   node scripts/autoscan-bench.mjs --files <folder>
//     what Auto Scan makes now of each scan file saved in the app (Save scan file), next to what it made then. A file
//     can be given the room's real corners, as "truth": [[x, z], ...] in cm in the scan's own frame, to be scored too.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { solveRoom, autoRoom, openingsOf } from "../public/js/autoscan.js";

const RAD = Math.PI / 180;
const NO_OPENINGS = process.argv.includes("--no-openings");
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const gauss = (R) => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };

const inPoly = (O, x, z) => O.reduce((inn, p, i) => { const q = O[(i + 1) % O.length];
  return (p[1] > z) !== (q[1] > z) && x < p[0] + ((z - p[1]) * (q[0] - p[0])) / (q[1] - p[1]) ? !inn : inn; }, false);
const segDist = (x, z, p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], k = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - p[0] - k * dx, z - p[1] - k * dz); };
const wallDist = (O, x, z) => Math.min(...O.map((p, i) => segDist(x, z, p, O[(i + 1) % O.length])));

/**
 * A scan of `outline` (plan cm) as ARKit might give it.
 *   density: band points per metre of wall; gappy: share of each wall that's plain (no points), in stretches;
 *   noise: cm at 1 m, growing by `grow` cm a metre farther from where the phone walked;
 *   planes: chance each wall face gets an upright plane, with its ends `slop` cm off and up to `tilt` degrees off;
 *   doors: [{ wall, at, w }] (at: middle, cm along the wall), 205 high, the leaf open into the room half the time;
 *   windows: [{ wall, at, w, sill, top }];
 *   mirrors: [{ wall, from, to, top }] (cm along the wall, and how high): the glass has no points of its own, and what
 *   the phone sees in it, ARKit puts where it seems to be, behind the wall (reflected across it); a wall that's mostly
 *   mirror gets no wall patch. Drawn from their own random numbers too.
 *   where ARKit makes wall patches (planes > 0) it also names some doors and windows: a closed door's patch lies in its
 *   wall, an open door's stands square into the room (ARKit can call the leaf a door), and a window's lies in its wall.
 *   These are drawn from their own random numbers, so the rest of each scan is the same with or without them.
 *   furniture: wardrobes and shelves against walls; strays and lights.
 */
function scan(O, o = {}) {
  const { seed = 1, turn = 0, at = [0, 0], density = 20, gappy = 0.2, noise = 1, grow = 0.6, planes = 0, slop = 12, tilt = 0.8,
    doors = [], windows = [], mirrors = [], furniture = [], strays = 150, floor = -140, ceiling = 262, ceilingSeen = true, lowDensity = 12 } = o;
  const R = rng(seed * 7919 + 17), c = Math.cos(turn), s = Math.sin(turn), W = ([x, z]) => [at[0] + x * c - z * s, at[1] + x * s + z * c];
  // Where the phone walked: spots 60–120 cm from the walls, all round.
  const xs = O.map((p) => p[0]), zs = O.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const walk = [];
  for (let x = x0 + 20; x <= x1; x += 25) for (let z = z0 + 20; z <= z1; z += 25) {
    if (!inPoly(O, x, z)) continue;
    const d = wallDist(O, x, z);
    if (d >= 60 && d <= 130) walk.push([x, z]);
  }
  if (!walk.length) for (let x = x0 + 10; x <= x1; x += 15) for (let z = z0 + 10; z <= z1; z += 15) if (inPoly(O, x, z) && wallDist(O, x, z) >= 40) walk.push([x, z]);
  const far = (x, z) => Math.min(...walk.map((p) => Math.hypot(p[0] - x, p[1] - z))) / 100; // metres
  const pts = [], seen = []; // seen: every point put, where it really is (for the mirrors)
  const put = (x, y, z, nx, nz, r = R) => {
    // Off along the wall's normal mostly (depth), a little along it.
    const sd = noise + grow * Math.max(0, far(x, z) - 1), e = gauss(r) * sd, a = gauss(r) * sd * 0.3;
    const [wx, wz] = W([x + nx * e - nz * a, z + nz * e + nx * a]);
    pts.push(wx, y, wz);
    if (r === R) seen.push([x, y, z, nx, nz]);
  };
  const outPlanes = [], openLeaf = new Set(), named = []; // named: the openings ARKit made a patch in the wall for
  O.forEach((p, i) => {
    const q = O[(i + 1) % O.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len;
    const nx = -uz, nz = ux;
    // Plain stretches: where ARKit finds nothing.
    const plain = [];
    let t = R() * 60;
    while (t < len) { const g = R() < gappy ? 20 + R() * 70 : 0; if (g) plain.push([t, t + g]); t += g + 30 + R() * 90; }
    const isPlain = (t) => plain.some(([a, b]) => t >= a && t <= b);
    const dr = doors.filter((d) => d.wall === i), mr = mirrors.filter((m) => m.wall === i);
    const inDoor = (t) => dr.some((d) => Math.abs(t - d.at) <= d.w / 2);
    const inMirror = (t, y) => mr.some((m) => t >= m.from && t <= m.to && y < floor + m.top);
    const nBand = Math.round((len / 100) * density), nLow = Math.round((len / 100) * lowDensity);
    for (let k = 0; k < nBand; k++) {
      const t = R() * len;
      if (isPlain(t)) continue;
      const y = inDoor(t) ? floor + 208 + R() * (ceiling - 214) : floor + 192 + R() * (ceiling - 198);
      if (!inMirror(t, y)) put(p[0] + ux * t, y, p[1] + uz * t, nx, nz);
    }
    for (let k = 0; k < nLow; k++) { const t = R() * len, y = floor + 20 + R() * 160; if (!isPlain(t) && !inDoor(t) && !inMirror(t, y)) put(p[0] + ux * t, y, p[1] + uz * t, nx, nz); }
    // The plane on this face, if ARKit made one: ends off, a little turned and moved.
    if (R() < planes && len > 25) {
      const a0 = (R() - 0.5) * 2 * slop, b0 = (R() - 0.5) * 2 * slop, th = (R() - 0.5) * 2 * tilt * RAD, off = gauss(R) * 1;
      const mid = [(p[0] + q[0]) / 2 + nx * off, (p[1] + q[1]) / 2 + nz * off], L = len / 2;
      const du = ux * Math.cos(th) - uz * Math.sin(th), dz = ux * Math.sin(th) + uz * Math.cos(th);
      const A = [mid[0] - du * (L + a0), mid[1] - dz * (L + a0)], B = [mid[0] + du * (L + b0), mid[1] + dz * (L + b0)];
      if (mr.reduce((t, m) => t + m.to - m.from, 0) < len / 2) outPlanes.push({ kind: "wall", a: W(A), b: W(B), y0: floor + 10, y1: floor + ceiling - 5 });
    }
    // Open door leaves: upright, at right angles into the room, 205 high.
    for (const d of dr) if (R() < 0.5) {
      openLeaf.add(d);
      const hx = p[0] + ux * (d.at - d.w / 2), hz = p[1] + uz * (d.at - d.w / 2);
      for (let k = 0; k < d.w / 4; k++) { const r = R() * d.w; put(hx + nx * r, floor + 20 + R() * 185, hz + nz * r, ux, uz); }
    }
  });
  // ARKit's door and window patches, where it makes patches at all.
  if (planes > 0 && !NO_OPENINGS) {
    const R2 = rng(seed * 7919 + 99991);
    O.forEach((p, i) => {
      const q = O[(i + 1) % O.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, nx = -uz, nz = ux;
      const at = (t, o = 0) => W([p[0] + ux * t + nx * o, p[1] + uz * t + nz * o]);
      for (const d of doors.filter((d) => d.wall === i)) {
        if (openLeaf.has(d)) { // the leaf, from its hinge straight into the room
          if (R2() < 0.5) outPlanes.push({ kind: "door", a: at(d.at - d.w / 2, 3), b: at(d.at - d.w / 2, d.w - 3 + (R2() - 0.5) * 10), y0: floor + 3, y1: floor + 203 });
        } else if (R2() < 0.7) { // the closed door, set a little back into its wall, its ends a few cm off
          const rec = -1 - R2() * 3;
          outPlanes.push({ kind: "door", a: at(d.at - d.w / 2 + (R2() - 0.5) * 12, rec), b: at(d.at + d.w / 2 + (R2() - 0.5) * 12, rec), y0: floor + 3 + R2() * 20, y1: floor + 195 + R2() * 10 });
          named.push({ kind: "door", mid: at(d.at), w: d.w });
        }
      }
      for (const w of windows.filter((w) => w.wall === i)) if (R2() < 0.7) {
        outPlanes.push({ kind: "window", a: at(w.at - w.w / 2 + (R2() - 0.5) * 12, -2), b: at(w.at + w.w / 2 + (R2() - 0.5) * 12, -2), y0: floor + w.sill, y1: floor + w.top });
        named.push({ kind: "window", mid: at(w.at), w: w.w });
      }
    });
  }
  // Furniture against walls: { wall, from, to, deep, high } (cm along the wall).
  for (const f of furniture) {
    const p = O[f.wall], q = O[(f.wall + 1) % O.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, nx = -uz, nz = ux;
    const inward = inPoly(O, (p[0] + q[0]) / 2 + nx * 5, (p[1] + q[1]) / 2 + nz * 5) ? 1 : -1;
    for (let k = 0; k < ((f.to - f.from) / 100) * density * 2; k++) {
      const t = f.from + R() * (f.to - f.from), y = floor + 20 + R() * (f.high - 20);
      put(p[0] + ux * t + inward * nx * f.deep, y, p[1] + uz * t + inward * nz * f.deep, nx, nz);
      // Its top, seen from below or the side: a few points at its height, across its depth.
      if (R() < 0.3) { const r = R() * f.deep; put(p[0] + ux * t + inward * nx * r, floor + f.high, p[1] + uz * t + inward * nz * r, nx, nz); }
    }
  }
  // What's seen in the mirrors: each point the phone, from somewhere it went, sees in the glass, reflected across it.
  if (mirrors.length) {
    const R3 = rng(seed * 7919 + 4243);
    for (const m of mirrors) {
      const p = O[m.wall], q = O[(m.wall + 1) % O.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len;
      const inward = inPoly(O, (p[0] + q[0]) / 2 - uz * 5, (p[1] + q[1]) / 2 + ux * 5) ? 1 : -1, nx = -uz * inward, nz = ux * inward; // into the room
      for (const [x, y, z, ax, az] of seen) {
        const o = (x - p[0]) * nx + (z - p[1]) * nz;
        if (o < 10) continue; // the mirror's own wall, and anything behind it
        const rx = x - 2 * o * nx, rz = z - 2 * o * nz, V = walk[Math.floor(R3() * walk.length)];
        const ov = (V[0] - p[0]) * nx + (V[1] - p[1]) * nz, s = ov / (ov + o); // where the sight line meets the glass
        const cx = V[0] + s * (rx - V[0]), cz = V[1] + s * (rz - V[1]), along = (cx - p[0]) * ux + (cz - p[1]) * uz, cy = s * y;
        if (along < m.from || along > m.to || cy >= floor + m.top) continue;
        // The reflected wall's normal, reflected.
        const dn = ax * nx + az * nz;
        put(rx, y, rz, ax - 2 * dn * nx, az - 2 * dn * nz, R3);
      }
    }
  }
  // Strays anywhere in the room, and a light on the ceiling.
  for (let k = 0; k < strays; k++) {
    let x, z, n = 0;
    do { x = x0 + R() * (x1 - x0); z = z0 + R() * (z1 - z0); } while (!inPoly(O, x, z) && ++n < 20);
    const [wx, wz] = W([x, z]); pts.push(wx, floor + R() * ceiling, wz);
  }
  const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2;
  for (let k = 0; k < 25; k++) { const [wx, wz] = W([lx + (R() - 0.5) * 30, lz + (R() - 0.5) * 30]); pts.push(wx, floor + ceiling - 12 - R() * 10, wz); }
  // ARKit's trail every 25 cm or so; here the walk spots in the order they were found (good enough to be inside).
  const trail = walk.filter((_, i) => i % 2 === 0).flatMap((p) => W(p));
  return { floorY: floor, ...(ceilingSeen && { ceilingY: floor + ceiling }), points: pts, planes: outPlanes, trail, named };
}

/* ---------- the rooms ---------- */
const rect = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]];
// A recess or a jut on the east wall: `depth` > 0 turns in (into the room), < 0 goes out.
const notch = (w, d, from, width, depth) => [[0, 0], [w, 0], [w, from], [w - depth, from], [w - depth, from + width], [w, from + width], [w, d], [0, d]];
const step = (w, d, at, off) => [[0, 0], [w, 0], [w, at], [w - off, at], [w - off, d], [0, d]];
const column = (w, d, a, b) => [[0, 0], [w - a, 0], [w - a, b], [w, b], [w, d], [0, d]];
const chamfer = (w, d, k) => [[0, 0], [w - k, 0], [w, k], [w, d], [0, d]];
const Lshape = (w, d, cw, cd) => [[0, 0], [w, 0], [w, d - cd], [w - cw, d - cd], [w - cw, d], [0, d]];
const U = [[0, 0], [600, 0], [600, 400], [420, 400], [420, 180], [180, 180], [180, 400], [0, 400]];
const bay = (w, d, k, f) => [[0, 0], [w, 0], [w, d], [w / 2 + f / 2 + k, d], [w / 2 + f / 2, d + k], [w / 2 - f / 2, d + k], [w / 2 - f / 2 - k, d], [0, d]];
const trap = [[0, 0], [450, 0], [450, 380], [0, 300]]; // one wall at about 10°
const skewed = [[0, 0], [480, 0], [380, 360], [0, 360]]; // one wall at 15° off square

const ROOMS = [];
const add = (name, O, extra = {}) => ROOMS.push({ name, O, ...extra });
for (const [w, d] of [[250, 220], [380, 300], [450, 380], [600, 450], [800, 550], [1000, 700], [700, 220], [240, 900]]) add(`rect ${w}x${d}`, rect(w, d));
for (const depth of [18, 25, 35, 50, 70, 100]) for (const width of [60, 100, 160]) add(`recess in ${depth} deep ${width} wide`, notch(450, 380, 120, width, depth));
for (const depth of [20, 40]) add(`recess out ${depth} deep 120 wide`, notch(450, 380, 120, 120, -depth));
for (const off of [15, 30, 60, 120]) add(`step ${off}`, step(450, 380, 190, off));
for (const [a, b] of [[30, 30], [45, 60], [60, 90]]) add(`boxed corner ${a}x${b}`, column(450, 380, a, b));
for (const k of [45, 65, 85, 110, 140]) {
  const len = Math.round(k * Math.SQRT2);
  add(`angled ${len}`, chamfer(450, 380, k));
  if (len >= 90) add(`angled ${len} + door`, chamfer(450, 380, k), { doors: [{ wall: 1, at: len / 2, w: Math.min(90, len - 10) }] });
}
add("L", Lshape(500, 450, 200, 150));
add("L small", Lshape(380, 320, 120, 100));
add("U", U);
add("bay", bay(450, 380, 60, 150));
add("trapezoid 10°", trap);
add("skewed 15°", skewed);
add("door in a wall", rect(450, 380), { doors: [{ wall: 0, at: 80, w: 85 }, { wall: 2, at: 300, w: 90 }], windows: [{ wall: 1, at: 190, w: 150, sill: 90, top: 210 }] });
add("doors and windows", rect(520, 410), { doors: [{ wall: 3, at: 60, w: 90 }, { wall: 0, at: 380, w: 160 }], windows: [{ wall: 1, at: 120, w: 120, sill: 95, top: 215 }, { wall: 1, at: 300, w: 120, sill: 95, top: 215 }, { wall: 2, at: 260, w: 240, sill: 0, top: 240 }] });
add("wardrobe + shelf", rect(450, 380), { furniture: [{ wall: 1, from: 0, to: 180, deep: 60, high: 210 }, { wall: 3, from: 50, to: 250, deep: 32, high: 200 }] });
add("mirror wardrobe", rect(450, 380), { mirrors: [{ wall: 1, from: 40, to: 300, top: 240 }] });
add("mirror wall", rect(400, 350), { mirrors: [{ wall: 2, from: 20, to: 380, top: 262 }] });
add("vestibule", [[0, 0], [380, 0], [450, 70], [450, 300], [420, 300], [420, 380], [0, 380]], { doors: [{ wall: 1, at: 50, w: 85 }] });

/* ---------- scoring ---------- */
const place = (O, turn, at) => O.map(([x, z]) => [at[0] + x * Math.cos(turn) - z * Math.sin(turn), at[1] + x * Math.sin(turn) + z * Math.cos(turn)]);
const nearest = (p, list) => Math.min(...list.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
const nearestAt = (p, list) => list.reduce((best, q, i) => (Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(p[0] - list[best][0], p[1] - list[best][1]) ? i : best), 0);
const area = (P) => Math.abs(P.reduce((t, p, i) => { const q = P[(i + 1) % P.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

const KINDS = {
  dense: { density: 30, gappy: 0.1, noise: 0.8, grow: 0.4 },
  normal: { density: 15, gappy: 0.25, noise: 1.2, grow: 0.7 },
  sparse: { density: 7, gappy: 0.35, noise: 1.5, grow: 1.0 },
  "planes+sparse": { density: 5, gappy: 0.4, noise: 1.5, grow: 1.0, planes: 0.75 },
  "planes only": { density: 0, lowDensity: 0, gappy: 0, strays: 60, planes: 0.9, slop: 8 },
};

const args = process.argv.slice(2);
if (args[0] === "--files") {
  const dir = args[1] || ".";
  const near = (p, list) => Math.min(...list.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
  const off = (a, b) => Math.max(...a.map((p) => near(p, b)), ...b.map((p) => near(p, a)));
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
    let file;
    try { file = JSON.parse(readFileSync(join(dir, name), "utf8")); } catch { console.log(`${name}: not JSON`); continue; }
    if (!file || !file.raw) { console.log(`${name}: not a scan file`); continue; }
    const s = solveRoom(file.raw), made = autoRoom(file.raw).room, then = file.room;
    const now = s && s.outline ? `${s.outline.length} corners, ${s.closed ? "closed" : "open"}, ${made ? `${made.w} × ${made.d} cm` : "no room"}` : "nothing";
    const was = then ? `${then.outline ? then.outline.length : 4} corners, ${then.w} × ${then.d} cm` : "no room";
    const truth = Array.isArray(file.truth) && s && s.outline ? `, ${s.outline.length === file.truth.length ? "same corners" : `${file.truth.length} corners really`}, off ${off(s.outline, file.truth).toFixed(1)} cm` : "";
    console.log(`${name}: ${(file.raw.points || []).length / 3} points, ${(file.raw.planes || []).length} wall patches. Now ${now}${truth}. When saved: ${was}.`);
  }
  process.exit(0);
}
const filter = args.find((a) => !a.startsWith("--")), list = args.includes("--list");
const SEEDS = +(args.find((a) => a.startsWith("--seeds="))?.slice(8) || 6);
const total = {}, fails = [];
const t0 = performance.now();
for (const room of ROOMS) {
  if (filter && !room.name.includes(filter)) continue;
  for (const [kind, k] of Object.entries(KINDS)) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const R = rng(seed * 131 + room.name.length * 7 + kind.length), turn = R() * 2 * Math.PI, at = [R() * 400 - 200, R() * 400 - 200];
      const raw = scan(room.O, { ...k, seed: seed + 1000 * kind.length, turn, at, doors: room.doors || [], windows: room.windows || [], mirrors: room.mirrors || [], furniture: room.furniture || [] });
      const s = solveRoom(raw), truth = place(room.O, turn, at);
      const T = (total[kind] ||= { n: 0, exact: 0, close: 0, room: 0, errs: [], areaErr: [], sides: 0, within: 0, sds: [], lenErrs: [], accs: [], named: 0, found: 0, wrong: 0 });
      T.n++;
      const got = s && s.outline;
      const offered = autoRoom(raw).room;
      if (offered) T.room++;
      let err = Infinity;
      if (got) err = Math.max(...truth.map((p) => nearest(p, got)), ...got.map((p) => nearest(p, truth)));
      const exact = got && got.length === truth.length && err < 6;
      if (exact) {
        T.exact++;
        // Each side's length against the real one, and how sure Auto Scan said it was.
        got.forEach((p, i) => {
          const sd = s.sd && s.sd[i];
          if (sd === null || sd === undefined) return;
          const q = got[(i + 1) % got.length], a = truth[nearestAt(p, truth)], b = truth[nearestAt(q, truth)];
          const e = Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]));
          T.sides++; if (e <= 2 * sd) T.within++;
          T.sds.push(sd); T.lenErrs.push(e);
        });
        if (s.acc) T.accs.push(s.acc);
        // The doors and windows ARKit named: each found where it is (middle within 15 cm, width within 20), and none
        // that aren't there.
        const op = openingsOf(raw, got), all = [...op.doors.map((o) => ({ ...o, kind: "door" })), ...op.windows.map((o) => ({ ...o, kind: "window" }))];
        const used = new Set();
        for (const o of raw.named) {
          T.named++;
          const k = all.findIndex((f, j) => !used.has(j) && f.kind === o.kind && Math.hypot(f.cx - o.mid[0], f.cz - o.mid[1]) <= 15 && Math.abs(f.w - o.w) <= 20);
          if (k >= 0) { used.add(k); T.found++; }
        }
        T.wrong += all.length - used.size;
      }
      if (s && s.closed) T.close++;
      if (got) { T.errs.push(err); T.areaErr.push(Math.abs(area(got) - area(truth)) / area(truth)); }
      if (!exact) fails.push(`${kind.padEnd(13)} ${room.name.padEnd(28)} #${seed}: ${got ? got.length : "-"} corners (${truth.length}), off ${got ? err.toFixed(0) : "-"} cm${s && s.closed ? "" : ", open"}`);
    }
  }
}
const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : NaN; };
const pct = (a, n) => ((100 * a) / n).toFixed(0).padStart(3) + "%";
console.log("kind           rooms  right shape  closed  offered  median corner err  median area err");
for (const [kind, T] of Object.entries(total)) {
  console.log(`${kind.padEnd(14)} ${String(T.n).padStart(5)}  ${pct(T.exact, T.n)}         ${pct(T.close, T.n)}    ${pct(T.room, T.n)}     ${med(T.errs).toFixed(1).padStart(6)} cm         ${(100 * med(T.areaErr)).toFixed(1)}%`);
}
console.log("\nhow sure (rooms that came out right)   sides  real length within ±2 spread  median spread  median length err  median room ±");
for (const [kind, T] of Object.entries(total)) {
  console.log(`${kind.padEnd(38)} ${String(T.sides).padStart(5)}  ${pct(T.within, T.sides || 1).padStart(28)}  ${med(T.sds).toFixed(1).padStart(10)} cm  ${med(T.lenErrs).toFixed(1).padStart(14)} cm  ${String(med(T.accs)).padStart(10)} cm`);
}
console.log("\ndoors and windows ARKit named (rooms that came out right)   named  found  not there");
for (const [kind, T] of Object.entries(total)) if (T.named || T.wrong) console.log(`${kind.padEnd(58)} ${String(T.named).padStart(5)}  ${pct(T.found, T.named || 1)}  ${String(T.wrong).padStart(9)}`);
const all = Object.values(total).reduce((a, T) => ({ n: a.n + T.n, exact: a.exact + T.exact }), { n: 0, exact: 0 });
console.log(`ALL ${all.exact}/${all.n} right (${pct(all.exact, all.n)}), ${((performance.now() - t0) / 1000).toFixed(1)} s`);
if (list) { console.log(""); for (const f of fails) console.log(f); }
else {
  // Failures by room, worst first.
  const by = {};
  for (const f of fails) { const name = f.slice(14, 42).trim(); by[name] = (by[name] || 0) + 1; }
  console.log("\nwrong, by room:", Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(" · "));
}
