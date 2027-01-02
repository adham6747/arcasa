// "Step inside" in Chrome on Android, through WebXR (docs/NEXT-MODELS-AND-FEATURES.md, item 10): the planned room all
// round you at its real size, moving as you walk with the phone, as in VR. The camera's picture isn't shown: the room
// is drawn over all of it. It's laid round the phone at the start (roomwalk.js), you standing at its door. Tapping the
// floor on screen jumps there; the turn buttons turn on the spot; pointing at a piece says what it is. The iPhone app
// does the same in ARWalkViewController, with the same words.
import { openXR, esc } from "./xrsession.js";
import { placeRoom, inRoom, jumpTo, turnOnSpot, onFloor, outside, mapCard, onMap, SNAP } from "./roomwalk.js";
import { roomPieces, roomShell } from "./room3d.js";
import { addLights, prepareRenderer, environmentFor, lin } from "./look.js";

const BELOW = 80; // cm: a flat surface found at least this far under the phone is taken for the floor
const cm = (v) => ({ x: v.x * 100, y: v.y * 100, z: v.z * 100 });

/** The words and buttons over the room, with the small map of where you are. */
function overlay(L, map) {
  const root = document.createElement("div");
  root.className = "xr-ui xr-walk";
  root.innerHTML = `<button class="xr-x" type="button" data-xr="cancel" aria-label="${esc(L.cancel || "Close")}"><svg class="ic"><use href="#i-close"/></svg></button>
    <p class="xr-hint" role="status"></p>
    <div class="xr-map" aria-hidden="true">${map}</div>
    <i class="xr-cross" aria-hidden="true"></i>
    <p class="xr-read" hidden></p>
    <div class="xr-foot">
      <div class="xr-bar"><button type="button" data-xr="left" aria-label="${esc(L.wTurnL || "Turn left")}"><svg class="ic" aria-hidden="true"><use href="#i-turnl"/></svg></button><button type="button" data-xr="back">${esc(L.wBack || "Back to the door")}</button><button type="button" data-xr="right" aria-label="${esc(L.wTurnR || "Turn right")}"><svg class="ic" aria-hidden="true"><use href="#i-turnr"/></svg></button></div>
    </div>`;
  root.addEventListener("beforexrselect", (e) => e.preventDefault()); // a tap here isn't also a tap in the scene
  return root;
}

/**
 * Walks through `room` with the phone. pieces: { u: [name, line] }, said when the phone points at one. colours:
 * { accent, bad, ink, ground, sky }, the CSS ocean blue (it's over the camera), brick, wall ink, ground and the sky past the windows.
 * Closing it rejects with { code: "cancelled" }, as the measuring tools do; anything else rejects with a sentence. Call it straight from a tap.
 */
