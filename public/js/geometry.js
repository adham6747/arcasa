// Fit checks and summaries shared by the browser app and the API.
// All units are centimetres. Room origin (0,0) is the top-left corner of the plan.
import { CAT, CATALOG, OWN, ownProduct } from "./catalog.js";

export function uid(prefix = "x") {
  const c = globalThis.crypto;
  if (c && c.getRandomValues) {
    const a = new Uint8Array(8);
    c.getRandomValues(a);
    return prefix + Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return prefix + Math.random().toString(16).slice(2) + Date.now().toString(16);
}

/** What a room is held to by the app and the API (server/validate.mjs), in centimetres: size, ceiling height,
    door and window widths, how many of each, and the corners of a scanned outline. */
export const ROOM_LIMITS = { w: [100, 2000], d: [100, 2000], h: [150, 600], opening: [40, 400], doors: 6, windows: 8, items: 150, outline: 64 };
/** The way into a home, for the delivery check (delivery.js), in centimetres: the front door's width and height, and the
    lift's door width and height and its depth inside. Each one is optional. */
export const ENTRANCE = { doorW: [40, 300], doorH: [100, 400], liftW: [40, 300], liftH: [100, 400], liftD: [50, 500] };

/* ---------- room types ----------
   What a room is for. Later features lean on it: balcony furniture, auto-furnish, recommended clearances. */
export const ROOM_TYPES = {
  living: "Living room", bedroom: "Bedroom", dining: "Dining room", kids: "Kids' room",
  study: "Study", majlis: "Majlis", balcony: "Balcony", other: "Other",
};
// Checked in this order, so "Kids' bedroom" is a kids' room and "Living and dining" a living room.
const TYPE_WORDS = [
  ["balcony", /balcon|terrace|patio|veranda|شرف|بلكون|تراس|فرند/i],
  ["majlis", /majlis|مجلس/i],
  ["kids", /kid|child|nursery|baby|أطفال|طفل|حضانة/i],
  ["bedroom", /bed|guest|نوم|ضيوف/i],
  ["study", /study|office|work|مكتب|دراسة/i],
  ["living", /living|lounge|family|sitting|salon|hall|reception|معيشة|صالة|صالون|جلوس|استقبال/i],
  ["dining", /dining|طعام|سفرة/i],
];
/** A room's type: the one chosen for it, or (for rooms made before types existed) a guess from its name. */
export function roomType(r) {
  if (r && ROOM_TYPES[r.type]) return r.type;
  const name = (r && r.name) || "";
  const hit = TYPE_WORDS.find(([, re]) => re.test(name));
  return hit ? hit[0] : "other";
}

/** The product a placed piece is: its catalog row, or the description of an own piece. null when it's gone. */
export function prodOf(it) {
  if (!it) return null;
  if (it.sku === OWN) return it.own && typeof it.own === "object" ? ownProduct(it.own) : null;
  return CAT[it.sku] || null;
}
/** "box", "round" or "L". */
export const shapeOf = (p) => (p && (p.shape === "round" || p.shape === "L") ? p.shape : "box");
/** Which side an L piece's return is on once placed: its catalog side, swapped when the piece is flipped. */
export const sideOf = (p, it) => ((p && p.side === "left") !== !!(it && it.flip) ? "left" : "right");

/** A turn in whole degrees, 0 to 359. */
export const normRot = (rot) => { const n = Math.round(Number(rot) || 0); return ((n % 360) + 360) % 360; };
/** True when a turn is a quarter turn (0, 90, 180, 270): the piece's sides run along the plan's axes. */
export const isQuarter = (rot) => normRot(rot) % 90 === 0;
/** The box round a w x d rectangle turned by rot. */
export function turnedSize(w, d, rot) {
  const r = normRot(rot);
  if (r % 90 === 0) return r % 180 ? { w: d, d: w } : { w, d };
  const c = Math.abs(Math.cos((r * Math.PI) / 180)), s = Math.abs(Math.sin((r * Math.PI) / 180));
  return { w: w * c + d * s, d: w * s + d * c };
}

/** Where a placed piece is anchored: the box round its turned w x d rectangle, whose centre the piece turns about.
    { x, y } of a placed piece is this box's top-left corner, at any angle. */
export function rectOf(it) {
  const p = prodOf(it);
  if (!p) return { x: it.x, y: it.y, w: 0, d: 0 };
  return { x: it.x, y: it.y, ...turnedSize(p.w, p.d, it.rot) };
}
/** Moves a piece to a new turn about its own centre. */
export function turnTo(it, rot) {
  const a = rectOf(it);
  it.rot = normRot(rot);
  const b = rectOf(it);
  it.x = Math.round(it.x + (a.w - b.w) / 2);
  it.y = Math.round(it.y + (a.d - b.d) / 2);
  return it;
}

export const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

/* ---------- shapes on the floor ----------
   A piece is drawn in its own frame (w x d, front toward +y) and turned about its centre by any whole number of
   degrees, the same way the 3D model turns (90 = front facing +x). Quarter turns are worked exactly, as before. */
const quarter = (rot) => (((Math.round((rot || 0) / 90) % 4) + 4) % 4) * 90;
/** A point of a piece's own frame, in its turned box (origin at the box's top-left; see rectOf). */
export function turnPoint(px, py, w, d, rot) {
  const cx = px - w / 2, cy = py - d / 2, r = normRot(rot);
  if (r % 90 === 0) {
    const q = quarter(r);
    const [X, Y] = q === 90 ? [cy, -cx] : q === 180 ? [-cx, -cy] : q === 270 ? [-cy, cx] : [cx, cy];
    return q % 180 ? [X + d / 2, Y + w / 2] : [X + w / 2, Y + d / 2];
  }
  const c = Math.cos((r * Math.PI) / 180), s = Math.sin((r * Math.PI) / 180), T = turnedSize(w, d, r);
  return [cx * c + cy * s + T.w / 2, -cx * s + cy * c + T.d / 2];
}
function turnRect(r, w, d, rot) {
  const [ax, ay] = turnPoint(r.x, r.y, w, d, rot), [bx, by] = turnPoint(r.x + r.w, r.y + r.d, w, d, rot);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), d: Math.abs(by - ay) };
}
/** The corners of an L piece in its own frame, clockwise from the back-left corner. */
export function lCorners(p, side) {
  const { w, d } = p, s = p.seat, a = p.arm;
  return side === "left"
    ? [[0, 0], [w, 0], [w, s], [a, s], [a, d], [0, d]]
    : [[0, 0], [w, 0], [w, d], [w - a, d], [w - a, s], [0, s]];
}
function lRects(p, side) {
  const { w, d } = p, s = p.seat, a = p.arm;
  return [{ x: 0, y: 0, w, d: s }, { x: side === "left" ? 0 : w - a, y: s, w: a, d: d - s }];
}

