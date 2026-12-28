// A room in three.js, as the 3D view, its Walk and "Step inside" (walking through it with the phone) all show it:
// the floor, walls and ceiling (roomShell), and each piece's real-looking model at its catalog size with a soft
// shadow under it, outlined on the floor when it's selected (bronze) or doesn't fit (brick) (roomPieces).
// Plan cm, in the room's 3D frame: x across, y up, z down the plan.
import { prodOf, rectOf, issues, sideOf, shapeOf, footprintOf, lCorners, turnPoint, roomPoly, wallsOf, openingSeg, offsetPoly, isShaped } from "./geometry.js";
import { furnitureModel } from "./models.js";
import { lin, contactShadow, FRINGE, oakFloor } from "./look.js";

export const WALL_T = 10, DOOR_H = 210, SILL = 90, STUB = 14; // cm: wall thickness, doorway and sill heights, a dropped wall's stub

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

/**
 * The room itself: oak floorboards (with the plan's dots every 50 cm still faintly on them), the walls as solid slabs
 * outside the outline, mitred at every corner, with doorways and windows cut through them, and a ceiling.
 * Each wall has a full-height version and a low stub (hidden): the 3D view drops the walls between the camera and the
 * room to their stubs, so you always look in. Their cut tops are drawn in `ink`, like a plan's section.
 * ground: a colour for the land outside, seen through the doorways (walking through it with the phone).
 * Returns { group, floor, ceiling, walls: [{ x, y, nx, ny, full, stub }], H }. The ceiling starts hidden.
 */
export function roomShell(r, { ink = "#d8d1c5", ground = null } = {}) {
  const group = new THREE.Group(), H = r.h || 260;
  const tex = oakFloor().clone(); tex.needsUpdate = true;
  // A shaped room's floor is its own outline (plan x, y on the ground's x, z); its texture is laid in centimetres.
  const shaped = isShaped(r), v2 = (P) => P.map(([x, y]) => new THREE.Vector2(x, -y));
  if (shaped) { tex.repeat.set(1 / 100, 1 / 100); tex.offset.set(0.25, 0.25); }
  else { tex.repeat.set(r.w / 100, r.d / 100); tex.offset.set(0.25, 0.25 - r.d / 100); }
  const floor = new THREE.Mesh(shaped ? new THREE.ShapeGeometry(new THREE.Shape(v2(r.outline))) : new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.58, envMapIntensity: 0.8 }));
  floor.rotation.x = -Math.PI / 2; if (!shaped) floor.position.set(r.w / 2, 0, r.d / 2); floor.receiveShadow = true;
  floor.userData.part = "floor"; group.add(floor); // walkable: "Step inside" jumps where it's tapped
  // The ceiling: the lights all come from above, so it would be near black; it gives off its own soft plaster glow.
  const ceiling = new THREE.Mesh(shaped ? new THREE.ShapeGeometry(new THREE.Shape(r.outline.map(([x, y]) => new THREE.Vector2(x, y)))) : new THREE.PlaneGeometry(r.w, r.d),
    new THREE.MeshStandardMaterial({ color: lin(0xf6f3ee), emissive: lin(0xd9d5ce), roughness: 0.95, envMapIntensity: 0.6 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(shaped ? 0 : r.w / 2, H, shaped ? 0 : r.d / 2); ceiling.visible = false; group.add(ceiling);
  if (ground) {
    // Land all round, a little under the floor, so a doorway doesn't open onto nothing.
    const land = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: lin(ground), roughness: 1 }));
    land.rotation.x = -Math.PI / 2; land.position.set(r.w / 2, -1, r.d / 2); land.userData.part = "ground"; group.add(land);
  }
  return { group, floor, ceiling, walls: walls(r, group, H, ink), H };
}

