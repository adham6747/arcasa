// The camera tools in Chrome on Android, through WebXR (docs/SCANNER-PLAN.md, 2.4): what the phone is aimed at, what
// each tap does, the words on the screen and what's sent back. No page or WebXR code, so `npm test` covers it
// (tests/xrtool.test.mjs); measurexr.js runs the camera and draws. It follows the iPhone's screens
// (ios/App/App/ARMeasurePlugin.swift) and sends what they send, in cm with y up, so measure.js does the rest the same.
// While measuring everything is in metres, as WebXR gives it.

/** The tools that work here so far. The others need the iPhone app. */
export const XR_MODES = ["distance", "floor", "corners"];

const FARTHEST = 10; // m: past this, aiming at the floor is too shallow to trust
const SHELF = 0.3; // m: a level surface less than this below the eye is a shelf or a table, not the floor
const LEVEL = 0.9; // how upright a surface's normal must be for the surface to count as level
const NEAR = 0.2; // m: aiming this close to the first corner means that corner
const APART = 0.05; // m: a corner this close to the last one is the same corner
const NARROWEST = 0.3; // m: a door or window
const MOST = 40; // corners

const fin = Number.isFinite;
const real = (p) => !!p && fin(p.x) && fin(p.y) && fin(p.z);
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const size = (v) => Math.hypot(v.x, v.y, v.z);
const along = (a, b) => Math.hypot(b.x - a.x, b.z - a.z); // seen from above
const cm = (m) => Math.round(m * 1000) / 10;
const cmPoint = (p) => ({ x: cm(p.x), y: cm(p.y), z: cm(p.z) });

/** Where the line of sight meets the level floor at height y, or null when it points up or reaches too far. */
export function toFloor(eye, dir, y) {
  if (!(dir.y < -1e-3)) return null;
  const t = (y - eye.y) / dir.y;
  if (!(t > 0)) return null;
  const p = { x: eye.x + dir.x * t, y, z: eye.z + dir.z * t };
  return size(sub(p, eye)) < FARTHEST ? p : null;
}

/**
 * The wall of an outline the line of sight meets first, and where: { wall, at }, or null. Each wall stands on the floor
 * from one corner to the next. With `only`, just that wall, and the spot is kept between its ends. As on the iPhone.
 */
export function wallHit(eye, dir, corners, only = null) {
  if (!Array.isArray(corners) || corners.length < 3) return null;
  let best = null;
  corners.forEach((a, i) => {
    if (only !== null && only !== i) return;
    const b = corners[(i + 1) % corners.length], rx = b.x - a.x, rz = b.z - a.z, length = Math.hypot(rx, rz);
    if (!(length > 0.05)) return;
    const ax = -rz / length, az = rx / length, toward = dir.x * ax + dir.z * az;
    if (!(Math.abs(toward) > 0.05)) return;
    const far = ((a.x - eye.x) * ax + (a.z - eye.z) * az) / toward;
    if (!(far > 0 && far < 2 * FARTHEST)) return;
    const p = { x: eye.x + dir.x * far, y: eye.y + dir.y * far, z: eye.z + dir.z * far };
    const part = ((p.x - a.x) * rx + (p.z - a.z) * rz) / (length * length);
    if (only === null && (part < 0 || part > 1)) return;
    const k = Math.min(Math.max(part, 0), 1);
    if (!best || far < best.far) best = { wall: i, at: { x: a.x + rx * k, y: p.y, z: a.z + rz * k }, far };
  });
  return best && { wall: best.wall, at: best.at };
}

/**
 * One measuring session in `mode` (one of XR_MODES), or null for any other mode. Each frame, look() is told where the
 * phone is and what's under the crosshair; then the buttons call add(), undo() and next(), and next() hands back what
 * to send once there's nothing more to do. hint() names the words to show, from the labels the app passes.
 *
 * distance and floor: two points. floor's first one must be on the floor, and fixes its height: the second lands on
 * the floor wherever the phone points, through anything in the way.
 * corners: the room's corners in order, then where a wall meets the ceiling (or Skip), then both sides of each door
 * and window. Aiming near the first corner again closes the outline.
 */
