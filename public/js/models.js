/* Furniture models for the live 3D viewer.
   Every catalog piece is built from simple shapes at its real catalog size (cm), so the model you
   see matches the plan and the fit checks. Each model stays inside its width x depth x height box.
   Local frame: footprint centred on the origin, floor at y = 0, width along X, depth along Z, and
   the front (where you sit, open a door, or look) faces +Z. Relies on the global THREE (r128). */
import { lin, weaveBump } from "./look.js";

/* ---------- materials and colour ---------- */
const col = (c) => new THREE.Color(c);
const css = (c) => "#" + col(c).getHexString();
/** Darken (k < 1) or lighten toward white (k > 1). */
function tone(c, k) { const o = col(c); return k > 1 ? o.lerp(col(0xffffff), Math.min(1, k - 1)) : o.multiplyScalar(k); }
// Colours are given in sRGB and lit in linear light (look.js). Very matte, non-metal surfaces are fabric:
// upholstery, cushions and bedding get a woven relief, which furnitureModel lays at its real size.
function mat(color, rough = 0.8, metal = 0, extra = {}) {
  // A drawn texture (a kilim, jute, cane) keeps its own layout and look; only plain upholstery and photo finishes are woven.
  const fabric = rough >= 0.9 && !metal && extra.bumpMap === undefined && (!extra.map || PHOTO_MAPS.has(extra.map));
  if (fabric) return cloth(color, rough, 0.35, extra);
  return new THREE.MeshStandardMaterial({ color: lin(color), roughness: rough, metalness: metal, ...extra });
}
/** Fabric: a woven relief, and a soft sheen where the light grazes it (strong for velvet, faint for linen). */
function cloth(color, rough = 0.95, sheen = 0.35, extra = {}) {
  const c = lin(color), m = new THREE.MeshPhysicalMaterial({
    color: c, roughness: rough, metalness: 0, bumpMap: weaveBump(), bumpScale: sheen > 0.5 ? 0.25 : 0.7,
    sheen: c.clone().lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(sheen), ...extra,
  });
  m.userData.weave = true;
  return m;
}
/** Velvet: short pile, so it is darker face-on and glows at the edges. */
const velvet = (color, extra) => cloth(color, 0.78, 0.9, extra);
const textured = (map, rough = 0.7, extra = {}) => mat(0xffffff, rough, 0, { map, ...extra });

/* ---------- the piece's own finish ----------
   Main surfaces (upholstery, a table's wood, a wardrobe's body) wear the piece's finish: its catalog
   colour, or the colour and texture matched from a photo (finish.js). Legs, metalwork, bedding and
   cushions keep their own materials. A photo texture repeats every TILE_CM, mirrored so it has no seams;
   a rug's photo covers the whole rug instead. */
const TILE_CM = 30;
/** A main surface: the piece's colour, or its photo texture. k < 1 shades it (a sofa base), k > 1 lightens it. */
function skin(p, k = 1, rough = 0.9, metal = 0, extra = {}) {
  if (!p.map) return mat(tone(p.color, k), rough, metal, extra);
  return mat(tone(0xffffff, k), rough, metal, { map: p.map, ...extra });
}
/** A main surface in velvet: the piece's colour (or its photo texture) with velvet's sheen. */
function vskin(p, k = 1) {
  if (!p.map) return velvet(tone(p.color, k));
  return velvet(tone(0xffffff, k), { map: p.map });
}
/** A main surface with a drawn texture (wood, marble, stone, cane), unless a photo texture replaces it. */
function surface(p, draw, k = 1, rough = 0.6, extra = {}) {
  if (p.map) return skin(p, k, rough, 0, extra);
  return textured(draw(k === 1 ? p.color : tone(p.color, k)), rough, extra);
}

/* Photo textures arrive as data URLs; each becomes one shared texture, the least recently used dropped past 24,
   and all of them freed after the app has been in the background for 3 minutes (they load again when next drawn). */
const PHOTO = new Map(), PHOTO_MAPS = new WeakSet(), loadedFns = new Set();
let hiddenTimer = 0;
globalThis.document?.addEventListener("visibilitychange", () => { // (no document in the tests)
  clearTimeout(hiddenTimer);
  if (document.visibilityState === "hidden") hiddenTimer = setTimeout(() => { PHOTO.forEach((tx) => tx.dispose()); PHOTO.clear(); }, 180000);
});
/** Runs fn whenever a photo texture finishes loading, so a view that already drew the piece can draw it again. */
export function onTextureLoad(fn) { loadedFns.add(fn); }
function photoTexture(src, whole) {
  const key = (whole ? "w" : "t") + src;
  let tx = PHOTO.get(key);
  if (tx) { PHOTO.delete(key); PHOTO.set(key, tx); return tx; }
  const img = new Image();
  tx = new THREE.Texture(img);
  tx.anisotropy = 4; tx.encoding = THREE.sRGBEncoding; PHOTO_MAPS.add(tx);
  if (!whole) tx.wrapS = tx.wrapT = THREE.MirroredRepeatWrapping;
  img.onload = () => { tx.needsUpdate = true; loadedFns.forEach((fn) => fn()); };
  img.src = src;
  PHOTO.set(key, tx);
  if (PHOTO.size > 24) { const [old, t0] = PHOTO.entries().next().value; PHOTO.delete(old); t0.dispose(); }
  return tx;
}
/** Texture coordinates in centimetres, projected along each face's main direction, so the texture keeps
    its real size on a cushion and on a whole sofa base alike. */
function projectUVs(geo, size) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  if (!pos || !nor) return;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    uv[2 * i] = u / size; uv[2 * i + 1] = v / size;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

const WOOD = { oak: 0xb98a55, light: 0xd8bf98, walnut: 0x5e3d24, dark: 0x3b2a1e };
const METAL = { black: 0x262626, brass: 0xb08a3e, chrome: 0xc4c8cc };
const LINEN = 0xf1ece2, COTTON = 0xf6f3ee;
/** Small brass fittings (knobs, handles): less metallic than brass surfaces, so they stay warm at handle size. */
const fitting = () => mat(METAL.brass, 0.4, 0.4);

/* ---------- shapes ---------- */
function mesh(g, geo, m, x, y, z, rot) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  if (rot) o.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  o.castShadow = true; o.receiveShadow = true;
  g.add(o); return o;
}
// These sit on y0 (their bottom), centred on x and z.
const box = (g, m, w, h, d, x, y0, z, rot) => mesh(g, new THREE.BoxGeometry(w, h, d), m, x, y0 + h / 2, z, rot);
const soft = (g, m, w, h, d, r, x, y0, z, rot) => mesh(g, roundedBox(w, h, d, r), m, x, y0 + h / 2, z, rot);
const cyl = (g, m, rt, rb, h, x, y0, z, seg = 20) => mesh(g, new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y0 + h / 2, z);
const ball = (g, m, r, x, y, z) => mesh(g, new THREE.SphereGeometry(r, 16, 12), m, x, y, z);
/** A pivot for a sub-assembly: turned by ry, then tilted back by rx about its own bottom edge. */
function part(g, x, y, z, ry = 0, rx = 0) {
  const s = new THREE.Group(); s.position.set(x, y, z); s.rotation.set(rx, ry, 0, "YXZ"); g.add(s); return s;
}

