// The maths behind the AR measuring tools (docs/SCANNER-PLAN.md, Phase 2). The phone only sends the points that were
// tapped; every length, angle and room is worked out here, the same for the iPhone app and Chrome on Android.
// Plain maths with no page code, so `npm test` covers it (tests/measure.test.mjs).
//
// A point is { x, y, z } in centimetres with y up. Seen from above, x runs across the plan and z down it, not mirrored
// (as in roomplan.js). Lengths come back in cm, unrounded. Anything that can't be worked out comes back as null.
import { ROOM_LIMITS, area2, segHitsConvex, convexHit } from "./geometry.js";
import { convertRoomPlan } from "./roomplan.js";

const fin = Number.isFinite;
const real = (p) => !!p && fin(p.x) && fin(p.y) && fin(p.z);
const RAD = Math.PI / 180;
const SAME = 1; // cm: two taps closer than this are one point

/* ---------- lengths ---------- */
/** The straight line between two points. */
export const distance = (a, b) => (real(a) && real(b) ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : null);
/** The distance along the floor: how far apart two points are seen from above. */
export const floorDistance = (a, b) => (real(a) && real(b) ? Math.hypot(b.x - a.x, b.z - a.z) : null);
/** How much higher one point is than the other. */
export const height = (base, top) => (real(base) && real(top) ? Math.abs(top.y - base.y) : null);

const LENGTHS = { distance, floor: floorDistance, height };
/**
 * What the two points of a measurement come to in whole centimetres, or null when they're junk or in one spot. Rounded
 * down, so a piece a hair too big never counts as fitting. Along the floor, a point's height is ignored; for a height,
 * only that counts.
 */
export function sizeBetween(points, mode = "distance") {
  if (!Array.isArray(points) || points.length !== 2) return null;
  const d = LENGTHS[mode](points[0], points[1]);
  // To the nearest millimetre first: 182.0 can arrive as 181.99.
  return d === null || d < SAME ? null : Math.floor(Math.round(d * 10) / 10);
}

/**
 * A door or lift measured with the camera (mode "door"), in whole cm rounded down: { w, h, d }. The points are one
 * side of the opening and the other at the floor, then the top of the opening above the second, and for a lift the
 * back wall at the floor. w is the width along the floor, h how high the top is, and d how far the back wall is from
 * the door's line: null for a door. Null when the points are junk, or any size comes to nothing.
 */
export function doorSizes(raw) {
  const P = raw && Array.isArray(raw.points) ? raw.points.slice(0, 4) : [];
  if (P.length < 3 || !P.every(real)) return null;
  const [a, b, top, back] = P, w = floorDistance(a, b), h = top.y - b.y;
  if (!(w >= SAME) || !(h >= SAME)) return null;
  let d = null;
  if (back) {
    d = Math.abs((back.x - a.x) * (b.z - a.z) - (back.z - a.z) * (b.x - a.x)) / w;
    if (!(d >= SAME)) return null;
  }
  const down = (v) => Math.floor(Math.round(v * 10) / 10); // to the millimetre first, as sizeBetween() does
  return { w: down(w), h: down(h), d: d === null ? null : down(d) };
}

/* ---------- outlines: the corners of a room, in the order they were tapped ---------- */
/** The corners, with one tapped twice counted once. null when any is junk or fewer than 3 are left. */
function cornersOf(points) {
  if (!Array.isArray(points) || !points.every(real)) return null;
  const P = points.filter((p, i) => floorDistance(p, points[(i + 1) % points.length]) >= SAME);
  return P.length >= 3 ? P : null;
}
const flat = (P) => P.map((p) => [p.x, p.z]);
/** The walls, each from its corner to the next: its direction in degrees and its length. */
const wallsFrom = (P) => P.map((p, i) => { const q = P[(i + 1) % P.length]; return { dir: Math.atan2(q.z - p.z, q.x - p.x) / RAD, len: floorDistance(p, q) }; });
const wrap = (deg) => deg - 360 * Math.round(deg / 360); // -180 to 180
/** How far the outline turns at each corner, from the wall before it to the wall after it. */
const turnsOf = (E) => E.map((e, i) => wrap(e.dir - E.at(i - 1).dir));

