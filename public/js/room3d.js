// A room's furniture in three.js, as the 3D view, the 3D Walk and the camera walk-through all show it: each piece's
// real-looking model at its catalog size, a soft shadow under it, and its outline on the floor when it's selected
// (bronze) or doesn't fit (brick). Plan cm, in the room's 3D frame: x across, y up, z down the plan.
import { prodOf, rectOf, issues, sideOf, shapeOf, footprintOf, lCorners, turnPoint, roomPoly } from "./geometry.js";
import { furnitureModel } from "./models.js";
import { lin, contactShadow, FRINGE } from "./look.js";

/** Puts a piece's group where the piece stands: groups are centred on the piece's box. */
export function placePiece(group, it) {
  const a = rectOf(it);
  group.position.set(a.x + a.w / 2, 0, a.y + a.d / 2);
}

/** A piece's floor outline in its group's frame (centred on its box), as plan x and y. */
function outline(p, it, a) {
  const f = footprintOf(p, it), cx = a.x + a.w / 2, cy = a.y + a.d / 2;
  if (f.ell) return Array.from({ length: 64 }, (_, i) => { const t = (i / 64) * Math.PI * 2; return { x: f.ell.rx * Math.cos(t), y: f.ell.ry * Math.sin(t) }; });
  if (f.kind === "L") return lCorners(p, f.side).map(([x, y]) => { const [X, Y] = turnPoint(x, y, p.w, p.d, it.rot); return { x: X + a.x - cx, y: Y + a.y - cy }; });
  if (f.polys) return f.polys[0].map(([x, y]) => ({ x: x - cx, y: y - cy }));
  return [{ x: -a.w / 2, y: -a.d / 2 }, { x: a.w / 2, y: -a.d / 2 }, { x: a.w / 2, y: a.d / 2 }, { x: -a.w / 2, y: a.d / 2 }];
}

/** Soft shadows under a piece, in its own frame (turned with it by the caller): one per part of its footprint. */
function contactShadows(p, it, h) {
  const grp = new THREE.Group(), shape = shapeOf(p), strength = Math.min(0.5, 0.26 + h / 600);
  const add = (cx, cz, w, d, round) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w * (1 + 2 * FRINGE), d * (1 + 2 * FRINGE)),
      new THREE.MeshBasicMaterial({ color: 0x000000, map: contactShadow(round), transparent: true, opacity: strength, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(cx, 0.3, cz); m.renderOrder = 1; grp.add(m);
  };
  if (shape === "round") add(0, 0, p.w, p.d, true);
  else if (shape === "L") {
    // The back run and the return, in the model's own frame (front toward +z); a left-hand return is mirrored.
    const sx = sideOf(p, it) === "left" ? -1 : 1, W = p.w, D = p.d, s = p.seat, a = p.arm;
    add(0, -D / 2 + s / 2, W, s, false);
    add(sx * (W / 2 - a / 2), -D / 2 + s + (D - s) / 2, a, D - s, false);
  } else add(0, 0, p.w, p.d, false);
  return grp;
}

/**
 * Every piece in room `r`, built and placed: [{ it, group, hit }]. `hit` is an invisible box over the piece (its
 * userData.u is the piece's u) that is what a tap or a pointing phone picks, so thin legs and gaps are easy to pick.
 * sel: the selected piece's u; accent and bad: the CSS colours for its outline and for one that doesn't fit.
 */
export function roomPieces(r, { sel = null, accent = "#d3a96c", bad = "#b4533c" } = {}) {
  const out = [];
  for (const it of r.items) {
    const p = prodOf(it); if (!p) continue;
    const a = rectOf(it), h = Math.max(1, p.h), wrong = issues(r, it).length, on = sel === it.u;
    const group = new THREE.Group();
    // The real-looking model, built at catalog size with its front on +Z, turned with the piece,
    // in its photo finish when it has one.
    const model = furnitureModel(p, it.finish, sideOf(p, it));
    model.rotation.y = ((it.rot || 0) * Math.PI) / 180;
    if (wrong) model.traverse((o) => { if (o.material && o.material.emissive) o.material.emissive.setHex(0x2a0505); });
    group.add(model);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(p.w, h, p.d), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = h / 2; hit.rotation.y = model.rotation.y; hit.userData.u = it.u; group.add(hit);
    // A soft shadow where it meets the floor (the light's shadow alone leaves pieces looking like they float).
    if (p.cat !== "rug") { const cs = contactShadows(p, it, h); cs.rotation.y = model.rotation.y; group.add(cs); }
    if (on || wrong) {
      // The piece's own outline on the floor (a circle, an L or a box), with a soft fill: bronze when selected, brick when it doesn't fit.
      const pts = outline(p, it, a), c = on ? accent : bad, y = p.cat === "rug" ? h + 0.4 : 0.8;
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((v) => new THREE.Vector3(v.x, y + 0.4, v.y))), new THREE.LineBasicMaterial({ color: lin(c), transparent: true, opacity: on ? 0.95 : 0.8, toneMapped: false }));
      const fill = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map((v) => new THREE.Vector2(v.x, -v.y)))), new THREE.MeshBasicMaterial({ color: lin(c), transparent: true, opacity: on ? 0.22 : 0.16, depthWrite: false, toneMapped: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.y = y;
      group.add(fill, line);
    }
    placePiece(group, it);
    out.push({ it, group, hit });
  }
  return out;
}

/** The plan's walls as thin strips on the floor along them: in the camera they show how well the plan lines up with the real walls. */
export function floorLines(r, colour = "#d3a96c") {
  const P = roomPoly(r), group = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: lin(colour), toneMapped: false });
  P.forEach(([x1, y1], i) => {
    const [x2, y2] = P[(i + 1) % P.length], len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 1) return;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, 2).rotateX(-Math.PI / 2), m);
    strip.position.set((x1 + x2) / 2, 0.5, (y1 + y2) / 2);
    strip.rotation.y = -Math.atan2(y2 - y1, x2 - x1);
    group.add(strip);
  });
  return group;
}