/**
 * Where a piece of product p sits on the floor when placed at { x, y, rot, flip }:
 * box (the box it turns in, see rectOf), and either rects (a box, or the two runs of an L) or ell (a circle or oval).
 * Turned off the quarter turns it has polys instead: its parts as convex corners on the plan, and hull, the box round them.
 */
export function footprintOf(p, pos) {
  if (!isQuarter(pos.rot)) return angledFoot(p, pos);
  const rot = quarter(pos.rot), turned = rot % 180 !== 0;
  const box = { x: pos.x, y: pos.y, w: turned ? p.d : p.w, d: turned ? p.w : p.d };
  const kind = shapeOf(p);
  if (kind === "round") return { kind, box, ell: { cx: box.x + box.w / 2, cy: box.y + box.d / 2, rx: box.w / 2, ry: box.d / 2 } };
  if (kind === "L") {
    const side = sideOf(p, pos);
    const rects = lRects(p, side).map((r) => turnRect(r, p.w, p.d, rot)).map((r) => ({ ...r, x: r.x + box.x, y: r.y + box.y }));
    return { kind, box, rects, side };
  }
  return { kind: "box", box, rects: [box] };
}
function angledFoot(p, pos) {
  const rot = normRot(pos.rot), box = { x: pos.x, y: pos.y, ...turnedSize(p.w, p.d, rot) }, kind = shapeOf(p);
  const at = ([x, y]) => { const [X, Y] = turnPoint(x, y, p.w, p.d, rot); return [X + box.x, Y + box.y]; };
  if (kind === "round" && p.w === p.d) {
    // A circle looks the same at any angle.
    const rad = p.w / 2, cx = box.x + box.w / 2, cy = box.y + box.d / 2;
    return { kind, box, hull: { x: cx - rad, y: cy - rad, w: p.w, d: p.w }, ell: { cx, cy, rx: rad, ry: rad } };
  }
  let polys, side;
  if (kind === "round") {
    // An oval, as 48 corners round its edge.
    polys = [Array.from({ length: 48 }, (_, i) => { const t = (i / 48) * Math.PI * 2; return at([p.w / 2 + (p.w / 2) * Math.cos(t), p.d / 2 + (p.d / 2) * Math.sin(t)]); })];
  } else if (kind === "L") {
    side = sideOf(p, pos);
    polys = lRects(p, side).map((q) => rectPts(q.w, q.d, q.x, q.y).map(at));
  } else polys = [rectPts(p.w, p.d).map(at)];
  return { kind, box, hull: boxOf(polys.flat()), polys, ...(side && { side }), angled: true };
}

