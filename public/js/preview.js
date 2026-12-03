// Product renders: each catalog model drawn once, at a three-quarter view, into a small image.
// Catalog cards, the shopping list, the inspector and "similar for less" show these instead of a flat swatch.
// One hidden WebGL canvas renders them in turn, a few per frame, and the images are kept for the visit.
// If the 3D library didn't load (offline on a first visit), nothing renders and the footprint drawing stays.
import { CAT } from "./catalog.js";
import { furnitureModel } from "./models.js";

const SIZE = { w: 480, h: 360 }; // drawn at 2x for a 240 x 180 tile
const done = new Map(); // key -> image URL
const waiting = new Map(); // key -> { p, color }
let R = null, scene = null, cam = null, sun = null, shadowFloor = null, timer = 0;

/** Key for a piece in a colour (the catalog colour, or a photo finish's colour), and for an L piece the side it's on.
    An own piece is keyed by its shape, size and colour. */
function keyOf(p) {
  if (p.own) return `own|${p.shape}|${p.w}x${p.d}x${p.h}|${p.seat || ""}|${(p.color || "").toLowerCase()}`;
  const base = CAT[p.id];
  const tinted = base && p.color && p.color.toLowerCase() !== base.color.toLowerCase();
  const turned = base && p.side && base.side && p.side !== base.side;
  return (tinted ? `${p.id}|${p.color.toLowerCase()}` : p.id) + (turned ? "|" + p.side : "");
}

/** An <img> for piece p (p.color may be a finish colour). Empty until rendered; CSS keeps the footprint showing until then. */
export function previewImg(p) {
  if (!p || (!CAT[p.id] && !p.own)) return "";
  const k = keyOf(p), src = done.get(k);
  if (!src) want(k, p);
  return `<img class="pv" alt="" decoding="async" draggable="false" data-pv="${k}"${src ? ` src="${src}"` : ""}>`;
}

function want(k, p) {
  if (waiting.has(k) || !window.THREE) return;
  waiting.set(k, p);
  if (!timer) timer = requestAnimationFrame(pump);
}

function setup() {
  const T = window.THREE;
  const c = document.createElement("canvas");
  c.width = SIZE.w; c.height = SIZE.h;
  R = new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.setSize(SIZE.w, SIZE.h, false);
  R.setClearColor(0x000000, 0);
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  scene = new T.Scene();
  cam = new T.PerspectiveCamera(24, SIZE.w / SIZE.h, 5, 20000);
  // Same warm light as the room view, so a piece looks the same in the catalog and in the room.
  scene.add(new T.HemisphereLight(0xffffff, 0x8a8070, 0.55));
  sun = new T.DirectionalLight(0xffffff, 0.62); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  const fill = new T.DirectionalLight(0xfff4e6, 0.24); fill.position.set(-700, 400, 600); scene.add(fill);
  // An invisible floor that only catches the shadow, so the piece sits on the card.
  shadowFloor = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.ShadowMaterial({ opacity: 0.16 }));
  shadowFloor.rotation.x = -Math.PI / 2; shadowFloor.receiveShadow = true; scene.add(shadowFloor);
}

function render(p) {
  const T = window.THREE;
  if (!R) setup();
  const base = p.own ? p : CAT[p.id];
  const tinted = !p.own && p.color && p.color.toLowerCase() !== base.color.toLowerCase();
  const model = furnitureModel(base, tinted ? { color: p.color } : undefined, p.side);
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  scene.add(model);
  // Frame the piece: a three-quarter view from the front, a little above, fitted to its bounding box.
  const box = new T.Box3().setFromObject(model), mid = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  const flat = base.cat === "rug";
  const dir = flat ? new T.Vector3(0.45, 1.25, 1).normalize() : new T.Vector3(0.62, 0.5, 1).normalize();
  const fov = (cam.fov * Math.PI) / 180, fovX = 2 * Math.atan(Math.tan(fov / 2) * cam.aspect);
  // Project the box corners onto the view plane to find the distance that fits it with a margin.
  const right = new T.Vector3().crossVectors(new T.Vector3(0, 1, 0), dir).normalize(), up = new T.Vector3().crossVectors(dir, right);
  let hw = 0, hh = 0, depth = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const v = new T.Vector3(sx * size.x / 2, sy * size.y / 2, sz * size.z / 2);
    hw = Math.max(hw, Math.abs(v.dot(right))); hh = Math.max(hh, Math.abs(v.dot(up))); depth = Math.max(depth, v.dot(dir));
  }
  const pad = 1.05, dist = Math.max((hw * pad) / Math.tan(fovX / 2), (hh * pad) / Math.tan(fov / 2)) + depth;
  cam.position.copy(mid).addScaledVector(dir, dist);
  cam.near = Math.max(1, dist / 50); cam.far = dist * 4; cam.updateProjectionMatrix();
  cam.lookAt(mid);
  const reach = Math.max(size.x, size.z, size.y) * 1.4;
  sun.position.set(mid.x + reach * 0.5, reach * 1.6, mid.z + reach * 0.9); sun.target.position.copy(mid);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -reach; sc.right = sc.top = reach; sc.near = 1; sc.far = reach * 5; sc.updateProjectionMatrix();
  R.render(scene, cam);
  let url = "";
  try { url = R.domElement.toDataURL("image/webp", 0.9); if (!url.startsWith("data:image/webp")) url = R.domElement.toDataURL("image/png"); } catch { url = ""; }
  scene.remove(model);
  model.traverse((o) => { if (o.isMesh || o.isLineSegments) { o.geometry && o.geometry.dispose(); } });
  return url;
}

function pump() {
  timer = 0;
  const t0 = performance.now();
  for (const [k, p] of waiting) {
    waiting.delete(k);
    let url = "";
    try { url = render(p); } catch (e) { console.warn("Arcasa: preview failed for", p.id, e); }
    if (url) {
      done.set(k, url);
      document.querySelectorAll(`img.pv[data-pv="${CSS.escape(k)}"]`).forEach((img) => { img.src = url; });
    }
    if (performance.now() - t0 > 24) break; // keep scrolling smooth: finish the rest next frame
  }
  if (waiting.size) timer = requestAnimationFrame(pump);
}
