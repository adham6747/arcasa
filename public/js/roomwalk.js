// "Step inside": walking through the planned room by walking with the phone, as in VR. The phone's motion tracking
// (ARKit, or WebXR in Chrome) says where it is in the real room; the planned room is laid round it, starting at its
// door, so every real step is the same step in the plan. Nothing is tapped to line it up and the camera isn't shown.
// When the real room runs out, tapping the floor on screen jumps there and the turn buttons turn on the spot.
// Pure sums, tested in tests/roomwalk.test.mjs; walkxr.js (Android) and ARWalkViewController (iPhone) use them.
//
// Two frames: the phone's (its tracking's, in cm: x, y up, z) and the room's (plan x, height, plan y).
// A placing t = { yaw, x, y, z } puts the room in the phone's frame: phone = R(yaw)·room + (x, y, z), where R turns
// about the upright as three.js's rotation.y does. t.y is the floor's height in the phone's frame.
import { roomPoly, openingSeg, pointInPoly } from "./geometry.js";
import { keepInside, startSpot } from "./walk.js";

export const HOLD = 145; // cm: how high the phone is taken to be held until the floor's height is known
export const SNAP = 45; // degrees: one turn on the spot

const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Which way a direction points along the floor, as walk.js's yaw: 0 down -z, positive anticlockwise from above. */
export const heading = (dx, dz) => Math.atan2(-dx, -dz);

/** The placing, turned by yaw, that puts room spot (rx, ry) under the phone at (ex, ez), with the floor at y. */
export function anchor(yaw, ex, ez, rx, ry, y) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { yaw: norm(yaw), x: ex - (rx * c + ry * s), y, z: ez - (-rx * s + ry * c) };
}

/**
 * The start: the room laid round the phone so you stand a step in from its door (walk.js's startSpot) looking
 * where the phone looks, which is into the room. eye and dir: the phone's position (cm) and line of sight.
 * floorY: the floor's height in the phone's frame, if known; else the phone is taken to be HOLD cm above it.
 */
export function placeRoom(r, eye, dir, floorY = null) {
  const s = startSpot(r);
  return anchor(heading(dir.x, dir.z) - s.yaw, eye.x, eye.z, s.x, s.y, floorY ?? eye.y - HOLD);
}

/** Where the phone is on the plan (x, y), how high (h, cm over the floor) and which way it looks (yaw, as walk.js's). */
export function inRoom(t, eye, dir = null) {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw), dx = eye.x - t.x, dz = eye.z - t.z;
  return { x: dx * c - dz * s, y: dx * s + dz * c, h: eye.y - t.y, yaw: dir ? norm(heading(dir.x, dir.z) - t.yaw) : null };
}

/** A jump: you stay where you are in the real room and the plan moves under you, so you stand at (rx, ry), kept off the walls. */
export function jumpTo(r, t, eye, rx, ry) {
  const p = keepInside(r, rx, ry);
  return anchor(t.yaw, eye.x, eye.z, p.x, p.y, t.y);
}

/** A turn on the spot, by deg: positive turns you left (anticlockwise, seen from above), as a step-turn in VR does. */
export function turnOnSpot(t, eye, deg) {
  const v = inRoom(t, eye);
  return anchor(t.yaw - (deg * Math.PI) / 180, eye.x, eye.z, v.x, v.y, t.y);
}

/** The floor's height found: the room drops (or rises) onto it. */
export const onFloor = (t, floorY) => ({ ...t, y: floorY });

/** Whether a spot on the plan is outside the room's walls: you've walked through one. */
export const outside = (r, x, y) => !pointInPoly(x, y, roomPoly(r));

const n1 = (v) => Math.round(v * 10) / 10;

/**
 * The plan as a small map, for showing where you are: the walls on a dark card, doorways as gaps. size: px.
 * Returns { svg, frame: { scale, ox, oy, size } }: plan (x, y) is at (ox + x·scale, oy + y·scale) on the card.
 * The svg has a "you" marker (a dot with a wedge pointing up) at the card's origin, for the caller to move with
 * `transform="translate(sx sy) rotate(-yaw°)"`.
 */
export function mapCard(r, size = 112) {
  const P = roomPoly(r), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys), w = Math.max(...xs) - minX, d = Math.max(...ys) - minY;
  const pad = size * 0.1, scale = (size - 2 * pad) / Math.max(w, d, 1), ox = (size - w * scale) / 2 - minX * scale, oy = (size - d * scale) / 2 - minY * scale;
  const at = (x, y) => `${n1(ox + x * scale)} ${n1(oy + y * scale)}`;
  const wall = Math.max(2, 12 * scale);
  const outline = `M${P.map(([x, y]) => at(x, y)).join("L")}Z`;
  const doors = (r.doors || []).map((o) => openingSeg(r, o)).filter(Boolean).map((o) => `M${at(o.x1, o.y1)}L${at(o.x2, o.y2)}`).join("");
  const you = `<g class="you" transform="translate(-99 -99)"><path d="M0 0L-7 -12A14 14 0 0 1 7 -12Z" fill="#d3a96c" opacity=".55"/><circle r="4" fill="#d3a96c" stroke="#191714" stroke-width="1.5"/></g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="12" fill="#191714"/>`
    + `<path d="${outline}" fill="#2a2722" stroke="#e8e2d8" stroke-width="${n1(wall)}" stroke-linejoin="miter"/>`
    + (doors ? `<path d="${doors}" stroke="#2a2722" stroke-width="${n1(wall + 1)}"/>` : "") + `${you}</svg>`;
  return { svg, frame: { scale, ox, oy, size } };
}

/** Where on the map card plan (x, y) is, and the marker's transform there for looking along yaw. */
export function onMap(frame, x, y, yaw = 0) {
  const sx = n1(frame.ox + x * frame.scale), sy = n1(frame.oy + y * frame.scale);
  return { sx, sy, transform: `translate(${sx} ${sy}) rotate(${n1((-yaw * 180) / Math.PI)})` };
}

