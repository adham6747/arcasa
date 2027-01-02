// "Match a photo": dress a piece in the colour and texture of a photo.
// Phones take a photo or pick one from the library. Desktops can also drop a file, drag an image
// in from another tab, or paste one copied from a shop's website. The photo is worked on in the
// browser; the piece's size and fit never change, only how it looks in 3D and its colour on the plan.
import { finishFromPixels, findPiece, dropBackdrop, TILE, RUG, MAX_TEX } from "./finish.js";
import { furnitureModel } from "./models.js";
import { prepareRenderer, addLights, environmentFor } from "./look.js";
import { needThree } from "./three-load.js";
import { t, pName, cm } from "./i18n.js";

const WORK = 1600; // a photo is worked on at most this many pixels on its long side
const touch = window.matchMedia("(pointer: coarse)").matches;
const pasteKeys = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘V" : "Ctrl+V";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const icon = (id) => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let dlg = null, S = null, PV = null;

/**
 * Opens the dialog for catalog piece p. finish is its current photo finish, if any.
 * canTexture is false when the home already holds as many photo textures as it may.
 * onApply(finish) receives { color } or { color, tex } with tex a small JPEG data URL.
 */
export function openFinish({ p, finish, canTexture = true, onApply, toast = () => {} }) {
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.className = "sheetdlg fxdlg";
    dlg.setAttribute("aria-labelledby", "fxTitle");
    document.body.append(dlg);
    dlg.addEventListener("close", closed);
  }
  const rug = p.cat === "rug";
  S = { p, rug, onApply, toast, canTexture, photo: null, box: null, rot: false, out: document.createElement("canvas"), tex: null, color: null, raf: 0 };
  S.useTex = canTexture && (!finish || !!finish.tex);
  dlg.innerHTML = `
    <div class="dhead"><h2 id="fxTitle">${t("fxTitle")}</h2><button class="iconbtn" type="button" data-close aria-label="${esc(t("close"))}">${icon("close")}</button></div>
    <div class="dbody">
      <p class="fx-for"><strong>${esc(pName(p))}</strong> · <span class="num">${p.w} × ${p.d} × ${cm(p.h)}</span></p>
      <div class="fx-pick" data-pick>
        <p>${t(rug ? "fxIntroRug" : "fxIntro")}</p>
        ${touch ? "" : `<div class="fx-drop" data-drop tabindex="0" role="button" aria-describedby="fxPasteHint">
          ${icon("photo")}<strong>${t("fxDrop")}</strong>
          <span class="fine" id="fxPasteHint">${esc(t("fxPasteHint", { keys: pasteKeys }))}</span></div>`}
        <div class="fx-btns">
          ${touch ? `<button class="btn primary big" type="button" data-camera>${icon("scan")}${t("fxTake")}</button>` : ""}
          <button class="btn ${touch ? "quiet" : "primary"} big" type="button" data-file>${icon("photo")}${t(touch ? "fxChoose" : "fxChooseFile")}</button>
        </div>
        <input type="file" accept="image/*" capture="environment" hidden data-cam-input>
        <input type="file" accept="image/*" hidden data-file-input>
        <p class="err" role="alert" data-err></p>
      </div>
      <div class="fx-edit" data-edit hidden>
        <div class="fx-grid">
          <div class="fx-photo"><div class="fx-frame" dir="ltr" data-frame>
            <div class="fx-box" data-box tabindex="0" role="group" aria-label="${esc(t(rug ? "fxBoxAriaRug" : "fxBoxAria"))}"></div>
          </div></div>
          <div class="fx-side">
            <p class="fine">${t(rug ? "fxHintRug" : "fxHint")}</p>
            <label class="field">${t(rug ? "fxSizeRug" : "fxSize")}<input type="range" min="10" max="100" step="1" data-size></label>
            <div class="fx-result">
              <div class="fx-3d" data-preview role="img" aria-label="${esc(t("fxPreviewAria", { name: pName(p) }))}"></div>
              <div class="fx-sws">
                <span class="fx-sw"><i data-colsw></i>${t("fxColour")}</span>
                <span class="fx-sw" data-texrow><canvas width="88" height="88" data-texsw></canvas>${t(rug ? "fxPattern" : "fxTexture")}</span>
              </div>
            </div>
            <label class="switch"><input type="checkbox" data-usetex ${S.useTex ? "checked" : ""} ${canTexture ? "" : "disabled"}><span>${t(rug ? "fxUsePattern" : "fxUseTex")}</span></label>
            ${canTexture ? "" : `<p class="fine">${t("fxTooMany")}</p>`}
            <button class="btn primary big" type="button" data-apply>${icon("check")}${t("fxApply")}</button>
            <button class="btn quiet" type="button" data-another>${t("fxAnother")}</button>
          </div>
        </div>
      </div>
      <p class="fine">${t("fxPrivacy")}</p>
    </div>`;
  wire();
  document.addEventListener("paste", onPaste);
  if (!dlg.open) dlg.showModal();
}

