// Walking through a room in the 3D view, at eye height: where you start, where a tap takes you, how you look
// around, and how the move eases. No three.js here, so it can be tested; app.js turns it into a camera.
// Plan centimetres throughout: x across the plan, y down it (the 3D view's z).
import { roomPoly, wallsOf, openingSeg, pointInPoly } from "./geometry.js";

export const EYE = 160; // eye height
export const CLEAR = 30; // the closest the eye comes to a wall
export const IN_DOOR = 60; // how far into the room you start, from the door
export const LOOK_DOWN = -0.2; // radians: a little down at the start, so the furniture is in view
export const PITCH = 1.2; // the most you look up or down (radians, about 69°)
const WIDE = (80 * Math.PI) / 180; // the field of view across, where the frame allows it

/** Eye height in a room: 160 cm, or 20 cm under a lower ceiling. */
export const eyeHeight = (r) => Math.min(EYE, (r.h || 260) - 20);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// The point on a wall nearest (x, y).
const nearOn = (x, y, wl) => { const t = clamp((x - wl.x1) * wl.ux + (y - wl.y1) * wl.uy, 0, wl.len); return [wl.x1 + wl.ux * t, wl.y1 + wl.uy * t]; };

/** The nearest point to (x, y) that is inside the room and at least `clear` from every wall. */
export function keepInside(r, x, y, clear = CLEAR) {
  const P = roomPoly(r), walls = wallsOf(r);
  if (!pointInPoly(x, y, P)) {
    // Outside (beyond a doorway, say): first to the nearest point on the walls.
    let best = null;
    for (const wl of walls) { const [px, py] = nearOn(x, y, wl), d = Math.hypot(x - px, y - py); if (!best || d < best.d) best = { d, x: px, y: py }; }
    ({ x, y } = best);
  }
  // Then away from each wall it is too close to; a corner takes a second round.
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (const wl of walls) {
      const [px, py] = nearOn(x, y, wl), d = Math.hypot(x - px, y - py);
      if (d >= clear - 0.01) continue;
      // Straight out from the wall when on it; away from the nearest point otherwise (round an inside corner).
      const [dx, dy] = d < 0.01 ? [wl.nx, wl.ny] : [(x - px) / d, (y - py) / d];
      x = px + dx * clear; y = py + dy * clear; moved = true;
    }
    if (!moved) break;
  }
  return { x, y };
}

/** Where a walk from `from` to `to` ends: inside the walls, and short of any wall in the way (an L's inside corner). */
export function walkPath(r, from, to) {
  const P = roomPoly(r);
  let end = keepInside(r, to.x, to.y);
  const steps = Math.ceil(Math.hypot(end.x - from.x, end.y - from.y) / 10);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    if (pointInPoly(from.x + (end.x - from.x) * k, from.y + (end.y - from.y) * k, P)) continue;
    const back = Math.max(0, (i - 2) / steps);
    end = keepInside(r, from.x + (end.x - from.x) * back, from.y + (end.y - from.y) * back);
    break;
  }
  return end;
}

/** The heading that looks along (dx, dy) on the plan. 0 looks up the plan; it grows turning left. */
export const yawToward = (dx, dy) => Math.atan2(-dx, -dy);
/** Which way the eye looks, in the 3D view's axes (x across, y up, z down the plan). */
export const lookDir = (yaw, pitch) => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });

/** Where you stand on entering a room: a step in from its door (or from the middle of its longest wall), facing its middle. */
export function startSpot(r) {
  const P = roomPoly(r), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const door = (r.doors || []).map((o) => openingSeg(r, o)).find(Boolean);
  const wl = door || wallsOf(r).reduce((a, b) => (b.len > a.len ? b : a));
  const { x, y } = keepInside(r, (wl.x1 + wl.x2) / 2 + wl.nx * IN_DOOR, (wl.y1 + wl.y2) / 2 + wl.ny * IN_DOOR);
  const far = Math.hypot(cx - x, cy - y) > 20;
  return { x, y, yaw: far ? yawToward(cx - x, cy - y) : yawToward(wl.nx, wl.ny), pitch: LOOK_DOWN };
}

/** Looking around by dragging: the room follows the finger, a frame's width turning the view by its field of view. */
export function lookBy(view, dx, dy, frame) {
  const { w, h, fov } = frame, across = 2 * Math.atan(Math.tan(fov / 2) * (w / h));
  return { ...view, yaw: view.yaw + (dx / w) * across, pitch: clamp(view.pitch + (dy / h) * fov, -PITCH, PITCH) };
}

/** The vertical field of view (degrees) for a frame w/h wide: about 80° across, between 50° and 75° up and down. */
export const walkFov = (aspect) => clamp((2 * Math.atan(Math.tan(WIDE / 2) / aspect) * 180) / Math.PI, 50, 75);

/** How long a walk takes, in ms: longer for longer walks, never dragging. */
export const walkTime = (dist) => clamp(350 + dist * 0.9, 350, 900);

/** The app's one ease, cubic-bezier(.16, 1, .3, 1), at u from 0 to 1. */
export function ease(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const bx = (t) => 3 * (1 - t) * (1 - t) * t * 0.16 + 3 * (1 - t) * t * t * 0.3 + t * t * t;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) { const t = (lo + hi) / 2; if (bx(t) < u) lo = t; else hi = t; }
  return 1 - (1 - (lo + hi) / 2) ** 3; // its y control points are both 1
}
