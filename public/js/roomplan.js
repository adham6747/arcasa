// A scanned room, from Apple RoomPlan to an Arcasa room, and a rescan folded into a room that already exists.
// Plain maths with no page code, so `npm test` covers it (tests/roomplan.test.mjs). The iPhone app's
// ios/App/App/RoomScanPlugin.swift only measures; everything here turns that into the plan.
//
// What the phone sends, in centimetres on the floor (RoomPlan's x and z axes). Plan x is RoomPlan x and plan y is
// RoomPlan z, which is the room seen from above, not mirrored. yaw is the direction of the thing's own x axis
// (along a wall; across a piece's width), in radians:
//   { walls:    [{ cx, cz, yaw, w, h }],
//     doors:    [{ cx, cz, yaw, w, h, isOpen }], windows: [{ cx, cz, yaw, w, h }],
//     openings: [{ cx, cz, yaw, w, h }],                      doorways with no door: they count as doors
//     objects:  [{ category, cx, cz, yaw, w, d, h, confidence }],
//     floors:   [[[x, z], ...], ...] }                         floor outlines (iOS 17+), else []
// A single `floor: [[x, z], ...]` is read too.
import { OWN, OWN_LIMITS, OWN_KINDS } from "./catalog.js";
import { ROOM_LIMITS, isShaped, wallsOf, pointInPoly, segDist, normRot, turnedSize } from "./geometry.js";

/** What RoomPlan recognises: an English name (the app shows it through i18n) and a colour from the own-piece swatches. */
// Sofas, chairs, tables, beds and storage are drawn in 3D with the library's model of their kind (catalog.js OWN_KINDS).
export const RP_PIECES = {
  sofa: ["Sofa", "#a3ab94"], chair: ["Chair", "#a3ab94"], bed: ["Bed", "#c9b89c"], table: ["Table", "#b98a55"],
  storage: ["Storage", "#5e3d24"], television: ["TV", "#3d4b5f"], fireplace: ["Fireplace", "#b48a72"], stairs: ["Stairs", "#b98a55"],
  refrigerator: ["Fridge", "#8a9096"], oven: ["Oven", "#8a9096"], stove: ["Cooker", "#8a9096"], sink: ["Sink", "#8a9096"],
  dishwasher: ["Dishwasher", "#8a9096"], washerDryer: ["Washing machine", "#8a9096"], toilet: ["Toilet", "#8a9096"], bathtub: ["Bathtub", "#8a9096"],
};
const OTHER = ["Piece", "#c9b89c"];
/** English names for the room kinds guessRoom() returns; living, bedroom and dining are also room types. */
export const RP_ROOMS = { living: "Living room", bedroom: "Bedroom", dining: "Dining room", kitchen: "Kitchen", bathroom: "Bathroom", room: "Room" };

/** A first name for a scanned room, from what was found in it. The user can change it on the review card. */
export function guessRoom(cats) {
  const has = (c) => cats.includes(c);
  if (has("bed")) return "bedroom";
  if (has("toilet") || has("bathtub")) return "bathroom";
  if (has("oven") || has("stove") || has("refrigerator") || has("dishwasher")) return "kitchen";
  if (has("sofa") || has("television") || has("fireplace")) return "living";
  if (has("table") && cats.filter((c) => c === "chair").length >= 3) return "dining";
  return "room";
}

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rows = (a) => (Array.isArray(a) ? a.filter((o) => o && typeof o === "object") : []);
const placed = (o) => fin(o.cx) && fin(o.cz) && fin(o.yaw) && fin(o.w) && o.w > 0;
const WALL_ORDER = "NESW";
const GAP = 75; // cm: wall ends further apart than this don't meet at a corner
const SNAP = 3; // cm: outline corners closer than this along x or y line up

/** Twice the signed area of a polygon; positive when it runs clockwise on the plan (y points down). */
const area2 = (pts) => pts.reduce((s, [x, y], i) => { const [X, Y] = pts[(i + 1) % pts.length]; return s + x * Y - X * y; }, 0);
export { floorArea } from "./geometry.js";
const rect = (w, d) => [[0, 0], [w, 0], [w, d], [0, d]];

/**
 * The Arcasa room a RoomPlan scan describes, or null when it found no walls.
 * pieceName(category) and roomName(kind) give the names in the user's language; English by default.
 */