function rrect(w, h, c) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  c = Math.max(0.01, Math.min(c, w / 2, h / 2));
  s.moveTo(x + c, y); s.lineTo(x + w - c, y); s.quadraticCurveTo(x + w, y, x + w, y + c);
  s.lineTo(x + w, y + h - c); s.quadraticCurveTo(x + w, y + h, x + w - c, y + h);
  s.lineTo(x + c, y + h); s.quadraticCurveTo(x, y + h, x, y + h - c);
  s.lineTo(x, y + c); s.quadraticCurveTo(x, y, x + c, y);
  return s;
}
/** A box with every edge rounded by r: cushions, upholstery, soft tops. */
function roundedBox(w, h, d, r) {
  r = Math.max(0.05, Math.min(r, w / 2 - 0.1, h / 2 - 0.1, d / 2 - 0.1));
  const sw = Math.max(0.2, w - 2 * r), sh = Math.max(0.2, h - 2 * r), depth = Math.max(0.01, d - 2 * r);
  const geo = new THREE.ExtrudeGeometry(rrect(sw, sh, r * 0.6), { depth, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 6, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}
/* ---------- upholstery ----------
   Real cushions aren't blocks: they are stuffed, so every face domes out a little, their edges are rolled, and
   their seams carry piping. These shapes are built from a finely divided box, so they shade smoothly. */
/** Smooth shading across the seams of a divided box: vertices at the same place share one normal. */
function smoothNormals(geo) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position, nor = geo.attributes.normal, acc = new Map(), key = (i) => `${Math.round(pos.getX(i) * 100)},${Math.round(pos.getY(i) * 100)},${Math.round(pos.getZ(i) * 100)}`;
  for (let i = 0; i < pos.count; i++) { const k = key(i), a = acc.get(k) || [0, 0, 0]; a[0] += nor.getX(i); a[1] += nor.getY(i); a[2] += nor.getZ(i); acc.set(k, a); }
  for (let i = 0; i < pos.count; i++) { const [x, y, z] = acc.get(key(i)), l = Math.hypot(x, y, z) || 1; nor.setXYZ(i, x / l, y / l, z / l); }
  return geo;
}
/** A stuffed cushion w x h x d centred on the origin: edges rolled by r, the top and bottom domed by crown (a share
    of h), the sides by a little less, and the middle of the top pressed down slightly where people sit (sag). */
function cushionGeo(w, h, d, r, crown = 0.16, sag = 0) {
  r = Math.max(0.5, Math.min(r, w / 2 - 0.2, h / 2 - 0.2, d / 2 - 0.2));
  const sx = Math.max(5, Math.min(14, Math.round(w / 7))), sz = Math.max(5, Math.min(14, Math.round(d / 7)));
  const geo = new THREE.BoxGeometry(w, h, d, sx, 4, sz), pos = geo.attributes.position;
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, clamp = (v, m) => Math.max(-m, Math.min(m, v));
  // The stuffing: a point on the rolled-edge box pushed out where the cushion is fullest.
  const stuff = (x, y, z) => {
    const fx = Math.max(0, 1 - (x / (w / 2)) ** 2), fy = Math.max(0, 1 - (y / (h / 2)) ** 2), fz = Math.max(0, 1 - (z / (d / 2)) ** 2);
    let Y = y + Math.sign(y) * crown * h * 0.5 * fx * fz;
    if (sag && y > 0) Y -= sag * h * fx * fz * fx;
    return [x + Math.sign(x) * crown * h * 0.3 * fy * fz, Y, z + Math.sign(z) * crown * h * 0.3 * fy * fx];
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const cx = clamp(x, hw), cy = clamp(y, hh), cz = clamp(z, hd);
    let nx = x - cx, ny = y - cy, nz = z - cz; const l = Math.hypot(nx, ny, nz);
    if (l > 1e-6) { nx = (nx / l) * r; ny = (ny / l) * r; nz = (nz / l) * r; }
    pos.setXYZ(i, ...stuff(cx + nx, cy + ny, cz + nz));
  }
  // Where the piping runs: round the edge between the top (or bottom) and the sides, on the stuffed surface.
  geo.userData.seam = (top = true, out = 0.35) => {
    const pts = [], k = Math.SQRT1_2, n = 7;
    for (const [qx, qz, a0] of [[hw, hd, 0], [-hw, hd, Math.PI / 2], [-hw, -hd, Math.PI], [hw, -hd, Math.PI * 1.5]]) {
      for (let j = 0; j < n; j++) {
        const a = a0 + (j / n) * (Math.PI / 2), ex = Math.cos(a), ez = Math.sin(a);
        // A point on the rolled edge, halfway round it, and the way out of the surface there.
        const [X, Y, Z] = stuff(qx + ex * r * (k + out / r), (top ? 1 : -1) * (hh + r * k + out * k), qz + ez * r * (k + out / r));
        pts.push(new THREE.Vector3(X, Y, Z));
      }
      // Straight runs get points along them too, so the cord follows the dome.
      const [bx, bz] = [[-hw, hd], [-hw, -hd], [hw, -hd], [hw, hd]][[[hw, hd], [-hw, hd], [-hw, -hd], [hw, -hd]].findIndex(([a, b]) => a === qx && b === qz)];
      const ex = Math.cos(a0 + Math.PI / 2), ez = Math.sin(a0 + Math.PI / 2), m = Math.max(1, Math.round(Math.hypot(bx - qx, bz - qz) / 12));
      for (let j = 1; j < m; j++) {
        const t = j / m, x = qx + (bx - qx) * t, z = qz + (bz - qz) * t;
        const [X, Y, Z] = stuff(x + ex * r * (k + out / r), (top ? 1 : -1) * (hh + r * k + out * k), z + ez * r * (k + out / r));
        pts.push(new THREE.Vector3(X, Y, Z));
      }
    }
    return pts;
  };
  return smoothNormals(geo);
}
/** A throw pillow a wide, b tall and t thick, facing +Z: full in the middle, thin at the edge, its corners pulled out
    into the little points real pillows have. */
function pillowGeo(a, b, t) {
  const geo = new THREE.BoxGeometry(2, 2, 2, 14, 14, 1), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = pos.getY(i), w = pos.getZ(i);
    const puff = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.45);
    const pinch = 1 - 0.08 * (1 - v * v) * u * u - 0.08 * (1 - u * u) * v * v; // the sides draw in, the corners stay out
    pos.setXYZ(i, u * (a / 2) * pinch, v * (b / 2) * pinch, w * (t / 2) * Math.max(0.1, puff));
  }
  return smoothNormals(geo);
}
/** A cushion standing on y0, centred on x and z, with piping round its top edge (and its bottom edge when both). */
// Loose cushions never sit perfectly square: each is nudged a fraction of a degree and a few millimetres, the same
// way every time for the same piece, so nothing shimmers between renders.
let jitterSeed = 1;
const jitter = () => ((jitterSeed = (jitterSeed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
function cushion(g, m, w, h, d, x, y0, z, o = {}) {
  const r = o.r ?? Math.min(5, h * 0.42), geo = cushionGeo(w, h, d, r, o.crown ?? 0.16, o.sag ?? 0), c = mesh(g, geo, m, x, y0 + h / 2, z, o.rot);
  if (o.loose) { c.rotation.y += jitter() * 0.012; c.position.x += jitter() * 0.3; c.position.z += jitter() * 0.4; }
  if (o.pipe !== false) {
    const pm = o.pipeMat || m;
    for (const top of o.pipe === "both" ? [true, false] : [true]) {
      const pts = geo.userData.seam(top), curve = new THREE.CatmullRomCurve3(pts, true, "centripetal");
      const cord = mesh(c, new THREE.TubeGeometry(curve, Math.max(36, pts.length * 2), 0.45, 4, true), pm, 0, 0, 0);
      cord.castShadow = false; // too thin to cast a shadow worth drawing
    }
  }
  return c;
}
/** A throw pillow leaning back by lean, standing on y0 (its bottom edge) at x, z, turned by ry. */
function throwPillow(g, m, a, b, t, x, y0, z, ry = 0, lean = -0.28) {
  const s = part(g, x, y0, z, ry, lean);
  return mesh(s, pillowGeo(a, b, t), m, 0, b / 2, 0);
}

/** A curved wall wrapped round the back of a seat (tub and rattan chairs). span is how far it wraps,
    centred on the back (-Z); thick > 0 gives it an inner face, end caps and a rolled top edge. */
function shell(g, m, R, y0, h, span, thick) {
  const s = Math.PI - span / 2, t = Math.max(1.2, thick / 2), Rm = R - thick / 2;
  mesh(g, new THREE.CylinderGeometry(R, R, h, 48, 1, true, s, span), m, 0, y0 + h / 2, 0);
  if (thick) {
    mesh(g, new THREE.CylinderGeometry(R - thick, R - thick, h, 48, 1, true, s, span), m, 0, y0 + h / 2, 0);
    for (const a of [s, s + span]) { cyl(g, m, t, t, h, Rm * Math.sin(a), y0, Rm * Math.cos(a), 16); ball(g, m, t, Rm * Math.sin(a), y0 + h, Rm * Math.cos(a)); }
  }
  const rim = part(g, 0, y0 + h, 0, Math.PI / 2 + span / 2);
  mesh(rim, new THREE.TorusGeometry(Rm, t, 10, 48, span), m, 0, 0, 0, [Math.PI / 2, 0, 0]);
}
/** A flat panel with an arched top (carved cabinet doors), standing on y0, facing +Z. */
function arch(g, m, w, h, depth, x, y0, z) {
  const r = w / 2, s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 16 });
  return mesh(g, geo, m, x, y0, z - depth / 2);
}
function legs(g, kind, w, d, h, inset = 6) {
  const m = kind === "wood" ? mat(WOOD.oak, 0.6) : kind === "brass" ? mat(METAL.brass, 0.35, 0.8) : kind === "metal" ? mat(METAL.black, 0.45, 0.6) : mat(WOOD.dark, 0.7);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (w / 2 - inset), z = sz * (d / 2 - inset);
    if (kind === "wood") cyl(g, m, 2.3, 1.5, h, x, 0, z, 12);
    else if (kind === "brass") cyl(g, m, 1.7, 1.1, h, x, 0, z, 12);
    else if (kind === "metal") cyl(g, m, 1.1, 1.1, h, x, 0, z, 10);
    else box(g, m, 6, h, 6, x, 0, z);
  }
}

