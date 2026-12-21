/* The look every 3D view shares: the room, the catalog renders and the photo-match preview.
   Colours are picked in sRGB (the hex codes in the catalog) and lit in linear light, then tone-mapped like a
   camera would, so whites hold their detail and dark fabrics keep their colour. Soft reflections come from a
   small studio room rendered once into an environment map: metal, marble, lacquer and polished wood pick up
   its light panels the way real ones pick up a room's windows and lamps. Relies on the global THREE (r128). */

/** A colour from the catalog (sRGB hex or CSS), as the linear colour three.js lights. */
export const lin = (c) => new THREE.Color(c).convertSRGBToLinear();

/** Sets a renderer up for the shared look. */
export function prepareRenderer(R, exposure = 0.82) {
  R.outputEncoding = THREE.sRGBEncoding;
  R.toneMapping = THREE.LinearToneMapping;
  R.toneMappingExposure = exposure;
  return R;
}

/** The lights every view uses: a soft sky, a warm key light that casts shadows, and a cool fill from the other side. */
export function addLights(scene, { shadowSize = 2048 } = {}) {
  const sky = new THREE.HemisphereLight(lin(0xffffff), lin(0x8d877d), 0.3);
  const sun = new THREE.DirectionalLight(lin(0xffffff), 1.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = 4;
  const fill = new THREE.DirectionalLight(lin(0xe6eef8), 0.35);
  fill.position.set(-700, 420, -600);
  scene.add(sky, sun, sun.target, fill);
  return { sky, sun, fill };
}

/* ---------- the studio the reflections come from ---------- */
const ENV = new WeakMap();
/** The environment map for a renderer (made once per renderer): warm walls, a bright window wall and ceiling panels. */
export function environmentFor(R) {
  if (ENV.has(R)) return ENV.get(R);
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 10), new THREE.MeshBasicMaterial({ color: lin(0x5d5c5a), side: THREE.BackSide }));
  room.position.y = 3; scene.add(room);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ color: lin(0x4a3e32) }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.01; scene.add(floor);
  // Light sources: brighter than white, so reflections of them read as highlights after tone mapping.
  const glow = (w, h, x, y, z, ry, rx, k, tint = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: lin(tint).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); scene.add(m);
  };
  glow(6, 3.2, 0, 2.6, -4.95, 0, 0, 2.2, 0xf4f7fb); // a window wall
  glow(2.2, 2.2, -2.2, 5.95, 0.6, 0, Math.PI / 2, 3, 0xfffaf2); // ceiling panels
  glow(2.2, 2.2, 2.2, 5.95, 0.6, 0, Math.PI / 2, 3, 0xfffaf2);
  glow(1.4, 2.4, 4.95, 2.2, 2, -Math.PI / 2, 0, 1.2, 0xfff0dc); // a lamp-lit wall
  const pm = new THREE.PMREMGenerator(R);
  const tex = pm.fromScene(scene, 0.04).texture;
  pm.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  ENV.set(R, tex);
  return tex;
}