export function xrWalk({ room, pieces = {}, colours = {}, labels = {} } = {}) {
  const L = labels, map = mapCard(room, 112), root = overlay(L, map.svg);
  const $ = (s) => root.querySelector(s), set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const you = $(".xr-map .you");
  // t: where the room is laid (roomwalk.js), once tracking has started. floorY: the floor's height, once known.
  const st = { t: null, floorY: null, eye: null, dir: null, view: null, tracking: false, pointed: null, out: false, mark: "" };
  let T = null, holder = null, ray = null;
  const pick = [], solid = [];

  const apply = () => {
    const t = st.t;
    holder.position.set(t.x / 100, t.y / 100, t.z / 100);
    holder.rotation.set(0, t.yaw, 0);
    holder.visible = true;
    holder.updateMatrixWorld(true);
  };
  const act = (fn) => { if (st.t && st.eye) { st.t = fn(st.t); apply(); } };

  /** A tap on the screen: if it's on the floor, jump there. */
  const tap = (e) => {
    const v = st.view;
    if (!st.t || !v || !v.proj || !v.pose) return;
    const u = (e.clientX / innerWidth) * 2 - 1, w = 1 - (e.clientY / innerHeight) * 2, p = v.proj, m = v.pose;
    // The line of sight through the tap: in the phone's own frame, then turned as the phone is.
    const x = (u + p[8]) / p[0], y = (w + p[9]) / p[5], z = -1;
    const dir = new T.Vector3(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z).normalize();
    ray.set(new T.Vector3(m[12], m[13], m[14]), dir);
    const hit = ray.intersectObjects(solid, false)[0];
    if (!hit || hit.object.userData.part !== "floor") return;
    const at = holder.worldToLocal(hit.point.clone());
    act((t) => jumpTo(room, t, st.eye, at.x, at.z));
  };

  /** Shows where it's up to. Runs every frame, so it only touches what changed. */
  const show = () => {
    const placed = !!st.t, piece = placed && st.pointed && pieces[st.pointed];
    const hint = !st.tracking || !placed ? L.starting : st.out ? L.wOut : piece ? piece[1] : L.wWalk;
    set($(".xr-hint"), hint || "");
    set($(".xr-read"), piece ? piece[0] : "");
    $(".xr-read").hidden = !piece;
    $(".xr-cross").classList.toggle("on", !!piece);
    $(".xr-map").hidden = !placed;
    for (const b of root.querySelectorAll(".xr-bar button")) b.disabled = !placed;
  };

  return openXR({
    root, L, hitTest: "optional", floor: true,
    wire: ({ cancel }) => root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-xr]");
      if (!b) return tap(e);
      if (b.disabled) return;
      const k = b.dataset.xr;
      if (k === "cancel") cancel();
      else if (k === "left") act((t) => turnOnSpot(t, st.eye, SNAP));
      else if (k === "right") act((t) => turnOnSpot(t, st.eye, -SNAP));
      else if (k === "back") act(() => placeRoom(room, st.eye, st.dir, st.floorY));
    }),
    begin: (ctx) => {
      T = ctx.T;
      if (ctx.floor) st.floorY = 0; // "local-floor": the phone's frame starts on the floor
      prepareRenderer(ctx.renderer); // the 3D view's colours and exposure
      // The 3D view's reflections. Made with WebXR off for a moment: on, three.js would draw it from the phone's view.
      ctx.renderer.xr.enabled = false;
      ctx.scene.environment = environmentFor(ctx.renderer);
      ctx.renderer.xr.enabled = true;
      // The room is drawn over the whole camera picture: past its doorways, land and sky.
      ctx.scene.background = lin(colours.sky || "#e9e5de");
      const { sun } = addLights(ctx.scene);
      sun.position.set(-0.6, 2, 0.9); sun.castShadow = false;
      holder = new T.Group();
      holder.scale.setScalar(0.01); // the room is built in cm; WebXR works in metres
      const shell = roomShell(room, { ink: colours.ink, ground: colours.ground || "#d9d3c9" });
      shell.ceiling.visible = true; // you're inside it
      holder.add(shell.group);
      for (const { group, hit } of roomPieces(room, { accent: colours.accent, bad: colours.bad })) { holder.add(group); pick.push(hit); }
      // What a tap on the screen can land on: everything shown, and the pieces' boxes. (Before the room is hidden.)
      holder.traverseVisible((o) => { if (o.isMesh) solid.push(o); });
      holder.visible = false; // until tracking starts
      ctx.scene.add(holder);
      ray = new T.Raycaster();
    },
    each: (view) => {
      st.view = view;
      st.tracking = !!view.tracking;
      if (view.tracking) {
        st.eye = cm(view.eye); st.dir = view.dir;
        // The floor, where the phone's own frame doesn't start on it: the lowest flat surface found well below it.
        const h = view.hit;
        if (!view.floor && h && h.normal.y > 0.9 && h.position.y * 100 < st.eye.y - BELOW && (st.floorY == null || h.position.y * 100 < st.floorY - 2)) {
          st.floorY = h.position.y * 100;
          if (st.t) { st.t = onFloor(st.t, st.floorY); apply(); }
        }
        if (!st.t) { st.t = placeRoom(room, st.eye, st.dir, st.floorY); apply(); }
        const p = inRoom(st.t, st.eye, st.dir);
        st.out = outside(room, p.x, p.y);
        const mark = onMap(map.frame, p.x, p.y, p.yaw).transform;
        if (you && mark !== st.mark) { you.setAttribute("transform", mark); st.mark = mark; }
        // What the phone points at.
        ray.set(new T.Vector3(view.eye.x, view.eye.y, view.eye.z), new T.Vector3(view.dir.x, view.dir.y, view.dir.z).normalize());
        const hit = ray.intersectObjects(pick, false)[0];
        st.pointed = hit ? hit.object.userData.u : null;
      }
      show();
    },
  });
}
