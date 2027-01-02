// The AR measuring tools (docs/SCANNER-PLAN.md, Phase 2), through the ARMeasure plugin in the iPhone app
// (ios/App/App/ARMeasurePlugin.swift), on any iPhone with ARKit, with or without LiDAR; or, on the website in Chrome on
// Android, through WebXR (measurexr.js), with a few of the tools. Either sends the points that were tapped; measure.js
// does the maths. This file runs the camera and the Measure sheet. Anywhere else the Measure sheet has only the level,
// on a phone or tablet, and is hidden on a computer. It also opens "Step inside" (stepInside), on either, and in the
// iPhone app Auto Scan (autoScan, docs/AUTOSCAN-PLAN.md): a room found by walking round it, with autoscan.js's maths.
import { sizeBetween, tappedRoom, openingEnds, setWall, squareUp, floorDistance, toRoom, placedBox, doorSizes, roundThing, tilt, LEVEL } from "./measure.js";
import { OWN_LIMITS } from "./catalog.js";
import { ROOM_LIMITS, floorArea, roomPoly } from "./geometry.js";
import { copyDetails, sheet, NAMES } from "./nativescan.js";
import { xrSupported, xrMeasure, XR_MODES } from "./measurexr.js";
import { xrWalk } from "./walkxr.js";
import { startSpot } from "./walk.js";
import { mapCard, HOLD } from "./roomwalk.js";
import { roomPieces, roomShell } from "./room3d.js";
import { packRoom } from "./meshpack.js";
import { needThree } from "./three-load.js";
import { autoRoom, liveView } from "./autoscan.js";
import { t, cm, m2 } from "./i18n.js";

const $ = (s) => document.querySelector(s);
const MAX = { gap: ROOM_LIMITS.w[1], height: ROOM_LIMITS.h[1] }; // cm: as long, or as high, as a room can be
const HINTS = { distance: ["msFirst", "msSecond"], floor: ["msFloorFirst", "msFloorSecond"], height: ["msHighFirst", "msHighSecond"], corners: ["crFirst", "crNext"], box: ["bxAim", "bxPut"], door: ["dmFirst", "dmSecond"], circle: ["rdFirst", "rdNext"], walk: ["wWalk", "wWalk"], autoscan: ["asWalk", "asWalk"] };

/** The plugin, when this is the iPhone app. There's no bundler, so it's reached through the bridge's global. */
function plugin() {
  const cap = window.Capacitor;
  return (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && cap.Plugins && cap.Plugins.ARMeasure) || null;
}

const ALL_MODES = ["distance", "floor", "height", "corners", "box", "door", "circle"];
let engine = null; // what measures: the iPhone plugin or WebXR, once measureModes() has found which
let modesFound = null;
/** The camera tools this phone has: all of them in the iPhone app, a few in Chrome on Android (WebXR), else none. Asked once. */
export function measureModes() {
  if (!modesFound) {
    modesFound = (async () => {
      const p = plugin();
      if (p) {
        try { if ((await p.isSupported()).supported) { engine = p; return ALL_MODES; } } catch { /* no ARKit here */ }
        return [];
      }
      if (await xrSupported()) { engine = { measure: xrMeasure, web: true }; return XR_MODES; }
      return [];
    })();
  }
  return modesFound;
}
/** Whether the camera tools are WebXR's in the browser, not the iPhone app's: once measureModes() has resolved. */
export const measuringInBrowser = () => !!(engine && engine.web);
/** Resolves true when this phone can measure with its camera at all, and so tap a room's corners. */
export async function canMeasure() { return (await measureModes()).length > 0; }
/** The website in Safari on an iPhone or iPad, where only the app can measure with the camera. */
export const iosBrowser = () => !plugin() && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** The words on the camera screen, in the user's language. "{n}" is filled in by the phone. */
const HINT_KEYS = { cFirst: "crFirst", cNext: "crNext", cClose: "crClose", cBehind: "crBehind", cSeen: "crSeen", cWallA: "crWallA", cWallB: "crWallB",
  cBad: "crBad", cCeiling: "crCeiling", cOpening: "crOpening", cOpeningEnd: "crOpeningEnd", next: "crNextStep", skip: "crSkip", door: "crDoor", window: "crWindow" };