/** The footprint of a placed piece, or null when its product is gone. */
export const footOf = (it) => { const p = prodOf(it); return p ? footprintOf(p, it) : null; };
const rectFoot = (r) => ({ kind: "box", box: r, rects: [r] });

/* ---------- the room's shape ----------
   A room is a rectangle w x d unless a scan gave it its real floor outline: corners in cm inside that rectangle,
   clockwise from the top-left (roomplan.js). Its walls run from each corner to the next. A door or window sits on
   one of them by `edge` (the wall from corner `edge` to the next) and `off` along it; in a rectangular room it can
   also sit by `wall` (N, E, S or W) and `off` from that wall's top or left end. */
const rectPts = (w, d, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
/** Twice the signed area of a polygon: positive when it runs clockwise on the plan (y points down). */
export const area2 = (P) => P.reduce((s, [x, y], i) => { const [X, Y] = P[(i + 1) % P.length]; return s + x * Y - X * y; }, 0);
const boxOf = (P) => {
  const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, d: Math.max(...ys) - y };
};
/** True when the room has a real outline that isn't just its rectangle (an L, a bay, a corner cut off...). */
export function isShaped(r) {
  const o = r && r.outline;
  if (!Array.isArray(o) || o.length < 3 || !o.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return false;
  return !(o.length === 4 && rectPts(r.w, r.d).every(([x, y]) => o.some((p) => p[0] === x && p[1] === y)));
}
/** The room's floor as corners: its real outline, or its rectangle. */
export const roomPoly = (r) => (isShaped(r) ? r.outline : rectPts(r.w, r.d));
export const polyArea = (P) => Math.abs(area2(P)) / 2;
/** A room's floor area in cm². */
export const floorArea = (r) => polyArea(roomPoly(r));
/** The room's walls in order, each with its ends, length, direction (ux, uy) and the normal into the room (nx, ny). */
export function wallsOf(r) {
  const P = roomPoly(r), s = area2(P) >= 0 ? 1 : -1;
  return P.map(([x1, y1], i) => {
    const [x2, y2] = P[(i + 1) % P.length], len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    return { x1, y1, x2, y2, len, ux, uy, nx: -uy * s, ny: ux * s };
  });
}
/** Where a door or window is: its two ends, the direction from one to the other along its wall, and the normal into the room. */
export function openingSeg(r, o) {
  let x, y, ux, uy, nx, ny;
  if (Number.isInteger(o.edge)) {
    const wl = wallsOf(r)[o.edge];
    if (!wl) return null;
    ({ ux, uy, nx, ny } = wl);
    x = wl.x1 + ux * o.off; y = wl.y1 + uy * o.off;
  } else {
    // A rectangle's walls, clockwise like an outline's: N runs right, E down, S left, W up.
    const at = { N: [o.off, 0, 1, 0], E: [r.w, o.off, 0, 1], S: [o.off + o.w, r.d, -1, 0], W: [0, o.off + o.w, 0, -1] }[o.wall];
    if (!at) return null;
    [x, y, ux, uy] = at; nx = -uy; ny = ux;
  }
  return { x1: x, y1: y, x2: x + ux * o.w, y2: y + uy * o.w, ux, uy, nx, ny, w: o.w };
}
/** True when the point is inside the polygon. */
export function pointInPoly(x, y, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** The distance from a point to the segment a-b. */
export function segDist(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
// True when segment a-b passes through the inside of box s (Liang-Barsky clipping).
function segHitsRect([x1, y1], [x2, y2], s) {
  if (s.w <= 0 || s.d <= 0) return false;
  const dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, x1 - s.x], [dx, s.x + s.w - x1], [-dy, y1 - s.y], [dy, s.y + s.d - y1]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 < t1;
}
// Two convex shapes share floor when no axis separates them by more than they touch (half a centimetre).
export function convexHit(A, B) {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length], ax = y1 - y2, ay = x2 - x1, len = Math.hypot(ax, ay);
      if (!len) continue;
      const a = A.map(([x, y]) => (x * ax + y * ay) / len), b = B.map(([x, y]) => (x * ax + y * ay) / len);
      if (Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)) <= 0.5) return false;
    }
  }
  return true;
}
// True when segment a-b passes through the inside of convex shape Q, more than half a centimetre in (clipped edge by edge).
export function segHitsConvex([x1, y1], [x2, y2], Q) {
  const s = area2(Q) >= 0 ? 1 : -1, dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  for (let i = 0; i < Q.length; i++) {
    const [ax, ay] = Q[i], [bx, by] = Q[(i + 1) % Q.length], len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const nx = (-(by - ay) / len) * s, ny = ((bx - ax) / len) * s; // into Q
    const f0 = nx * (x1 - ax) + ny * (y1 - ay) - 0.5, df = nx * dx + ny * dy;
    if (df === 0) { if (f0 <= 0) return false; continue; }
    const t = -f0 / df;
    if (df > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 >= t1) return false;
  }
  return true;
}
// A circle or oval against a convex shape, in the oval's own units (where it is a circle of radius 1).
function ellPoly(e, P) {
  const Q = P.map(([x, y]) => [(x - e.cx) / e.rx, (y - e.cy) / e.ry]), lim = 1 - 0.5 / Math.max(e.rx, e.ry);
  return pointInPoly(0, 0, Q) || Q.some((p, i) => segDist(0, 0, p, Q[(i + 1) % Q.length]) < lim);
}
/** True when a footprint stands on the room's floor: inside its rectangle and, in a shaped room, inside its walls. Touching a wall is fine. */
export function inRoom(r, f) {
  const a = f.hull || f.box, e = f.hull ? 0.01 : 0; // turned corners land between whole centimetres
  if (a.x < -e || a.y < -e || a.x + a.w > r.w + e || a.y + a.d > r.d + e) return false;
  if (!isShaped(r)) return true;
  const P = r.outline, walls = P.map((p, i) => [p, P[(i + 1) % P.length]]);
  if (f.polys) {
    // Each part's middle on the floor, and no wall through it.
    return f.polys.every((Q) => {
      const mx = Q.reduce((n, q) => n + q[0], 0) / Q.length, my = Q.reduce((n, q) => n + q[1], 0) / Q.length;
      return pointInPoly(mx, my, P) && !walls.some(([p, n]) => segHitsConvex(p, n, Q));
    });
  }
  if (f.ell) {
    const e = f.ell, lim = 1 - 0.5 / Math.max(e.rx, e.ry), u = ([x, y]) => [(x - e.cx) / e.rx, (y - e.cy) / e.ry];
    return pointInPoly(e.cx, e.cy, P) && !walls.some(([p, q]) => segDist(0, 0, u(p), u(q)) < lim);
  }
  // Each part's middle on the floor, and no wall through it.
  return f.rects.every((q) => {
    const s = { x: q.x + 0.5, y: q.y + 0.5, w: q.w - 1, d: q.d - 1 };
    return pointInPoly(q.x + q.w / 2, q.y + q.d / 2, P) && !walls.some(([p, n]) => segHitsRect(p, n, s));
  });
}
/** A polygon moved out by t on every side, with mitred corners (capped, so a sharp corner can't spike). */
export function offsetPoly(P, t) {
  const s = area2(P) >= 0 ? 1 : -1, n = P.length;
  const out = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [((b[1] - a[1]) / l) * s, (-(b[0] - a[0]) / l) * s]; };
  return P.map((c, i) => {
    const o1 = out(P[(i + n - 1) % n], c), o2 = out(c, P[(i + 1) % n]);
    let mx = o1[0] + o2[0], my = o1[1] + o2[1];
    const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    const k = Math.min(3, 1 / Math.max(1e-6, mx * o1[0] + my * o1[1]));
    return [c[0] + mx * t * k, c[1] + my * t * k];
  });
}

