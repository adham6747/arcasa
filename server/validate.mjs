import { CAT, OWN, OWN_SHAPES, OWN_LIMITS, OWN_KINDS } from "../public/js/catalog.js";
import { ROOM_TYPES, ROOM_LIMITS, ENTRANCE, normRot } from "../public/js/geometry.js";
import { MAX_TEX, MAX_PHOTO } from "../public/js/finish.js";

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const bad = (msg) => { throw new HttpError(400, msg); };
const str = (v, max, label, fallback) => {
  if (v === undefined || v === null) v = "";
  if (typeof v !== "string") bad(`${label} must be text.`);
  const s = v.trim();
  if (s.length > max) bad(`${label} can be at most ${max} characters.`);
  if (!s) {
    if (fallback !== undefined) return fallback;
    bad(`${label} is required.`);
  }
  return s;
};
/** Ids go into the page's markup, so they can only ever be letters, digits, "-" and "_". */
export const isId = (v) => typeof v === "string" && /^[\w-]{1,40}$/.test(v);
const id = (v, label, fallback) => {
  const s = str(v, 40, label, fallback);
  if (!isId(s)) bad(`${label} is not valid.`);
  return s;
};
const int = (v, min, max, label) => {
  const n = Number(v);
  if (!Number.isFinite(n)) bad(`${label} must be a number.`);
  const r = Math.round(n);
  if (r < min || r > max) bad(`${label} must be between ${min} and ${max}.`);
  return r;
};
const WALLS = ["N", "S", "E", "W"];
/** How a room was measured: Apple RoomPlan, tapping the corners, or the website's sandbox scanner. */
const SOURCES = ["roomplan", "autoscan", "corners", "sandbox"];
const ACC = [1, 100]; // cm: how sure an Auto Scan is of its sizes, ±

/* A photo finish: a colour, and optionally a small JPEG texture sample made in the app (finish.js). */
const HEX = /^#[0-9a-f]{6}$/i;
const JPEG = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/;
function finish(f) {
  if (f === undefined || f === null) return null;
  const nope = () => bad("A photo finish is not valid. Match the photo again.");
  if (typeof f !== "object" || typeof f.color !== "string" || !HEX.test(f.color)) nope();
  const out = { color: f.color.toLowerCase() };
  if (f.tex !== undefined && f.tex !== null) {
    if (typeof f.tex !== "string" || f.tex.length > MAX_TEX || !JPEG.test(f.tex)) nope();
    out.tex = f.tex;
  }
  return out;
}

/* A piece the user entered by size (catalog.js, ownProduct). */
function own(o, label) {
  if (!o || typeof o !== "object") bad(`${label} is missing its size.`);
  if (!OWN_SHAPES.includes(o.shape)) bad(`${label} needs a shape: box, round or L.`);
  if (typeof o.color !== "string" || !HEX.test(o.color)) bad(`${label} needs a colour.`);
  const [w, d, h] = ["w", "d", "h"].map((k) => int(o[k], OWN_LIMITS[k][0], OWN_LIMITS[k][1], `${label} ${{ w: "width", d: "depth", h: "height" }[k]}`));
  const out = { name: str(o.name, 40, `${label} name`), shape: o.shape, w, d, h, color: o.color.toLowerCase() };
  // What a scan found it to be, so it's drawn with the library model of that kind.
  if (o.kind !== undefined && o.kind !== null) {
    if (!OWN_KINDS.includes(o.kind)) bad(`${label} is of an unknown kind.`);
    out.kind = o.kind;
  }
  if (o.shape === "L") {
    out.seat = int(o.seat, OWN_LIMITS.seat[0], OWN_LIMITS.seat[1], `${label} seat depth`);
    if (out.seat > Math.min(w, d) - 10) bad(`${label}: the seat depth must be at least 10 cm less than the width and the depth.`);
  }
  return out;
}

function opening(o, r, label) {
  if (!o || typeof o !== "object") bad(`${label} is not valid.`);
  if (o.edge !== undefined && o.edge !== null) {
    // In a scanned room with its real outline: on the wall from outline corner `edge` to the next one.
    const P = r.outline || [], n = P.length;
    if (!Number.isInteger(o.edge) || o.edge < 0 || o.edge >= n) bad(`${label} is on a wall the room doesn't have.`);
    const [x1, y1] = P[o.edge], [x2, y2] = P[(o.edge + 1) % n], len = Math.floor(Math.hypot(x2 - x1, y2 - y1));
    const w = int(o.w, ...ROOM_LIMITS.opening, `${label} width`);
    const off = int(o.off, 0, len, `${label} position`);
    if (off + w > len) bad(`${label} does not fit on its wall (${len} cm long).`);
    return { edge: o.edge, off, w };
  }
  if (!WALLS.includes(o.wall)) bad(`${label} needs a wall of N, S, E or W.`);
  const len = o.wall === "N" || o.wall === "S" ? r.w : r.d;
  const w = int(o.w, ...ROOM_LIMITS.opening, `${label} width`);
  const off = int(o.off, 0, len, `${label} position`);
  if (off + w > len) bad(`${label} does not fit on its wall (${len} cm long).`);
  return { wall: o.wall, off, w };
}

/* A scanned room's real floor outline (roomplan.js), in cm. Corners are kept inside the room's rectangle. */
function outline(o, r, label) {
  const max = ROOM_LIMITS.outline;
  if (!Array.isArray(o) || o.length < 3 || o.length > max) bad(`${label} outline needs 3 to ${max} corners.`);
  return o.map((p) => {
    if (!Array.isArray(p) || p.length !== 2 || !p.every((v) => typeof v === "number" && Number.isFinite(v))) bad(`${label} outline is not valid.`);
    return [Math.round(Math.min(r.w, Math.max(0, p[0]))), Math.round(Math.min(r.d, Math.max(0, p[1])))];
  });
}

