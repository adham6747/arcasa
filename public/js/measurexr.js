// Measuring with the camera in Chrome on Android, through WebXR (docs/SCANNER-PLAN.md, 2.4). It has the iPhone plugin's
// measure({ mode, labels }), so measuretools.js uses either one the same way. xrtool.js decides what each tap does;
// this runs the AR session, draws the dots and lines with three.js (already loaded for the 3D view) and puts the
// iPhone's words and buttons over the camera, through WebXR's DOM overlay.
import { makeTool, XR_MODES } from "./xrtool.js";

export { XR_MODES };

/** Resolves true when this browser can measure in AR: Chrome on an Android phone with Google's AR services. */
export async function xrSupported() {
  try { return !!(navigator.xr && (await navigator.xr.isSessionSupported("immersive-ar"))); } catch { return false; }
}

const GOLD = 0xe0b25c; // as the iPhone's dots and lines
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const cancelled = () => Object.assign(new Error("cancelled"), { code: "cancelled" });
/** Why the camera couldn't start, in the user's words. */
function why(e, L) {
  const name = e && e.name;
  if (name === "NotAllowedError" || name === "SecurityError") return L.noCamera || "Arcasa needs the camera to measure.";
  if (name === "NotSupportedError") return L.noAr || "This phone can't measure with its camera in the browser.";
  return (e && e.message) || "Something went wrong.";
}