/* ---------- surface detail, drawn once ---------- */
const DRAWN = {};
function drawn(key, size, draw, srgb = true) {
  if (DRAWN[key]) return DRAWN[key];
  const c = document.createElement("canvas"); c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.encoding = THREE.sRGBEncoding;
  return (DRAWN[key] = t);
}
function rand(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** A woven fabric's relief, for upholstery: one tile is 30 cm (models.js TILE_CM), a basket weave about 4 mm a thread. */
export const weaveBump = () => drawn("weave", 512, (x, n) => {
  const r = rand(91), step = 512 / 72; // 72 threads across 30 cm
  x.fillStyle = "#808080"; x.fillRect(0, 0, n, n);
  for (let j = 0; j < 72; j++) for (let i = 0; i < 72; i++) {
    // Each crossing rises in the middle and dips at its ends, the way a thread passes over and under.
    const over = (i + j) % 2 === 0, v = over ? 140 + r() * 25 : 112 + r() * 20, X = i * step, Y = j * step;
    const g = over ? x.createLinearGradient(X, Y, X + step, Y) : x.createLinearGradient(X, Y, X, Y + step);
    g.addColorStop(0, `rgb(${v - 30},${v - 30},${v - 30})`); g.addColorStop(0.5, `rgb(${v},${v},${v})`); g.addColorStop(1, `rgb(${v - 30},${v - 30},${v - 30})`);
    x.fillStyle = g; x.fillRect(X, Y, step, step);
  }
  // A few slubs, as real weaves have.
  for (let k = 0; k < 60; k++) { x.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 255 : 0},0.06)`; x.fillRect(r() * n, r() * n, 20 + r() * 60, 2); }
}, false);

/** Light oak floorboards, 18 cm wide, with the plan's dots every 50 cm kept faintly on top. One tile is 100 cm. */
export const oakFloor = () => drawn("oakfloor", 1024, (x, n) => {
  const r = rand(17), px = n / 100, plank = 18 * px;
  x.fillStyle = "#a57a50"; x.fillRect(0, 0, n, n);
  for (let col = 0; col * plank < n + plank; col++) {
    // Each run of boards has its own end joints, staggered against its neighbours.
    let y = -r() * 120 * px;
    while (y < n) {
      const len = (90 + r() * 110) * px, tint = 0.92 + r() * 0.12, x0 = col * plank;
      x.fillStyle = `rgb(${Math.round(176 * tint)},${Math.round(131 * tint)},${Math.round(86 * tint)})`;
      x.fillRect(x0, y, plank, len);
      for (let g = 0; g < 16; g++) {
        const gx = x0 + r() * plank, a = 0.1 + r() * 0.18;
        x.strokeStyle = r() > 0.4 ? `rgba(92,58,28,${a})` : `rgba(255,236,206,${a})`;
        x.lineWidth = 0.5 + r() * 1.6; x.beginPath(); x.moveTo(gx, y);
        for (let k = 1; k <= 6; k++) x.lineTo(gx + Math.sin(k * 1.3 + g) * (1 + r() * 2), y + (len * k) / 6);
        x.stroke();
      }
      x.fillStyle = "rgba(60,36,16,0.55)"; x.fillRect(x0, y, plank, 1.6); // end joint
      y += len;
    }
    x.fillStyle = "rgba(60,36,16,0.5)"; x.fillRect(col * plank, 0, 1.8, n); // the gap between runs
  }
  x.fillStyle = "rgba(60,40,22,0.28)";
  for (const cx of [0, 50 * px]) for (const cy of [0, 50 * px]) { x.beginPath(); x.arc(cx + 25 * px, cy + 25 * px, 0.9 * px, 0, 7); x.fill(); }
});

/** A soft shadow where a piece meets the floor, for a box (round = false) or a circle: solid under the piece and
    fading out past its edge. The texture spans the piece plus a fringe of FRINGE of its size on every side. */
export const FRINGE = 0.18;
export const contactShadow = (round = false) => drawn(round ? "contact-round" : "contact-box", 128, (x, n) => {
  const img = x.createImageData(n, n), e = FRINGE / (1 + 2 * FRINGE); // where the piece's edge falls, from 0 to 0.5
  const fade = (t) => { const k = Math.min(1, Math.max(0, t / (e * 1.6))); return k * k * (3 - 2 * k); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, v = (j + 0.5) / n;
    let a;
    if (round) { const d = 0.5 - Math.hypot(u - 0.5, v - 0.5); a = fade(d + e * 0.6); }
    else a = fade(Math.min(u, 1 - u) + e * 0.6 - e) * fade(Math.min(v, 1 - v) + e * 0.6 - e);
    img.data[(j * n + i) * 4 + 3] = Math.round(255 * a);
  }
  x.putImageData(img, 0, 0);
}, false);
