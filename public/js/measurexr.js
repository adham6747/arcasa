// Measuring with the camera in Chrome on Android, through WebXR (docs/SCANNER-PLAN.md, 2.4). It has the iPhone plugin's
// measure({ mode, labels }), so measuretools.js uses either one the same way. xrtool.js decides what each tap does;
// this runs the AR session, draws the dots and lines with three.js (already loaded for the 3D view) and puts the
// iPhone's words and buttons over the camera, through WebXR's DOM overlay (the session itself is xrsession.js's).
import { makeTool, XR_MODES } from "./xrtool.js";
import { xrSupported, openXR, esc } from "./xrsession.js";

export { XR_MODES, xrSupported };

const GOLD = 0xe0b25c; // as the iPhone's dots and lines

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
export function drawer(T, scene) {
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
  const ui = overlay(L);
  let draw = null;
  return openXR({
    root: ui.root, L,
    wire: ({ done, cancel }) => ui.on({
      add: () => tool.add(),
      undo: () => tool.undo(),
      kind: (k) => tool.setKind(k),
      done: () => { const sent = tool.next(); if (sent) done(sent); },
      cancel,
    }),
    begin: ({ T, scene }) => { draw = drawer(T, scene); },
    each: (view) => {
      tool.look(view);
      draw(tool.marks(), view.eye || null);
      ui.show(tool);
    },
  });
}
