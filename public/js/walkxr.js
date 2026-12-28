// The camera walk-through in Chrome on Android, through WebXR (docs/NEXT-MODELS-AND-FEATURES.md, item 10). The plan is
// lined up with the real room by two taps on the floor, at the two ends of one wall (the floor tool's taps, from
// xrtool.js; the sums are arwalk.js's). Then the room's furniture (room3d.js) stands where the plan puts it, at its real
// size, and stays there as you walk round it. Pointing at a piece shows what it is; arrows move or turn it all a step
// at a time. The iPhone app does the same in ARWalkViewController, with the same words.
import { makeTool } from "./xrtool.js";
import { openXR, esc } from "./xrsession.js";
import { drawer } from "./measurexr.js";
import { alignment, wallsDisagree, arrow, nudge, turn, TURN } from "./arwalk.js";
import { roomPieces, floorLines } from "./room3d.js";
import { addLights, prepareRenderer, lin } from "./look.js";

const APART = 30; // cm: a wall's two ends can't be closer than this
// The arrows: which way, the icon on it (app.css turns i-arrow to point), and the words a screen reader says (the iPhone's too).
const NUDGES = [["left", "i-arrow", "wLeft"], ["right", "i-arrow", "wRight"], ["away", "i-arrow", "wAway"], ["near", "i-arrow", "wNear"], ["ccw", "i-turnl", "wCcw"], ["cw", "i-turnr", "wCw"]];

/** The words and buttons over the camera, with the small plan of which corners to tap. */
function overlay(L, card) {
  const root = document.createElement("div");
  root.className = "xr-ui xr-walk";
  root.innerHTML = `<button class="xr-x" type="button" data-xr="cancel" aria-label="${esc(L.cancel || "Cancel")}"><svg class="ic"><use href="#i-close"/></svg></button>
    <p class="xr-hint" role="status"></p>
    <div class="xr-plan" aria-hidden="true">${card || ""}</div>
    <i class="xr-cross" aria-hidden="true"></i>
    <p class="xr-read" hidden></p>
    <div class="xr-foot">
      <div class="xr-nudge" role="group" hidden>${NUDGES.map(([k, icon, said]) => `<button type="button" data-nudge="${k}" aria-label="${esc(L[said] || k)}"><svg class="ic" aria-hidden="true"><use href="#${icon}"/></svg></button>`).join("")}</div>
      <div class="xr-bar"><button type="button" data-xr="undo"></button><button type="button" data-xr="add"></button><button type="button" data-xr="done"></button></div>
    </div>`;
  root.addEventListener("beforexrselect", (e) => e.preventDefault()); // a tap on the buttons isn't also a tap in the scene
  return root;
}

/**
 * Opens the camera on `room`, lined up by `wall` (one of arwalk.js's alignWalls), with `pieces` ({ u: [name, line] })
 * to say what the phone points at and `card` (arwalk.js's planCard) to show which corners to tap. colours: the CSS
 * bronze and brick. Resolves with { mode: "walk" } on Done; rejects with { code: "cancelled" } or a sentence to show.
 * Call it straight from a tap.
 */