const BOX_KEYS = { place: "bxPlace", pickUp: "bxPickUp", turn: "bxTurn", bAim: "bxAim", bPut: "bxPut", bMove: "bxMove", bHit: "bxHit" };
const DOOR_KEYS = { dFirst: "dmFirst", dLiftFirst: "dmLiftFirst", dSecond: "dmSecond", dTop: "dmTop", dBack: "dmBack" };
const ROUND_KEYS = { rFirst: "rdFirst", rNext: "rdNext", rLast: "rdLast", rLine: "rdLine", rAcross: "rdAcross" };
const WALK_KEYS = { wWalk: "wWalk", wOut: "wOut", wTurnL: "wTurnL", wTurnR: "wTurnR", wBack: "wBack" };
const AUTO_KEYS = { asOpen: "asOpen", asWalk: "asWalk", asSlower: "asSlower", asBack: "asBack", asPlain: "asPlain", asGap: "asGap",
  asMissing: "asMissing", asAgain: "asAgain", asClosed: "asClosed" };
const MORE = { corners: HINT_KEYS, box: BOX_KEYS, door: DOOR_KEYS, circle: ROUND_KEYS, walk: WALK_KEYS, autoscan: AUTO_KEYS }; // words only one tool uses
const labels = (mode) => ({
  ...Object.fromEntries(Object.entries(MORE[mode] || {}).map(([k, v]) => [k, t(v)])),
  add: t("msAdd"), undo: t("msUndo"), done: t("nsDone"), cancel: t("scCancel"), length: cm("{n}"),
  first: t(HINTS[mode][0]), second: t(HINTS[mode][1]), ready: t("msReady"),
  starting: t("msStarting"), noSurface: t("msNoSurface"), noTop: t("msNoTop"),
  floorFound: t("msFloorFound"), ceilingFound: t("msCeilingFound"), noCeiling: t("msNoCeiling"), slowly: t("msSlowly"), dark: t("msDark"), texture: t("msTexture"),
  noCamera: t(engine && engine.web ? "xrNoCamera" : "msNoCamera"), noOverlay: t("xrNoOverlay"), noAr: t("xrNoAr"), needApp: t("xrNeedApp"),
});

/** Opens the camera. Resolves with what the phone sent, or null when the user cancels. Rejects with a sentence to show. */
async function openCamera(mode, extra = {}) {
  const p = engine;
  if (!p) throw new Error(t("msUnavailable"));
  try {
    return await p.measure({ mode, labels: labels(mode), ...extra });
  } catch (e) {
    const msg = e && typeof e === "object" ? e.message : String(e ?? "");
    if (msg === "cancelled" || (e && e.code === "cancelled")) return null;
    throw new Error(msg || t("msUnknown"));
  }
}
/** Two tapped points: { raw, size }, where size is whole cm (null when both taps landed in one spot), or null when cancelled. */
async function measure(mode) {
  const raw = await openCamera(mode);
  return raw && { raw, size: sizeBetween(raw.points, mode) };
}

/**
 * Sets up the Measure sheet: pick a tool, measure, then use the result. `onGap` and `onHeight` get a size in whole cm to
 * find furniture for. A height a ceiling can have can also go to the open room (`room()`, or null) through `onCeiling`.
 * The size can be typed over, for anyone who checks it with a tape.
 */