// A circle or oval against a box: squash the y axis so the oval becomes a circle, then take the nearest point of the box.
function ellRect(e, r) {
  const k = e.rx / e.ry;
  const qx = Math.max(r.x, Math.min(e.cx, r.x + r.w)), qy = Math.max(r.y, Math.min(e.cy, r.y + r.d));
  const dx = e.cx - qx, dy = (e.cy - qy) * k;
  return dx * dx + dy * dy < e.rx * e.rx - 0.5; // pieces that only touch don't overlap
}
// Two circles or ovals: either centre inside the other, or any point of either outline inside the other.
function ellEll(a, b) {
  const inside = (e, x, y) => ((x - e.cx) / e.rx) ** 2 + ((y - e.cy) / e.ry) ** 2 < 1 - 1e-4;
  if (inside(b, a.cx, a.cy) || inside(a, b.cx, b.cy)) return true;
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    if (inside(b, a.cx + a.rx * c, a.cy + a.ry * s) || inside(a, b.cx + b.rx * c, b.cy + b.ry * s)) return true;
  }
  return false;
}
// A footprint's parts as convex corner lists (not for circles and ovals held as ell).
const convexOf = (F) => F.polys || (F.poly ? [F.poly] : F.rects.map((q) => rectPts(q.w, q.d, q.x, q.y)));
/** True when two footprints share floor. A footprint can also be a convex `poly` (a door swing on an angled wall). */
export function overlaps(A, B) {
  if (!hit(A.hull || A.box, B.hull || B.box)) return false;
  if (A.polys || B.polys) {
    // A piece turned off the quarter turns: compare convex parts, or a circle against them.
    if (A.ell && B.ell) return ellEll(A.ell, B.ell);
    if (A.ell || B.ell) { const [E, F] = A.ell ? [A, B] : [B, A]; return convexOf(F).some((P) => ellPoly(E.ell, P)); }
    return convexOf(A).some((P) => convexOf(B).some((Q) => convexHit(P, Q)));
  }
  if (A.poly || B.poly) {
    const [P, F] = A.poly ? [A, B] : [B, A];
    if (F.poly) return convexHit(P.poly, F.poly);
    if (F.ell) return ellPoly(F.ell, P.poly);
    return F.rects.some((q) => convexHit(P.poly, rectPts(q.w, q.d, q.x, q.y)));
  }
  if (A.ell && B.ell) return ellEll(A.ell, B.ell);
  if (A.ell) return B.rects.some((r) => ellRect(A.ell, r));
  if (B.ell) return A.rects.some((r) => ellRect(B.ell, r));
  return A.rects.some((ra) => B.rects.some((rb) => hit(ra, rb)));
}

