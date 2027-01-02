// Product pictures. Catalog cards, the shopping list, the inspector and "similar for less" show these instead of a
// flat swatch. Every catalog piece, in each of its colours, has a studio photo in /img/products (rendered in Blender
// from the same models). Anything else, such as your own pieces and colours taken from a photo, is drawn here live.
// One hidden WebGL canvas renders them in turn, a few per frame, and the images are kept for the visit.
// If the 3D library didn't load (offline on a first visit), nothing renders and the footprint drawing stays.
import { CAT } from "./catalog.js";
import { furnitureModel } from "./models.js";
import { prepareRenderer, addLights, environmentFor } from "./look.js";
import { needThree } from "./three-load.js";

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

/** The studio photo of piece p, or "" when there isn't one (own pieces, photo colours, an L piece both turned and recoloured). */
export function photoOf(p) {
  const base = p && !p.own && CAT[p.id];
  if (!base) return "";
  const hex = (p.color || base.color).toLowerCase(), tinted = hex !== base.color.toLowerCase(), turned = base.side && p.side && p.side !== base.side;
  if (tinted && (turned || !(base.colors || []).some((c) => c.hex.toLowerCase() === hex))) return "";
  return `/img/products/${p.id}${tinted ? "_" + hex.slice(1) : ""}${turned ? "_" + p.side : ""}.webp`;
}
const photos = new Map(); // key -> piece shown by its photo, so it can be drawn live if the photo doesn't load
document.addEventListener("error", (e) => {
  const img = e.target, k = img && img.dataset && img.dataset.pv;
  if (!k || !photos.has(k)) return;
  const p = photos.get(k); photos.delete(k); done.delete(k); failed.add(k);
  document.querySelectorAll(`img.pv[data-pv="${CSS.escape(k)}"]`).forEach((i) => i.removeAttribute("src"));
  want(k, p);
}, true);
const failed = new Set();

/** An <img> for piece p (p.color may be a finish colour). Empty until rendered; CSS keeps the footprint showing until then. */
export function previewImg(p) {
  if (!p || (!CAT[p.id] && !p.own)) return "";
  const k = keyOf(p), photo = !done.has(k) && !failed.has(k) && photoOf(p);
  if (photo) { done.set(k, photo); photos.set(k, p); }
  const src = done.get(k);
  if (!src) want(k, p);
  return `<img class="pv" alt="" loading="lazy" decoding="async" draggable="false" data-pv="${k}"${src ? ` src="${src}"` : ""}>`;
}

function want(k, p) {
  if (waiting.has(k)) return;
  waiting.set(k, p);
  // three.js loads on first need (three-load.js); if it can't, nothing renders and the footprint stays.
  if (!window.THREE) { needThree().then((ok) => { if (ok && !timer && waiting.size) timer = requestAnimationFrame(pump); }); return; }
  if (!timer) timer = requestAnimationFrame(pump);
}

function setup() {
  const T = window.THREE;
  const c = document.createElement("canvas");
  c.width = SIZE.w; c.height = SIZE.h;
  R = prepareRenderer(new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }));
  R.setSize(SIZE.w, SIZE.h, false);
  R.setClearColor(0x000000, 0);
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  scene = new T.Scene();
  cam = new T.PerspectiveCamera(24, SIZE.w / SIZE.h, 5, 20000);
  // Same light and reflections as the room view (look.js), so a piece looks the same in the catalog and in the room.
  scene.environment = environmentFor(R);
  sun = addLights(scene, { shadowSize: 1024 }).sun;
  // An invisible floor that only catches the shadow, so the piece sits on the card.
  shadowFloor = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.ShadowMaterial({ opacity: 0.2 }));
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