/* ---------- getting the photo ---------- */
function wire() {
  const $ = (s) => dlg.querySelector(s);
  $("[data-close]").onclick = () => dlg.close();
  const cam = $("[data-cam-input]"), file = $("[data-file-input]");
  const take = (inp) => (inp.onchange = () => { if (inp.files[0]) usePhoto(inp.files[0]); inp.value = ""; });
  take(cam); take(file);
  if ($("[data-camera]")) $("[data-camera]").onclick = () => cam.click();
  $("[data-file]").onclick = () => file.click();
  const drop = $("[data-drop]");
  if (drop) {
    drop.onclick = () => file.click();
    drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } };
  }
  // The whole dialog takes drops, so a photo let go a little off the target still counts.
  dlg.ondragover = (e) => { e.preventDefault(); if (drop) drop.classList.add("over"); };
  dlg.ondragleave = (e) => { if (drop && !dlg.contains(e.relatedTarget)) drop.classList.remove("over"); };
  dlg.ondrop = (e) => {
    e.preventDefault();
    if (drop) drop.classList.remove("over");
    const dt = e.dataTransfer, f = [...(dt.files || [])].find((x) => x.type.startsWith("image/"));
    if (f) return usePhoto(f);
    const link = (dt.getData("text/uri-list") || dt.getData("text/plain") || "").split("\n").find((l) => /^(https?:|data:image\/)/.test(l.trim()));
    if (link) return usePhotoLink(link.trim());
    if (dt.files && dt.files.length) return showErr(t("fxNotImage"));
  };
  $("[data-another]").onclick = () => { $("[data-edit]").hidden = true; $("[data-pick]").hidden = false; showErr(""); };
  $("[data-size]").oninput = (e) => { S.box.s = +e.target.value / 100; fitBox(); drawBox(); update(); };
  $("[data-usetex]").onchange = (e) => { S.useTex = e.target.checked; update(); };
  $("[data-apply]").onclick = apply;
  sampleControls($("[data-frame]"), $("[data-box]"));
}
function onPaste(e) {
  if (!dlg || !dlg.open) return;
  const items = [...((e.clipboardData && e.clipboardData.items) || [])];
  const img = items.find((i) => i.kind === "file" && i.type.startsWith("image/"));
  if (img) { e.preventDefault(); return usePhoto(img.getAsFile()); }
  const text = (e.clipboardData && e.clipboardData.getData("text/plain") || "").trim();
  if (/^https?:\/\/\S+$/.test(text) && !(e.target && e.target.matches && e.target.matches("input,textarea"))) { e.preventDefault(); usePhotoLink(text); }
}
function showErr(msg) { const el = dlg.querySelector("[data-err]"); if (el) el.textContent = msg; }