/* ---------- surface textures, drawn once and shared ---------- */
const TEX = {};
function rng(seed) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function canvasTex(key, w, h, draw, repeat) {
  if (TEX[key]) return TEX[key];
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h, rng([...key].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 2147483647, 7)));
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4; t.encoding = THREE.sRGBEncoding;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return (TEX[key] = t);
}
const woodTex = (c) => canvasTex("wood" + css(c), 256, 256, (x, w, h, r) => {
  x.fillStyle = css(c); x.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const y = r() * h, a = 0.06 + r() * 0.16;
    x.strokeStyle = r() > 0.5 ? `rgba(40,22,10,${a})` : `rgba(255,240,215,${a * 0.6})`;
    x.lineWidth = 0.6 + r() * 2.2; x.beginPath(); x.moveTo(0, y);
    for (let k = 1; k <= 8; k++) x.lineTo((w * k) / 8, y + Math.sin(k * 0.9 + i) * (2 + r() * 3));
    x.stroke();
  }
});
const marbleTex = (c) => canvasTex("marble" + css(c), 512, 256, (x, w, h, r) => {
  x.fillStyle = css(c); x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) {
    x.strokeStyle = `rgba(105,100,96,${0.18 + r() * 0.3})`; x.lineWidth = 0.6 + r() * 2;
    let px = r() * w, py = 0; x.beginPath(); x.moveTo(px, py);
    while (py < h) { const nx = px + (r() - 0.45) * 60, ny = py + 10 + r() * 30; x.quadraticCurveTo(px + (r() - 0.5) * 40, (py + ny) / 2, nx, ny); px = nx; py = ny; }
    x.stroke();
  }
});
const stoneTex = (c) => canvasTex("stone" + css(c), 256, 256, (x, w, h, r) => {
  x.fillStyle = css(c); x.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${r() > 0.5 ? "255,250,240" : "90,70,50"},${0.04 + r() * 0.07})`; x.fillRect(0, r() * h, w, 1 + r() * 6); }
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(80,60,40,${0.15 + r() * 0.3})`; x.beginPath(); x.ellipse(r() * w, r() * h, 0.6 + r() * 2.5, 0.4 + r() * 0.9, 0, 0, 7); x.fill(); }
});
const caneTex = (c) => canvasTex("cane" + css(c), 64, 64, (x, w) => {
  x.fillStyle = css(tone(c, 0.55)); x.fillRect(0, 0, w, w);
  x.strokeStyle = css(c); x.lineWidth = 7;
  for (const [a, b, e, f] of [[0, 16, 64, 16], [0, 48, 64, 48], [16, 0, 16, 64], [48, 0, 48, 64]]) { x.beginPath(); x.moveTo(a, b); x.lineTo(e, f); x.stroke(); }
  x.lineWidth = 4; x.strokeStyle = css(tone(c, 1.15));
  for (const [a, b, e, f] of [[0, 0, 64, 64], [64, 0, 0, 64]]) { x.beginPath(); x.moveTo(a, b); x.lineTo(e, f); x.stroke(); }
}, [10, 3]);
const juteTex = (c) => canvasTex("jute" + css(c), 300, 450, (x, w, h, r) => {
  x.fillStyle = css(c); x.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 9) for (let i = 0; i < w; i += 12) {
    x.fillStyle = css(tone(c, 0.82 + r() * 0.3)); x.beginPath(); x.ellipse(i + ((y / 9) % 2) * 6, y, 6.5, 4.2, 0.5, 0, 7); x.fill();
  }
  x.strokeStyle = css(tone(c, 0.68)); x.lineWidth = 12; x.strokeRect(16, 16, w - 32, h - 32);
});
const kilimTex = (c) => canvasTex("kilim" + css(c), 320, 460, (x, w, h, r) => {
  const sand = "#e6d3a8", ind = "#2e3a57", brass = "#b08a3e", deep = css(tone(c, 0.6));
  x.fillStyle = css(c); x.fillRect(0, 0, w, h);
  const frame = (inset, t, color) => { x.strokeStyle = color; x.lineWidth = t; x.strokeRect(inset + t / 2, inset + t / 2, w - 2 * inset - t, h - 2 * inset - t); };
  frame(0, 12, sand); frame(12, 8, ind); frame(24, 4, brass); frame(32, 10, deep);
  const diamond = (cx, cy, s, color) => { x.fillStyle = color; x.beginPath(); x.moveTo(cx, cy - s); x.lineTo(cx + s * 0.62, cy); x.lineTo(cx, cy + s); x.lineTo(cx - s * 0.62, cy); x.closePath(); x.fill(); };
  for (let row = 0; row < 5; row++) for (let k = 0; k < 3; k++) {
    const cx = 80 + k * 80, cy = 82 + row * 74;
    diamond(cx, cy, 34, ind); diamond(cx, cy, 24, sand); diamond(cx, cy, 14, (row + k) % 2 ? brass : deep); diamond(cx, cy, 5, sand);
  }
  for (let y = 0; y < h; y += 3) { x.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`; x.fillRect(0, y, w, 1); }
});
/** Hammered metal: overlapping dents, each lit on one side and shaded on the other. */
const hammerTex = (c) => canvasTex("hammer" + css(c), 256, 256, (x, w, h, r) => {
  x.fillStyle = css(c); x.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) {
    const cx = r() * w, cy = r() * h, rad = 5 + r() * 8;
    const gr = x.createRadialGradient(cx - rad * 0.35, cy - rad * 0.35, 0, cx, cy, rad);
    gr.addColorStop(0, `rgba(255,244,214,${0.12 + r() * 0.16})`); gr.addColorStop(0.6, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(70,46,12,${0.05 + r() * 0.08})`);
    x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, rad, 0, 7); x.fill();
  }
}, [1, 1]);

/* ---------- sofas ---------- */
function sofa(p, o = {}) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const fab = skin(p, 1, 0.95), deep = skin(p, 0.86, 0.95), cord = skin(p, 0.88, 0.95);
  const legH = o.legH ?? 12, baseH = 16, seatT = 14, armW = o.armW ?? 18, backT = 18;
  const armH = Math.min(H - 8, o.armH ?? 60), seatY = legH + baseH;
  legs(g, o.leg || "block", W, D, legH, 8);
  // The frame: a base under the seat cushions, an upholstered back, and an arm each side with piping round its top.
  cushion(g, deep, W, baseH, D, 0, legH, 0, { r: 3, crown: 0.03, pipe: false });
  cushion(g, deep, W - 2 * armW + 4, H - 4 - seatY, backT, 0, seatY, -D / 2 + backT / 2, { r: 4, crown: 0.04, pipe: false });
  for (const s of [-1, 1]) cushion(g, fab, armW, armH - legH, D, s * (W / 2 - armW / 2), legH, 0, { r: o.round ? 8 : 4.5, crown: 0.04, pipeMat: cord });
  // Seat cushions, stuffed and piped top and bottom, a little sat-in; back cushions plumper, leaning back.
  const n = o.seats || 3, inner = W - 2 * armW, cw = inner / n, bh = H - seatY - seatT - 1;
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    cushion(g, fab, cw - 1, seatT, D - backT - 1, x, seatY, backT / 2, { r: 4.5, crown: 0.2, sag: 0.07, pipe: "both", pipeMat: cord, loose: true });
    backCushion(part(g, x, seatY + seatT, -D / 2 + backT + 9, 0, -0.14), fab, cord, cw - 1.5, bh, 17);
  }
  if (o.pillow) {
    const pm = mat(o.pillow, 0.95);
    for (const s of [-1, 1]) throwPillow(g, pm, 40, 40, 14, s * (inner / 2 - 23), seatY + seatT - 3, -D / 2 + backT + 25, s * -0.3);
  }
  return g;
}
/** A back cushion standing on its frame's origin, b wide and h tall, t thick, piped round its front face. */
function backCushion(f, m, cord, b, h, t) {
  return cushion(f, m, b, t, h, 0, h / 2 - t / 2, 0, { r: 6, crown: 0.32, pipe: "both", pipeMat: cord, rot: [Math.PI / 2, 0, 0], loose: true });
}
function cornerSofa(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const fab = skin(p, 1, 0.95), deep = skin(p, 0.86, 0.95), cord = skin(p, 0.88, 0.95), lm = mat(WOOD.dark, 0.7);
  // md: how deep the back run is; rw: how wide the return is (the catalog row's seat and arm). The return is on the right.
  const legH = 10, baseH = 16, seatT = 14, armW = 18, backT = 18, md = p.seat || 90, rw = p.arm || 90, armH = 58, seatY = legH + baseH;
  for (const [x, z] of [[-W / 2 + 8, -D / 2 + 8], [W / 2 - 8, -D / 2 + 8], [-W / 2 + 8, -D / 2 + md - 8], [W / 2 - 8, D / 2 - 8], [W / 2 - rw + 8, D / 2 - 8], [W / 2 - rw + 8, -D / 2 + md - 8]]) box(g, lm, 6, legH, 6, x, 0, z);
  const frame = { r: 3, crown: 0.03, pipe: false }, arm = { r: 4.5, crown: 0.04, pipeMat: cord };
  cushion(g, deep, W, baseH, md, 0, legH, -D / 2 + md / 2, frame);
  cushion(g, deep, rw, baseH, D - md, W / 2 - rw / 2, legH, -D / 2 + md + (D - md) / 2, frame);
  cushion(g, fab, armW, armH - legH, md, -W / 2 + armW / 2, legH, -D / 2 + md / 2, arm);
  cushion(g, fab, rw, armH - legH, armW, W / 2 - rw / 2, legH, D / 2 - armW / 2, arm);
  cushion(g, deep, W - armW, H - 4 - seatY, backT, armW / 2, seatY, -D / 2 + backT / 2, { r: 4, crown: 0.04, pipe: false });
  cushion(g, deep, backT, H - 4 - seatY, D - backT - armW, W / 2 - backT / 2, seatY, (backT - armW) / 2, { r: 4, crown: 0.04, pipe: false });
  const L = W - armW - backT, n = 3, cw = L / n, sd = md - backT, bh = H - seatY - seatT - 1, seat = { r: 4.5, crown: 0.2, sag: 0.07, pipe: "both", pipeMat: cord, loose: true };
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + armW + cw * (i + 0.5);
    cushion(g, fab, cw - 1, seatT, sd - 1, x, seatY, -D / 2 + backT + sd / 2, seat);
    backCushion(part(g, x, seatY + seatT, -D / 2 + backT + 9, 0, -0.14), fab, cord, cw - 1.5, bh, 17);
  }
  const rd = D - md - armW;
  cushion(g, fab, rw - backT - 1, seatT, rd - 1, W / 2 - rw + (rw - backT) / 2, seatY, -D / 2 + md + rd / 2, seat);
  const z0 = -D / 2 + backT + 17, Ls = D / 2 - armW - z0;
  for (let i = 0; i < 2; i++) backCushion(part(g, W / 2 - backT - 9, seatY + seatT, z0 + (Ls / 2) * (i + 0.5), -Math.PI / 2, -0.14), fab, cord, Ls / 2 - 2, bh, 17);
  throwPillow(g, mat(0x2e3a57, 0.95), 40, 40, 14, -W / 2 + armW + 24, seatY + seatT - 3, -D / 2 + backT + 25, 0.3);
  return g;
}
function majlis(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const fab = skin(p, 1, 0.95), back = skin(p, 0.8, 0.95), trim = mat(METAL.brass, 0.55, 0.3);
  // A floor mattress, then firm back cushions along the wall, each with a woven band, and a round bolster at each end.
  cushion(g, fab, W, 13, D, 0, 0, 0, { r: 3.5, crown: 0.12, sag: 0.05, pipe: "both", pipeMat: back });
  box(g, trim, W + 0.3, 1.6, D + 0.3, 0, 5.5, 0);
  const n = 5, cw = W / n;
  for (let i = 0; i < n; i++) {
    const b = part(g, -W / 2 + cw * (i + 0.5), 13, -D / 2 + 15, 0, -0.18);
    backCushion(b, back, back, cw - 2, H - 14, 16);
    box(b, trim, cw - 4, 2.4, 2, 0, (H - 14) * 0.7, 9.4);
  }
  for (const s of [-1, 1]) {
    mesh(g, new THREE.CylinderGeometry(10, 10, D - 34, 32), back, s * (W / 2 - 11), 23, 6, [Math.PI / 2, 0, 0]);
    for (const e of [-1, 1]) mesh(g, new THREE.TorusGeometry(9.4, 0.6, 6, 32), trim, s * (W / 2 - 11), 23, 6 + e * ((D - 34) / 2 - 0.3));
  }
  const pm = mat(0x2e3a57, 0.95);
  for (const x of [-W / 4, W / 4]) throwPillow(g, pm, 36, 32, 13, x, 12, -D / 2 + 31, 0, -0.32);
  return g;
}