/**
 * An outline's perimeter (cm), area (m²), the angle inside each corner, and the gap from the first point to the last.
 * With closed, the last point is the first corner tapped again: the gap is then how far the tracking drifted on the way round.
 */
export function polygon(points, { closed = false } = {}) {
  if (!Array.isArray(points) || !points.every(real)) return null;
  const P = cornersOf(closed ? points.slice(0, -1) : points);
  if (!P) return null;
  const E = wallsFrom(P), twice = area2(flat(P)), way = twice < 0 ? -1 : 1;
  return {
    perimeter: E.reduce((n, e) => n + e.len, 0),
    area: Math.abs(twice) / 20000,
    angles: turnsOf(E).map((a) => 180 - way * a),
    gap: floorDistance(points[0], points.at(-1)),
  };
}

/**
 * The outline with every corner within `tolerance` degrees of square made exactly square. Other corners stay about as they
 * were. Walls keep their measured lengths, less the little that makes the outline meet, shared out by length; the room
 * stays where it was and turns as little as possible.
 */
export function squareUp(points, tolerance = 5) {
  const P = cornersOf(points);
  if (!P) return null;
  const n = P.length, E = wallsFrom(P), turns = turnsOf(E);
  const off = turns.map((a) => Math.abs(Math.abs(a) - 90)), square = off.map((o) => o <= tolerance);
  const count = square.filter(Boolean).length;
  if (!count) return P.map((p) => ({ ...p }));
  // Squaring all corners but one forces the last one square as well, however far off it was. So the worst of them is let go.
  if (count === n - 1) square[off.reduce((w, o, i) => (square[i] && (w < 0 || o > off[w]) ? i : w), -1)] = false;

  // 1. Walls joined by square corners share one direction: their own, averaged by length.
  const dirs = [], start = Math.max(0, square.indexOf(false));
  for (let k = 0; k < n;) {
    const run = [{ i: (start + k) % n, rel: 0 }];
    for (k++; k < n && square[(start + k) % n]; k++) { const i = (start + k) % n; run.push({ i, rel: run.at(-1).rel + 90 * Math.sign(turns[i]) }); }
    const base = E[run[0].i].dir, total = run.reduce((s, r) => s + E[r.i].len, 0);
    const lean = run.reduce((s, r) => s + E[r.i].len * wrap(E[r.i].dir - base - r.rel), 0) / total;
    for (const r of run) dirs[r.i] = (base + lean + r.rel) * RAD;
  }

  // 2. Turned like that, the walls no longer quite end where they began. The smallest change of lengths that fixes it
  //    (least squares, a longer wall taking more of it).
  const u = dirs.map((a) => [Math.cos(a), Math.sin(a)]);
  let ex = 0, ez = 0, xx = 0, xz = 0, zz = 0;
  E.forEach(({ len }, i) => { const [x, z] = u[i]; ex += len * x; ez += len * z; xx += len * x * x; xz += len * x * z; zz += len * z * z; });
  const det = xx * zz - xz * xz, lx = (ex * zz - ez * xz) / det, lz = (ez * xx - ex * xz) / det; // there is a square corner, so det > 0
  const Q = [];
  let x = 0, z = 0;
  E.forEach(({ len }, i) => { Q.push([x, z]); const l = len * (1 - u[i][0] * lx - u[i][1] * lz); x += l * u[i][0]; z += l * u[i][1]; });

  // 3. Back round the same middle.
  const mid = (list, get) => list.reduce((s, p) => s + get(p), 0) / n;
  const sx = mid(P, (p) => p.x) - mid(Q, (q) => q[0]), sz = mid(P, (p) => p.z) - mid(Q, (q) => q[1]);
  return P.map((p, i) => ({ ...p, x: Q[i][0] + sx, z: Q[i][1] + sz }));
}

/* ---------- corners behind furniture ---------- */
const APART = 20; // cm: two taps closer than this are too close to say which way a wall runs
const ALMOST_PARALLEL = Math.sin(10 * RAD);
/** The line a wall runs along, from two taps on it at any height: along its foot, or along the ceiling. */
export function wallLine(p1, p2) {
  const len = floorDistance(p1, p2);
  return len >= APART ? { x: p1.x, z: p1.z, ux: (p2.x - p1.x) / len, uz: (p2.z - p1.z) / len } : null;
}
/** The corner where two walls' lines cross, at the floor's height. null for walls that run (almost) the same way. */
export function cornerFromWalls(a, b, floor = 0) {
  if (!a || !b) return null;
  const cross = a.ux * b.uz - a.uz * b.ux;
  if (!(Math.abs(cross) >= ALMOST_PARALLEL)) return null;
  const along = ((b.x - a.x) * b.uz - (b.z - a.z) * b.ux) / cross;
  return { x: a.x + along * a.ux, y: floor, z: a.z + along * a.uz };
}

