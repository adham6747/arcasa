// Why a fit badge says what it says: the checks geometry.js makes, read back with the numbers it uses, for the sheet a
// badge opens. Nothing here decides a fit; catFit and issues do, and this asks them again with parts left out.
import { catFit, freeSpot, issues, footprintOf, isShaped, prodOf, shapeOf, SPOT_MARGIN } from "./geometry.js";
import { deliveryIssue } from "./delivery.js";
import { sampleHome } from "./sample.js";
import { IDEAS } from "./ideas.js";

const SCANS = { roomplan: "lidar", autoscan: "autoscan", corners: "corners" };
// The sample flat's rooms and the room ideas, by their sizes and doors.
const EXAMPLES = [...sampleHome("en").rooms, ...IDEAS].map(({ w, d, doors }) => ({ w, d, doors }));
const sameDoors = (a = [], b = []) => a.length === b.length && a.every((x, i) => x.wall === b[i].wall && x.off === b[i].off && x.w === b[i].w);

/**
 * Where a room's sizes came from: "lidar", "autoscan", "corners" or "scan" (measured), "sample" (the sample flat's or
 * a room idea's example sizes, as they came) or "typed". Rooms don't record the last two, so an example room is known
 * by its sizes and doors; changed, it counts as typed.
 */
export function roomOrigin(r) {
  if (r.source) return SCANS[r.source] || "scan";
  return !r.outline && EXAMPLES.some((e) => e.w === r.w && e.d === r.d && sameDoors(e.doors, r.doors)) ? "sample" : "typed";
}

const isRug = (p) => !!p && p.cat === "rug";
const sizeAt = (p, rot) => (rot % 180 ? { w: p.d, d: p.w } : { w: p.w, d: p.d });

/**
 * Why piece p has its verdict in room r: as its catalog card shows it or, given it, as that placed piece stands.
 * entrance is the home's door and lift sizes, if any. Returns
 *   verdict  "fits", "tight" or "big" (a placed piece that doesn't fit is "big")
 *   checks   [{ key, state, ... }] in the order they're shown; state is "ok", "bad", "warn" or "na" (nothing to check)
 *            room   (catalog) smaller than the room turned either way; over: how many cm too big it is, at the least
 *            floor  (catalog) a free spot SPOT_MARGIN cm or more from the walls, with the room empty; shaped: the
 *                   room's shape is why there's none
 *            walls  (placed) inside the walls; placed checks carry their issues from issues(), for the words
 *            pieces clear of the other furniture (not for rugs); with: the skus it overlaps, together: only the
 *                   furniture and the door swings together leave no spot
 *            doors  clear of the door swings, squares as deep as each door is wide; doors: their widths
 *            way    through the entrance, when its sizes are set; issue: deliveryIssue's answer
 *   spare    { across, deep }: cm the room has beyond the piece's size (or its footprint, placed), in a plain
 *            rectangular room when it fits there; else null
 */
/** How sure an Auto Scan room is of its sizes, ± cm, when it says; else null (typed, LiDAR, tapped or older rooms). */
export function scanAccuracy(r) {
  return r && r.source === "autoscan" && Number.isInteger(r.acc) && r.acc > 0 ? r.acc : null;
}

export function fitReport(r, p, it = null, entrance = null) {
  const rug = isRug(p), shaped = isShaped(r), checks = [], doors = (r.doors || []).map((d) => d.w);
  let verdict, spare = null;
  if (it) {
    const iss = issues(r, it), has = (code) => iss.filter((i) => i.code === code);
    verdict = iss.some((i) => i.lvl === "bad") ? "big" : iss.length ? "tight" : "fits";
    checks.push({ key: "walls", state: has("wall").length ? "bad" : "ok", issues: has("wall") });
    if (!rug) {
      checks.push({ key: "pieces", state: has("overlap").length ? "bad" : "ok", with: has("overlap").map((i) => i.with), issues: has("overlap") });
      checks.push({ key: "doors", state: !doors.length ? "na" : has("door").length ? "warn" : "ok", doors, issues: has("door") });
    }
    const box = footprintOf(p, it).box;
    if (!shaped && box.w <= r.w && box.d <= r.d) spare = { across: r.w - box.w, deep: r.d - box.d };
  } else {
    verdict = catFit(r, p);
    const fitsAt = (rot) => { const s = sizeAt(p, rot); return s.w <= r.w && s.d <= r.d; };
    const within = fitsAt(0) || fitsAt(90);
    const over = within ? 0 : Math.min(...[0, 90].map((rot) => { const s = sizeAt(p, rot); return Math.max(s.w - r.w, s.d - r.d); }));
    checks.push({ key: "room", state: within ? "ok" : "bad", over });
    let spot = null, empty = null;
    if (within) {
      empty = freeSpot({ ...r, items: [], doors: [] }, p);
      checks.push({ key: "floor", state: empty ? "ok" : "bad", gap: SPOT_MARGIN, shaped });
      if (!rug && empty) { // with no floor for it even empty, the furniture and doors aren't what stops it
        spot = freeSpot(r, p);
        // Each on its own, then together: which of the furniture and the door swings takes the floor it needs.
        const withPieces = spot || freeSpot({ ...r, doors: [] }, p), withDoors = spot || freeSpot({ ...r, items: [] }, p);
        const together = !spot && !!withPieces && !!withDoors;
        checks.push({ key: "pieces", state: withPieces && !together ? "ok" : "bad", together },
          { key: "doors", state: !doors.length ? "na" : withDoors && !together ? "ok" : "bad", doors, together });
      }
    }
    if (within && !shaped) {
      const s = sizeAt(p, (spot || empty || { rot: fitsAt(0) ? 0 : 90 }).rot);
      spare = { across: r.w - s.w, deep: r.d - s.d };
    }
  }
  if (!p.own && shapeOf(p) !== "L") {
    const set = !!entrance && (entrance.doorW > 0 || entrance.liftW > 0), issue = set ? deliveryIssue(p, entrance) : null;
    checks.push({ key: "way", state: !set ? "na" : issue ? "warn" : "ok", issue });
  }
  return { verdict, placed: !!it, rug, shaped, origin: roomOrigin(r), checks, spare };
}

/** A room's pieces and how each stands: the ones needing attention first, worst first. */
export function roomReport(r) {
  const rows = r.items.map((it) => { const iss = issues(r, it); return { it, p: prodOf(it), issues: iss, verdict: iss.some((i) => i.lvl === "bad") ? "big" : iss.length ? "tight" : "fits" }; });
  const rank = { big: 0, tight: 1, fits: 2 };
  return { origin: roomOrigin(r), shaped: isShaped(r), doors: (r.doors || []).map((d) => d.w), rows: rows.sort((a, b) => rank[a.verdict] - rank[b.verdict]) };
}