export function convertRoomPlan(raw, { pieceName = (c) => (RP_PIECES[c] || OTHER)[0], roomName = (k) => RP_ROOMS[k] } = {}) {
  if (!raw || typeof raw !== "object") return null;
  const walls = rows(raw.walls).filter(placed);
  if (!walls.length) return null;

  // 1. The room's main direction: the walls' directions folded into a quarter turn and averaged by length, so the
  //    longest walls count most. Turning everything by -a makes the walls run straight across and down.
  let sx = 0, sy = 0;
  for (const wl of walls) { sx += wl.w * Math.cos(4 * wl.yaw); sy += wl.w * Math.sin(4 * wl.yaw); }
  const a = Math.atan2(sy, sx) / 4, ca = Math.cos(a), sa = Math.sin(a);
  const turn = (x, z) => [x * ca + z * sa, z * ca - x * sa];
  const across = (yaw) => Math.abs(Math.cos(yaw - a)) >= Math.abs(Math.sin(yaw - a));
  // Each wall as a straight line: across the plan (y fixed) or down it (x fixed), between two ends.
  const lines = walls.map((wl) => {
    const [x, y] = turn(wl.cx, wl.cz), half = wl.w / 2;
    return across(wl.yaw) ? { across: true, at: y, lo: x - half, hi: x + half } : { across: false, at: x, lo: y - half, hi: y + half };
  });

  // 2. The outline: the floor's own, else where the walls meet, else the box round the walls.
  const outline = floorOutline(raw, turn) || wallOutline(lines) || wallBox(lines);
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const W = Math.round(clamp(Math.max(...xs) - x0, ...ROOM_LIMITS.w)), D = Math.round(clamp(Math.max(...ys) - y0, ...ROOM_LIMITS.d));
  // 3. The top-left corner becomes (0,0), and the outline is kept as the room's real shape.
  const plan = (x, z) => { const [px, py] = turn(x, z); return [px - x0, py - y0]; };
  const shape = { w: W, d: D, outline: tidyOutline(outline.map(([x, y]) => [x - x0, y - y0]), W, D) };
  const shaped = isShaped(shape), sides = wallsOf(shape);

  // 4. Doors, windows and doorways go on the nearest wall that runs their way. In a rectangular room that's N, E,
  //    S or W, measured from its top or left end; in a shaped room it's one of the outline's walls (`edge`),
  //    measured from its first corner.
  const opening = (o) => {
    const [x, y] = plan(o.cx, o.cz);
    if (!shaped) {
      const flat = across(o.yaw), wall = flat ? (y <= D / 2 ? "N" : "S") : (x <= W / 2 ? "W" : "E");
      const len = flat ? W : D, w = Math.round(clamp(o.w, ROOM_LIMITS.opening[0], Math.min(ROOM_LIMITS.opening[1], len)));
      return { wall, off: Math.round(clamp((flat ? x : y) - w / 2, 0, len - w)), w };
    }
    const ux = Math.cos(o.yaw - a), uy = Math.sin(o.yaw - a);
    const nearest = (ok) => sides.reduce((best, wl, i) => {
      if (!ok(wl)) return best;
      const g = segDist(x, y, [wl.x1, wl.y1], [wl.x2, wl.y2]);
      return !best || g < best.g ? { i, g } : best;
    }, null);
    // Within about 20° of the opening's own direction, else whichever wall is nearest.
    const hit = nearest((wl) => Math.abs(ux * wl.uy - uy * wl.ux) < 0.35 && wl.len >= ROOM_LIMITS.opening[0]) || nearest((wl) => wl.len >= ROOM_LIMITS.opening[0]);
    if (!hit) return null;
    const wl = sides[hit.i], len = Math.floor(wl.len), w = Math.round(clamp(o.w, ROOM_LIMITS.opening[0], Math.min(ROOM_LIMITS.opening[1], len)));
    const along = (x - wl.x1) * wl.ux + (y - wl.y1) * wl.uy;
    return { edge: hit.i, off: Math.round(clamp(along - w / 2, 0, len - w)), w };
  };
  const order = (o) => (o.edge ?? WALL_ORDER.indexOf(o.wall));
  const tidyOpenings = (list, max) => list.filter(Boolean).sort((p, q) => q.w - p.w).slice(0, max).sort((p, q) => order(p) - order(q) || p.off - q.off);
  const doors = tidyOpenings([...rows(raw.doors), ...rows(raw.openings)].filter(placed).map(opening), ROOM_LIMITS.doors);
  const windows = tidyOpenings(rows(raw.windows).filter(placed).map(opening), ROOM_LIMITS.windows);

  // 5. Furniture becomes the user's own pieces: what they already have, kept apart from what they're buying.
  const items = [], cats = [];
  for (const o of rows(raw.objects)) {
    if (!placed(o) || !fin(o.d) || o.d <= 0 || o.confidence === "low") continue;
    const [x, y] = plan(o.cx, o.cz);
    // Seen through a doorway, it stands in another room. (A scan's edge can be a few centimetres out: that's still in.)
    const onFloor = shaped ? pointInPoly(x, y, shape.outline) || sides.some((wl) => segDist(x, y, [wl.x1, wl.y1], [wl.x2, wl.y2]) < 10) : x >= 0 && y >= 0 && x <= W && y <= D;
    if (!onFloor) continue;
    const cat = typeof o.category === "string" && Object.hasOwn(RP_PIECES, o.category) ? o.category : "other";
    const [en, color] = RP_PIECES[cat] || OTHER;
    const size = (v, k, dflt) => Math.round(clamp(fin(v) ? v : dflt, ...OWN_LIMITS[k]));
    const w = size(o.w, "w"), d = size(o.d, "d"), h = size(o.h, "h", 75);
    // The quarter turn that lays its width the way it really runs (rot 0 runs along +x, 90 along -y).
    const t = o.yaw - a, deg = (Math.atan2(-Math.sin(t), Math.cos(t)) * 180) / Math.PI;
    let q = ((Math.round(deg / 90) % 4) + 4) % 4;
    // A piece that really stands at an angle keeps it; a few degrees off square is the scan wobbling, so it squares up.
    const off = ((((deg - q * 90) % 360) + 540) % 360) - 180, slant = Math.abs(off) > 10 ? Math.round(off) : 0;
    // RoomPlan doesn't say which side is the front, so a piece faces into the room: a sofa's back is to the wall.
    const [fx, fy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][q];
    if (fx * (W / 2 - x) + fy * (D / 2 - y) < 0) q = (q + 2) % 4;
    const rot = normRot(q * 90 + slant), { w: bw, d: bd } = turnedSize(w, d, rot);
    // A piece the scan put a little through a wall is nudged back inside it.
    const px = bw <= W ? clamp(x - bw / 2, 0, W - bw) : x - bw / 2, py = bd <= D ? clamp(y - bd / 2, 0, D - bd) : y - bd / 2;
    // (A slanted piece's box is a little bigger than the piece, so this keeps its corners off the walls too.)
    const name = String(pieceName(cat) || en).trim().slice(0, 40) || en;
    const own = { name, shape: "box", w, d, h, color, ...(OWN_KINDS.includes(cat) && { kind: cat }) };
    items.push({ sku: OWN, own, x: Math.round(px), y: Math.round(py), rot, scanned: true });
    cats.push(cat);
    if (items.length >= ROOM_LIMITS.items) break;
  }

  // 6. The ceiling: the tallest wall.
  const hs = walls.map((wl) => wl.h).filter(fin);
  const room = { name: String(roomName(guessRoom(cats)) || RP_ROOMS.room).slice(0, 40), w: W, d: D };
  if (hs.length) room.h = Math.round(clamp(Math.max(...hs), ...ROOM_LIMITS.h));
  room.doors = doors;
  room.windows = windows;
  room.outline = shape.outline;
  room.source = "roomplan";
  room.items = items;
  return room;
}