export function xrWalk({ room, wall, pieces = {}, card = "", colours = {}, labels = {} } = {}) {
  const L = labels, tool = makeTool("floor"), root = overlay(L, card);
  const $ = (s) => root.querySelector(s), set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const st = { at: null, pivot: null, adjust: false, warn: false, pointed: null, dir: { x: 0, y: 0, z: -1 }, tracking: false };
  let draw = null, holder = null, ray = null, T = null;
  const pick = [];

  const apply = () => {
    const t = st.at;
    holder.position.set(t.x / 100, t.y / 100, t.z / 100);
    holder.rotation.set(0, t.yaw, 0);
    holder.visible = true;
    holder.updateMatrixWorld(true);
  };
  const lineUpAgain = () => {
    st.at = null; st.adjust = false; st.warn = false; st.pointed = null;
    if (holder) holder.visible = false;
    while (tool.count) tool.undo();
  };
  const add = () => {
    if (st.at) { st.adjust = !st.adjust; return; } // after lining up, this button is Adjust
    tool.add();
    if (tool.count < 2) return;
    const [a, b] = tool.next().points;
    if (Math.hypot(b.x - a.x, b.z - a.z) < APART) { tool.undo(); return; } // both ends in one spot
    st.at = alignment(wall, a, b); st.pivot = a; st.warn = wallsDisagree(st.at);
    apply();
  };
  const move = (which) => {
    if (!st.at) return;
    if (which === "ccw" || which === "cw") st.at = turn(st.at, which === "ccw" ? TURN : -TURN, st.pivot.x, st.pivot.z);
    else { const d = arrow(which, st.dir); st.at = nudge(st.at, d.dx, d.dz); }
    st.warn = false;
    apply();
  };

  /** Shows where it's up to. Runs every frame, so it only touches what changed. */
  const show = () => {
    const placed = !!st.at, piece = placed && st.pointed && pieces[st.pointed];
    let hint;
    if (!st.tracking) hint = L[tool.hint()] || L.starting || "";
    else if (!placed) { const h = tool.hint(); hint = h === "first" ? L.wFirst : h === "second" ? L.wSecond : L[h]; }
    else if (piece) hint = piece[1];
    else if (st.warn) hint = (L.wOff || "").replace("{m}", st.at.measured).replace("{p}", st.at.planned);
    else hint = L.wWalk;
    set($(".xr-hint"), hint || "");
    set($(".xr-read"), piece ? piece[0] : "");
    $(".xr-read").hidden = !piece;
    $(".xr-plan").hidden = placed || !card;
    $(".xr-cross").classList.toggle("on", placed ? !!piece : !!tool.aim);
    $(".xr-nudge").hidden = !(placed && st.adjust);
    const undo = $('[data-xr="undo"]'), adj = $('[data-xr="add"]'), done = $('[data-xr="done"]');
    set(undo, placed ? L.wAgain || "Line up again" : L.undo || "Undo");
    set(adj, placed ? L.wAdjust || "Adjust" : L.wMark || "Mark corner");
    set(done, L.done || "Done");
    undo.disabled = !placed && !tool.count;
    adj.disabled = !placed && !tool.aim;
    done.disabled = !placed;
    adj.classList.toggle("xr-add", !placed); done.classList.toggle("xr-add", placed);
    if (placed) adj.setAttribute("aria-pressed", String(st.adjust)); else adj.removeAttribute("aria-pressed");
  };

  return openXR({
    root, L,
    wire: ({ done, cancel }) => root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-xr],[data-nudge]");
      if (!b || b.disabled) return;
      if (b.dataset.nudge) return move(b.dataset.nudge);
      const act = b.dataset.xr;
      if (act === "cancel") cancel();
      else if (act === "undo") { if (st.at) lineUpAgain(); else tool.undo(); }
      else if (act === "add") add();
      else if (act === "done" && st.at) done({ mode: "walk", source: "webxr" });
    }),
    begin: (ctx) => {
      T = ctx.T;
      prepareRenderer(ctx.renderer); // the 3D view's colours and exposure
      const { sun } = addLights(ctx.scene);
      sun.position.set(-0.6, 2, 0.9); sun.castShadow = false;
      ctx.scene.add(new T.HemisphereLight(lin(0xffffff), lin(0x8d877d), 0.5)); // no studio reflections here: a little more soft light instead
      draw = drawer(T, ctx.scene);
      holder = new T.Group();
      holder.scale.setScalar(0.01); // the room is built in cm; the AR works in metres
      holder.visible = false;
      for (const { group, hit } of roomPieces(room, { accent: colours.accent, bad: colours.bad })) { holder.add(group); pick.push(hit); }
      holder.add(floorLines(room, colours.accent));
      ctx.scene.add(holder);
      ray = new T.Raycaster();
    },
    each: (view) => {
      st.tracking = !!view.tracking;
      if (!st.at) {
        tool.look(view);
        draw(tool.marks(), view.eye || null);
      } else {
        draw({ dots: [], lines: [], aim: null }, null);
        st.pointed = null;
        if (view.tracking) {
          st.dir = view.dir;
          ray.set(new T.Vector3(view.eye.x, view.eye.y, view.eye.z), new T.Vector3(view.dir.x, view.dir.y, view.dir.z).normalize());
          const hit = ray.intersectObjects(pick, false)[0];
          st.pointed = hit ? hit.object.userData.u : null;
        }
      }
      show();
    },
  });
}