/** The way in, for the delivery check: the front door's and the lift's sizes in cm, each optional. Null when there are none. */
const ENTRANCE_LABELS = { doorW: "Front door width", doorH: "Front door height", liftW: "Lift door width", liftH: "Lift door height", liftD: "Lift depth" };
function entrance(e) {
  if (e === undefined || e === null) return null;
  if (typeof e !== "object" || Array.isArray(e)) bad("The entrance sizes are not valid.");
  const out = {};
  for (const [k, [min, max]] of Object.entries(ENTRANCE)) {
    if (e[k] !== undefined && e[k] !== null && e[k] !== "") out[k] = int(e[k], min, max, ENTRANCE_LABELS[k]);
  }
  return Object.keys(out).length ? out : null;
}

export function validateHome(input) {
  if (!input || typeof input !== "object") bad("Send the home as a JSON object.");
  const rooms = input.rooms ?? [];
  if (!Array.isArray(rooms)) bad("rooms must be a list.");
  if (rooms.length > 20) bad("A home can have at most 20 rooms.");
  const seen = new Set();
  const clean = rooms.map((r, i) => {
    const label = `Room ${i + 1}`;
    if (!r || typeof r !== "object") bad(`${label} is not valid.`);
    const room = {
      id: id(r.id, `${label} id`, "r" + i),
      name: str(r.name, 40, `${label} name`),
      w: int(r.w, ...ROOM_LIMITS.w, `${label} width`),
      d: int(r.d, ...ROOM_LIMITS.d, `${label} depth`),
    };
    if (seen.has(room.id)) bad(`${label} has a duplicate id.`);
    seen.add(room.id);
    // The type is optional: rooms saved before types existed have none, and the app guesses one from the name.
    if (r.type !== undefined && r.type !== null) {
      if (!Object.hasOwn(ROOM_TYPES, r.type)) bad("A room type is not valid.");
      room.type = r.type;
    }
    // A scanned room also keeps its ceiling height, its real floor outline, how it was measured and, from Auto Scan, how
    // sure it is of its sizes. All optional.
    if (r.h !== undefined && r.h !== null) room.h = int(r.h, ...ROOM_LIMITS.h, `${label} ceiling height`);
    if (r.outline !== undefined && r.outline !== null) room.outline = outline(r.outline, room, label);
    if (r.source !== undefined && r.source !== null) {
      if (!SOURCES.includes(r.source)) bad(`${label} has an unknown scan source.`);
      room.source = r.source;
    }
    if (r.acc !== undefined && r.acc !== null) room.acc = int(r.acc, ...ACC, `${label} scan accuracy`);
    const doors = r.doors ?? [], windows = r.windows ?? [], items = r.items ?? [];
    if (!Array.isArray(doors) || doors.length > ROOM_LIMITS.doors) bad(`${label} can have up to ${ROOM_LIMITS.doors} doors.`);
    if (!Array.isArray(windows) || windows.length > ROOM_LIMITS.windows) bad(`${label} can have up to ${ROOM_LIMITS.windows} windows.`);
    if (!Array.isArray(items) || items.length > ROOM_LIMITS.items) bad(`${label} can hold up to ${ROOM_LIMITS.items} pieces.`);
    room.doors = doors.map((o, j) => opening(o, room, `${label} door ${j + 1}`));
    room.windows = windows.map((o, j) => opening(o, room, `${label} window ${j + 1}`));
    room.items = items.map((it, j) => {
      const l = `${label} piece ${j + 1}`;
      if (!it || typeof it !== "object") bad(`${l} is not valid.`);
      if (it.sku !== OWN && !CAT[it.sku]) bad(`${l} uses an unknown catalog item.`);
      // A piece faces one of four ways: 0, 90, 180 or 270 degrees. Anything else snaps to the nearest.
      const rot = normRot(it.rot); // any whole degree, 0 to 359
      const piece = { u: id(it.u, `${l} id`), sku: it.sku, x: int(it.x, -2000, 4000, `${l} x`), y: int(it.y, -2000, 4000, `${l} y`), rot };
      if (it.sku === OWN) piece.own = own(it.own, l);
      // An L piece can be flipped so its return is on the other side.
      if (it.flip === true) piece.flip = true;
      // Found by a scan (so a rescan replaces it), not added by hand.
      if (it.scanned === true) piece.scanned = true;
      const f = finish(it.finish);
      if (f) piece.finish = f;
      return piece;
    });
    return room;
  });
  const photos = clean.reduce((n, r) => n + r.items.filter((it) => it.finish && it.finish.tex).length, 0);
  if (photos > MAX_PHOTO) bad(`A home can keep up to ${MAX_PHOTO} photo textures. Set a piece back to its catalog colour to add another.`);
  const p = input.partner && typeof input.partner === "object" ? input.partner : {};
  const way = entrance(input.entrance);
  return {
    name: str(input.name, 80, "Home name"),
    nameAr: str(input.nameAr ?? "", 80, "Arabic home name", ""),
    partner: { on: p.on === true, name: str(p.name ?? "", 60, "Studio name", "") },
    ...(way && { entrance: way }),
    rooms: clean,
  };
}

export function validateCredentials(body, signup) {
  if (!body || typeof body !== "object") bad("Send email and password.");
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) bad("Enter a valid email address.");
  const password = typeof body.password === "string" ? body.password : "";
  if (signup && password.length < 8) bad("Use a password of at least 8 characters.");
  if (password.length > 200) bad("That password is too long.");
  if (!password) bad("Enter your password.");
  const name = signup ? str(body.name ?? "", 60, "Name", "") : "";
  return { email, password, name };
}