/* ---------- chairs ---------- */
function rattanChair(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, R = Math.min(W, D) / 2 - 1;
  const cane = surface(p, caneTex, 1, 0.85, { side: THREE.DoubleSide }), frame = mat(tone(p.color, 0.72), 0.7);
  legs(g, "wood", R * 1.5, R * 1.5, 30, 2);
  cyl(g, frame, R, R - 1, 6, 0, 28, 0, 48);
  shell(g, cane, R, 34, H - 34 - 1.5, Math.PI * 1.2, 0);
  cyl(g, mat(LINEN, 1), R - 3, R - 3, 9, 0, 34, 0, 48);
  soft(part(g, 0, 43, -R + 13, 0, -0.22), mat(LINEN, 1), 40, 26, 10, 5, 0, 0, 0);
  return g;
}
function accentChair(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  // Velvet: dark face-on, glowing where it turns away. Piping in the same velvet a shade deeper.
  const fab = vskin(p, 1), deep = vskin(p, 0.85);
  legs(g, "brass", W, D, 18, 7);
  cushion(g, deep, W, 12, D - 4, 0, 18, 2, { r: 4, crown: 0.04, pipe: false });
  cushion(g, fab, W - 18, 11, D - 20, 0, 30, 7, { r: 5, crown: 0.22, sag: 0.06, pipeMat: deep });
  for (const s of [-1, 1]) cushion(g, fab, 9, 40, D - 10, s * (W / 2 - 4.5), 18, 5, { r: 4.4, crown: 0.03, pipeMat: deep });
  const b = part(g, 0, 18, -D / 2 + 15, 0, -0.12);
  cushion(b, fab, W, 14, H - 21, 0, (H - 21) / 2 - 7, 0, { r: 7, crown: 0.18, pipeMat: deep, rot: [Math.PI / 2, 0, 0] });
  return g;
}
function carvedArmchair(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const wood = surface(p, woodTex, 1, 0.55), up = mat(0x8c3b2e, 0.9), brass = mat(METAL.brass, 0.35, 0.8);
  const fx = W / 2 - 4, fz = D / 2 - 4;
  for (const s of [-1, 1]) {
    box(g, wood, 6, 62, 6, s * fx, 0, fz);
    box(g, wood, 6, H - 7, 6, s * fx, 0, -fz);
    ball(g, brass, 3.4, s * fx, H - 3.6, -fz);
    box(g, wood, 6, 4, D - 2, s * fx, 62, 0);
    soft(g, up, 7, 3, D - 24, 1.4, s * fx, 66, 2);
    box(g, wood, 3, 3, D - 10, s * fx, 12, 0);
  }
  box(g, wood, W - 8, 9, 4, 0, 33, fz); box(g, wood, W - 8, 9, 4, 0, 33, -fz);
  soft(g, up, W - 12, 10, D - 12, 4, 0, 40, 2);
  soft(g, up, W - 16, H - 66, 6, 3, 0, 50, -fz + 1);
  box(g, wood, W - 6, 7, 6, 0, H - 17, -fz);
  mesh(g, new THREE.CylinderGeometry(9, 9, 5, 24, 1, false, Math.PI / 2, Math.PI), wood, 0, H - 10, -fz, [Math.PI / 2, 0, 0]);
  return g;
}
function tubChair(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, R = Math.min(W, D) / 2 - 0.5;
  const fab = skin(p, 1, 1, 0, { side: THREE.DoubleSide }), seat = skin(p, 0.93, 1);
  cyl(g, fab, R - 1, R - 4, 38, 0, 0, 0, 48);
  cyl(g, seat, R - 11, R - 11, 9, 0, 38, 3, 40);
  shell(g, fab, R, 38, H - 44, Math.PI * 1.35, 12);
  return g;
}
function officeChair(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, R = Math.min(W, D) / 2 - 3;
  const blk = mat(METAL.black, 0.45, 0.5), fab = skin(p, 1, 0.9), chrome = mat(METAL.chrome, 0.25, 0.9);
  for (let k = 0; k < 5; k++) { const a = part(g, 0, 0, 0, (k * 2 * Math.PI) / 5); box(a, blk, R, 3.5, 5, R / 2, 5, 0); ball(a, blk, 3, R - 1, 3, 0); }
  cyl(g, blk, 4, 4.6, 12, 0, 6, 0); cyl(g, chrome, 2.4, 2.4, 22, 0, 16, 0);
  const seatY = 44;
  box(g, blk, 22, 5, 22, 0, seatY - 7, 0);
  soft(g, fab, W - 14, 8, D - 16, 4, 0, seatY - 2, 4);
  box(g, blk, 5, 20, 3, 0, seatY - 2, -D / 2 + 9);
  soft(part(g, 0, seatY + 12, -D / 2 + 10, 0, -0.1), fab, W - 18, H - seatY - 14, 7, 3.5, 0, 0, 0);
  for (const s of [-1, 1]) { box(g, blk, 3, 17, 3, s * (W / 2 - 9), seatY + 2, 3); soft(g, blk, 6, 3, 24, 1.4, s * (W / 2 - 9), seatY + 18, 3); }
  return g;
}
/** A dining chair facing +Z inside its own pivot. */
function diningChair(g, x, z, ry, o) {
  const s = part(g, x, 0, z, ry), w = o.w || 44, d = o.d || 46, fw = w / 2 - 2.5, fd = d / 2 - 2.5;
  const fr = o.frame, seat = o.seat;
  for (const sx of [-1, 1]) { box(s, fr, 3.5, 44, 3.5, sx * fw, 0, fd); box(s, fr, 3.5, 85, 3.5, sx * fw, 0, -fd); }
  soft(s, seat, w, 5, d, 2, 0, 42, 0);
  soft(s, o.back || fr, w - 4, 16, 3, 1.4, 0, 66, -fd);
  box(s, fr, w - 6, 3, 2, 0, 52, -fd);
}

/** One dining chair at the piece's width and depth, lowered to fit when the piece is shorter than the chair. */
function diningChairModel(p) {
  const g = new THREE.Group();
  diningChair(g, 0, 0, 0, { w: p.w, d: p.d, frame: mat(WOOD.oak, 0.6), seat: skin(p, 1, 0.9), back: skin(p, 1, 0.9) });
  if (p.h < 85) g.scale.y = p.h / 85;
  return g;
}

/* ---------- tables ---------- */
function roundCoffee(p) {
  const g = new THREE.Group(), W = p.w, H = p.h, R = W / 2, wood = surface(p, woodTex, 1, 0.55), legM = skin(p, 0.9, 0.6);
  cyl(g, wood, R, R - 0.6, 3.5, 0, H - 3.5, 0, 48);
  for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; cyl(g, legM, 2.4, 1.6, H - 3.5, Math.cos(a) * R * 0.6, 0, Math.sin(a) * R * 0.6, 12); }
  cyl(g, legM, R * 0.6, R * 0.6, 1.2, 0, 12, 0, 32);
  return g;
}
function marbleCoffee(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, top = surface(p, marbleTex, 1, 0.25), base = surface(p, marbleTex, 0.94, 0.35);
  box(g, top, W, 4, D, 0, H - 4, 0);
  box(g, base, W - 34, H - 4, D - 26, 0, 0, 0);
  return g;
}
function trayTable(p) {
  const g = new THREE.Group(), W = p.w, H = p.h, R = W / 2 - 0.5;
  const brass = mat(p.color, 0.3, 0.85), wood = mat(WOOD.walnut, 0.6);
  cyl(g, brass, R, R - 0.5, 2, 0, H - 4, 0, 48);
  mesh(g, new THREE.TorusGeometry(R - 1.5, 1.5, 8, 48), brass, 0, H - 1.5, 0, [Math.PI / 2, 0, 0]);
  const legH = H - 4, half = R * 0.62, len = Math.hypot(legH, half * 2), a = Math.atan2(half * 2, legH);
  for (const z of [-R * 0.45, R * 0.45]) for (const sgn of [-1, 1]) box(g, wood, 2.6, len - 2.2, 2.6, 0, legH / 2 - (len - 2.2) / 2, z, [0, 0, sgn * a]);
  for (const x of [-half + 2, half - 2]) box(g, wood, 2.6, 2.2, R * 0.9 + 2.6, x, legH - 2.2, 0);
  return g;
}
function steelCoffee(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, steel = mat(p.color, 0.45, 0.6), wood = textured(woodTex(WOOD.oak), 0.6);
  box(g, wood, W, 3, D, 0, H - 3, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, steel, 3, H - 3, 3, sx * (W / 2 - 1.5), 0, sz * (D / 2 - 1.5));
  for (const sz of [-1, 1]) { box(g, steel, W - 3, 3, 3, 0, H - 6, sz * (D / 2 - 1.5)); box(g, steel, W - 3, 2, 3, 0, 8, sz * (D / 2 - 1.5)); }
  box(g, wood, W - 6, 2, D - 6, 0, 10, 0);
  return g;
}
function travertineCoffee(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, stone = surface(p, stoneTex, 1, 0.85);
  box(g, stone, W, 5, D, 0, H - 5, 0);
  for (const s of [-1, 1]) box(g, stone, 30, H - 5, D - 14, s * (W / 2 - 22), 0, 0);
  return g;
}