function walls(r, g, H, ink) {
  const out = [];
  const P = roomPoly(r), O = offsetPoly(P, WALL_T), winTop = Math.min(H - 15, 215);
  const side = new THREE.MeshStandardMaterial({ color: lin(0xf1ece4), roughness: 0.92, envMapIntensity: 0.5 });
  const cap = new THREE.MeshStandardMaterial({ color: lin(ink), roughness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({ color: lin(0xfaf8f4), roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: lin(0xd6e6ef), roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 1.6, depthWrite: false });
  // Every opening, as a span along the wall it is on.
  const ops = [...r.doors.map((o) => [o, true]), ...r.windows.map((o) => [o, false])].map(([o, door]) => ({ door, s: openingSeg(r, o) })).filter((o) => o.s);
  // A prism standing on y0, y1 tall, over a quad on the plan; caps get the section colour.
  const prism = (quad, y0, y1, mats) => {
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(quad.map(([x, y]) => new THREE.Vector2(x, -y))), { depth: y1 - y0, bevelEnabled: false }), mats);
    m.rotation.x = -Math.PI / 2; m.position.y = y0; m.castShadow = m.receiveShadow = true; return m;
  };
  wallsOf(r).forEach((wl, i) => {
    const A = P[i], OA = O[i], OB = O[(i + 1) % O.length], at = (a, k = 0) => [A[0] + wl.ux * a - wl.nx * k, A[1] + wl.uy * a - wl.ny * k];
    const quad = (a, b) => [at(a), at(b), b >= wl.len - 0.01 ? OB : at(b, WALL_T), a <= 0.01 ? OA : at(a, WALL_T)];
    const mine = ops.filter(({ s: o }) => Math.abs(o.ux * wl.ux + o.uy * wl.uy) > 0.999 && Math.abs((o.x1 - wl.x1) * wl.nx + (o.y1 - wl.y1) * wl.ny) < 3)
      .map(({ door, s: o }) => { const a = (o.x1 - wl.x1) * wl.ux + (o.y1 - wl.y1) * wl.uy, b = (o.x2 - wl.x1) * wl.ux + (o.y2 - wl.y1) * wl.uy; return { door, from: Math.max(0, Math.min(a, b)), to: Math.min(wl.len, Math.max(a, b)) }; })
      .filter((o) => o.to - o.from > 1).sort((a, b) => a.from - b.from);
    // The solid parts: [from, to, bottom, top].
    const parts = []; let x = 0;
    for (const o of mine) {
      if (o.from > x) parts.push([x, o.from, 0, H]);
      if (o.door) parts.push([o.from, o.to, Math.min(DOOR_H, H - 5), H]);
      else parts.push([o.from, o.to, 0, SILL], [o.from, o.to, winTop, H]);
      x = Math.max(x, o.to);
    }
    if (x < wl.len) parts.push([x, wl.len, 0, H]);
    const full = new THREE.Group(), stub = new THREE.Group();
    for (const [a, b, y0, y1] of parts) {
      if (y1 - y0 > 0.5) full.add(prism(quad(a, b), y0, y1, [cap, side]));
      if (y0 < STUB) stub.add(prism(quad(a, b), y0, Math.min(y1, STUB), [cap, side]));
      // Skirting along the room side of every stretch that reaches the floor.
      if (y0 === 0) full.add(prism([at(a), at(b), at(b, -1.4), at(a, -1.4)], 0, 8, trim));
    }
    for (const o of mine) {
      // A frame round each opening on the room side; a window also gets its glass, halfway through the wall.
      const f = (a, b, y0, y1) => full.add(prism([at(a), at(b), at(b, -1.6), at(a, -1.6)], y0, y1, trim));
      const top = o.door ? Math.min(DOOR_H, H - 5) : winTop, bot = o.door ? 0 : SILL;
      f(o.from - 5, o.from, bot, top + 5); f(o.to, o.to + 5, bot, top + 5); f(o.from - 5, o.to + 5, top, top + 5);
      if (!o.door) {
        f(o.from - 5, o.to + 5, SILL - 4, SILL);
        const pane = prism([at(o.from, WALL_T / 2 - 0.3), at(o.to, WALL_T / 2 - 0.3), at(o.to, WALL_T / 2 + 0.3), at(o.from, WALL_T / 2 + 0.3)], SILL, winTop, glass);
        pane.castShadow = false; full.add(pane);
        const bar = prism([at((o.from + o.to) / 2 - 1.5, WALL_T / 2 - 1), at((o.from + o.to) / 2 + 1.5, WALL_T / 2 - 1), at((o.from + o.to) / 2 + 1.5, WALL_T / 2 + 1), at((o.from + o.to) / 2 - 1.5, WALL_T / 2 + 1)], SILL, winTop, trim);
        full.add(bar);
      }
    }
    stub.visible = false;
    g.add(full, stub);
    out.push({ x: A[0], y: A[1], nx: wl.nx, ny: wl.ny, full, stub });
  });
  return out;
}