export function makeTool(mode) {
  if (!XR_MODES.includes(mode)) return null;
  const s = { step: mode === "corners" ? "corners" : "points", taps: [], floorY: null, close: null, ceiling: null,
    openings: [], opened: null, kind: "door", aim: null, tracking: false, seen: false };

  /** A spot on the floor: on a level surface below the eye, or, once the floor's height is known, at that height. */
  function onFloor(eye, dir, hit) {
    if (s.floorY !== null) { const p = toFloor(eye, dir, s.floorY); return p && { at: p, on: "floor" }; }
    if (!hit || !real(hit.position)) return null;
    const n = hit.normal;
    if (real(n) && n.y < LEVEL) return null; // a wall, not the floor
    if (hit.position.y > eye.y - SHELF || size(sub(hit.position, eye)) >= FARTHEST) return null;
    return { at: hit.position, on: "plane" };
  }

  function find(eye, dir, hit) {
    switch (s.step) {
      case "points":
        if (s.taps.length >= 2) return null;
        if (mode === "floor") return onFloor(eye, dir, hit);
        return hit && real(hit.position) && size(sub(hit.position, eye)) < FARTHEST ? { at: hit.position, on: "plane", normal: hit.normal } : null;
      case "corners": {
        const p = onFloor(eye, dir, hit);
        if (!p) return null;
        if (s.taps.length >= 3 && along(p.at, s.taps[0]) < NEAR) return { at: { ...s.taps[0] }, on: "first", landed: p.at };
        return p;
      }
      case "ceiling": {
        const h = wallHit(eye, dir, s.taps);
        return h && h.at.y > s.floorY + 1.5 && h.at.y < s.floorY + 6 ? { at: h.at, on: "above", wall: h.wall } : null;
      }
      default: { // openings
        const h = wallHit(eye, dir, s.taps, s.opened ? s.opened.wall : null), top = s.ceiling ?? s.floorY + 4;
        return h && h.at.y > s.floorY - 0.3 && h.at.y < top + 0.3 ? { at: h.at, on: "wall", wall: h.wall } : null;
      }
    }
  }

  /** The result to send back, as the iPhone sends it. */
  function result() {
    const base = { mode, source: "webxr", lidar: false };
    if (mode !== "corners") {
      return { ...base, points: s.taps.map((p) => ({ ...cmPoint(p), on: p.on })), ...(s.floorY !== null && { floorY: cm(s.floorY) }) };
    }
    return {
      ...base,
      corners: s.taps.map(cmPoint),
      openings: s.openings.map((o) => ({ kind: o.kind, wall: o.wall, a: cmPoint(o.a), b: cmPoint(o.b) })),
      ...(s.close && { close: cmPoint(s.close) }),
      floorY: cm(s.floorY),
      ...(s.ceiling !== null && { height: cm(s.ceiling - s.floorY) }),
    };
  }

  return {
    get step() { return s.step; },
    get aim() { return s.aim; },
    get count() { return s.taps.length; },
    get kind() { return s.kind; },

    /** One frame: eye and dir (the line of sight) and the hit under the crosshair, { position, normal }, or none. */
    look({ eye, dir, hit = null, tracking = true } = {}) {
      const d = real(dir) && size(dir) > 0 ? { x: dir.x / size(dir), y: dir.y / size(dir), z: dir.z / size(dir) } : null;
      s.tracking = !!tracking && real(eye) && !!d;
      if (hit && real(hit.position)) s.seen = true;
      s.aim = s.tracking ? find(eye, d, hit) : null;
      return s.aim;
    },

    /** Add point. False when there's nothing to add. */
    add() {
      const a = s.aim;
      if (!a) return false;
      switch (s.step) {
        case "points":
          if (s.taps.length >= 2) return false;
          if (mode === "floor" && !s.taps.length) s.floorY = a.at.y;
          s.taps.push({ x: a.at.x, y: a.at.y, z: a.at.z, on: a.on });
          break;
        case "corners": {
          if (a.on === "first") { s.close = a.landed; s.step = "ceiling"; break; }
          const last = s.taps[s.taps.length - 1];
          if (s.taps.length >= MOST || (last && along(last, a.at) < APART)) return false;
          if (!s.taps.length) s.floorY = a.at.y; // every other corner lands at this height
          s.taps.push({ x: a.at.x, y: a.at.y, z: a.at.z });
          break;
        }
        case "ceiling":
          s.ceiling = a.at.y;
          s.step = "openings";
          break;
        default:
          if (s.opened) {
            if (along(s.opened.at, a.at) < NARROWEST) return false;
            s.openings.push({ kind: s.kind, wall: s.opened.wall, a: s.opened.at, b: a.at });
            s.opened = null;
          } else s.opened = { wall: a.wall, at: a.at };
      }
      s.aim = null;
      return true;
    },

    /** Undo: the last tap, or back a step. */
    undo() {
      s.aim = null;
      switch (s.step) {
        case "points": case "corners":
          s.taps.pop();
          if (!s.taps.length) s.floorY = null;
          break;
        case "ceiling":
          s.close = null;
          s.step = "corners";
          break;
        default:
          if (s.opened) s.opened = null;
          else if (s.openings.length) s.openings.pop();
          else { s.ceiling = null; s.step = "ceiling"; }
      }
    },

    /** Done, Next or Skip: what to send when finished, else null after moving on a step (or doing nothing). */
    next() {
      switch (s.step) {
        case "points": return s.taps.length >= 2 ? result() : null;
        case "corners": if (s.taps.length >= 3) { s.aim = null; s.step = "ceiling"; } return null;
        case "ceiling": s.aim = null; s.step = "openings"; return null;
        default: return s.opened ? null : result();
      }
    },

    /** A door or a window, for the next opening. */
    setKind(kind) { s.kind = kind === "window" ? "window" : "door"; },

    /** Which buttons work, and what the last one says: "done", "next" or "skip". kinds: show Door and Window. */
    buttons() {
      const n = s.taps.length;
      switch (s.step) {
        case "points": return { add: !!s.aim && n < 2, undo: n > 0, done: n >= 2, doneSays: "done", kinds: false };
        case "corners": return { add: !!s.aim, undo: n > 0, done: n >= 3, doneSays: "next", kinds: false };
        case "ceiling": return { add: !!s.aim, undo: true, done: true, doneSays: "skip", kinds: false };
        default: return { add: !!s.aim, undo: true, done: !s.opened, doneSays: "done", kinds: true };
      }
    },

    /** The key of the words to show, in the labels the app passes (the iPhone's, so both say the same). */
    hint() {
      if (!s.tracking) return s.seen ? "slowly" : "starting";
      switch (s.step) {
        case "points":
          if (s.taps.length >= 2) return "ready";
          if (!s.aim) return s.seen ? "noSurface" : "starting";
          return s.taps.length ? "second" : "first";
        case "corners":
          if (!s.aim) return s.seen ? "noSurface" : "starting";
          if (s.aim.on === "first") return "cClose";
          return s.taps.length ? "cNext" : "cFirst";
        case "ceiling": return "cCeiling";
        default: return s.opened ? "cOpeningEnd" : "cOpening";
      }
    },

    /** The length being measured, in whole cm rounded down (as sizeBetween() in measure.js), or null. */
    readout() {
      const a = s.aim && s.aim.at;
      let m = null;
      if (s.step === "points") {
        const [p, q] = [s.taps[0], s.taps[1] || a];
        if (p && q) m = mode === "floor" ? along(p, q) : size(sub(q, p));
      } else if (s.step === "corners") {
        const last = s.taps[s.taps.length - 1];
        if (last && a) m = along(last, a);
      } else if (s.step === "ceiling") {
        if (a) m = a.y - s.floorY;
      } else if (s.opened && a) m = along(s.opened.at, a);
      return m === null ? null : Math.floor(Math.round(m * 1000) / 10);
    },

    /**
     * What to draw, in metres: dots, lines between two points, and the aim, flat (lying on a level surface) or not.
     */
    marks() {
      const a = s.aim && s.aim.at, dots = [], lines = [];
      if (s.step === "points") {
        dots.push(...s.taps);
        const q = s.taps[1] || a;
        if (s.taps[0] && q) lines.push([s.taps[0], q]);
      } else {
        dots.push(...s.taps);
        const n = s.taps.length, closed = s.step !== "corners";
        for (let i = 0; i < n - (closed ? 0 : 1); i++) lines.push([s.taps[i], s.taps[(i + 1) % n]]);
        if (!closed && n && a) lines.push([s.taps[n - 1], a]);
        if (s.step === "ceiling" && a) lines.push([{ x: a.x, y: s.floorY, z: a.z }, a]);
        for (const o of s.openings) { lines.push([o.a, o.b]); dots.push(o.a, o.b); }
        if (s.opened) { dots.push(s.opened.at); if (a) lines.push([s.opened.at, a]); }
      }
      const flat = !!s.aim && ["floor", "plane", "first"].includes(s.aim.on) && (s.aim.on !== "plane" || mode !== "distance" || (real(s.aim.normal) && s.aim.normal.y >= LEVEL));
      return { dots, lines, aim: s.aim ? { at: a, flat } : null };
    },
  };
}