/** A link to an image on another site. Most shops' image servers allow this; when one doesn't, say how to copy it instead. */
async function usePhotoLink(url) {
  showErr(t("fxReading"));
  try {
    const res = await fetch(url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!res.ok) throw new Error("http");
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return showErr(t("fxNotImage"));
    usePhoto(blob);
  } catch { showErr(t("fxLinkBlocked")); }
}

async function usePhoto(blob) {
  if (!S) return;
  if (blob.type && !blob.type.startsWith("image/")) return showErr(t("fxNotImage"));
  showErr(t("fxReading"));
  const url = URL.createObjectURL(blob);
  let c;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, WORK / Math.max(img.naturalWidth, img.naturalHeight));
    c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, c.width, c.height);
  } catch { return showErr(t("fxNotImage")); }
  finally { URL.revokeObjectURL(url); }
  if (!S) return;
  showErr("");
  S.photo = c;
  const frame = dlg.querySelector("[data-frame]");
  frame.querySelector("canvas")?.remove();
  frame.prepend(c);
  // A rug's frame follows the photo: a wide photo gets the rug's long side across.
  const W = c.width, H = c.height;
  S.rot = S.rug && S.p.w !== S.p.d && (W >= H) !== (S.p.w >= S.p.d);
  S.box = { cx: 0.5, cy: 0.5, s: S.rug ? 0.85 : 0.4 };
  const found = locate(c);
  S.bg = found ? found.bg : null;
  if (found) {
    S.box.cx = found.cx; S.box.cy = found.cy;
    const [bw, bh] = baseSize();
    S.box.s = S.rug ? clamp(Math.max((found.w * W) / bw, (found.h * H) / bh), 0.2, 1)
      : clamp((0.5 * Math.min(found.w * W, found.h * H)) / Math.min(W, H), 0.12, 0.6);
  }
  fitBox();
  dlg.querySelector("[data-pick]").hidden = true;
  dlg.querySelector("[data-edit]").hidden = false;
  S.out.width = S.rug ? (S.p.w >= S.p.d ? RUG : Math.round((RUG * S.p.w) / S.p.d)) : TILE;
  S.out.height = S.rug ? (S.p.d >= S.p.w ? RUG : Math.round((RUG * S.p.d) / S.p.w)) : TILE;
  if (S.tex) { S.tex.dispose(); S.tex = null; }
  drawBox(); update();
  dlg.querySelector("[data-box]").focus({ preventScroll: true });
}
function locate(c) {
  const k = Math.min(1, 220 / Math.max(c.width, c.height));
  const m = document.createElement("canvas");
  m.width = Math.max(1, Math.round(c.width * k)); m.height = Math.max(1, Math.round(c.height * k));
  const x = m.getContext("2d", { willReadFrequently: true });
  x.drawImage(c, 0, 0, m.width, m.height);
  return findPiece(x.getImageData(0, 0, m.width, m.height).data, m.width, m.height);
}

/* ---------- the sample square ----------
   Its size s is a share of the largest box of its shape that fits the photo: a square for fabric and
   wood, the rug's own proportions for a rug, so its photo lands on the rug undistorted. */
