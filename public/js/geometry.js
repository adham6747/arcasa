// Fit checks and summaries shared by the browser app and the API.
// All units are centimetres. Room origin (0,0) is the top-left corner of the plan.
import { CAT, CATALOG } from "./catalog.js";

export function uid(prefix = "x") {
  const c = globalThis.crypto;
  if (c && c.getRandomValues) {
    const a = new Uint8Array(8);
    c.getRandomValues(a);
    return prefix + Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return prefix + Math.random().toString(16).slice(2) + Date.now().toString(16);
}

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

export function rectOf(it) {
  const p = CAT[it.sku];
  if (!p) return { x: it.x, y: it.y, w: 0, d: 0 };
  const turned = it.rot % 180 !== 0;
  return { x: it.x, y: it.y, w: turned ? p.d : p.w, d: turned ? p.w : p.d };
}

export const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;

export function doorZone(r, dr) {
  if (dr.wall === "S") return { x: dr.off, y: r.d - dr.w, w: dr.w, d: dr.w };
  if (dr.wall === "N") return { x: dr.off, y: 0, w: dr.w, d: dr.w };
  if (dr.wall === "W") return { x: 0, y: dr.off, w: dr.w, d: dr.w };
  return { x: r.w - dr.w, y: dr.off, w: dr.w, d: dr.w };
}

const isRug = (sku) => CAT[sku] && CAT[sku].cat === "rug";

export function issues(r, it) {
  const a = rectOf(it);
  const out = [];
  // `code` (and `with`, the other piece's sku) lets the app show the message in the user's language; `msg` stays English for the API.
  if (!CAT[it.sku]) return [{ lvl: "bad", code: "gone", msg: "This item is no longer in the catalog" }];
  if (a.x < 0 || a.y < 0 || a.x + a.w > r.w || a.y + a.d > r.d) out.push({ lvl: "bad", code: "wall", msg: "Sticks out past a wall" });
  if (!isRug(it.sku)) {
    for (const o of r.items) {
      if (o.u !== it.u && !isRug(o.sku) && CAT[o.sku] && hit(a, rectOf(o))) out.push({ lvl: "bad", code: "overlap", with: o.sku, msg: "Overlaps " + CAT[o.sku].name });
    }
    if (r.doors.some((dr) => hit(a, doorZone(r, dr)))) out.push({ lvl: "warn", code: "door", msg: "Blocks the door swing" });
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
  const blockers = r.items.filter((o) => !isRug(o.sku) && CAT[o.sku]).map(rectOf).concat(r.doors.map((dr) => doorZone(r, dr)));
  for (const rot of [0, 90]) {
    const w = rot ? p.d : p.w, d = rot ? p.w : p.d;
    for (let y = 5; y <= r.d - d - 5; y += 10) {
      for (let x = 5; x <= r.w - w - 5; x += 10) {
        const t = { x, y, w, d };
        if (!blockers.some((b) => hit(t, b))) return { x, y, rot };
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

// Cheaper pieces of the same kind within 25 cm width and 20 cm depth.
export function similar(p) {
  return CATALOG.filter((q) => q.id !== p.id && q.cat === p.cat && q.price < p.price && Math.abs(q.w - p.w) <= 25 && Math.abs(q.d - p.d) <= 20)
    .sort((a, b) => a.price - b.price);
}

export function homeSummary(h) {
  let items = 0, total = 0, problems = 0, area = 0;
  for (const r of h.rooms || []) {
    area += (r.w * r.d) / 10000;
    for (const it of r.items) {
      items += 1;
      total += CAT[it.sku] ? CAT[it.sku].price : 0;
      if (issues(r, it).length) problems += 1;
    }
  }
  return {
    id: h.id, name: h.name, nameAr: h.nameAr || "", rooms: (h.rooms || []).length, area_m2: Math.round(area * 10) / 10,
    items, total_aed: total, issues: problems, updatedAt: h.updatedAt || null, shared: !!h.shareToken,
  };
}