export function setUpMeasure({ modes = ALL_MODES, toast, room, onGap, onHeight, onCeiling, onBox, onWay, onRound, debugOn }) {
  const camera = modes.length > 0;
  const dlg = $("#measureDlg"), size = $("#msSize"), err = $("#msErr"), ceiling = $("#msCeiling");
  let last = null, busy = false; // the last measurement, and whether the camera is open
  const high = () => last.mode === "height";
  const toCeiling = () => high() && last.raw.points[1].on === "ceiling"; // the phone found the ceiling and stopped there
  const typed = () => Math.floor(+size.value);
  const offerCeiling = () => {
    const r = room(), [low, top] = ROOM_LIMITS.h;
    ceiling.hidden = !(r && high() && typed() >= low && typed() <= top);
    if (r) ceiling.textContent = t("msCeiling", { room: r.name });
  };
  const pane = (result) => {
    $("#msTools").hidden = result; $("#msResult").hidden = !result; $("#msBox").hidden = true; err.textContent = "";
    $("#measureTitle").textContent = t(!result ? (camera ? "msTitle" : "measure") : toCeiling() ? "msToCeiling" : high() ? "msHighTitle" : "msGapTitle");
    $("#msDetails").hidden = !(result && debugOn());
    if (!result) return;
    $("#msSizeLabel").textContent = t(high() ? "heightCm" : "msWidth");
    $("#msFind").textContent = t(high() ? "msHighFind" : "msFind");
    offerCeiling();
  };
  const run = async (mode) => {
    if (busy) return; // a second tap while the camera is opening
    busy = true;
    try {
      const r = await measure(mode);
      if (!r || !dlg.open) return;
      if (r.size === null) { pane(false); err.textContent = t("msSameSpot"); return; }
      last = { mode, ...r };
      size.value = r.size;
      pane(true);
      $("#msFind").focus();
    } catch (e) { err.textContent = t("msFailed", { msg: e.message }); } finally { busy = false; }
  };
  $("#measureBtn").onclick = () => { pane(false); dlg.showModal(); };
  $("#measureClose").onclick = () => dlg.close();
  $("#msTools").addEventListener("click", (e) => {
    const b = e.target.closest("[data-measure]");
    if (!b) return;
    const m = b.dataset.measure;
    if (m === "box") boxPane();
    else if (m === "door" || m === "lift") { dlg.close(); onWay(m); } // saved on the home: the Rooms tab shows it
    else if (m === "circle") { dlg.close(); onRound(); }
    else if (m === "level") { dlg.close(); openLevel(); } // straight from the tap: asking for the motion sensor needs one
    else run(m);
  });
  // Only the tools this phone has; the level needs no camera. In Safari on an iPhone, a word about the app.
  document.querySelectorAll("#msTools [data-measure]").forEach((b) => {
    const m = b.dataset.measure;
    b.hidden = m !== "level" && !modes.includes(m === "lift" ? "door" : m);
  });
  $("#msAppNote").hidden = camera || !iosBrowser();
  $("#msAgain").onclick = () => run(last.mode);
  $("#msDetails").onclick = () => copyDetails($("#msResult"), last, toast);
  size.addEventListener("input", offerCeiling);
  ceiling.onclick = () => { dlg.close(); onCeiling(room(), typed()); };
  // "Will it fit here?" with a size typed in: a piece's, or the space's.
  const boxPane = () => {
    $("#msTools").hidden = true; $("#msResult").hidden = true; $("#msBox").hidden = false; err.textContent = "";
    $("#measureTitle").textContent = t("bxTitle");
    $("#bxW").focus();
  };
  $("#msBox").addEventListener("submit", (e) => {
    e.preventDefault();
    const [w, d, h] = ["#bxW", "#bxD", "#bxH"].map((s) => Math.round(+$(s).value));
    const ok = (v, [low, top]) => v >= low && v <= top;
    if (!(ok(w, OWN_LIMITS.w) && ok(d, OWN_LIMITS.d) && ok(h, OWN_LIMITS.h))) {
      err.textContent = t("bxBadSize", { wMin: OWN_LIMITS.w[0], wMax: OWN_LIMITS.w[1], hMin: OWN_LIMITS.h[0], hMax: OWN_LIMITS.h[1] });
      return;
    }
    dlg.close();
    onBox({ w, d, h });
  });
  $("#msResult").addEventListener("submit", (e) => {
    e.preventDefault();
    const cms = typed(), max = high() ? MAX.height : MAX.gap;
    if (!(cms >= 1 && cms <= max)) { err.textContent = t(high() ? "msBadHigh" : "msBadSize", { max }); size.focus(); return; }
    dlg.close();
    (high() ? onHeight : onGap)(cms);
  });
}