/** The largest floor outline the scan has, turned square to the walls; null when there is none worth using. */
function floorOutline(raw, turn) {
  const polys = [...(Array.isArray(raw.floors) ? raw.floors : []), raw.floor];
  let best = null, bestArea = 10000; // under 1 m² is noise
  for (const poly of polys) {
    if (!Array.isArray(poly)) continue;
    const pts = poly.filter((p) => Array.isArray(p) && fin(p[0]) && fin(p[1])).map((p) => turn(p[0], p[1]));
    if (pts.length < 3) continue;
    const ar = Math.abs(area2(pts)) / 2;
    if (ar > bestArea) { best = pts; bestArea = ar; }
  }
  return best;
}

/** The outline where the walls meet: walls chained end to end, each corner where one wall's line crosses the next. */
function wallOutline(lines) {
  if (lines.length < 3) return null;
  const end = (l, hi) => (l.across ? [hi ? l.hi : l.lo, l.at] : [l.at, hi ? l.hi : l.lo]);
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const start = end(lines[0], false), chain = [lines[0]], used = new Set([0]);
  let tip = end(lines[0], true);
  while (used.size < lines.length) {
    let best = -1, bestD = Infinity, bestHi = false;
    lines.forEach((l, i) => {
      if (used.has(i)) return;
      for (const hi of [false, true]) { const g = dist(end(l, hi), tip); if (g < bestD) [best, bestD, bestHi] = [i, g, hi]; }
    });
    if (bestD > GAP) return null; // a wall is missing: the walls don't go all the way round
    used.add(best); chain.push(lines[best]); tip = end(lines[best], !bestHi);
  }
  if (dist(tip, start) > GAP) return null;
  const pts = [];
  chain.forEach((A, i) => {
    const B = chain[(i + 1) % chain.length];
    if (A.across !== B.across) pts.push(A.across ? [B.at, A.at] : [A.at, B.at]); // the same way: one wall in two pieces
  });
  return pts.length >= 3 && Math.abs(area2(pts)) > 0 ? pts : null;
}