/** An oval top (a round one when D = W): a cylinder squashed to the footprint. */
function ovalDisc(g, m, W, D, t, y0, inset = 0.6) {
  const o = cyl(g, m, W / 2, W / 2 - inset, t, 0, y0, 0, 64);
  o.scale.z = D / W;
  return o;
}
/** An oval stone top on an oval plinth. */
function ovalCoffee(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, stone = surface(p, stoneTex, 1, 0.8), base = surface(p, stoneTex, 0.92, 0.85);
  ovalDisc(g, stone, W, D, 5, H - 5);
  const plinth = cyl(g, base, W * 0.3, W * 0.28, H - 5, 0, 0, 0, 48);
  plinth.scale.z = (D * 0.6) / (W * 0.6);
  return g;
}

/* ---------- dining ---------- */
function diningSet(p, o) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const top = surface(p, woodTex, 1, 0.55), leg = skin(p, 0.85, 0.6);
  const chair = { frame: o.chairFrame, seat: o.chairSeat, back: o.chairBack };
  if (o.round) {
    const R = W / 2;
    cyl(g, top, R, R - 0.5, 3, 0, H - 3, 0, 56); cyl(g, leg, 5, 6, H - 6, 0, 3, 0, 20); cyl(g, leg, 24, 26, 3, 0, 0, 0, 40);
    const dist = R - 20;
    for (const [x, z, ry] of [[0, dist, Math.PI], [0, -dist, 0], [dist, 0, -Math.PI / 2], [-dist, 0, Math.PI / 2]]) diningChair(g, x, z, ry, { ...chair, w: 40, d: 40 });
    return g;
  }
  box(g, top, W, 3.5, D, 0, H - 3.5, 0);
  if (o.panelLegs) for (const s of [-1, 1]) box(g, leg, 6, H - 3.5, D - 14, s * (W / 2 - 7), 0, 0);
  else for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, leg, 5, H - 3.5, 5, sx * (W / 2 - 5), 0, sz * (D / 2 - 5));
  const per = o.seats / 2, step = (W - (o.panelLegs ? 30 : 16)) / per;
  for (let i = 0; i < per; i++) {
    const x = -((per - 1) * step) / 2 + i * step;
    diningChair(g, x, D / 2 - 23, Math.PI, chair);
    diningChair(g, x, -D / 2 + 23, 0, chair);
  }
  return g;
}

/** An oval table on two pedestals, two chairs down each long side and one at each end, all inside the footprint. */
function ovalDining(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const top = surface(p, woodTex, 1, 0.55), leg = skin(p, 0.85, 0.6);
  ovalDisc(g, top, W, D, 3.5, H - 3.5, 0.5);
  for (const s of [-1, 1]) {
    cyl(g, leg, 5, 6, H - 6.5, s * W * 0.22, 3, 0, 20);
    cyl(g, leg, 22, 24, 3, s * W * 0.22, 0, 0, 40).scale.z = 0.8;
  }
  const chair = { frame: mat(METAL.black, 0.45, 0.6), seat: mat(0x3a3633, 0.9), back: mat(0x3a3633, 0.9) };
  for (const x of [-W * 0.2, W * 0.2]) { diningChair(g, x, D / 2 - 23, Math.PI, chair); diningChair(g, x, -D / 2 + 23, 0, chair); }
  diningChair(g, W / 2 - 23, 0, -Math.PI / 2, chair); diningChair(g, -W / 2 + 23, 0, Math.PI / 2, chair);
  return g;
}

/* ---------- beds ---------- */
function bed(p, o) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, hb = o.hbT ?? 8;
  const legH = o.legH ?? 10, baseH = o.baseH ?? 22, matH = o.matH ?? 22, matW = W - (o.matInset ?? 12);
  const frame = o.frame, white = mat(COTTON, 1), duvet = mat(o.duvet, 1), duvet2 = mat(tone(o.duvet, 0.92), 1);
  if (legH) legs(part(g, 0, 0, hb / 2), o.legs || "wood", W, D - hb, legH, 8);
  soft(g, frame, W, baseH, D - hb, 2, 0, legH, hb / 2);
  const mt = legH + baseH - 2, top = mt + matH, len = D - hb - 8;
  soft(g, white, matW, matH, len, 5, 0, mt, hb / 2);
  const dl = len * 0.68, dz = hb / 2 + len / 2 - dl / 2;
  cushion(g, duvet, matW + 3, 6, dl + 2, 0, top - 2, dz, { r: 2.6, crown: 0.45, pipe: false }); // a filled duvet, puffed up
  for (const s of [-1, 1]) box(g, duvet, 1.2, matH * 0.75, dl, s * (matW / 2 + 1), top - matH * 0.75, dz);
  cushion(g, duvet2, matW + 3.4, 5, 24, 0, top + 1, dz - dl / 2 + 12, { r: 2.3, crown: 0.5, pipe: false }); // folded back at the top
  const pw = (matW - 24) / 2, pt = o.pillowT ?? 12;
  // Pillows leaning on the headboard, plump in the middle and thin at the edges.
  for (const s of [-1, 1]) mesh(part(g, s * (pw / 2 + 4), top - 1, -D / 2 + hb + 24, 0, -0.35), pillowGeo(pw, 38, pt * 1.5), white, 0, pt / 2, 0, [-Math.PI / 2, 0, 0]);
  o.head(g, W, D, H, hb, legH);
  return g;
}
const headboards = {
  slatted(p) {
    return (g, W, D, H, hb) => {
      const wood = surface(p, woodTex, 1, 0.55), z = -D / 2 + hb / 2;
      box(g, wood, W, H, hb, 0, 0, z);
      const n = Math.round(W / 14), sw = W / n;
      for (let i = 0; i < n; i++) box(g, wood, sw - 3, H - 30, 1.5, -W / 2 + sw * (i + 0.5), 24, z + hb / 2 + 0.6);
    };
  },
  channel(p) {
    return (g, W, D, H, hb) => {
      const fab = skin(p, 1, 0.9), z = -D / 2 + hb / 2 - 1;
      soft(g, fab, W, H - 4, hb - 2, 4, 0, 4, z);
      const n = Math.round(W / 22), sw = W / n;
      for (let i = 0; i < n; i++) soft(g, fab, sw - 1, H - 34, 4, 2, -W / 2 + sw * (i + 0.5), 26, z + hb / 2);
    };
  },
  arched(p) {
    return (g, W, D, H, hb) => {
      const fab = skin(p, 1, 0.9), btn = mat(tone(p.color, 0.7), 0.7), z = -D / 2 + hb / 2, r = 28;
      soft(g, fab, W, H - r - 4, hb, 4, 0, 4, z);
      mesh(g, new THREE.CylinderGeometry(r, r, hb, 32, 1, false, Math.PI / 2, Math.PI), fab, 0, H - r, z, [Math.PI / 2, 0, 0]);
      for (let row = 0; row < 3; row++) for (let i = -3; i <= 3; i++) {
        if ((row + i) % 2) continue;
        ball(g, btn, 1.3, i * (W / 8), H - r - 22 - row * 16, z + hb / 2);
      }
    };
  },
  low() {
    return (g, W, D, H, hb) => box(g, textured(woodTex(WOOD.oak), 0.55), W, H, hb, 0, 0, -D / 2 + hb / 2);
  },
};

/* ---------- storage ---------- */
function wardrobe(p, n) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const body = skin(p, 1, 0.6), door = skin(p, 1.04, 0.5), handle = mat(METAL.chrome, 0.3, 0.85);
  box(g, skin(p, 0.7, 0.7), W - 4, 8, D - 8, 0, 0, -2);
  box(g, body, W, H - 8, D - 5, 0, 8, -2.5);
  const dw = W / n;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + dw * (i + 0.5);
    box(g, door, dw - 0.6, H - 10, 1.8, x, 9, D / 2 - 4.1);
    // Doors open in pairs, handles meeting in the middle; an odd last door opens from its left edge.
    const hx = x + (i % 2 || (n % 2 && i === n - 1) ? -1 : 1) * (dw / 2 - 5);
    cyl(g, handle, 0.8, 0.8, 32, hx, H * 0.45, D / 2 - 1.5, 10);
  }
  return g;
}
function sideboard(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, wood = surface(p, woodTex, 1, 0.55), knob = mat(METAL.brass, 0.35, 0.8);
  legs(g, "wood", W, D, 15, 7);
  box(g, wood, W, H - 15, D - 2, 0, 15, -1);
  const fw = W / 3, fh = H - 19, fz = D / 2 - 1.5;
  for (const s of [-1, 1]) { box(g, wood, fw - 1, fh, 1.5, s * fw, 17, fz); ball(g, knob, 1.6, s * (fw / 2 + 4), 17 + fh * 0.6, D / 2 - 0.9); }
  for (let k = 0; k < 3; k++) { const dh = fh / 3; box(g, wood, fw - 1, dh - 1, 1.5, 0, 17 + k * dh, fz); ball(g, knob, 1.6, 0, 17 + k * dh + dh / 2, D / 2 - 0.9); }
  return g;
}
function carvedCabinet(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const wood = surface(p, woodTex, 1, 0.55), inset = mat(tone(p.color, 1.25), 0.6), brass = mat(METAL.brass, 0.35, 0.8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) ball(g, wood, 5, sx * (W / 2 - 8), 5, sz * (D / 2 - 8));
  box(g, wood, W - 4, H - 16, D - 4, 0, 8, 0);
  box(g, wood, W, 6, D, 0, H - 6, 0);
  box(g, wood, W - 2, 2, D - 2, 0, 8, 0);
  const dw = (W - 4) / 2;
  for (const s of [-1, 1]) {
    const x = s * dw / 2;
    box(g, wood, dw - 1, H - 20, 1.6, x, 10, D / 2 - 2.8);
    arch(g, inset, dw - 16, H - 36, 1, x, 17, D / 2 - 1.6);
    ball(g, brass, 1.8, s * 4, H * 0.5, D / 2 - 1);
  }
  return g;
}
function shelving(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, metal = mat(p.color, 0.5, 0.6), r = rng(11);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, metal, 2.5, H, 2.5, sx * (W / 2 - 1.25), 0, sz * (D / 2 - 1.25));
  const levels = [2, 45, 90, 135, H - 1.5];
  for (const y of levels) box(g, metal, W, 1.5, D, 0, y, 0);
  const spines = [0x6e2a22, 0x2e3a57, 0xb08a3e, 0xe5dbc9, 0x4a3b30, 0x8a9096];
  for (const li of [1, 2]) {
    let x = -W / 2 + 4;
    while (x < W / 2 - 22) { const bw = 2.5 + r() * 3, bh = 20 + r() * 12; box(g, mat(spines[Math.floor(r() * spines.length)], 0.8), bw, bh, D - 12, x + bw / 2, levels[li] + 1.5, 0); x += bw + 0.3; }
    box(g, textured(caneTex(0xc49a62), 0.9), 16, 16, D - 8, W / 2 - 11, levels[li] + 1.5, 0);
  }
  cyl(g, mat(0xd9cfc0, 0.6), 7, 5.5, 12, -W / 4, levels[3] + 1.5, 0, 20);
  ball(g, mat(0x4f6b3a, 0.9), 9, -W / 4, levels[3] + 1.5 + 12 + 7, 0);
  box(g, textured(caneTex(0xc49a62), 0.9), 26, 18, D - 8, W / 6, levels[0] + 1.5, 0);
  return g;
}