/** The words and buttons over the camera. */
function overlay(L) {
  const root = document.createElement("div");
  root.className = "xr-ui";
  root.hidden = true;
  root.innerHTML = `<button class="xr-x" type="button" data-xr="cancel" aria-label="${esc(L.cancel || "Cancel")}"><svg class="ic"><use href="#i-close"/></svg></button>
    <p class="xr-hint" role="status"></p>
    <i class="xr-cross" aria-hidden="true"></i>
    <p class="xr-read num" hidden></p>
    <div class="xr-foot">
      <div class="xr-kinds" role="group" hidden><button type="button" data-kind="door" aria-pressed="true">${esc(L.door || "Door")}</button><button type="button" data-kind="window" aria-pressed="false">${esc(L.window || "Window")}</button></div>
      <div class="xr-bar"><button type="button" data-xr="undo">${esc(L.undo || "Undo")}</button><button type="button" class="xr-add" data-xr="add">${esc(L.add || "Add point")}</button><button type="button" data-xr="done">${esc(L.done || "Done")}</button></div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  return {
    root,
    /** acts: { add, undo, done, cancel, kind(k) }. */
    on(acts) {
      root.addEventListener("click", (e) => {
        const b = e.target.closest("[data-xr],[data-kind]");
        if (!b || b.disabled) return;
        if (b.dataset.kind) acts.kind(b.dataset.kind); else acts[b.dataset.xr]();
      });
      // A tap on the buttons isn't also a tap in the AR scene.
      root.addEventListener("beforexrselect", (e) => e.preventDefault());
    },
    /** Shows where `tool` is up to. Called every frame, so it only touches what changed. */
    show(tool) {
      const b = tool.buttons(), n = tool.readout(), read = n === null ? "" : (L.length || "{n} cm").replace("{n}", n);
      set($(".xr-hint"), L[tool.hint()] || "");
      set($(".xr-read"), read);
      $(".xr-read").hidden = !read;
      $(".xr-cross").classList.toggle("on", !!tool.aim);
      $('[data-xr="add"]').disabled = !b.add;
      $('[data-xr="undo"]').disabled = !b.undo;
      $('[data-xr="done"]').disabled = !b.done;
      set($('[data-xr="done"]'), b.doneSays === "next" ? L.next || "Next" : b.doneSays === "skip" ? L.skip || "Skip" : L.done || "Done");
      $(".xr-kinds").hidden = !b.kinds;
      for (const k of root.querySelectorAll("[data-kind]")) k.setAttribute("aria-pressed", String(k.dataset.kind === tool.kind));
    },
  };
}

/** Draws xrtool's marks with three.js (`T`) into `scene`: gold dots and lines, and a white ring at the aim. */
function drawer(T, scene) {
  const gold = new T.MeshBasicMaterial({ color: GOLD }), white = new T.MeshBasicMaterial({ color: 0xffffff });
  const dotShape = new T.SphereGeometry(0.008, 12, 8), rodShape = new T.CylinderGeometry(0.0025, 0.0025, 1, 8);
  const ring = new T.Mesh(new T.RingGeometry(0.035, 0.045, 40).rotateX(-Math.PI / 2), white), aimDot = new T.Mesh(dotShape, white);
  scene.add(ring, aimDot);
  const dots = [], rods = [], up = new T.Vector3(0, 1, 0), dir = new T.Vector3();
  const pool = (list, shape, n) => {
    while (list.length < n) { const m = new T.Mesh(shape, gold); scene.add(m); list.push(m); }
    list.forEach((m, i) => { m.visible = i < n; });
  };
  // Thicker further away, so everything looks about the same size on screen, as on the iPhone.
  const scale = (p, eye) => (eye ? Math.max(0.4, Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)) : 1);
  return ({ dots: D, lines, aim }, eye) => {
    pool(dots, dotShape, D.length);
    D.forEach((p, i) => { dots[i].position.set(p.x, p.y, p.z); dots[i].scale.setScalar(scale(p, eye)); });
    pool(rods, rodShape, lines.length);
    lines.forEach(([a, b], i) => {
      const rod = rods[i];
      dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const length = dir.length();
      if (length < 0.005) { rod.visible = false; return; }
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, k = scale(mid, eye);
      rod.position.set(mid.x, mid.y, mid.z);
      rod.quaternion.setFromUnitVectors(up, dir.normalize());
      rod.scale.set(k, length, k);
    });
    aimDot.visible = !!aim;
    ring.visible = !!aim && aim.flat;
    if (aim) {
      const k = scale(aim.at, eye);
      aimDot.position.set(aim.at.x, aim.at.y, aim.at.z);
      aimDot.scale.setScalar(k);
      ring.position.set(aim.at.x, aim.at.y + 0.002, aim.at.z);
      ring.scale.setScalar(k);
    }
  };
}

/**
 * Opens the camera in AR and measures in `mode` (one of XR_MODES), with `labels` (the words measuretools.js passes the
 * iPhone too). Resolves with what the iPhone would send. Rejects with { code: "cancelled" } when the user closes it,
 * or with a sentence to show. Call it straight from a tap: Chrome only starts AR from one.
 */
export function xrMeasure({ mode, labels = {} } = {}) {
  const L = labels, tool = makeTool(mode);
  if (!tool) return Promise.reject(new Error(L.needApp || "This tool needs the Arcasa iPhone app."));
  if (!navigator.xr) return Promise.reject(new Error(L.noAr || "This phone can't measure with its camera in the browser."));
  const ui = overlay(L);
  document.body.appendChild(ui.root);
  let asked;
  try {
    asked = navigator.xr.requestSession("immersive-ar", { requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay"], domOverlay: { root: ui.root } });
  } catch (e) {
    ui.root.remove();
    return Promise.reject(new Error(why(e, L)));
  }
  return new Promise((resolve, reject) => {
    let session = null, renderer = null, source = null, scene = null, over = false, ended = false;
    const finish = (settle) => {
      if (over) return;
      over = true;
      try { if (renderer) renderer.setAnimationLoop(null); } catch { /* already stopped */ }
      try { if (source) source.cancel(); } catch { /* already gone with the session */ }
      if (scene) scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      try { if (renderer) renderer.dispose(); } catch { /* nothing to free */ }
      ui.root.remove();
      if (session && !ended) session.end().catch(() => {});
      settle();
    };
    ui.on({
      add: () => tool.add(),
      undo: () => tool.undo(),
      kind: (k) => tool.setKind(k),
      done: () => { const sent = tool.next(); if (sent) finish(() => resolve(sent)); },
      cancel: () => finish(() => reject(cancelled())),
    });
    asked.then(async (s) => {
      session = s;
      session.addEventListener("end", () => { ended = true; finish(() => reject(cancelled())); }); // Android's back button
      if (!session.domOverlayState) throw new Error(L.noOverlay || "This browser can't show the measuring buttons over the camera.");
      const T = window.THREE;
      if (!T) throw new Error(L.noAr || "This phone can't measure with its camera in the browser.");
      ui.root.hidden = false;
      // A context made for WebXR from the start, so three.js doesn't have to convert one.
      const canvas = document.createElement("canvas"), attrs = { xrCompatible: true, alpha: true, antialias: true };
      const gl = canvas.getContext("webgl2", attrs) || canvas.getContext("webgl", attrs);
      renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
      renderer.xr.enabled = true;
      renderer.xr.setReferenceSpaceType("local");
      await renderer.xr.setSession(session);
      const space = renderer.xr.getReferenceSpace();
      source = await session.requestHitTestSource({ space: await session.requestReferenceSpace("viewer") });
      if (over) return;
      scene = new T.Scene();
      const camera = new T.PerspectiveCamera(70, 1, 0.01, 50), draw = drawer(T, scene);
      renderer.setAnimationLoop((time, frame) => {
        if (over || !frame) return;
        const pose = frame.getViewerPose(space);
        let view = { tracking: false }, eye = null;
        if (pose) {
          // The phone looks down its own -z axis; a hit's y axis is the surface's normal.
          const m = pose.transform.matrix, p = pose.transform.position;
          const hits = frame.getHitTestResults(source), at = hits.length ? hits[0].getPose(space) : null, h = at && at.transform.matrix;
          eye = { x: p.x, y: p.y, z: p.z };
          view = { eye, dir: { x: -m[8], y: -m[9], z: -m[10] }, tracking: !pose.emulatedPosition,
            hit: h ? { position: { x: h[12], y: h[13], z: h[14] }, normal: { x: h[4], y: h[5], z: h[6] } } : null };
        }
        tool.look(view);
        draw(tool.marks(), eye);
        ui.show(tool);
        renderer.render(scene, camera);
      });
    }).catch((e) => finish(() => reject(new Error(why(e, L)))));
  });
}