/** The box round the walls: their lines where there are two each way, else their ends. */
function wallBox(lines) {
  const ends = lines.flatMap((l) => (l.across ? [[l.lo, l.at], [l.hi, l.at]] : [[l.at, l.lo], [l.at, l.hi]]));
  const side = (flat, k) => { const at = lines.filter((l) => l.across === flat).map((l) => l.at); return at.length >= 2 ? at : ends.map((p) => p[k]); };
  const xs = side(false, 0), ys = side(true, 1);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/** An outline in whole centimetres inside the room: corners lined up, no repeats or straight-through points, clockwise from the top-left. */
function tidyOutline(pts, W, D) {
  const lineUp = (vals, max) => {
    const map = new Map(), keys = [...new Set(vals)].sort((p, q) => p - q);
    let group = [];
    const flush = () => {
      const v = group.includes(0) ? 0 : group.includes(max) ? max : Math.round(group.reduce((s, x) => s + x, 0) / group.length);
      for (const g of group) map.set(g, v);
      group = [];
    };
    for (const k of keys) { if (group.length && k - group[group.length - 1] > SNAP) flush(); group.push(k); }
    if (group.length) flush();
    return map;
  };
  let out = pts.map(([x, y]) => [Math.round(clamp(x, 0, W)), Math.round(clamp(y, 0, D))]);
  const mx = lineUp(out.map((p) => p[0]), W), my = lineUp(out.map((p) => p[1]), D);
  out = out.map(([x, y]) => [mx.get(x), my.get(y)]);
  for (let changed = true; changed && out.length >= 3;) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const p = out[(i + out.length - 1) % out.length], c = out[i], n = out[(i + 1) % out.length];
      const cross = (c[0] - p[0]) * (n[1] - c[1]) - (c[1] - p[1]) * (n[0] - c[0]);
      const span = Math.hypot(n[0] - p[0], n[1] - p[1]);
      if ((c[0] === p[0] && c[1] === p[1]) || Math.abs(cross) <= span) { out.splice(i, 1); changed = true; break; } // a repeat, or within 1 cm of a straight line
    }
  }
  if (out.length < 3 || out.length > ROOM_LIMITS.outline || Math.abs(area2(out)) < 2 * 10000) return rect(W, D);
  if (area2(out) < 0) out.reverse();
  const first = out.reduce((b, p, i) => (p[0] + p[1] < out[b][0] + out[b][1] ? i : b), 0);
  return [...out.slice(first), ...out.slice(0, first)];
}

/* ---------- rescanning a room ---------- */

/** A placed copy of a piece from a scan, with its own id. Own pieces keep their size; scanned ones stay marked. */
export function copyPiece(it, u) {
  const out = { u, sku: it.sku, x: it.x, y: it.y, rot: it.rot || 0 };
  if (it.sku === OWN && it.own && typeof it.own === "object") out.own = { ...it.own };
  if (it.scanned === true) out.scanned = true;
  return out;
}

/** What a rescan would change, for the comparison shown before the user decides. Each pair is [before, after]. */
export function rescanChanges(old, scan) {
  return {
    w: [old.w, scan.w], d: [old.d, scan.d], h: [fin(old.h) ? old.h : null, fin(scan.h) ? scan.h : null],
    doors: [(old.doors || []).length, scan.doors.length], windows: [(old.windows || []).length, scan.windows.length],
    found: scan.items.length,
  };
}

/**
 * The room after a rescan: the new size, ceiling, doors, windows and outline. Pieces the earlier scan found are
 * replaced by the ones this scan found. Own pieces the user added by hand, and every catalog piece they planned,
 * stay exactly where they were: the fit checks then flag anything that no longer fits, and nothing moves by itself.
 */
export function applyRescan(old, scan, newId) {
  const out = {
    ...old, w: scan.w, d: scan.d,
    doors: scan.doors.map((o) => ({ ...o })), windows: scan.windows.map((o) => ({ ...o })),
    items: [...(old.items || []).filter((it) => !it.scanned), ...(scan.items || []).map((it) => copyPiece(it, newId()))],
  };
  for (const k of ["h", "outline", "source", "acc"]) {
    if (scan[k] === undefined) delete out[k];
    else out[k] = Array.isArray(scan[k]) ? scan[k].map((p) => (Array.isArray(p) ? [...p] : p)) : scan[k];
  }
  return out;
}