function baseSize() {
  const W = S.photo.width, H = S.photo.height;
  if (!S.rug) { const m = Math.min(W, H); return [m, m]; }
  const a = S.rot ? S.p.d / S.p.w : S.p.w / S.p.d;
  return W / H > a ? [H * a, H] : [W, W / a];
}
function boxPx() {
  const [bw, bh] = baseSize();
  const w = bw * S.box.s, h = bh * S.box.s;
  return { w, h, x: S.box.cx * S.photo.width - w / 2, y: S.box.cy * S.photo.height - h / 2 };
}
/** Keep the square inside the photo. */
function fitBox() {
  const { w, h } = boxPx(), W = S.photo.width, H = S.photo.height;
  S.box.cx = clamp(S.box.cx, w / 2 / W, 1 - w / 2 / W);
  S.box.cy = clamp(S.box.cy, h / 2 / H, 1 - h / 2 / H);
}
function drawBox() {
  const b = boxPx(), W = S.photo.width, H = S.photo.height, el = dlg.querySelector("[data-box]");
  Object.assign(el.style, { left: (b.x / W) * 100 + "%", top: (b.y / H) * 100 + "%", width: (b.w / W) * 100 + "%", height: (b.h / H) * 100 + "%" });
  dlg.querySelector("[data-size]").value = String(Math.round(S.box.s * 100));
}
function sampleControls(frame, box) {
  let drag = null;
  const at = (e) => { const r = frame.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  frame.addEventListener("pointerdown", (e) => {
    if (!S || !S.photo || e.button > 0) return;
    const p = at(e);
    // Grab the square where it was touched; touching outside it brings it there.
    drag = e.target === box ? { dx: S.box.cx - p.x, dy: S.box.cy - p.y } : { dx: 0, dy: 0 };
    frame.setPointerCapture(e.pointerId);
    move(p); box.classList.add("held");
  });
  frame.addEventListener("pointermove", (e) => { if (drag) move(at(e)); });
  const end = () => { drag = null; box.classList.remove("held"); };
  frame.addEventListener("pointerup", end); frame.addEventListener("pointercancel", end);
  function move(p) { S.box.cx = p.x + drag.dx; S.box.cy = p.y + drag.dy; fitBox(); drawBox(); update(); }
  // Desktop: the scroll wheel resizes the square.
  frame.addEventListener("wheel", (e) => {
    if (!S || !S.photo) return;
    e.preventDefault();
    S.box.s = clamp(S.box.s * (e.deltaY > 0 ? 0.92 : 1.08), 0.1, 1); fitBox(); drawBox(); update();
  }, { passive: false });
  box.addEventListener("keydown", (e) => {
    const st = e.shiftKey ? 0.1 : 0.02, k = e.key;
    if (k === "ArrowLeft") S.box.cx -= st; else if (k === "ArrowRight") S.box.cx += st;
    else if (k === "ArrowUp") S.box.cy -= st; else if (k === "ArrowDown") S.box.cy += st;
    else if (k === "+" || k === "=") S.box.s = Math.min(1, S.box.s + 0.05);
    else if (k === "-" || k === "_") S.box.s = Math.max(0.1, S.box.s - 0.05);
    else return;
    e.preventDefault(); fitBox(); drawBox(); update();
  });
}

/* ---------- reading the finish and previewing it ---------- */
function update() {
  if (!S || S.raf) return;
  S.raf = requestAnimationFrame(() => { if (!S) return; S.raf = 0; extract(); preview(); });
}
function extract() {
  const b = boxPx(), o = S.out, x = o.getContext("2d", { willReadFrequently: true });
  x.save();
  x.imageSmoothingQuality = "high";
  if (S.rot) { x.translate(o.width, 0); x.rotate(Math.PI / 2); x.drawImage(S.photo, b.x, b.y, b.w, b.h, 0, 0, o.height, o.width); }
  else x.drawImage(S.photo, b.x, b.y, b.w, b.h, 0, 0, o.width, o.height);
  x.restore();
  const img = x.getImageData(0, 0, o.width, o.height);
  // A shop photo's backdrop isn't part of the fabric (a rug's frame is meant to take in the whole rug).
  if (S.bg && !S.rug) dropBackdrop(img.data, S.bg);
  const { color, pixels } = finishFromPixels(img.data, o.width, o.height, { flatten: !S.rug });
  img.data.set(pixels);
  x.putImageData(img, 0, 0);
  S.color = color;
  if (S.tex) S.tex.needsUpdate = true;
  dlg.querySelector("[data-colsw]").style.background = color;
  const sw = dlg.querySelector("[data-texsw]"), sx = sw.getContext("2d");
  sx.clearRect(0, 0, sw.width, sw.height);
  sx.drawImage(o, 0, 0, sw.width, sw.height);
  dlg.querySelector("[data-texrow]").classList.toggle("off", !S.useTex);
}

/** The piece itself, turned three-quarters to the viewer, wearing the finish as it would in the room. */
function preview() {
  const THREE = window.THREE, slot = dlg.querySelector("[data-preview]");
  if (!THREE) {
    needThree().then((ok) => { if (!S) return; if (ok) preview(); else { slot.textContent = t("need3dNet"); slot.classList.add("none"); } });
    return;
  }
  if (!PV) {
    const r = prepareRenderer(new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new THREE.Scene();
    // The room view's light and reflections (look.js), so the finish looks as it will in the room.
    scene.environment = environmentFor(r);
    const { sun, fill } = addLights(scene); sun.position.set(-0.5, 1, 0.8); fill.position.set(1, 0.5, -0.8);
    PV = { r, scene, cam: new THREE.PerspectiveCamera(30, 1, 1, 20000), model: null };
  }
  if (PV.r.domElement.parentNode !== slot) slot.append(PV.r.domElement);
  if (!S.tex) {
    S.tex = new THREE.CanvasTexture(S.out);
    S.tex.anisotropy = 4; S.tex.encoding = THREE.sRGBEncoding;
    if (!S.rug) S.tex.wrapS = S.tex.wrapT = THREE.MirroredRepeatWrapping;
  }
  dropModel();
  PV.model = furnitureModel(S.p, { color: S.color, texture: S.useTex ? S.tex : null });
  PV.scene.add(PV.model);
  const size = slot.clientWidth || 200, p = S.p;
  PV.r.setSize(size, size); PV.cam.aspect = 1; PV.cam.updateProjectionMatrix();
  const rad = 0.5 * Math.hypot(p.w, p.d, Math.max(p.h, 1)), dist = (rad / Math.sin((PV.cam.fov * Math.PI) / 360)) * 1.02;
  const dir = new THREE.Vector3(...(S.rug ? [0.35, 1.3, 0.75] : [0.62, 0.48, 0.95])).normalize();
  const target = new THREE.Vector3(0, Math.max(p.h, 1) * 0.42, 0);
  PV.cam.position.copy(target).addScaledVector(dir, dist);
  PV.cam.lookAt(target);
  PV.r.render(PV.scene, PV.cam);
}
function dropModel() {
  if (!PV || !PV.model) return;
  PV.scene.remove(PV.model);
  PV.model.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  PV.model = null;
}

/** The sample as a small JPEG, made smaller until it fits what a plan may store. */
function encode(c) {
  for (const q of [0.82, 0.72, 0.6, 0.5]) { const s = c.toDataURL("image/jpeg", q); if (s.length <= MAX_TEX) return s; }
  const h = document.createElement("canvas");
  h.width = Math.max(16, c.width >> 1); h.height = Math.max(16, c.height >> 1);
  h.getContext("2d").drawImage(c, 0, 0, h.width, h.height);
  const s = h.toDataURL("image/jpeg", 0.6);
  return s.length <= MAX_TEX ? s : null;
}
function apply() {
  if (!S || !S.color) return;
  if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; extract(); }
  const f = { color: S.color };
  if (S.useTex) { const tex = encode(S.out); if (tex) f.tex = tex; }
  const done = S.onApply;
  dlg.close();
  done(f);
}
function closed() {
  document.removeEventListener("paste", onPaste);
  if (S) { if (S.raf) cancelAnimationFrame(S.raf); if (S.tex) S.tex.dispose(); }
  dropModel();
  freePreview();
  S = null;
}
/** The preview's WebGL context goes when the dialog closes: phones allow only a few at once, and each holds its own memory. */
function freePreview() {
  if (!PV) return;
  if (PV.scene.environment) PV.scene.environment.dispose();
  PV.r.dispose(); PV.r.forceContextLoss(); PV.r.domElement.remove();
  PV = null;
}