function dresser(p, cols = 2, rows = 3) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, legH = 12;
  const body = skin(p, 1, 0.6), front = skin(p, 1.03, 0.55), pull = mat(METAL.black, 0.45, 0.6);
  legs(g, "wood", W, D, legH + 1, 7);
  box(g, body, W, H - legH, D - 2, 0, legH, -1);
  const fw = (W - 3) / cols, fh = (H - legH - 3) / rows;
  for (let c = 0; c < cols; c++) for (let k = 0; k < rows; k++) {
    const x = -W / 2 + 1.5 + fw * (c + 0.5), y = legH + 1.5 + fh * k;
    box(g, front, fw - 0.8, fh - 0.8, 1.2, x, y + 0.4, D / 2 - 1.4);
    box(g, pull, Math.min(16, fw * 0.3), 1, 0.8, x, y + fh - 5, D / 2 - 0.4);
  }
  return g;
}
function shoeCabinet(p, n = 3) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, legH = 10;
  const body = skin(p, 1, 0.6), flap = skin(p, 1.05, 0.5), groove = mat(tone(p.color, 0.45), 0.8);
  legs(g, "metal", W, D, legH + 1, 4);
  box(g, body, W, H - legH, D - 1.7, 0, legH, -0.85);
  // The flaps tilt open from their bottom edge; each has a finger groove along its top.
  const fh = (H - legH - 2) / n;
  for (let k = 0; k < n; k++) {
    const y = legH + 1 + fh * k;
    box(g, flap, W - 2, fh - 0.8, 1.2, 0, y + 0.4, D / 2 - 1.1);
    box(g, groove, W * 0.55, 1.4, 0.3, 0, y + fh - 4, D / 2 - 0.35);
  }
  return g;
}
const SPINES = [0x6e2a22, 0x2e3a57, 0xb08a3e, 0xe5dbc9, 0x4a3b30, 0x8a9096, 0x5d6b4e];
/** A row of books on a shelf at y0, from x0 to x1, each a simple coloured box. */
function books(g, r, x0, x1, y0, maxH, depth) {
  let x = x0;
  while (x < x1 - 4) {
    const bw = Math.min(x1 - x, 2.5 + r() * 3), bh = Math.min(maxH, 19 + r() * 11);
    box(g, mat(SPINES[Math.floor(r() * SPINES.length)], 0.8), bw, bh, depth - r() * 4, x + bw / 2, y0, 0);
    x += bw + 0.3;
  }
}
function bookcase(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, r = rng(29);
  const wood = surface(p, woodTex, 1, 0.55), back = surface(p, woodTex, 0.86, 0.7);
  for (const s of [-1, 1]) box(g, wood, 2, H, D, s * (W / 2 - 1), 0, 0);
  box(g, back, W - 4, H - 6, 1, 0, 6, -D / 2 + 0.5);
  box(g, wood, W - 4, 6, D - 3, 0, 0, -1.5);
  // Six boards make five open shelves.
  const step = (H - 8) / 5, inner = W - 4;
  for (let i = 0; i <= 5; i++) box(g, wood, inner, 2, D - 1, 0, 6 + i * step, -0.5);
  const y = (i) => 8 + i * step;
  books(g, r, -inner / 2 + 2, inner / 2 - 2, y(1), step - 4, D - 6);
  books(g, r, -inner / 2 + 2, 4, y(2), step - 4, D - 6);
  box(g, textured(caneTex(0xc49a62), 0.9), 26, 18, D - 8, inner / 4 + 2, y(2), 0);
  books(g, r, 6, inner / 2 - 2, y(3), step - 4, D - 6);
  for (let k = 0; k < 4; k++) box(g, mat(SPINES[(k + 2) % SPINES.length], 0.8), 24 - k * 2, 3, D - 12 - k, -inner / 4, y(3) + k * 3, 0);
  cyl(g, mat(0xd9cfc0, 0.6), 7, 5.5, 14, inner / 5, y(4), 0, 20);
  ball(g, mat(0x4f6b3a, 0.9), 8.5, inner / 5, y(4) + 14 + 6.5, 0);
  box(g, textured(caneTex(0xc49a62), 0.9), 30, 20, D - 8, 0, y(0), 0);
  return g;
}

/* ---------- bedside and side tables ---------- */
/** An oak box with one drawer and an open shelf below, on four tapered legs. */
function oakNightstand(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, legH = 16, bodyH = H - legH;
  const wood = surface(p, woodTex, 1, 0.55), inner = surface(p, woodTex, 0.7, 0.7), knob = fitting();
  legs(g, "wood", W, D, legH + 1, 5);
  box(g, wood, W, 2.5, D, 0, H - 2.5, 0);
  box(g, wood, W, 2, D - 2.4, 0, legH, -1.2);
  for (const s of [-1, 1]) box(g, wood, 2, bodyH - 2.5, D - 2.4, s * (W / 2 - 1), legH, -1.2);
  box(g, inner, W - 4, bodyH - 2.5, 1.2, 0, legH, -D / 2 + 0.6);
  const dh = 13, dy = H - 2.5 - dh;
  box(g, wood, W - 4, 1.5, D - 3, 0, dy - 1.5, -1.5);
  box(g, wood, W - 4.6, dh - 0.6, 2, 0, dy, D / 2 - 3.4);
  ball(g, knob, 1.4, 0, dy + dh / 2, D / 2 - 1.4);
  books(g, rng(5), -W / 2 + 4, -W / 2 + 18, legH + 2, 16, D - 10);
  return g;
}
/** A fluted (reeded) front on a recessed plinth. */
function flutedNightstand(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, plinth = 7;
  const body = skin(p, 1, 0.55), flute = skin(p, 1.08, 0.5);
  box(g, skin(p, 0.75, 0.6), W - 6, plinth, D - 6, 0, 0, -1);
  box(g, body, W, H - plinth - 2.5, D - 1.5, 0, plinth, -0.75);
  box(g, skin(p, 1.02, 0.45), W, 2.5, D, 0, H - 2.5, 0);
  const n = Math.floor((W - 3) / 2.6), x0 = -((n - 1) * 2.6) / 2;
  for (let i = 0; i < n; i++) cyl(g, flute, 1.2, 1.2, H - plinth - 4.5, x0 + i * 2.6, plinth + 1, D / 2 - 1.5, 10);
  box(g, mat(tone(p.color, 0.55), 0.8), W - 2, 0.5, 1.4, 0, H - 2.5 - 15, D / 2 - 1);
  return g;
}
/** A dark chest of two drawers with carved panels and small brass handles, on bracket feet. */
function carvedNightstand(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, feet = 8;
  const wood = surface(p, woodTex, 1, 0.55), carve = surface(p, woodTex, 1.25, 0.6), brass = fitting();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, wood, 7, feet + 1, 7, sx * (W / 2 - 4.5), 0, sz * (D / 2 - 4.5) - 1);
  box(g, wood, W - 2, H - feet - 3, D - 3, 0, feet, -1.5);
  box(g, wood, W, 3, D, 0, H - 3, 0);
  const bodyH = H - feet - 3, dh = (bodyH - 4.5) / 2;
  for (let k = 0; k < 2; k++) {
    const y = feet + 1.5 + k * (dh + 1.5);
    box(g, wood, W - 5, dh, 1.5, 0, y, D / 2 - 2.25);
    box(g, carve, W - 13, dh - 7, 0.6, 0, y + 3.5, D / 2 - 1.2);
    for (const s of [-1, 1]) box(g, wood, dh * 0.32, dh * 0.32, 0.6, s * (W / 4 + 2), y + dh / 2 - dh * 0.16, D / 2 - 0.8, [0, 0, Math.PI / 4]);
    box(g, brass, 9, 1.1, 1.1, 0, y + dh / 2 - 0.55, D / 2 - 0.55);
    for (const s of [-1, 1]) box(g, brass, 1, 1, 1, s * 4, y + dh / 2 - 0.5, D / 2 - 1.4);
  }
  return g;
}
/** A round top on a tapered pedestal and a round foot. */
function roundSideTable(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, R = Math.min(W, D) / 2 - 0.3;
  const top = skin(p, 1, 0.45), base = skin(p, 0.9, 0.5);
  cyl(g, top, R, R - 0.6, 3, 0, H - 3, 0, 48);
  cyl(g, base, 7, 4, 4, 0, H - 7, 0, 24);
  cyl(g, base, 4, 5.5, H - 9, 0, 2, 0, 24);
  cyl(g, base, R * 0.6, R * 0.64, 2, 0, 0, 0, 40);
  return g;
}
/** A hammered brass drum, darker in a band near its top and its bottom. */
function brassDrum(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, R = Math.min(W, D) / 2 - 0.4;
  const brass = surface(p, hammerTex, 1, 0.42, { metalness: 0.3 }), band = surface(p, hammerTex, 0.72, 0.45, { metalness: 0.3 });
  const parts = [
    cyl(g, brass, R - 0.4, R - 0.4, H - 2, 0, 0, 0, 48),
    cyl(g, band, R, R, 5, 0, 3, 0, 48),
    cyl(g, band, R, R, 5, 0, H - 9, 0, 48),
    cyl(g, brass, R - 0.2, R - 0.4, 2, 0, H - 2, 0, 48),
  ];
  mesh(g, new THREE.TorusGeometry(R - 0.8, 0.6, 8, 48), band, 0, H - 0.6, 0, [Math.PI / 2, 0, 0]);
  for (const m of parts) projectUVs(m.geometry, 24);
  return g;
}
/** A narrow console: slim top and apron, four slim legs, and a low shelf with a basket. */
function consoleTable(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h;
  const wood = surface(p, woodTex, 1, 0.55), leg = surface(p, woodTex, 0.9, 0.6);
  box(g, wood, W, 3, D, 0, H - 3, 0);
  box(g, wood, W - 6, 6, D - 6, 0, H - 9, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, leg, 3.5, H - 3, 3.5, sx * (W / 2 - 3.5), 0, sz * (D / 2 - 3.5));
  box(g, wood, W - 7, 2, D - 7, 0, 14, 0);
  box(g, textured(caneTex(0xc49a62), 0.9), 30, 14, D - 12, -W / 4, 16, 0);
  return g;
}