/* ---------- round things ---------- */
/** The circle through three taps on a round table's edge or round a pillar: its middle and its diameter d.
    null when two taps are closer than a tenth of it, or all three nearly in a line: a guess, not a measurement. */
export function circleFrom3(a, b, c) {
  if (![a, b, c].every(real)) return null;
  const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z, k = 2 * (bx * cz - bz * cx);
  const bb = bx * bx + bz * bz, cc = cx * cx + cz * cz, x = (cz * bb - bz * cc) / k, z = (bx * cc - cx * bb) / k;
  const d = 2 * Math.hypot(x, z), closest = Math.min(floorDistance(a, b), floorDistance(b, c), floorDistance(c, a));
  return closest >= d / 10 ? { x: a.x + x, y: (a.y + b.y + c.y) / 3, z: a.z + z, d } : null;
}

/** cm: taps this close to the floor were on it, round a pillar's foot, not on a table top. */
export const ON_FLOOR = 5;
/** cm: the smallest and largest round thing worth measuring, as for a piece of one's own (catalog.js, OWN_LIMITS). */
const ROUND = [10, 600];
/**
 * A round table or pillar measured with the camera (mode "circle"): { d, h, onFloor }. The points are three taps round
 * its edge, at the height of the first. d is the diameter in whole cm, rounded up: a thing in the way, so a fit check
 * never comes out too kind. When the phone found the floor (raw.ground), h is how high above it the taps were, and
 * onFloor says they were round a pillar's foot (h is then null); without the floor both are null. Null when the taps
 * are junk, too close together or nearly in a line, or the size is out of range.
 */
export function roundThing(raw) {
  const P = raw && Array.isArray(raw.points) ? raw.points.slice(0, 3) : [];
  if (P.length < 3) return null;
  const c = circleFrom3(...P);
  if (!c) return null;
  const d = Math.ceil(Math.round(c.d * 10) / 10);
  if (!(d >= ROUND[0] && d <= ROUND[1])) return null;
  const up = raw && fin(raw.ground) ? c.y - raw.ground : null;
  if (up === null) return { d, h: null, onFloor: null };
  return up < ON_FLOOR ? { d, h: null, onFloor: true } : { d, h: Math.round(up), onFloor: false };
}

/* ---------- the level: the phone's tilt, from its motion sensor ---------- */
/** Degrees off level that still count as level: about what a phone's sensor can tell apart. */
export const LEVEL = 0.3;
/**
 * What the level shows, from a deviceorientation event's beta and gamma (degrees) and how far the screen is turned
 * (screen.orientation.angle). Lying on its back the phone is a bubble level: { flat: true, angle, x, y }, where x and y
 * are how far the bubble sits from the middle, in degrees towards the screen's right and bottom (the high side).
 * Stood on any edge it's a line level: { flat: false, angle, turn }, where turn is how far to turn a line across the
 * screen, clockwise in degrees, so it stays level with the world. angle is how far off level it is either way.
 * beta and gamma come from one rotation that's the same on every phone, so the direction down is worked out from
 * them: unlike the angles themselves, it has no gaps, even with the phone upright.
 */
export function tilt(beta, gamma, screen = 0) {
  if (!fin(beta) || !fin(gamma)) return null;
  const r = Math.PI / 180, b = beta * r, g = gamma * r, s = (fin(screen) ? screen : 0) * r;
  // Down, seen from the phone: x to its right edge, y to its top, z out of the screen.
  const dx = Math.sin(g) * Math.cos(b), dy = -Math.sin(b), dz = -Math.cos(b) * Math.cos(g);
  // The same, seen from the screen (x right, y up). A screen turned 90° means the phone was turned anticlockwise, so its
  // top points to the screen's left and its right edge up.
  const x = dx * Math.cos(s) - dy * Math.sin(s), y = dx * Math.sin(s) + dy * Math.cos(s);
  const deg = (v) => Math.asin(Math.max(-1, Math.min(1, v))) / r;
  if (Math.abs(dz) >= Math.SQRT1_2) {
    // Within 45° of lying flat. The bubble floats away from down: left when the right side is low, and so on.
    return { flat: true, angle: Math.acos(Math.min(1, Math.abs(dz))) / r, x: -deg(x) || 0, y: deg(y) || 0 };
  }
  // On an edge: how far down is turned from the nearest edge's straight down.
  const roll = Math.atan2(x, -y) / r, off = roll - 90 * Math.round(roll / 90);
  return { flat: false, angle: Math.abs(off), turn: -roll || 0 };
}

