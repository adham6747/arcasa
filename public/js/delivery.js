// Will it get through the door? The delivery check (docs/NEXT-MODELS-AND-FEATURES.md, Part 2, item 2).
// UAE flats have narrow lifts and doors, and that's the classic way a furniture purchase goes wrong. Plain maths with
// no page code, so `npm test` covers it (tests/delivery.test.mjs).
//
// A piece is carried through a doorway end first, so its two smallest sizes have to pass the opening, at a slant if
// need be. In a lift it also has to fit inside, stood up at a slant if need be. Only catalog pieces are checked: the
// user's own pieces are in the home already, and an L-shaped sofa arrives in parts. A size left blank isn't checked.
import { shapeOf } from "./geometry.js";

/**
 * Whether a p × q rectangle fits inside an a × b one, turned to any angle (Carver's condition). That's how a piece's
 * end passes a doorway, and how it stands at a slant in a lift. A side may be Infinity, for one that wasn't measured.
 */
export function rectFits(p, q, a, b) {
  if (![p, q, a, b].every((v) => v > 0)) return false;
  if (p < q) [p, q] = [q, p];
  if (a < b) [a, b] = [b, a];
  if (p <= a && q <= b) return true;
  if (q > b) return false;
  // Longer than the opening, but thin enough that it might go across it at a slant.
  return ((a + b) / (p + q)) ** 2 + ((a - b) / (p - q)) ** 2 >= 2;
}

/** A piece's three sizes, smallest first. */
const sizesOf = (p) => [p.w, p.d, p.h].map(Number).sort((x, y) => x - y);

/** Whether a lift w wide, d deep and h high holds sizes s: one of them straight across one way, the other two at a slant. */
function holds(s, w, d, h) {
  const lift = [w, d, h];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (s[j] > lift[i]) continue;
    const [p, q] = s.filter((_, k) => k !== j), [a, b] = lift.filter((_, k) => k !== i);
    if (rectFits(p, q, a, b)) return true;
  }
  return false;
}

/** cm: as tall as a lift can be inside (the tallest ceiling a room can have). */
const TALLEST = 600;

/**
 * Why catalog piece `p` might not get into the home through `entrance`, or null when it will, or can't be checked:
 * { at, need, have } in cm.
 * - at "door" or "liftDoor": it doesn't go through that door. need and have are its smallest size and the door's
 *   narrow side when it's simply too thick; null when it only fails at a slant.
 * - at "lift": it doesn't fit inside. Only the lift door's height is known, and a lift is at least that tall inside, so
 *   need is how tall the lift would have to be inside for it to fit, and have is the door's height. Both are null when
 *   no height inside would do, or the door's height wasn't given.
 */
export function deliveryIssue(p, entrance) {
  if (!p || p.own || !entrance || typeof entrance !== "object" || shapeOf(p) === "L") return null;
  const s = sizesOf(p);
  if (!s.every((v) => Number.isFinite(v) && v > 0)) return null;
  const size = (k) => (Number.isFinite(entrance[k]) && entrance[k] > 0 ? entrance[k] : null);
  const open = (v) => v ?? Infinity; // a height left blank isn't checked
  const through = (at, w, h) => {
    if (rectFits(s[1], s[0], w, h)) return null;
    const narrow = Math.min(w, h);
    return s[0] > narrow ? { at, need: s[0], have: narrow } : { at, need: null, have: null };
  };
  const door = size("doorW"), lift = size("liftW");
  if (door) { const no = through("door", door, open(size("doorH"))); if (no) return no; }
  if (lift) {
    const no = through("liftDoor", lift, open(size("liftH")));
    if (no) return no;
    const deep = size("liftD"), high = open(size("liftH"));
    if (deep && !holds(s, lift, deep, high)) {
      if (!Number.isFinite(high) || !holds(s, lift, deep, TALLEST)) return { at: "lift", need: null, have: null };
      let low = Math.ceil(high), top = TALLEST; // the lowest height inside that holds it
      while (low < top) { const mid = Math.floor((low + top) / 2); if (holds(s, lift, deep, mid)) top = mid; else low = mid + 1; }
      return { at: "lift", need: low, have: high };
    }
  }
  return null;
}