/** The floor a door swings over: the square inside the room off its opening. On an angled wall it's a turned square. */
export function doorFoot(r, dr) {
  const s = openingSeg(r, dr);
  if (!s) return null;
  const pts = [[s.x1, s.y1], [s.x2, s.y2], [s.x2 + s.nx * s.w, s.y2 + s.ny * s.w], [s.x1 + s.nx * s.w, s.y1 + s.ny * s.w]];
  const box = boxOf(pts);
  return s.ux === 0 || s.uy === 0 ? rectFoot(box) : { kind: "poly", box, poly: pts };
}
/** The box round a door's swing. */
export function doorZone(r, dr) { const f = doorFoot(r, dr); return f ? f.box : null; }

const isRug = (p) => !!p && p.cat === "rug";

export function issues(r, it) {
  const p = prodOf(it);
  // `code` (and `with`, the other piece's sku, or `withName` for an own piece) lets the app show the message in
  // the user's language; `msg` stays English for the API.
  if (!p) return [{ lvl: "bad", code: "gone", msg: "This item is no longer in the catalog" }];
  const f = footprintOf(p, it), out = [];
  if (!inRoom(r, f)) out.push({ lvl: "bad", code: "wall", msg: "Sticks out past a wall" });
  if (!isRug(p)) {
    for (const o of r.items) {
      if (o.u === it.u) continue;
      const q = prodOf(o);
      if (q && !isRug(q) && overlaps(f, footprintOf(q, o))) out.push({ lvl: "bad", code: "overlap", with: o.sku, ...(q.own && { withName: q.name }), msg: "Overlaps " + q.name });
    }
    if (r.doors.some((dr) => { const z = doorFoot(r, dr); return z && overlaps(f, z); })) out.push({ lvl: "warn", code: "door", msg: "Blocks the door swing" });
  }
  return out;
}