/* ---------- will it fit here? ---------- */
/**
 * What a placed box runs into: the indexes of the walls it goes through and of the doors it's in the way of. Touching is fine.
 * box: { x, z, w, d, yaw }, its middle, size and the direction of its width in radians (as in roomplan.js).
 * walls: [{ a, b, door }], each between two points. A door needs the square in front of it clear, like on the plan.
 */
export function boxHits(box, walls) {
  if (!box || ![box.x, box.z, box.w, box.d, box.yaw].every(fin) || box.w <= 0 || box.d <= 0) return null;
  const c = Math.cos(box.yaw), s = Math.sin(box.yaw), w = box.w / 2, d = box.d / 2;
  const foot = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [box.x + p * c - q * s, box.z + p * s + q * c]);
  const hits = { walls: [], doors: [] };
  (Array.isArray(walls) ? walls : []).forEach((wl, i) => {
    const len = wl ? floorDistance(wl.a, wl.b) : null;
    if (!(len >= SAME)) return;
    const [a, b] = flat([wl.a, wl.b]);
    if (!wl.door) { if (segHitsConvex(a, b, foot)) hits.walls.push(i); return; }
    // It opens into the room the box is in: the side of the wall its middle is on.
    const nx = a[1] - b[1], nz = b[0] - a[0], side = (box.x - a[0]) * nx + (box.z - a[1]) * nz < 0 ? -1 : 1;
    const swing = [a, b, [b[0] + nx * side, b[1] + nz * side], [a[0] + nx * side, a[1] + nz * side]];
    if (convexHit(foot, swing)) hits.doors.push(i);
  });
  return hits;
}

/* ---------- "Will it fit here?": a box placed on the real floor ---------- */
/** cm: how far a box may seem to go into a wall and still fit. Measuring with a phone can be that far out. */
export const GIVE = 5;
/**
 * The box the phone placed, checked against the walls it found near it: { box, hits, walls, fits }.
 * box is { x, z, yaw, w, d, h }, with h null when it wasn't sent. hits is boxHits() with GIVE taken off every side, so a
 * piece can stand against a wall. walls is how many walls were found. fits is false when the box runs into one. A door
 * it stands in front of is in hits.doors: a warning, not a reason it doesn't fit. Null when there's no usable box.
 */
export function placedBox(raw) {
  const b = raw && raw.box;
  if (!b || ![b.x, b.z, b.yaw, b.w, b.d].every(fin) || !(b.w > 0 && b.d > 0)) return null;
  const box = { x: b.x, z: b.z, yaw: b.yaw, w: b.w, d: b.d, h: fin(b.h) && b.h > 0 ? b.h : null };
  const walls = (Array.isArray(raw.walls) ? raw.walls : []).filter((wl) => wl && real(wl.a) && real(wl.b));
  const hits = boxHits({ ...box, w: Math.max(box.w - 2 * GIVE, 1), d: Math.max(box.d - 2 * GIVE, 1) }, walls);
  return { box, hits, walls: walls.length, fits: !hits.walls.length };
}

/* ---------- a room from its corners ---------- */
/** True when two walls of the outline cross: corners tapped out of order. */
function crossesItself(P) {
  const n = P.length, side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue; // neighbours, round the end
    const a = P[i], b = P[i + 1], c = P[j], d = P[(j + 1) % n];
    if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) return true;
  }
  return false;
}
/**
 * The Arcasa room an outline describes, or null when it isn't one: corners out of order, or under 1 m².
 * openings: [{ kind: "door" | "window", a, b }], a tap on each side. height: the ceiling, left out when it can't be right.
 * roomplan.js does the rest as for a RoomPlan scan (see convertRoomPlan, also for `names`). It's given the longest wall
 * alone to line the room up with, so a slanted wall doesn't tilt the others.
 */