/* ---------- desks and TV units ---------- */
function workDesk(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, wood = surface(p, woodTex, 1, 0.55), leg = skin(p, 0.85, 0.6);
  box(g, wood, W, 3, D, 0, H - 3, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, leg, 4, H - 3, 4, sx * (W / 2 - 4), 0, sz * (D / 2 - 4));
  box(g, wood, 42, 10, D - 10, W / 2 - 28, H - 13, 0);
  ball(g, mat(METAL.brass, 0.35, 0.8), 1.2, W / 2 - 28, H - 8, D / 2 - 4.2);
  return g;
}
function workshopDesk(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, wood = surface(p, woodTex, 1, 0.6), steel = mat(METAL.black, 0.45, 0.6);
  box(g, wood, W, 5, D, 0, H - 5, 0);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 6);
    for (const sz of [-1, 1]) box(g, steel, 4, H - 5, 4, x, 0, sz * (D / 2 - 5));
    box(g, steel, 4, 4, D - 6, x, 0, 0); box(g, steel, 4, 4, D - 6, x, H - 9, 0);
  }
  box(g, steel, W - 12, 4, 2, 0, 20, -D / 2 + 5);
  return g;
}
function lowTv(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, body = skin(p, 1, 0.5), flute = skin(p, 1.1, 0.45);
  legs(g, "metal", W, D, 8, 6);
  box(g, body, W, H - 8, D - 1, 0, 8, -0.5);
  for (let x = -W / 2 + 4; x <= W / 2 - 4; x += 5) box(g, flute, 2.4, H - 13, 1, x, 10.5, D / 2 - 0.5);
  return g;
}
function steelTv(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, steel = mat(p.color, 0.45, 0.6), wood = textured(woodTex(WOOD.oak), 0.55);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, steel, 3, H, 3, sx * (W / 2 - 1.5), 0, sz * (D / 2 - 1.5));
  box(g, wood, W, 3, D, 0, H - 3, 0);
  box(g, wood, W - 4, 2, D - 4, 0, 26, 0);
  box(g, steel, W - 4, 2, D - 4, 0, 5, 0);
  for (const s of [-1, 1]) box(g, wood, W / 2 - 8, 17, D - 8, s * (W / 4), 7, 0);
  return g;
}

/* ---------- balcony ---------- */
const OUTDOOR_FABRIC = 0xe6dfd0;
/** A folding bistro chair in painted metal, facing +Z inside its own pivot, its back no taller than top. */
function bistroChair(g, m, x, z, ry, top) {
  const s = part(g, x, 0, z, ry), w = 40, d = 42, fw = w / 2 - 2, seatY = 44;
  for (const sx of [-1, 1]) {
    box(s, m, 2.2, seatY - 2.5, 2.2, sx * fw, 0, d / 2 - 4);
    box(part(s, sx * fw, 0, -d / 2 + 7, 0, -0.08), m, 2.2, top, 2.2, 0, 0, 0);
    box(s, m, 1.6, 2.5, d - 6, sx * fw, seatY - 2.5, 0);
  }
  for (let k = 0; k < 5; k++) box(s, m, w - 3, 1.4, 6.4, 0, seatY, -d / 2 + 5 + k * 8);
  const back = part(s, 0, 0, -d / 2 + 7, 0, -0.08);
  for (const y of [top - 2.5, top - 9, top - 15.5]) box(back, m, 2 * fw, 3.5, 1.4, 0, y, 0);
  box(s, m, 2 * fw, 1.6, 1.6, 0, 14, d / 2 - 4);
}
/** A small round metal table between two folding chairs, all inside the set's footprint. */
function bistroSet(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, R = Math.min(D / 2 - 2, 31);
  const metal = skin(p, 1, 0.45, 0.5), dark = skin(p, 0.8, 0.5, 0.5);
  cyl(g, metal, R, R, 1.5, 0, H - 2.2, 0, 48);
  mesh(g, new THREE.TorusGeometry(R - 0.7, 0.7, 8, 48), metal, 0, H - 1.4, 0, [Math.PI / 2, 0, 0]);
  cyl(g, dark, 1.8, 1.8, H - 5, 0, 2, 0, 12);
  for (let k = 0; k < 3; k++) { const a = part(g, 0, 0, 0, (k * 2 * Math.PI) / 3 + Math.PI / 6); box(a, dark, R * 0.75, 2, 3, R * 0.37, 0, 0); }
  for (const sx of [-1, 1]) bistroChair(g, metal, sx * (W / 2 - 21), 0, sx < 0 ? Math.PI / 2 : -Math.PI / 2, H - 1.5);
  return g;
}
/** A low teak lounge chair with slatted seat, wide arms and a reclined back, in outdoor cushions. */
function teakLounge(p) {
  const g = new THREE.Group(), W = p.w, D = p.d;
  const teak = surface(p, woodTex, 1, 0.65), fab = mat(OUTDOOR_FABRIC, 0.95);
  const armY = 58, sx = W / 2 - 3, inner = W - 10;
  for (const s of [-1, 1]) {
    box(g, teak, 5, armY, 5, s * sx, 0, D / 2 - 5);
    box(g, teak, 5, armY, 5, s * sx, 0, -D / 2 + 9);
    box(g, teak, 4, 5, D - 16, s * sx, 12, -2);
    box(g, teak, 7, 3.5, D - 4, s * (W / 2 - 3.5), armY, 0);
  }
  box(g, teak, inner, 6, 3, 0, 22, D / 2 - 5);
  box(g, teak, inner, 6, 3, 0, 22, -D / 2 + 14);
  for (let z = -D / 2 + 17; z <= D / 2 - 9; z += 7) box(g, teak, inner, 1.6, 5, 0, 28, z);
  soft(g, fab, inner - 1, 12, D - 24, 4, 0, 29.5, 5);
  const back = part(g, 0, 30, -D / 2 + 17, 0, -0.35);
  for (const s of [-1, 1]) box(back, teak, 4, 42, 4, s * (inner / 2 - 2), 0, 0);
  for (const y of [12, 26, 38]) box(back, teak, inner - 4, 4, 2, 0, y, -1);
  soft(back, fab, inner - 2, 40, 11, 5, 0, 3, 7);
  return g;
}
/** A low L-shaped majlis for a balcony: woven base, seat and back cushions in the piece's outdoor fabric. */
function outdoorMajlis(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = p.h, sd = p.seat || 75, baseH = 18, seatT = 13, seatY = baseH;
  const base = textured(caneTex(0x7d6c58), 0.9), fab = skin(p, 1, 0.95), back = skin(p, 0.88, 0.95);
  box(g, base, W, baseH, sd, 0, 0, -D / 2 + sd / 2);
  box(g, base, sd, baseH, D - sd, -W / 2 + sd / 2, 0, -D / 2 + sd + (D - sd) / 2);
  // Seat cushions: three along the back (the first fills the corner), one along the side.
  const x0 = -W / 2, cw = W / 3, front = -D / 2 + sd, seat = { r: 4.5, crown: 0.2, sag: 0.06, pipe: "both", pipeMat: back };
  for (let i = 0; i < 3; i++) cushion(g, fab, cw - 1.5, seatT, sd - 18, x0 + cw * (i + 0.5), seatY, -D / 2 + 18 + (sd - 18) / 2, seat);
  cushion(g, fab, sd - 18, seatT, D - sd - 1.5, -W / 2 + 18 + (sd - 18) / 2, seatY, front + (D - sd) / 2, seat);
  // Back cushions lean on the wall behind each run.
  const bh = H - seatY - seatT - 2;
  for (let i = 0; i < 3; i++) backCushion(part(g, x0 + cw * (i + 0.5), seatY + seatT, -D / 2 + 13, 0, -0.12), back, back, cw - 2, bh, 16);
  backCushion(part(g, -W / 2 + 13, seatY + seatT, front + (D - sd) / 2, Math.PI / 2, -0.12), back, back, D - sd - 4, bh, 16);
  // A bolster at each open end, and two accent cushions.
  mesh(g, new THREE.CylinderGeometry(9, 9, sd - 24, 32), back, W / 2 - 10, seatY + seatT + 9, -D / 2 + 18 + (sd - 24) / 2, [Math.PI / 2, 0, 0]);
  mesh(g, new THREE.CylinderGeometry(9, 9, sd - 24, 32), back, -W / 2 + 18 + (sd - 24) / 2, seatY + seatT + 9, D / 2 - 10, [0, 0, Math.PI / 2]);
  throwPillow(g, mat(0x2e3a57, 0.95), 38, 36, 13, x0 + cw * 0.5 + 8, seatY + seatT - 2, -D / 2 + 31, 0.35);
  throwPillow(g, mat(0xb0583f, 0.95), 38, 36, 13, x0 + cw * 1.5, seatY + seatT - 2, -D / 2 + 31, -0.1);
  return g;
}

