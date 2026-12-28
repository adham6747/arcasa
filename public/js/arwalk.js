// Seeing the planned room through the camera, in the real room (docs/NEXT-MODELS-AND-FEATURES.md, item 10). The plan
// is lined up with the room by two taps on the floor at the two ends of one wall: its left corner, then its right one,
// as you see them facing the wall. Then the furniture can stand where the plan puts it, and arrows move or turn it all
// a step at a time if the taps were a little off. No three.js and no AR here, so it can be tested: walkxr.js (Chrome on
// Android) uses it, and the iPhone's ARWalkViewController does the same sums in Swift.
// Units: plan cm, x across and y down the plan. The room's 3D frame (as the 3D view builds it) has x, y up and z = plan y;
// the AR's axes are the same kind (y up), so a lined-up plan is that frame turned by `yaw` about y and moved.
import { wallsOf, roomPoly, openingSeg } from "./geometry.js";

export const CHECK = 10; // cm: a wall measured this far from the plan's length is worth a warning
export const STEP = 2; // cm: one nudge
export const TURN = 0.5; // degrees: one turn

/** The walls to line up with, longest first: { i, a, b, length }, where a is the left end and b the right one, facing the wall from inside. */
export function alignWalls(r) {
  return wallsOf(r).map((wl, i) => {
    // Facing the wall means looking along -n; on the plan (y down) the right hand is then (n.y, -n.x).
    const flip = wl.ux * wl.ny - wl.uy * wl.nx < 0;
    return { i, a: flip ? [wl.x2, wl.y2] : [wl.x1, wl.y1], b: flip ? [wl.x1, wl.y1] : [wl.x2, wl.y2], length: Math.round(wl.len) };
  }).sort((p, q) => q.length - p.length || p.i - q.i);
}

const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// The heading of a level direction (x, z): turning about y by a positive angle turns +x towards -z.
const heading = (x, z) => Math.atan2(-z, x);

/**
 * Where the plan stands in the room, from the wall's two ends tapped on the real floor (a, b: cm in the AR's axes).
 * { yaw, x, y, z }: the room's 3D frame turned by yaw about y, then moved by (x, y, z). Also the wall's length as
 * measured and as planned, and how far apart they are (cm).
 */
export function alignment(wall, a, b) {
  const [ax, ay] = wall.a, [bx, by] = wall.b;
  const yaw = norm(heading(b.x - a.x, b.z - a.z) - heading(bx - ax, by - ay));
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // The plan's left corner, turned, has to land on the first tap.
  const x = a.x - (ax * c + ay * s), z = a.z - (-ax * s + ay * c);
  const measured = Math.round(Math.hypot(b.x - a.x, b.z - a.z)), planned = Math.round(Math.hypot(bx - ax, by - ay));
  return { yaw, x, y: a.y, z, measured, planned, off: measured - planned };
}
/** Whether the measured wall is far enough from the plan's to say so. */
export const wallsDisagree = (t) => Math.abs(t.off) > CHECK;

/** Where the plan point (px, py), h above the floor, is in the room. */
export function toRoom(t, px, py, h = 0) {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
  return { x: t.x + px * c + py * s, y: t.y + h, z: t.z - px * s + py * c };
}

/** The same line-up moved by (dx, dz) cm in the room. */
export const nudge = (t, dx, dz) => ({ ...t, x: t.x + dx, z: t.z + dz });
/** The same line-up turned by `deg` degrees about the room point (px, pz); positive turns it anticlockwise, seen from above. */
export function turn(t, deg, px, pz) {
  const d = (deg * Math.PI) / 180, c = Math.cos(d), s = Math.sin(d), x = t.x - px, z = t.z - pz;
  return { ...t, yaw: norm(t.yaw + d), x: px + x * c + z * s, z: pz - x * s + z * c };
}
/** One arrow's nudge, by the way the phone looks along the floor (dir: its line of sight): "left", "right", "away" or "near". */
export function arrow(which, dir) {
  const l = Math.hypot(dir.x, dir.z), f = l > 1e-6 ? { x: dir.x / l, z: dir.z / l } : { x: 0, z: -1 }, right = { x: -f.z, z: f.x };
  const [k, v] = { left: [-1, right], right: [1, right], away: [1, f], near: [-1, f] }[which] || [0, f];
  return { dx: k * STEP * v.x, dz: k * STEP * v.z };
}

/**
 * A small plan of the room as an SVG card (dark, so it reads over the camera too): the walls, gaps for the doors,
 * the wall to line up with in bronze, and its two ends numbered 1 (left) and 2 (right).
 */
export function planCard(r, wall, size = 240) {
  const P = roomPoly(r), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const S = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 100), pad = S * 0.2;
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, W = Math.max(...xs) - Math.min(...xs) + 2 * pad, H = Math.max(...ys) - Math.min(...ys) + 2 * pad;
  const sw = S / 34, rad = S / 12, f = (n) => Math.round(n * 10) / 10;
  const doors = (r.doors || []).map((o) => openingSeg(r, o)).filter(Boolean)
    .map((o) => `<line x1="${f(o.x1)}" y1="${f(o.y1)}" x2="${f(o.x2)}" y2="${f(o.y2)}" stroke="#191714" stroke-width="${f(sw * 1.6)}"/>`).join("");
  const badge = ([x, y], n) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(rad)}" fill="#d3a96c"/><text x="${f(x)}" y="${f(y)}" fill="#191714" font-family="system-ui,sans-serif" font-weight="700" font-size="${f(rad * 1.25)}" text-anchor="middle" dominant-baseline="central">${n}</text>`;
  const k = size / Math.max(W, H);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(W * k)}" height="${Math.round(H * k)}" viewBox="${f(x0)} ${f(y0)} ${f(W)} ${f(H)}">`
    + `<rect x="${f(x0)}" y="${f(y0)}" width="${f(W)}" height="${f(H)}" rx="${f(S / 14)}" fill="#191714"/>`
    + `<polygon points="${P.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")}" fill="#2a2621" stroke="#e8e2d8" stroke-width="${f(sw)}" stroke-linejoin="miter"/>${doors}`
    + `<line x1="${f(wall.a[0])}" y1="${f(wall.a[1])}" x2="${f(wall.b[0])}" y2="${f(wall.b[1])}" stroke="#d3a96c" stroke-width="${f(sw * 1.8)}" stroke-linecap="round"/>`
    + `${badge(wall.a, 1)}${badge(wall.b, 2)}</svg>`;
}
