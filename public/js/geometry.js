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

/** The box a placed piece takes on the floor (its bounding box, for any shape). */
export function rectOf(it) {
  const p = prodOf(it);
  if (!p) return { x: it.x, y: it.y, w: 0, d: 0 };
  const turned = (it.rot || 0) % 180 !== 0;
  return { x: it.x, y: it.y, w: turned ? p.d : p.w, d: turned ? p.w : p.d };
}

export const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

/* ---------- shapes on the floor ----------
   A piece is drawn in its own frame (w x d, front toward +y) and turned in quarter turns about its centre,
   the same way the 3D model turns (90 = front facing +x). */
const quarter = (rot) => (((Math.round((rot || 0) / 90) % 4) + 4) % 4) * 90;
/** A point of a piece's own frame, in its turned box (origin at the box's top-left). */
export function turnPoint(px, py, w, d, rot) {
  const cx = px - w / 2, cy = py - d / 2, q = quarter(rot);
  const [X, Y] = q === 90 ? [cy, -cx] : q === 180 ? [-cx, -cy] : q === 270 ? [-cy, cx] : [cx, cy];
  return q % 180 ? [X + d / 2, Y + w / 2] : [X + w / 2, Y + d / 2];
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
 * box (its bounding box), and either rects (a box, or the two runs of an L) or ell (a circle or oval).
 */
export function footprintOf(p, pos) {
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
/** The footprint of a placed piece, or null when its product is gone. */
export const footOf = (it) => { const p = prodOf(it); return p ? footprintOf(p, it) : null; };
const rectFoot = (r) => ({ kind: "box", box: r, rects: [r] });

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
/** True when two footprints share floor. */
export function overlaps(A, B) {
  if (!hit(A.box, B.box)) return false;
  if (A.ell && B.ell) return ellEll(A.ell, B.ell);
  if (A.ell) return B.rects.some((r) => ellRect(A.ell, r));
  if (B.ell) return A.rects.some((r) => ellRect(B.ell, r));
  return A.rects.some((ra) => B.rects.some((rb) => hit(ra, rb)));
}

export function doorZone(r, dr) {
  if (dr.wall === "S") return { x: dr.off, y: r.d - dr.w, w: dr.w, d: dr.w };
  if (dr.wall === "N") return { x: dr.off, y: 0, w: dr.w, d: dr.w };
  if (dr.wall === "W") return { x: 0, y: dr.off, w: dr.w, d: dr.w };
  return { x: r.w - dr.w, y: dr.off, w: dr.w, d: dr.w };
}

const isRug = (p) => !!p && p.cat === "rug";

export function issues(r, it) {
  const p = prodOf(it);
  // `code` (and `with`, the other piece's sku, or `withName` for an own piece) lets the app show the message in
  // the user's language; `msg` stays English for the API.
  if (!p) return [{ lvl: "bad", code: "gone", msg: "This item is no longer in the catalog" }];
  const f = footprintOf(p, it), a = f.box, out = [];
  if (a.x < 0 || a.y < 0 || a.x + a.w > r.w || a.y + a.d > r.d) out.push({ lvl: "bad", code: "wall", msg: "Sticks out past a wall" });
  if (!isRug(p)) {
    for (const o of r.items) {
      if (o.u === it.u) continue;
      const q = prodOf(o);
      if (q && !isRug(q) && overlaps(f, footprintOf(q, o))) out.push({ lvl: "bad", code: "overlap", with: o.sku, ...(q.own && { withName: q.name }), msg: "Overlaps " + q.name });
    }
    if (r.doors.some((dr) => overlaps(f, rectFoot(doorZone(r, dr))))) out.push({ lvl: "warn", code: "door", msg: "Blocks the door swing" });
  }
  return out;
}

export function freeSpot(r, p) {
  if (p.cat === "rug") {
    for (const rot of [0, 90]) {
      const w = rot ? p.d : p.w, d = rot ? p.w : p.d;
      if (w <= r.w && d <= r.d) return { x: Math.round((r.w - w) / 2 / 5) * 5, y: Math.round((r.d - d) / 2 / 5) * 5, rot };
    }
    return null;
  }
  const blockers = r.items.map((o) => { const q = prodOf(o); return q && !isRug(q) ? footprintOf(q, o) : null; }).filter(Boolean)
    .concat(r.doors.map((dr) => rectFoot(doorZone(r, dr))));
  for (const rot of [0, 90]) {
    const w = rot ? p.d : p.w, d = rot ? p.w : p.d;
    for (let y = 5; y <= r.d - d - 5; y += 10) {
      for (let x = 5; x <= r.w - w - 5; x += 10) {
        const f = footprintOf(p, { x, y, rot });
        if (!blockers.some((b) => overlaps(f, b))) return { x, y, rot };
      }
    }
  }
  return null;
}

export function catFit(r, p) {
  const inRoom = (p.w <= r.w && p.d <= r.d) || (p.d <= r.w && p.w <= r.d);
  if (!inRoom) return "big";
  return freeSpot(r, p) ? "fits" : "tight";
}

// Cheaper pieces of the same kind and shape within 25 cm width and 20 cm depth.
export function similar(p) {
  if (!p || p.own) return [];
  return CATALOG.filter((q) => q.id !== p.id && q.cat === p.cat && shapeOf(q) === shapeOf(p) && q.price < p.price && Math.abs(q.w - p.w) <= 25 && Math.abs(q.d - p.d) <= 20)
    .sort((a, b) => a.price - b.price);
}

export function homeSummary(h) {
  let items = 0, total = 0, problems = 0, area = 0;
  for (const r of h.rooms || []) {
    area += (r.w * r.d) / 10000;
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