/* ---------- rugs ---------- */
function rug(p, draw) {
  const g = new THREE.Group();
  const m = mesh(g, new THREE.BoxGeometry(p.w, Math.max(0.6, p.h), p.d), draw ? surface(p, draw, 1, 1) : skin(p, 1, 1), 0, Math.max(0.6, p.h) / 2, 0);
  m.castShadow = false;
  return g;
}

/* ---------- your own pieces ----------
   Pieces entered by size: a soft block in the piece's colour, in its shape, so it reads as "yours" next to the
   detailed catalog models. The L's return is on the right; furnitureModel mirrors it for a left-hand piece. */
function ownBox(p) {
  const g = new THREE.Group(), H = Math.max(1, p.h);
  soft(g, skin(p, 1, 0.85), p.w, H, p.d, Math.min(4, H / 3), 0, 0, 0);
  return g;
}
function ownRound(p) {
  const g = new THREE.Group();
  cyl(g, skin(p, 1, 0.85), p.w / 2, p.w / 2, Math.max(1, p.h), 0, 0, 0, 56).scale.z = p.d / p.w;
  return g;
}
function ownL(p) {
  const g = new THREE.Group(), W = p.w, D = p.d, H = Math.max(1, p.h), s = p.seat, a = p.arm, m = skin(p, 1, 0.85), r = Math.min(4, H / 3);
  soft(g, m, W, H, s, r, 0, 0, -D / 2 + s / 2);
  soft(g, m, a, H, D - s, r, W / 2 - a / 2, 0, -D / 2 + s + (D - s) / 2);
  return g;
}

/* ---------- the models a catalog piece can use ----------
   Named by what they look like, so any product (a real retailer's included) can pick the closest one with
   its catalog row's `model`; the model is built at that product's own size and colour. */
const MODELS = {
  "sofa-metal-legs": (p) => sofa(p, { leg: "metal", legH: 14, armW: 22, pillow: 0x2e3a57 }),
  "sofa-rounded-arms": (p) => sofa(p, { leg: "wood", legH: 16, armW: 16, round: true, pillow: 0xb08a3e }),
  "sofa-compact": (p) => sofa(p, { leg: "block", legH: 8, armW: 14, seats: 2 }),
  "sofa-corner": cornerSofa,
  "majlis-floor-set": majlis,
  "sofa-rounded-arms-wide": (p) => sofa(p, { leg: "wood", legH: 15, armW: 18, round: true, pillow: 0x6e2a22 }),
  "chair-rattan": rattanChair, "chair-accent": accentChair, "chair-carved-wood": carvedArmchair, "chair-tub": tubChair, "chair-office": officeChair,
  "coffee-table-round-wood": roundCoffee, "coffee-table-marble-plinth": marbleCoffee, "coffee-table-brass-tray": trayTable, "coffee-table-steel-frame": steelCoffee, "coffee-table-travertine": travertineCoffee,
  "coffee-table-oval": ovalCoffee, "dining-set-oval": ovalDining,
  "dining-set-4-light-wood": (p) => diningSet(p, { seats: 4, chairFrame: mat(WOOD.light, 0.6), chairSeat: mat(LINEN, 0.95) }),
  "dining-set-6-dark": (p) => diningSet(p, { seats: 6, panelLegs: true, chairFrame: mat(METAL.black, 0.45, 0.6), chairSeat: mat(0x3a3633, 0.9), chairBack: mat(0x3a3633, 0.9) }),
  "dining-set-round": (p) => diningSet(p, { round: true, chairFrame: mat(WOOD.oak, 0.6), chairSeat: mat(tone(p.color, 1.1), 0.9) }),
  "bed-slatted-headboard": (p) => bed(p, { frame: surface(p, woodTex, 1, 0.55), duvet: 0xd8cbb3, head: headboards.slatted(p) }),
  "bed-channel-headboard": (p) => bed(p, { legH: 6, legs: "block", frame: skin(p, 1, 0.9), duvet: 0xe9e5de, head: headboards.channel(p) }),
  "bed-arched-headboard": (p) => bed(p, { hbT: 10, frame: skin(p, 1, 0.9), duvet: 0x8c3b2e, head: headboards.arched(p) }),
  // This bed's colour is its bedding: a photo gives the duvet its colour, the oak frame stays oak.
  "bed-low-platform": (p) => bed(p, { legH: 0, baseH: 14, matH: 16, matInset: 22, pillowT: 9, frame: textured(woodTex(WOOD.oak), 0.55), duvet: p.color, head: headboards.low() }),
  "nightstand-oak-drawer": oakNightstand, "nightstand-fluted-plinth": flutedNightstand, "nightstand-carved-brass": carvedNightstand,
  "wardrobe-2-door": (p) => wardrobe(p, 2), "wardrobe-3-door": (p) => wardrobe(p, 3), "sideboard-wood": sideboard, "cabinet-carved-arches": carvedCabinet, "shelving-metal": shelving,
  "dresser-6-drawer": (p) => dresser(p, 2, 3), "shoe-cabinet-3-flap": (p) => shoeCabinet(p, 3), "bookcase-tall-open": bookcase,
  "side-table-round-pedestal": roundSideTable, "side-table-brass-drum": brassDrum, "console-table-narrow": consoleTable,
  "balcony-bistro-set": bistroSet, "lounge-chair-teak": teakLounge, "majlis-outdoor-corner": outdoorMajlis,
  "desk-wood": workDesk, "desk-workshop": workshopDesk,
  "tv-unit-fluted": lowTv, "tv-unit-steel-shelf": steelTv,
  "rug-jute": (p) => rug(p, juteTex), "rug-kilim": (p) => rug(p, kilimTex),
  "own-box": ownBox, "own-round": ownRound, "own-l": ownL,
  // The plainest of each kind, for furniture a room scan found (catalog.js ownModel): built from the same parts.
  "sofa-plain": (p) => sofa(p, { leg: "wood", seats: Math.max(1, Math.min(4, Math.round((p.w - 36) / 62))) }),
  "chair-dining": diningChairModel,
  "table-dining": (p) => diningSet(p, { seats: 0 }),
};
// Which side an L model is built with its return on; a piece placed the other way round is mirrored.
const L_SIDE = { "sofa-corner": "right", "majlis-outdoor-corner": "left", "own-l": "right" };
/** Every model a catalog row can name. */
export const MODEL_TYPES = Object.keys(MODELS);
// A piece with no model, or one not built yet, falls back to a model of its category.
const BY_CAT = {
  sofa: (p) => sofa(p, { leg: "wood", seats: p.w < 180 ? 2 : 3 }),
  chair: accentChair,
  table: (p) => (Math.abs(p.w - p.d) < 5 ? roundCoffee(p) : steelCoffee(p)),
  sidetable: (p) => (p.w > p.d * 1.6 ? consoleTable(p) : roundSideTable(p)),
  dining: (p) => diningSet(p, { seats: p.w >= 160 ? 6 : 4, chairFrame: mat(WOOD.oak, 0.6), chairSeat: mat(LINEN, 0.95) }),
  bed: (p) => bed(p, { frame: skin(p, 1, 0.9), duvet: 0xe9e5de, head: headboards.channel(p) }),
  nightstand: oakNightstand,
  storage: (p) => (p.h > 120 ? wardrobe(p, p.w > 120 ? 3 : 2) : sideboard(p)),
  desk: workDesk,
  tv: lowTv,
  rug: (p) => rug(p),
  outdoor: (p) => (p.w >= 180 ? outdoorMajlis(p) : teakLounge(p)),
};

/**
 * A detailed model of catalog piece p at its real size, front facing +Z, sitting on y = 0.
 * finish (optional) dresses it from a photo: { color, tex } where tex is a saved JPEG data URL,
 * or { color, texture } with a live THREE texture while a photo is being matched.
 * side (optional, L pieces) is the side its return should be on: "left" or "right"; it defaults to the catalog's.
 */
export function furnitureModel(p, finish, side) {
  const whole = p.cat === "rug";
  const map = finish ? finish.texture || (finish.tex ? photoTexture(finish.tex, whole) : null) : null;
  if (map) PHOTO_MAPS.add(map); // a live texture while a photo is being matched counts as a photo too
  const q = finish && finish.color ? { ...p, color: finish.color, map } : p;
  const make = MODELS[p.model] || BY_CAT[p.cat];
  jitterSeed = [...String(p.id || p.name || "x")].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 2147483647, 7) || 1;
  let g;
  if (make) g = make(q);
  else { g = new THREE.Group(); soft(g, skin(q, 1, 0.8), q.w, Math.max(1, q.h), q.d, Math.min(4, q.h / 3), 0, 0, 0); }
  // Photo textures and fabric weave are laid in centimetres, so they keep their real size on every part.
  g.traverse((o) => { if (o.isMesh && ((map && !whole && o.material.map === map) || o.material.userData.weave)) projectUVs(o.geometry, TILE_CM); });
  // Mirror an L piece whose return belongs on the other side from the model's (three.js flips the faces to match).
  const want = side || p.side;
  if (p.shape === "L" && want && want !== (L_SIDE[p.model] || "right")) g.scale.x = -1;
  return g;
}