/* ---------- a room, tapped corner by corner: on any iPhone with ARKit, with or without LiDAR ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const DRIFT = 5; // cm: an outline that misses its own first corner by more is worth checking

/** Opens the camera to tap a room. Resolves with { raw, tapped }, where tapped is null without a usable outline, or with null when cancelled. */
export async function tapRoom() {
  const raw = await openCamera("corners");
  return raw && { raw, tapped: tappedRoom(raw) };
}

/** The outline from above, longest wall level, with its walls numbered as in the list under it. */
function outlineSvg(P, openings) {
  const n = P.length, E = P.map((p, i) => [p, P[(i + 1) % n]]);
  const [a, b] = E.reduce((m, e) => (floorDistance(...e) > floorDistance(...m) ? e : m));
  let deg = Math.atan2(b.z - a.z, b.x - a.x); deg -= (Math.PI / 2) * Math.round(deg / (Math.PI / 2));
  const c = Math.cos(deg), s = Math.sin(deg), flat = (p) => [p.x * c + p.z * s, p.z * c - p.x * s];
  const F = P.map(flat), xs = F.map((p) => p[0]), ys = F.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, u = Math.max(w, h) / 100, pad = 11 * u, r = (v) => Math.round(v * 10) / 10;
  const way = F.reduce((t, p, i) => { const q = F[(i + 1) % n]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) < 0 ? -1 : 1;
  const line = ([p, q], cls) => `<line class="${cls}" x1="${r(p[0])}" y1="${r(p[1])}" x2="${r(q[0])}" y2="${r(q[1])}"/>`;
  return `<svg class="tapplan" viewBox="${r(x0 - pad)} ${r(y0 - pad)} ${r(w + 2 * pad)} ${r(h + 2 * pad)}" style="--u:${r(u * 10) / 10}px" aria-hidden="true">
    <path d="M${F.map((p) => `${r(p[0])} ${r(p[1])}`).join("L")}Z"/>
    ${openings.map((o) => line(openingEnds(P, o).map(flat), o.kind)).join("")}
    ${F.map((p, i) => { const q = F[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return `<text x="${r((p[0] + q[0]) / 2 + (way * (q[1] - p[1]) / len) * 6 * u)}" y="${r((p[1] + q[1]) / 2 - (way * (q[0] - p[0]) / len) * 6 * u)}">${i + 1}</text>`; }).join("")}</svg>`;
}

/**
 * What was tapped, before it becomes a room: its outline, size, ceiling, doors and windows. Each wall's length can be
 * typed over from a tape measure. `old` is the room being measured again, or null for a new one.
 */
export function reviewTapped({ raw, tapped, old = null, debug = false, toast = () => {}, onAdd, onAgain }) {
  let corners, square = true, room = null;
  const reset = () => { corners = square ? squareUp(tapped.corners) || tapped.corners : tapped.corners; };
  // Squaring drops a corner tapped twice; the doors are counted by wall, so then the outline stays as tapped.
  const sameWalls = () => { if (corners.length !== tapped.corners.length) corners = tapped.corners; };
  const build = (P) => toRoom(P, tapped.openings.map((o) => { const [a, b] = openingEnds(P, o); return { kind: o.kind, a, b }; }), tapped.height, NAMES);
  reset(); sameWalls();
  const { card, close } = sheet(t("scCaptured"), `<h2>${t("scCaptured")}</h2>
    ${old ? "" : `<label class="field">${t("roomName")}<input data-name dir="auto" maxlength="40"></label>`}
    <div data-plan></div>
    ${tapped.drift > DRIFT ? `<p class="fine drift">${t("crDrift", { size: cm(Math.round(tapped.drift)) })}</p>` : ""}
    <dl class="kv" data-facts></dl>
    <label class="toggle"><input type="checkbox" data-square checked> ${t("crSquare")}</label>
    <p class="fine">${t("crTape")}</p>
    <div class="walllens" data-walls></div>
    <p class="err" data-err role="alert"></p>
    <button class="btn primary big" type="button" data-add>${t(old ? "crCompare" : "addRoomBtn")}</button>
    <button class="btn big" type="button" data-again>${t("msAgain")}</button>
    <button class="linkbtn" type="button" data-cancel>${t("scCancel")}</button>
    ${debug ? `<button class="linkbtn" type="button" data-details>${t("nsDetails")}</button>` : ""}`, () => close());
  const $ = (s) => card.querySelector(s);
  const render = () => {
    room = build(corners);
    $("[data-add]").disabled = !room;
    $("[data-err]").textContent = room ? "" : t("crBadOutline");
    $("[data-plan]").innerHTML = outlineSvg(corners, tapped.openings);
    $("[data-facts]").innerHTML = room ? [["scWidth", cm(room.w)], ["scDepth", cm(room.d)], ...(room.h ? [["scCeiling", cm(room.h)]] : []),
      ["scFloorArea", `${(floorArea(room) / 10000).toFixed(1)} ${m2}`], ["scDoors", room.doors.length], ["scWindows", room.windows.length]]
      .map(([k, v]) => `<dt>${t(k)}</dt><dd class="mono">${v}</dd>`).join("") : "";
    corners.forEach((p, i) => { const el = $(`[data-wall="${i}"]`); if (el) el.value = Math.round(floorDistance(p, corners[(i + 1) % corners.length])); });
  };
  $("[data-walls]").innerHTML = corners.map((_, i) => `<label class="field">${esc(t("crWall", { n: i + 1 }))}<input class="num" type="number" inputmode="numeric" data-wall="${i}"></label>`).join("");
  render();
  if (!old) $("[data-name]").value = room ? room.name : t("roomFallback");
  $("[data-walls]").addEventListener("change", (e) => {
    const next = setWall(corners, +e.target.dataset.wall, Math.round(+e.target.value));
    if (next && build(next)) { corners = next; render(); return; }
    render();
    $("[data-err]").textContent = t("crBadWall");
  });
  $("[data-square]").onchange = (e) => { square = e.target.checked; reset(); sameWalls(); render(); };
  $("[data-add]").onclick = () => {
    if (!room) return;
    const name = old ? old.name : $("[data-name]").value.trim().slice(0, 40) || room.name;
    close();
    // A skipped ceiling isn't a missing one: a room measured again keeps its height. Tapping corners finds no furniture,
    // so the furniture an earlier scan found goes, as a LiDAR rescan replaces it (applyRescan); pieces the user placed stay.
    onAdd({ ...room, name, ...(old && !room.h && old.h && { h: old.h }) });
  };
  $("[data-again]").onclick = () => { close(); onAgain(); };
  $("[data-cancel]").onclick = () => close();
  if (debug) $("[data-details]").onclick = () => copyDetails(card, { raw, room }, toast);
}

/* ---------- Auto Scan: walk round the room, nothing tapped (the iPhone app; Android is step 6 of the plan) ---------- */
/** Resolves true in the iPhone app on a phone with ARKit, which can Auto Scan. */
export async function canAutoScan() { return !!plugin() && (await measureModes()).length > 0; }

/**
 * Opens Auto Scan. While the user walks, the phone sends what it has seen and is sent back the walls so far, to draw.
 * Resolves with { raw, room, closed }: room is null when too little of the walls was seen, closed says whether all of
 * them were. Null when the user cancels; rejects with a sentence to show when something goes wrong.
 */
export async function autoScan() {
  const p = plugin();
  if (!p) throw new Error(t("msUnavailable"));
  let listening = null;
  try {
    listening = await p.addListener("autoscan", (seen) => {
      try { p.autoscanView(liveView(seen)).catch(() => {}); } catch { /* the screen carries on without its plan */ }
    });
  } catch { /* an older app: no plan on the screen, and the scan still works */ }
  try {
    const raw = await openCamera("autoscan");
    if (!raw) return null;
    const { room, closed } = autoRoom(raw, NAMES);
    return { raw, room, closed };
  } finally {
    if (listening) listening.remove();
  }
}

/**
 * Saves what an Auto Scan measured, and the room made from it, as a file: the iPhone app's share sheet, so it can go to
 * Files or a computer and a room that came out wrong can be looked into (tuning autoscan.js on real scans). Not the
 * pictures: those stay on the phone. An older app without the share sheet copies it instead, as Scan details does.
 */
export async function saveScanFile(card, { raw, room }, toast) {
  const { keyframes, ...seen } = raw || {};
  const at = new Date(), stamp = at.toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const name = `arcasa-autoscan-${stamp}.json`;
  const text = JSON.stringify({ arcasa: "autoscan", version: 1, saved: at.toISOString(), raw: seen, room: room || null });
  const p = plugin();
  if (p && typeof p.shareFile === "function") {
    try {
      const { shared } = await p.shareFile({ name, text });
      if (shared) toast(t("asSaved"));
      return;
    } catch (e) {
      const missing = (e && e.code === "UNIMPLEMENTED") || /not implemented/i.test((e && e.message) || "");
      if (!missing) { toast(t("asSaveFailed")); return; }
    }
  }
  if (!p) {
    // The website (only ever in a test, as Auto Scan is the app's): a download.
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(t("asSaved"));
    return;
  }
  copyDetails(card, { raw: seen, room }, toast);
}

/* ---------- a door or a lift, for the delivery check ---------- */
/** Opens the camera to measure the front door ("door") or the lift ("lift"). Resolves with { raw, sizes }, or null when cancelled. */
export async function measureDoor(kind) {
  const raw = await openCamera("door", { kind });
  return raw && { raw, sizes: doorSizes(raw) };
}

/* ---------- a round table or pillar ---------- */
/** Opens the camera to tap three points round a round thing's edge. Resolves with { raw, round }, or null when cancelled. */
export async function measureRound() {
  const raw = await openCamera("circle");
  return raw && { raw, round: roundThing(raw) };
}

/* ---------- the level: from the motion sensor, so it works on any phone, the website included ---------- */
/** Which way the screen is turned, in degrees, as the level needs it. */
const screenTurn = () => {
  const a = screen.orientation ? screen.orientation.angle : window.orientation;
  return Number.isFinite(+a) ? +a : 0;
};
const PX = 9; // px the bubble moves for each degree off level
/** Opens the level. Call it straight from a tap: on an iPhone, the motion sensor may only be asked for then. */
export function openLevel() {
  let seen = false, show = null, wasLevel = false, timer = 0;
  const { card, close } = sheet(t("lvTitle"), `<h2>${t("lvTitle")}</h2>
    <div class="lv" data-mode="wait" aria-hidden="true"><i class="lv-cross"></i><i class="lv-line"></i><i class="lv-bubble"></i></div>
    <p class="lv-angle num" role="status"></p>
    <p class="fine lv-note">${t("lvNote")}</p>
    <button class="btn big" type="button" data-cancel>${t("close")}</button>`, () => done());
  const $ = (s) => card.querySelector(s), face = $(".lv"), angle = $(".lv-angle"), note = $(".lv-note");
  const say = (key) => { face.dataset.mode = "none"; angle.textContent = ""; note.textContent = t(key); };
  const read = (e) => {
    const now = tilt(e.beta, e.gamma, screenTurn());
    if (!now) return; // a computer without the sensor sends an empty reading
    seen = true;
    // Smoothed, so the bubble doesn't shiver. A new way of holding the phone starts afresh.
    const keep = show && show.flat === now.flat && (now.flat || Math.abs(now.turn - show.turn) < 90);
    const k = keep ? 0.25 : 1, mix = (a, b) => a + (b - a) * k;
    show = now.flat ? { flat: true, angle: keep ? mix(show.angle, now.angle) : now.angle, x: keep ? mix(show.x, now.x) : now.x, y: keep ? mix(show.y, now.y) : now.y }
      : { flat: false, angle: keep ? mix(show.angle, now.angle) : now.angle, turn: keep ? mix(show.turn, now.turn) : now.turn };
    const level = show.angle < LEVEL;
    face.dataset.mode = show.flat ? "flat" : "edge";
    face.classList.toggle("on", level);
    angle.classList.toggle("on", level);
    if (show.flat) {
      const far = Math.hypot(show.x, show.y) * PX, most = face.clientWidth / 2 - 22, cut = far > most ? most / far : 1;
      face.style.setProperty("--bx", `${(show.x * PX * cut).toFixed(1)}px`);
      face.style.setProperty("--by", `${(show.y * PX * cut).toFixed(1)}px`);
    } else face.style.setProperty("--turn", `${show.turn.toFixed(2)}deg`);
    const text = level ? `${t("lvOn")} · 0.0°` : `${show.angle.toFixed(1)}°`;
    if (angle.textContent !== text) angle.textContent = text;
    if (level && !wasLevel && navigator.vibrate) navigator.vibrate(15);
    wasLevel = level;
  };
  const done = () => { removeEventListener("deviceorientation", read); clearTimeout(timer); close(); };
  $("[data-cancel]").onclick = done;
  $("[data-cancel]").focus();
  const start = () => {
    addEventListener("deviceorientation", read);
    timer = setTimeout(() => { if (!seen) say("lvNone"); }, 2500);
  };
  const D = window.DeviceOrientationEvent;
  if (!D) { say("lvNone"); return; }
  if (typeof D.requestPermission !== "function") { start(); return; }
  D.requestPermission().then((answer) => (answer === "granted" ? start() : say("lvDenied")), () => say("lvDenied"));
}

/* ---------- "Will it fit here?": a see-through box at a piece's size, on the real floor ---------- */
/** Opens the camera with a box of `size` ({ w, d, h } in cm). Resolves with { raw, placed }, or null when cancelled. */
export async function tryBox(size) {
  const raw = await openCamera("box", { size });
  return raw && { raw, placed: placedBox(raw) };
}

/**
 * The answer: fits here, doesn't fit here, or fits but stands where a door opens. `piece` is { name, size, price? }.
 * `add` ({ label, run }) puts the piece in the open room, and `find` shows furniture no bigger than the box; each is
 * offered only when it applies and the box fits.
 */
export function reviewBox({ raw, placed, piece, add = null, find = null, debug = false, toast = () => {}, onAgain }) {
  const { hits, walls, fits } = placed;
  const door = fits && hits.doors.length > 0;
  const [cls, word, note] = !fits ? ["big", "bxNoFit", "bxNoFitNote"] : door ? ["tight", "bxDoor", "bxDoorNote"] : ["", "bxFits", walls ? "bxFitsNote" : "bxNoWalls"];
  const { card, close } = sheet(t("bxTitle"), `<h2>${t("bxTitle")}</h2>
    <p class="bx-piece"><b dir="auto">${esc(piece.name)}</b><span class="num">${esc(piece.size)}</span>${piece.price ? `<span class="price num">${esc(piece.price)}</span>` : ""}</p>
    <p class="bx-answer"><span class="fit ${cls}">${t(word)}</span></p>
    <p class="fine">${t(note)}</p>
    ${fits && add ? `<button class="btn primary big" type="button" data-add>${esc(add.label)}</button>` : ""}
    ${fits && find ? `<button class="btn primary big" type="button" data-find>${esc(find.label)}</button>` : ""}
    <button class="btn big" type="button" data-again>${t("bxAgain")}</button>
    <button class="linkbtn" type="button" data-cancel>${t("close")}</button>
    ${debug ? `<button class="linkbtn" type="button" data-details>${t("nsDetails")}</button>` : ""}`, () => close());
  const $ = (s) => card.querySelector(s);
  if ($("[data-add]")) $("[data-add]").onclick = () => { close(); add.run(); };
  if ($("[data-find]")) $("[data-find]").onclick = () => { close(); find.run(); };
  $("[data-again]").onclick = () => { close(); onAgain(); };
  $("[data-cancel]").onclick = () => close();
  if (debug) $("[data-details]").onclick = () => copyDetails(card, { raw, placed }, toast);
  ($("[data-add]") || $("[data-find]") || $("[data-again]")).focus();
}

/* ---------- "Step inside": walking through the room with the phone (docs/NEXT-MODELS-AND-FEATURES.md, item 10) ---------- */

/** An SVG as a PNG, base64 without the data: prefix, or null if it can't be drawn. */
async function pngOf(svg) {
  try {
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth * 2; c.height = img.naturalHeight * 2; // sharp on a phone's screen
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png").split(",")[1];
  } catch { return null; }
}

/** A CSS colour as sRGB 0 to 1, for the iPhone. */
const rgb = (css) => { const c = new THREE.Color(css || "#e9e5de"); return [c.r, c.g, c.b].map((v) => Math.round(v * 1000) / 1000); };

/** Opens the walk. Resolves when it's closed; rejects with a sentence to show. */
async function walkIn({ room, pieces, colours }) {
  // No waiting before it opens: Chrome only starts AR straight from a tap. The button only shows once
  // measureModes() has found the camera, so the engine is known by now.
  if (!engine) throw new Error(t("msUnavailable"));
  const L = { ...labels("walk"), cancel: t("wClose") };
  try {
    if (engine.web) {
      await xrWalk({ room, pieces, colours, labels: L });
    } else {
      // SceneKit can't read three.js: the room goes across as plain meshes (meshpack.js), built with it.
      if (!(await needThree())) throw new Error(t("need3dNet"));
      const shell = roomShell(room, { ink: colours.ink, ground: colours.ground });
      shell.ceiling.visible = true; // you're inside it
      const parts = [{ u: null, object: shell.group }, ...roomPieces(room, colours).map(({ it, group }) => ({ u: it.u, object: group }))];
      const packed = packRoom(parts);
      for (const { object } of parts) object.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
      const map = mapCard(room, 112), mapPng = await pngOf(map.svg);
      await engine.measure({ mode: "walk", labels: L, room: {
        ...packed, pieces, start: startSpot(room), outline: roomPoly(room), hold: HOLD, sky: rgb(colours.sky),
        ...(mapPng && { map: mapPng, mapFrame: map.frame }),
      } });
    }
  } catch (e) {
    const msg = e && typeof e === "object" ? e.message : String(e ?? "");
    if (msg === "cancelled" || (e && e.code === "cancelled")) return; // closing it is how it ends
    throw new Error(msg || t("msUnknown"));
  }
}

/**
 * "Step inside": walk through the planned room with the phone, as in VR. A sheet says what happens and to find a
 * clear space; then the room is all round you at its real size, starting at its door. pieces: { u: [name, line] },
 * said when the phone points at one; colours: { accent, bad, ink, ground, sky } from the CSS.
 */
export function stepInside({ room, pieces, colours, toast = () => {} }) {
  const { card, close } = sheet(t("wTitle"), `<h2>${t("wTitle")}</h2>
    <p>${t("wIntro")}</p>
    <p class="fine">${t("wSpace")}</p>
    <p class="fine">${t("wShort")}</p>
    <button class="btn primary big" type="button" data-open>${t("wStart")}</button>
    <button class="linkbtn" type="button" data-cancel>${t("scCancel")}</button>`, () => close());
  const $ = (s) => card.querySelector(s);
  $("[data-cancel]").onclick = () => close();
  let busy = false;
  // It has to open from this tap: Chrome only starts AR from one.
  $("[data-open]").onclick = async () => {
    if (busy) return;
    busy = true;
    try {
      const run = walkIn({ room, pieces, colours });
      close();
      await run;
    } catch (e) { toast(t("wFailed", { msg: e.message })); } finally { busy = false; }
  };
  $("[data-open]").focus();
}
