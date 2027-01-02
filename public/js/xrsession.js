// AR in Chrome on Android, through WebXR: what the measuring tools (measurexr.js) and "Step inside" (walkxr.js)
// share. It asks for the session (from a tap: Chrome only starts AR from one), puts the page's own words and buttons
// over the screen through the DOM overlay, sets three.js (loaded on first need, three-load.js) up to draw there, and tells
// the caller each frame where the phone is and, when asked for, what's under the crosshair.
import { needThree } from "./three-load.js";

/** Resolves true when this browser can do AR: Chrome on an Android phone with Google's AR services. */
export async function xrSupported() {
  try { return !!(navigator.xr && (await navigator.xr.isSessionSupported("immersive-ar"))); } catch { return false; }
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const cancelled = () => Object.assign(new Error("cancelled"), { code: "cancelled" });
/** Why the camera couldn't start, in the user's words. */
function why(e, L) {
  const name = e && e.name;
  if (name === "NotAllowedError" || name === "SecurityError") return L.noCamera || "Arcasa needs the camera to measure.";
  if (name === "NotSupportedError") return L.noAr || "This phone can't measure with its camera in the browser.";
  return (e && e.message) || "Something went wrong.";
}

/**
 * Opens the camera in AR with `root` (the words and buttons) over it. Call it straight from a tap.
 * wire({ done(result), cancel() }) runs at once, so the buttons can end the session: done resolves with result,
 * cancel rejects with { code: "cancelled" } (as does Android's back button). begin({ T, scene, renderer, space })
 * runs once three.js is ready. each(view, frame) runs every frame before drawing, with
 * view = { tracking, eye, dir, hit: { position, normal } | null, pose, proj } in metres (the AR's axes: y up);
 * pose is the phone's matrix and proj the screen's projection, for turning a tap into a line of sight.
 * hitTest: "required" (the measuring tools), "optional" or "none". floor: ask for the floor's height ("local-floor":
 * then y = 0 is the floor, and begin and each get floor: true), where the phone offers it.
 * Rejects with a sentence to show when the camera can't start.
 */
export function openXR({ root, L = {}, wire, begin, each, hitTest = "required", floor = false }) {
  if (!navigator.xr) return Promise.reject(new Error(L.noAr || "This phone can't measure with its camera in the browser."));
  root.hidden = true;
  document.body.appendChild(root);
  let asked;
  try {
    const required = hitTest === "required" ? ["hit-test"] : [];
    const optional = ["dom-overlay", ...(hitTest === "optional" ? ["hit-test"] : []), ...(floor ? ["local-floor"] : [])];
    asked = navigator.xr.requestSession("immersive-ar", { requiredFeatures: required, optionalFeatures: optional, domOverlay: { root } });
  } catch (e) {
    root.remove();
    return Promise.reject(new Error(why(e, L)));
  }
  return new Promise((resolve, reject) => {
    let session = null, renderer = null, source = null, scene = null, over = false, ended = false;
    const finish = (settle) => {
      if (over) return;
      over = true;
      try { if (renderer) renderer.setAnimationLoop(null); } catch { /* already stopped */ }
      try { if (source) source.cancel(); } catch { /* already gone with the session */ }
      if (scene) scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
      try { if (renderer) renderer.dispose(); } catch { /* nothing to free */ }
      root.remove();
      if (session && !ended) session.end().catch(() => {});
      settle();
    };
    wire({ done: (result) => finish(() => resolve(result)), cancel: () => finish(() => reject(cancelled())) });
    asked.then(async (s) => {
      session = s;
      session.addEventListener("end", () => { ended = true; finish(() => reject(cancelled())); }); // Android's back button
      if (!session.domOverlayState) throw new Error(L.noOverlay || "This browser can't show the measuring buttons over the camera.");
      const T = (await needThree()) && window.THREE; // loading while the camera starts: the session was asked for straight from the tap
      if (!T) throw new Error(L.noAr || "This phone can't measure with its camera in the browser.");
      root.hidden = false;
      // A context made for WebXR from the start, so three.js doesn't have to convert one.
      const canvas = document.createElement("canvas"), attrs = { xrCompatible: true, alpha: true, antialias: true };
      const gl = canvas.getContext("webgl2", attrs) || canvas.getContext("webgl", attrs);
      renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
      renderer.xr.enabled = true;
      // The floor's height, where the phone knows it; three.js asks for the space itself, so try it first.
      let onFloor = false;
      if (floor) { try { await session.requestReferenceSpace("local-floor"); onFloor = true; } catch { /* not offered: "local" */ } }
      renderer.xr.setReferenceSpaceType(onFloor ? "local-floor" : "local");
      await renderer.xr.setSession(session);
      const space = renderer.xr.getReferenceSpace();
      if (hitTest !== "none") {
        try { source = await session.requestHitTestSource({ space: await session.requestReferenceSpace("viewer") }); }
        catch (e) { if (hitTest === "required") throw e; }
      }
      if (over) return;
      scene = new T.Scene();
      const camera = new T.PerspectiveCamera(70, 1, 0.01, 50);
      if (begin) begin({ T, scene, renderer, space, floor: onFloor });
      renderer.setAnimationLoop((time, frame) => {
        if (over || !frame) return;
        const pose = frame.getViewerPose(space);
        let view = { tracking: false };
        if (pose) {
          // The phone looks down its own -z axis; a hit's y axis is the surface's normal.
          const m = pose.transform.matrix, p = pose.transform.position;
          const hits = source ? frame.getHitTestResults(source) : [], at = hits.length ? hits[0].getPose(space) : null, h = at && at.transform.matrix;
          view = { eye: { x: p.x, y: p.y, z: p.z }, dir: { x: -m[8], y: -m[9], z: -m[10] }, tracking: !pose.emulatedPosition,
            hit: h ? { position: { x: h[12], y: h[13], z: h[14] }, normal: { x: h[4], y: h[5], z: h[6] } } : null,
            pose: m, proj: pose.views && pose.views[0] ? pose.views[0].projectionMatrix : null, floor: onFloor };
        }
        each(view, frame);
        if (!over) renderer.render(scene, camera);
      });
    }).catch((e) => finish(() => reject(new Error(why(e, L)))));
  });
}