export function toRoom(corners, openings = [], height = null, names) {
  const P = cornersOf(corners);
  if (!P || crossesItself(flat(P)) || Math.abs(area2(flat(P))) / 2 <= 10000) return null;
  const span = (a, b) => ({ cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, yaw: Math.atan2(b.z - a.z, b.x - a.x), w: floorDistance(a, b) });
  const E = wallsFrom(P), long = E.reduce((m, e, i) => (e.len > E[m].len ? i : m), 0);
  const [low, high] = ROOM_LIMITS.h, h = fin(height) && height >= low && height <= high ? height : null;
  const taps = (Array.isArray(openings) ? openings : []).filter((o) => o && real(o.a) && real(o.b));
  const found = (window) => taps.filter((o) => (o.kind === "window") === window).map((o) => span(o.a, o.b));
  const room = convertRoomPlan({
    walls: [{ ...span(P[long], P[(long + 1) % P.length]), h }], floors: [flat(P)], doors: found(false), windows: found(true),
  }, names);
  return room && { ...room, source: "corners" };
}

/* ---------- a room tapped corner by corner ---------- */
/**
 * What the phone sent for a tapped room, tidied: its corners, and each door and window as { kind, wall, off, w }, measured
 * along the wall from its first corner, so they stay on their wall when it moves. A corner hidden by furniture comes with
 * four taps, two on each wall beside it. drift: how far off the first corner was when tapped again at the end, or null.
 */
export function tappedRoom(raw) {
  const corners = (raw && Array.isArray(raw.corners) ? raw.corners : []).map((c) => {
    const w = c && c.walls;
    return (Array.isArray(w) && w.length === 4 && cornerFromWalls(wallLine(w[0], w[1]), wallLine(w[2], w[3]), c.y)) || c;
  });
  if (corners.length < 3 || !corners.every(real)) return null;
  const openings = (Array.isArray(raw.openings) ? raw.openings : []).flatMap((o) => {
    const a = o && corners[o.wall], b = o && corners[(o.wall + 1) % corners.length], len = a ? floorDistance(a, b) : null;
    if (!(len >= SAME) || !real(o.a) || !real(o.b)) return [];
    const along = (p) => ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / len;
    const [s, e] = [along(o.a), along(o.b)].sort((p, q) => p - q);
    return [{ kind: o.kind === "window" ? "window" : "door", wall: o.wall, off: s, w: e - s }];
  });
  return { corners, openings, height: fin(raw.height) ? raw.height : null, drift: raw.close ? floorDistance(corners[0], raw.close) : null };
}
/** The two ends of a door or window from tappedRoom(), on the corners as they are now. */
export function openingEnds(corners, { wall, off, w }) {
  const a = corners[wall], b = corners[(wall + 1) % corners.length], len = floorDistance(a, b);
  const at = (d) => { const k = Math.min(1, Math.max(0, d / len)); return { x: a.x + (b.x - a.x) * k, y: a.y, z: a.z + (b.z - a.z) * k }; };
  return [at(off), at(off + w)];
}
/**
 * The outline with wall i made `len` long, from a tape measure. The part of the room past it moves along, up to the
 * longest wall that runs the same way: in a rectangle, the opposite wall changes with it and the corners stay square.
 */
export function setWall(points, i, len) {
  const P = cornersOf(points);
  if (!P || P.length !== points.length || !P[i] || !(len >= 10 && len <= ROOM_LIMITS.w[1])) return null;
  const n = P.length, E = wallsFrom(P), c = Math.cos(E[i].dir * RAD), s = Math.sin(E[i].dir * RAD), by = len - E[i].len;
  let last = 1; // how many corners after wall i's first one move
  for (let k = 2, best = 0; k < n; k++) {
    const e = E[(i + k) % n];
    if (Math.abs(Math.sin((e.dir - E[i].dir) * RAD)) < ALMOST_PARALLEL && e.len > best) { best = e.len; last = k; }
  }
  const Q = P.map((p) => ({ ...p }));
  for (let k = 1; k <= last; k++) { const q = Q[(i + k) % n]; q.x += by * c; q.z += by * s; }
  return Q;
}
