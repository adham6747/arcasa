import { CAT } from "../public/js/catalog.js";
import { ROOM_TYPES } from "../public/js/geometry.js";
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
const int = (v, min, max, label) => {
  const n = Number(v);
  if (!Number.isFinite(n)) bad(`${label} must be a number.`);
  const r = Math.round(n);
  if (r < min || r > max) bad(`${label} must be between ${min} and ${max}.`);
  return r;
};
const WALLS = ["N", "S", "E", "W"];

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

function opening(o, r, label) {
  if (!o || typeof o !== "object") bad(`${label} is not valid.`);
  if (!WALLS.includes(o.wall)) bad(`${label} needs a wall of N, S, E or W.`);
  const len = o.wall === "N" || o.wall === "S" ? r.w : r.d;
  const w = int(o.w, 40, 400, `${label} width`);
  const off = int(o.off, 0, len, `${label} position`);
  if (off + w > len) bad(`${label} does not fit on its wall (${len} cm long).`);
  return { wall: o.wall, off, w };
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
      id: str(r.id, 40, `${label} id`, "r" + i),
      name: str(r.name, 40, `${label} name`),
      w: int(r.w, 100, 2000, `${label} width`),
      d: int(r.d, 100, 2000, `${label} depth`),
    };
    if (seen.has(room.id)) bad(`${label} has a duplicate id.`);
    seen.add(room.id);
    // The type is optional: rooms saved before types existed have none, and the app guesses one from the name.
    if (r.type !== undefined && r.type !== null) {
      if (!Object.hasOwn(ROOM_TYPES, r.type)) bad("A room type is not valid.");
      room.type = r.type;
    }
    const doors = r.doors ?? [], windows = r.windows ?? [], items = r.items ?? [];
    if (!Array.isArray(doors) || doors.length > 6) bad(`${label} can have up to 6 doors.`);
    if (!Array.isArray(windows) || windows.length > 8) bad(`${label} can have up to 8 windows.`);
    if (!Array.isArray(items) || items.length > 150) bad(`${label} can hold up to 150 pieces.`);
    room.doors = doors.map((o, j) => opening(o, room, `${label} door ${j + 1}`));
    room.windows = windows.map((o, j) => opening(o, room, `${label} window ${j + 1}`));
    room.items = items.map((it, j) => {
      const l = `${label} piece ${j + 1}`;
      if (!it || typeof it !== "object") bad(`${l} is not valid.`);
      if (!CAT[it.sku]) bad(`${l} uses an unknown catalog item.`);
      // A piece faces one of four ways: 0, 90, 180 or 270 degrees. Anything else snaps to the nearest.
      const q = Math.round(Number(it.rot) / 90);
      const rot = Number.isFinite(q) ? (((q % 4) + 4) % 4) * 90 : 0;
      const piece = { u: str(it.u, 40, `${l} id`), sku: it.sku, x: int(it.x, -2000, 4000, `${l} x`), y: int(it.y, -2000, 4000, `${l} y`), rot };
      const f = finish(it.finish);
      if (f) piece.finish = f;
      return piece;
    });
    return room;
  });
  const photos = clean.reduce((n, r) => n + r.items.filter((it) => it.finish && it.finish.tex).length, 0);
  if (photos > MAX_PHOTO) bad(`A home can keep up to ${MAX_PHOTO} photo textures. Set a piece back to its catalog colour to add another.`);
  const p = input.partner && typeof input.partner === "object" ? input.partner : {};
  return {
    name: str(input.name, 80, "Home name"),
    nameAr: str(input.nameAr ?? "", 80, "Arabic home name", ""),
    partner: { on: p.on === true, name: str(p.name ?? "", 60, "Studio name", "") },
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