/** Where the catalog looks for a free spot: starting this far from each wall, in steps this long (cm). */
export const SPOT_MARGIN = 5, SPOT_STEP = 10;
export function freeSpot(r, p) {
  const rug = p.cat === "rug", shaped = isShaped(r);
  if (rug) {
    // A rug goes in the middle of the room, where it fits.
    for (const rot of [0, 90]) {
      const w = rot ? p.d : p.w, d = rot ? p.w : p.d;
      const spot = { x: Math.round((r.w - w) / 2 / 5) * 5, y: Math.round((r.d - d) / 2 / 5) * 5, rot };
      if (w <= r.w && d <= r.d && inRoom(r, footprintOf(p, spot))) return spot;
    }
    if (!shaped) return null; // a shaped room's middle may be outside it: look for room below, where nothing blocks a rug
  }
  const blockers = rug ? [] : r.items.map((o) => { const q = prodOf(o); return q && !isRug(q) ? footprintOf(q, o) : null; }).filter(Boolean)
    .concat(r.doors.map((dr) => doorFoot(r, dr)).filter(Boolean));
  for (const rot of [0, 90]) {
    const w = rot ? p.d : p.w, d = rot ? p.w : p.d;
    for (let y = SPOT_MARGIN; y <= r.d - d - SPOT_MARGIN; y += SPOT_STEP) {
      for (let x = SPOT_MARGIN; x <= r.w - w - SPOT_MARGIN; x += SPOT_STEP) {
        const f = footprintOf(p, { x, y, rot });
        if ((!shaped || inRoom(r, f)) && !blockers.some((b) => overlaps(f, b))) return { x, y, rot };
      }
    }
  }
  return null;
}

export function catFit(r, p) {
  const within = (p.w <= r.w && p.d <= r.d) || (p.d <= r.w && p.w <= r.d);
  if (!within) return "big";
  if (freeSpot(r, p)) return "fits";
  // A shaped room can be wide enough on paper and still have no stretch of floor that takes it, even empty.
  return isShaped(r) && !freeSpot({ ...r, items: [], doors: [] }, p) ? "big" : "tight";
}

/** Whether a piece goes into a gap this wide (cm) facing out, the way it's used. No gap measured: everything does. */
export const fitsGap = (p, gap) => !(gap > 0) || p.w <= gap;
/** Whether a piece fits under something this high (cm). No height measured: everything does. */
export const fitsUnder = (p, high) => !(high > 0) || p.h <= high;

// Cheaper pieces of the same kind and shape within 25 cm width and 20 cm depth.
export function similar(p) {
  if (!p || p.own) return [];
  return CATALOG.filter((q) => q.id !== p.id && q.cat === p.cat && shapeOf(q) === shapeOf(p) && q.price < p.price && Math.abs(q.w - p.w) <= 25 && Math.abs(q.d - p.d) <= 20)
    .sort((a, b) => a.price - b.price);
}

export function homeSummary(h) {
  let items = 0, total = 0, problems = 0, area = 0;
  for (const r of h.rooms || []) {
    area += floorArea(r) / 10000;
    for (const it of r.items) {
      items += 1;
      const p = prodOf(it);
      total += p ? p.price : 0;
      if (issues(r, it).length) problems += 1;
    }
  }
  return {
    id: h.id, name: h.name, nameAr: h.nameAr || "", rooms: (h.rooms || []).length, area_m2: Math.round(area * 10) / 10,
    items, total_aed: total, issues: problems, updatedAt: h.updatedAt || null, shared: !!h.shareToken,
  };
}
