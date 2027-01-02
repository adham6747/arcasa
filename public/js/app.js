import { CAT, STYLES, CATS, CATALOG, colorOption, OWN, OWN_LIMITS, ownProduct } from "./catalog.js";
import { rectOf, issues, freeSpot, catFit, fitsGap, fitsUnder, similar, uid, ROOM_TYPES, roomType, prodOf, shapeOf, sideOf, footprintOf, lCorners, turnPoint, isShaped, wallsOf, roomPoly, normRot, isQuarter, turnTo, polyArea, openingSeg, offsetPoly, floorArea, ENTRANCE } from "./geometry.js";
import { deliveryIssue } from "./delivery.js";
import { sampleHome } from "./sample.js";
import { api, session, LS, publicOrigin, isNativeApp } from "./api.js";
import { repo, createSaver, signedIn, unsaved, guestHomes, GUEST, cacheHome, cachedHome } from "./homes.js";
import { t, count, AED, cm, m2, num, fmtDate, pName, styleName, catName, colourName, roomTypeName, retailer, issueText, applyStatic, setLang, lang, isAr } from "./i18n.js";
import { openScanner } from "./scanner.js";
import { canRoomPlan, runRoomPlan, reviewScan, reviewRescan, reviewNoRoom, debugOn } from "./nativescan.js";
import { canMeasure, setUpMeasure, tapRoom, reviewTapped, tryBox, reviewBox, measureDoor, measureRound, measureModes, measuringInBrowser, stepInside, canAutoScan, autoScan, saveScanFile } from "./measuretools.js";
import { copyPiece, applyRescan } from "./roomplan.js";
import { onTextureLoad } from "./models.js";
import { openFinish } from "./finishdlg.js";
import { MAX_PHOTO } from "./finish.js";
import { sfx, soundOn, setSound } from "./sounds.js";
import { previewImg } from "./preview.js";
import { IDEAS, ideaRoom } from "./ideas.js";
import { lin, prepareRenderer, addLights, environmentFor } from "./look.js";
import { startSpot, keepInside, walkPath, lookDir, lookBy, walkFov, walkTime, ease, eyeHeight } from "./walk.js";
import { roomPieces, placePiece, roomShell } from "./room3d.js";
import { brandLines } from "./brand.js";
import { routePath, parseRoute } from "./route.js";
import { fitReport, roomReport, roomOrigin, scanAccuracy } from "./fitwhy.js";
import { startTheme, setTheme, themeChoice, resolveTheme } from "./theme.js";
import { needThree } from "./three-load.js";

const $ = (s) => document.querySelector(s);
// The iPhone app never zooms the page itself. The website keeps pinch to zoom, for anyone who needs bigger text.
if (isNativeApp) $('meta[name="viewport"]').content += ", maximum-scale=1, user-scalable=no";
applyStatic();
startTheme();
document.querySelectorAll("[data-setlang]").forEach((b) => (b.onclick = () => setLang(isAr ? "en" : "ar")));
if (isAr) $("#mName").value = t("defaultRoom");
const typeOptions = (sel) => Object.entries(ROOM_TYPES).map(([k, v]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${roomTypeName(k, v)}</option>`).join("");
// Adding a room: picking its type names it too, until a name has been typed.
let nameTyped = false;
$("#mType").innerHTML = typeOptions("bedroom");
$("#mName").addEventListener("input", () => (nameTyped = true));
$("#mType").addEventListener("change", (e) => { const k = e.target.value; if (!nameTyped && k !== "other") $("#mName").value = roomTypeName(k, ROOM_TYPES[k]); });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ============ state ============ */
const U = {
  home: null, active: null, sel: null, mode: "2d", mtab: "rooms",
  walk: false, // in 3D: walking through the room at eye height, instead of turning it from above
  canWalk: false, // this phone can walk you through the room as you walk with it ("Step inside": the iPhone app, or Chrome on Android)
  filters: { shape: "all", ...LS.get("arcasa.filters", { style: "all", cat: "all", budget: 0, fitOnly: false }) },
  save: { timer: null, edited: false, lost: false }, // edited: the open home has unsaved edits; lost: nor could this device keep them
  confirm: null,
  pick: {}, // catalog colour picked on a card before placing, by piece id
};
const room = () => (U.home ? U.home.rooms.find((r) => r.id === U.active) || U.home.rooms[0] || null : null);

/* ============ autosave ============ */
function setSaveState(state, text) {
  const el = $("#saveState");
  el.className = "pill " + state;
  el.textContent = text;
}
function scheduleSave() {
  if (!U.home) return;
  U.save.edited = true;
  setSaveState("saving", t("saving"));
  clearTimeout(U.save.timer);
  U.save.timer = setTimeout(doSave, 700);
}
/** Saves the open home if it has unsaved edits. Resolves when every save is done. */
function doSave() {
  clearTimeout(U.save.timer);
  if (U.home && U.save.edited) { U.save.edited = false; saver.save(U.home); }
  return saver.idle();
}
// A save can finish after its home was closed, so only the open home's status changes, and not while newer edits wait.
const saver = createSaver({
  onSaved(h, copied) {
    if (copied) toast(t("keptBoth", { name: h.name }), 8000);
    if (h !== U.home) return;
    U.save.lost = false;
    if (copied) { LS.set("arcasa.lastHome", h.id); $("#homeName").value = h.name; fitName(); renderShareBox(); }
    if (!U.save.edited) setSaveState("", signedIn() ? t("saved") : t("savedDevice"));
  },
  onFailed(h, e, kept) {
    const [state, label, note] = !kept ? ["error", "notSaved", e.status ? e.message : t("storageFull")]
      : e.offline ? ["offline", "offlineSaved"]
      : e.status === 401 ? ["error", "signInToSave", t("sessionEndedSync")]
      : ["error", "notSaved", e.message];
    if (note) toast(note);
    if (h !== U.home) return;
    U.save.lost = !kept;
    if (!U.save.edited) setSaveState(state, t(label));
    U.save.edited = true; // the next edit, leaving, or coming back online tries again
  },
});
window.addEventListener("online", doSave);
const commit = () => { scheduleSave(); renderEditor(); };

/* ============ views ============ */
function show(id) {
  for (const v of ["authView", "homesView", "editorView", "shareView"]) $("#" + v).hidden = v !== id;
  $("#sheet").hidden = true;
  window.scrollTo(0, 0);
}

/* ---------- the address: Back steps back through the app, and a refresh opens the same screen ----------
   Each home, room and tab has an address (route.js). Going to another one adds a step to the browser's history, and
   Back and Forward come back through popstate. An open dialog or the layout sheet adds a step too, so Back closes it
   first; closed any other way, its step is taken away again. Each step records its place (n) and the place of the
   homes list the visit to this home began from (homes), so the app's own back arrow rewinds to that list.
   history.back() finishes later, so address changes made meanwhile wait for it (settled). */
const H = { off: false, skip: 0, after: null, later: [], open: [], t: 0, ov: 0 };
if ("scrollRestoration" in history) history.scrollRestoration = "manual"; // each screen sets its own scroll
const step = () => { const s = history.state && history.state.arcasa ? history.state : {}; return { arcasa: 1, n: s.n | 0, homes: typeof s.homes === "number" ? s.homes : -1, dlgs: Array.isArray(s.dlgs) ? s.dlgs : [] }; };
/** The screen you're on, as route.js names it. */
function here() {
  if (!U.home || $("#editorView").hidden) return { view: "start" };
  const r = room();
  return { view: "home", id: U.home.id, room: r ? r.id : null, tab: U.mtab || "rooms" };
}
function settled(fn) { if (H.skip || H.after) H.later.push(fn); else fn(); }
function flushLater() { for (const fn of H.later.splice(0)) fn(); }
/** Takes away the step on top; the popstate it causes is ours, not a Back to act on. */
function stepBack() {
  H.skip++; history.back();
  clearTimeout(H.t); H.t = setTimeout(() => { if (H.skip) { H.skip = 0; if (!H.after) flushLater(); } }, 1000); // in case it never comes
}
/** The dialogs and the layout sheet: each open one has a step in the history. */
const overlayKey = (el) => el.id || (el.id = "overlay" + ++H.ov);
const openOverlays = () => [...document.querySelectorAll("dialog[open]"), ...($("#sheet").hidden ? [] : [$("#sheet")])].map(overlayKey);
function reconcile() {
  if (H.off) return;
  const now = openOverlays();
  for (const k of H.open.filter((k) => !now.includes(k))) { // closed here, with its step still in the history: take it away
    H.open = H.open.filter((x) => x !== k);
    if (step().dlgs.includes(k)) stepBack();
  }
  for (const k of now.filter((k) => !H.open.includes(k))) {
    H.open.push(k);
    const dlgs = [...H.open];
    settled(() => { const s = step(); history.pushState({ ...s, n: s.n + 1, dlgs }, "", location.href); });
  }
}
new MutationObserver((list) => { if (list.some((m) => m.target.tagName === "DIALOG" || m.target.id === "sheet")) reconcile(); })
  .observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open", "hidden"] });
/** Puts the screen you're on in the address bar: as a new step ("push") or in place of this one ("replace"). */
function syncRoute(mode = "push") {
  if (H.off || resetToken) return; // share and reset links keep their own addresses
  reconcile(); // a dialog closed just now gives its step back first
  const r = here(), path = routePath(r);
  settled(() => {
    const s = step(), from = parseRoute(location.pathname).view, url = path + location.search;
    if (path === location.pathname && history.state && history.state.arcasa) return;
    if (mode === "push" && r.view === "home" && path !== location.pathname) history.pushState({ arcasa: 1, n: s.n + 1, homes: from === "start" ? s.n : s.homes, dlgs: [] }, "", url);
    else history.replaceState({ ...s, homes: r.view === "home" && from === "home" ? s.homes : -1 }, "", url);
  });
}
/** Back to your homes from a home: rewinds the history to where this visit began, so Back from the list leaves. */
function toStart() {
  settled(() => {
    const s = step(), to = s.homes >= 0 ? s.homes : 0;
    const land = () => { history.replaceState({ arcasa: 1, n: to, homes: -1, dlgs: [] }, "", "/" + location.search); showStart(); };
    if (H.off || s.n <= to) return land();
    H.after = land;
    setTimeout(() => { if (H.after === land) { H.after = null; land(); flushLater(); } }, 1000);
    history.go(to - s.n);
  });
}
const showStart = () => (signedIn() || LS.get("arcasa.guest", false) ? openHomes() : showAuth());
/** Leaves the open home: saves it, and asks first when its changes couldn't be kept. False means stay. */
async function leaveHome() {
  if (!U.home) return true;
  const saving = doSave();
  if (!signedIn()) await saving; // only this device has a guest's home, and storing it is instant
  if (U.save.lost && !confirm(t("leaveUnsaved"))) return false;
  U.home = null; U.save.lost = false; LS.del("arcasa.lastHome");
  return true;
}
/** Opens the screen an address names: Back, Forward, or a link. */
async function goTo(r) {
  if (r.view === "home" && U.home && U.home.id === r.id && !$("#editorView").hidden) {
    if (r.room && U.home.rooms.some((x) => x.id === r.room)) U.active = r.room;
    U.sel = null; setMTab(r.tab, null); renderEditor(); window.scrollTo(0, 0);
    return;
  }
  if (!(await leaveHome())) return syncRoute("push"); // staying: this home goes back in the address
  if (r.view === "home" && (signedIn() || LS.get("arcasa.guest", false))) return openHome(r.id, null, { room: r.room, tab: r.tab, nav: "replace" });
  showStart();
}
window.addEventListener("popstate", () => {
  if (H.off) return;
  if (H.skip) { H.skip--; if (!H.skip && !H.after) flushLater(); return; }
  if (H.after) { const land = H.after; H.after = null; land(); flushLater(); return; }
  const want = step().dlgs; // Back closes what this step didn't have open
  for (const k of [...H.open].reverse()) {
    if (want.includes(k)) continue;
    H.open = H.open.filter((x) => x !== k);
    const el = document.getElementById(k);
    if (el && el.tagName === "DIALOG") el.close(); else if (el) el.hidden = true;
  }
  const r = parseRoute(location.pathname);
  if (routePath(r) !== routePath(here())) goTo(r);
});
let tt;
function toast(m, ms = 3200) { const t = $("#toast"); t.hidden = true; void t.offsetWidth; t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), ms); }
const icon = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const loader = (text) => `<div class="loading"><span class="loaddot" aria-hidden="true"></span>${esc(text)}</div>`;
const attention = (n) => (n === 1 ? t("needsAttention1") : t("needAttention", { pieces: count(n, "piece") }));
const FIT = { fits: ["fit", t("fits")], tight: ["fit tight", t("tight")], big: ["fit big", t("big")] };
/** A placed piece's word: fits, tight, or doesn't fit. */
const PLACED = { fits: ["fit", t("fits")], tight: ["fit tight", t("tightShort")], big: ["fit big", t("doesntFit")] };
/** A fit badge, a button that opens why it says what it says. */
const fitBtn = (cls, label, what, style = "") => `<button class="${cls}" type="button" data-fit="${esc(what)}"${style ? ` style="${style}"` : ""} aria-haspopup="dialog" aria-label="${esc(t("fitWhyAria", { fit: label }))}">${esc(label)}</button>`;

/* ---------- motion (docs/ANIMATIONS.md): transform and opacity, one curve, and no moves under reduced motion ---------- */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.16,1,.3,1)";
/** A screen change someone tapped for: a 320 ms cross-fade where the browser has view transitions, at once elsewhere.
    Only for taps: the update runs a frame later, so code that measures right after a switch can't use it. */
function crossFade(update) {
  if (!document.startViewTransition || calm() || document.visibilityState !== "visible") return update();
  const html = document.documentElement;
  html.classList.add("vt-tab"); // the tab bar stays put, so its dot can slide
  document.startViewTransition(update).finished.finally(() => html.classList.remove("vt-tab"));
}
/** The list's count when a piece goes in: 1 to 1.2 to 1 in 200 ms. */
const bump = (el) => { if (el && el.animate && !calm()) el.animate([{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 200, easing: EASE }); };
/** Pictures still on their way fade in when they arrive (200 ms); ones already there just show. */
function fadeInImages(root) {
  for (const img of root.querySelectorAll("img")) {
    if (img.complete) continue;
    img.classList.add("arriving");
    const done = () => img.classList.remove("arriving");
    img.addEventListener("load", done, { once: true }); img.addEventListener("error", done, { once: true });
  }
}
/* A piece's moments on the plan: lifted while dragged, settling when dropped or placed, and its outline pulsing twice
   when it stops fitting. The plan is redrawn on every move, so each moment is stamped with its start and drawn again
   with a negative delay: it carries on where it was instead of starting over. */
const FX = { lift: null, land: null, place: null, pulse: new Map(), fit: new Map(), word: new Map() };
const since = (m, u) => (m && m.u === u ? performance.now() - m.t : Infinity);
function pieceFx(u, bad) {
  const now = performance.now();
  // Mid-drag the check waits: pieces the dragged one passes over don't pulse, only what it's dropped onto.
  if (!FX.lift) {
    const was = FX.fit.get(u);
    FX.fit.set(u, bad);
    if (bad && !FX.pulse.has(u) && (was === false || since(FX.place, u) < 200)) FX.pulse.set(u, now);
  }
  let cls = "", delay = 0;
  if (FX.lift === u) cls = " lift";
  else if (since(FX.land, u) < 200) { cls = " land"; delay = since(FX.land, u); }
  else if (since(FX.place, u) < 200) { cls = " fresh"; delay = since(FX.place, u); }
  const p0 = FX.pulse.get(u), pulse = p0 === undefined ? -1 : now - p0;
  if (pulse >= 600) FX.pulse.delete(u);
  return { cls, delay: Math.round(delay), pulse: pulse >= 0 && pulse < 600 ? Math.round(pulse) : -1 };
}
/** The fit word when a piece's fit changes, or it has just been placed: the tick draws, tight nudges, too big pulses. */
function wordFx(u, status) {
  const now = performance.now(), w = FX.word.get(u);
  if (!w || w.s !== status) FX.word.set(u, { s: status, t: w || since(FX.place, u) < 300 ? now : -Infinity });
  const age = now - FX.word.get(u).t;
  return age < 250 ? { cls: " now", style: `--fxd:-${Math.round(age)}ms` } : { cls: "", style: "" };
}
/** A placed piece's colour: matched from a photo, or the catalog's. */
const colorOf = (it) => { const p = prodOf(it); return it.finish && /^#[0-9a-f]{6}$/i.test(it.finish.color) ? it.finish.color : p ? p.color : "#888888"; };
/** The catalog colour a placed piece is in ({ name, hex }), or null: a piece with one colour, or one in a photo's colour. */
const optionOf = (it) => { const p = prodOf(it); return p && p.colors && !(it.finish && it.finish.tex) ? colorOption(p, it.finish ? it.finish.color : p.color) : null; };
/** A placed piece as it looks: its product in its finish colour, with an L's side as placed. */
const lookOf = (it) => { const p = prodOf(it); return p && { ...p, color: colorOf(it), ...(p.shape === "L" && { side: sideOf(p, it) }) }; };
/** "Round", "Oval", "L-shape" or "Box". */
const shapeName = (p) => (shapeOf(p) === "round" ? t(Math.abs(p.w - p.d) < 3 ? "shapeRound" : "shapeOval") : shapeOf(p) === "L" ? t("shapeL") : t("shapeBox"));
const isCircle = (p) => shapeOf(p) === "round" && Math.abs(p.w - p.d) < 3;
/** A piece's size as people say it: "Ø 90 cm · 40 cm high" for a circle, "260 × 170 × 80 cm" otherwise. */
const sizeText = (p) => (isCircle(p) ? t("sizeRound", { d: p.w, h: p.h }) : `${p.w} × ${p.d} × ${cm(p.h)}`);
/** The floor a piece takes: "Ø 90 cm" or "260 × 170 cm" (w and d as placed, when given). */
const sizeFoot = (p, w = p.w, d = p.d) => (isCircle(p) ? `Ø ${cm(p.w)}` : `${w} × ${cm(d)}`);

/* ---------- drawing a piece's shape ----------
   Every drawing (the plan, thumbnails, catalog tiles, the scan-complete room) uses the same shapes as the fit check. */
const r1 = (v) => Math.round(v * 10) / 10;
/** A closed path through pts with each corner rounded by up to r. */
function roundPath(pts, r) {
  const n = pts.length; let d = "";
  for (let i = 0; i < n; i++) {
    const [px, py] = pts[(i + n - 1) % n], [x, y] = pts[i], [nx, ny] = pts[(i + 1) % n];
    const l1 = Math.hypot(x - px, y - py) || 1, l2 = Math.hypot(nx - x, ny - y) || 1, k = Math.min(r, l1 / 2, l2 / 2);
    d += `${i ? "L" : "M"}${r1(x + ((px - x) / l1) * k)} ${r1(y + ((py - y) / l1) * k)}Q${r1(x)} ${r1(y)} ${r1(x + ((nx - x) / l2) * k)} ${r1(y + ((ny - y) / l2) * k)}`;
  }
  return d + "Z";
}
/** How round a piece's corners are drawn: a fifth of its narrowest part, at most 14 cm. */
const cornerOf = (p, a) => Math.min(14, (shapeOf(p) === "L" ? Math.min(p.seat, p.arm) : Math.min(a.w, a.d)) / 5);
/** The SVG element for piece p placed at pos ({ x, y, rot, flip }), with extra attributes. */
function shapeEl(p, pos, attrs = "", radius) {
  const f = footprintOf(p, pos), a = f.box, rad = radius ?? cornerOf(p, f.polys ? p : a);
  if (f.ell) return `<ellipse cx="${r1(f.ell.cx)}" cy="${r1(f.ell.cy)}" rx="${r1(f.ell.rx)}" ry="${r1(f.ell.ry)}" ${attrs}/>`;
  // Turned off the quarter turns: an oval is drawn through its corners, a box with its corners rounded.
  if (f.polys && f.kind === "round") return `<path d="${polyPath(f.polys[0])}" ${attrs}/>`;
  if (f.polys && f.kind === "box") return `<path d="${roundPath(f.polys[0], rad)}" ${attrs}/>`;
  if (f.kind === "L") {
    const pts = lCorners(p, f.side).map(([x, y]) => { const [X, Y] = turnPoint(x, y, p.w, p.d, pos.rot); return [X + a.x, Y + a.y]; });
    return `<path d="${roundPath(pts, rad)}" ${attrs}/>`;
  }
  return `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="${r1(rad)}" ${attrs}/>`;
}
/** Where a label can sit on a piece turned off the quarter turns: a level box round the middle of its main part. */
function angledLabelBox(p, f, rot) {
  const Q = f.polys[0], cx = Q.reduce((n, q) => n + q[0], 0) / Q.length, cy = Q.reduce((n, q) => n + q[1], 0) / Q.length;
  const th = (normRot(rot) * Math.PI) / 180, c = Math.abs(Math.cos(th)) || 1e-9, sn = Math.abs(Math.sin(th)) || 1e-9;
  const w = p.w, d = shapeOf(p) === "L" ? p.seat : p.d, k = shapeOf(p) === "round" ? 0.7 : 1;
  // The level line through the middle, and the upright one, both clipped by the turned part.
  const across = Math.min(w / c, d / sn) * 0.8 * k, up = Math.min(d / c, w / sn) * 0.55 * k;
  return { x: cx - across / 2, y: cy - up / 2, w: across, d: up };
}
/** The twist handle on the selected piece: a blue knob off its front edge, or its back when the front is out of view. */
function turnHandle(r, it, p, u) {
  const a = rectOf(it), cx = a.x + a.w / 2, cy = a.y + a.d / 2, th = (normRot(it.rot) * Math.PI) / 180;
  const fx = Math.sin(th), fy = Math.cos(th), reach = p.d / 2 + u * 3.2;
  const inView = (x, y) => x > -u * 2 && y > -u * 2 && x < r.w + u * 2 && y < r.d + u * 2;
  let hx = cx + fx * reach, hy = cy + fy * reach, ex = cx + fx * (p.d / 2), ey = cy + fy * (p.d / 2);
  if (!inView(hx, hy)) { hx = cx - fx * reach; hy = cy - fy * reach; ex = cx - fx * (p.d / 2); ey = cy - fy * (p.d / 2); }
  const R = u * 1.35, ic = u * 1.5;
  return `<g class="turnh" data-turn="1" role="presentation"><line x1="${r1(ex)}" y1="${r1(ey)}" x2="${r1(hx)}" y2="${r1(hy)}" stroke="var(--blue)" stroke-width="${r1(u * 0.18)}" stroke-dasharray="${r1(u * 0.4)} ${r1(u * 0.3)}"/>`
    + `<circle cx="${r1(hx)}" cy="${r1(hy)}" r="${r1(u * 2.2)}" fill="transparent"/>`
    + `<circle cx="${r1(hx)}" cy="${r1(hy)}" r="${r1(R)}" fill="var(--blue)" stroke="var(--sheet)" stroke-width="${r1(u * 0.18)}"/>`
    + `<use href="#i-rotate" x="${r1(hx - ic / 2)}" y="${r1(hy - ic / 2)}" width="${r1(ic)}" height="${r1(ic)}" fill="none" stroke="var(--on-blue)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
/** A turn snapped to 15° steps, or to lie along one of the room's walls when it's within 4° of one. */
function snapTurn(r, deg) {
  const d = normRot(deg), dist = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
  // A piece lies along a wall when its width runs the wall's way: the wall's direction, turned to a piece angle.
  const along = isShaped(r) ? wallsOf(r).flatMap((wl) => { const k = normRot((-Math.atan2(wl.uy, wl.ux) * 180) / Math.PI); return [k, normRot(k + 180)]; }) : [];
  const near = along.filter((k) => dist(k, d) <= 4).sort((a, b) => dist(a, d) - dist(b, d))[0];
  return near ?? normRot(Math.round(d / 15) * 15);
}
/** Dots every 50 cm across a w x d floor, drawn as one path (a dot is a zero-length round-capped line). */
const dotGrid = (w, d, x0 = 0, y0 = 0, step = 50) => { let p = ""; for (let y = y0; y <= y0 + d + 0.1; y += step) for (let x = x0; x <= x0 + w + 0.1; x += step) p += `M${r1(x)} ${r1(y)}h0`; return p; };
/* A scanned room's real shape (geometry.js isShaped): its outline as a path, and a door drawn on any wall. */
const polyPath = (P) => "M" + P.map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L") + "Z";
/** A door's leaf and swing, as on a rectangle's plan: hinged at the opening's first end, swinging into the room. */
function doorArc(sg) {
  const w = sg.w, sweep = sg.ux * sg.ny - sg.uy * sg.nx > 0 ? 0 : 1;
  return `M${r1(sg.x1)} ${r1(sg.y1)}L${r1(sg.x1 + sg.nx * w)} ${r1(sg.y1 + sg.ny * w)}A${w} ${w} 0 0 ${sweep} ${r1(sg.x2)} ${r1(sg.y2)}`;
}
/** A strip across a wall at an opening, from a cm outside the room's edge to b cm inside it. */
const openingBand = (sg, a, b) => polyPath([[sg.x1 + sg.nx * a, sg.y1 + sg.ny * a], [sg.x2 + sg.nx * a, sg.y2 + sg.ny * a], [sg.x2 + sg.nx * b, sg.y2 + sg.ny * b], [sg.x1 + sg.nx * b, sg.y1 + sg.ny * b]]);
/** A shaped room's walls, windows, doors and the length of each wall, drawn the way planMarkup draws a rectangle's. */
function shapedWalls(r, fs, minU) {
  const P = r.outline, wt = 12, F = Math.max(fs * 0.9, minU * 1.1);
  let s = `<path d="${polyPath(offsetPoly(P, wt))}${polyPath(P)}" fill="var(--wall)" fill-rule="evenodd"/>`;
  for (const wn of r.windows) {
    const sg = openingSeg(r, wn); if (!sg) continue;
    s += `<path d="${openingBand(sg, -wt / 2 - 1, wt / 2 + 1)}" fill="var(--floor)" stroke="var(--window)" stroke-width="2"/><line x1="${r1(sg.x1)}" y1="${r1(sg.y1)}" x2="${r1(sg.x2)}" y2="${r1(sg.y2)}" stroke="var(--window)" stroke-width="2"/>`;
  }
  for (const dr of r.doors) {
    const sg = openingSeg(r, dr); if (!sg) continue;
    s += `<path d="${openingBand(sg, -wt / 2 - 1, wt / 2 + 1)}" fill="var(--floor)"/><path d="${doorArc(sg)}" fill="none" stroke="var(--door)" stroke-width="2" stroke-dasharray="6 5"/>`;
  }
  // Each wall's length outside it, reading along the wall: never upside down, and up the page on an upright wall, as plans
  // are read. Walls too short for it go unlabelled.
  for (const wl of wallsOf(r)) {
    const txt = cm(Math.round(wl.len));
    if (txt.length * F * 0.62 > wl.len * 0.9) continue;
    const off = wt + F * 0.9, x = (wl.x1 + wl.x2) / 2 - wl.nx * off, y = (wl.y1 + wl.y2) / 2 - wl.ny * off;
    let deg = (Math.atan2(wl.uy, wl.ux) * 180) / Math.PI;
    if (deg >= 89.5) deg -= 180; else if (deg < -90.5) deg += 180;
    s += `<text transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(deg)})" text-anchor="middle" dominant-baseline="middle" font-family="Alexandria, sans-serif" font-weight="500" font-size="${r1(F)}" fill="var(--ink-2)">${txt}</text>`;
  }
  return s;
}
/** Colour swatches for a piece that comes in several; `on` is the hex shown as chosen. */
const swatches = (p, on, attr) => `<div class="swatches" role="group" aria-label="${esc(t("coloursFor", { name: pName(p) }))}">${p.colors.map((c) => `<button class="swatch" type="button" ${attr}="${p.id}|${c.hex}" aria-pressed="${c.hex === on}" aria-label="${esc(colourName(c.name))}" title="${esc(colourName(c.name))}"><i style="background:${c.hex}"></i></button>`).join("")}</div>`;
/** Photo textures held by a home, not counting the piece `except`. */
const photoCount = (home, except) => home.rooms.reduce((n, r) => n + r.items.filter((i) => i.u !== except && i.finish && i.finish.tex).length, 0);

/* A piece's top-down footprint, drawn to its real proportions in the plan's line language.
   Tiles share one scale (0.5 units per cm) so a sofa reads bigger than a chair; small swatches fit their box. */
function footprint(p, { tile = false } = {}) {
  const W = tile ? 200 : 30, H = tile ? 118 : 30;
  const s = tile ? Math.min(0.5, (W - 24) / p.w, (H - 30) / p.d) : 24 / Math.max(p.w, p.d);
  const w = p.w * s, d = p.d * s, x = (W - w) / 2, y = tile ? (H - d) / 2 + 8 : (H - d) / 2;
  // The floor's dots line up with the piece's own corner, 50 cm apart at the tile's scale.
  const step = 50 * s, dots = tile ? `<path class="fp-dots" d="${dotGrid(W + step, H + step, (x % step) - step, (y % step) - step, step)}" stroke-width="${Math.max(2.2, step * 0.12)}"/>` : "";
  const piece = shapeEl(p, { x: 0, y: 0, rot: 0 }, `fill="${p.color}" ${p.cat === "rug" ? 'fill-opacity=".55"' : ""} stroke="var(--wall)" stroke-opacity=".35" stroke-width="${tile ? 1.2 : 0.8}" vector-effect="non-scaling-stroke"`);
  return `<svg class="fp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${dots}<g transform="translate(${r1(x)} ${r1(y)}) scale(${s})">${piece}</g></svg>`;
}
// A small swatch: the 3D render of the piece once it is drawn, its footprint until then.
const fpSwatch = (p) => `<span class="sw fpw">${footprint(p)}${previewImg(p)}</span>`;

/* Rooms of a home side by side at one scale, bottom-aligned, for the homes list. */
function homeThumb(home) {
  if (!home || !home.rooms || !home.rooms.length) return `<svg viewBox="0 0 24 24" class="ic" style="width:40px;height:40px;color:var(--ink-2)" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7v9h-17z"/></svg>`;
  let x = 0; const gap = 60, t = 12, H = Math.max(...home.rooms.map((r) => r.d));
  const parts = home.rooms.map((r) => {
    const pieces = r.items.map((i) => { const p = prodOf(i); return p && p.cat !== "rug" ? shapeEl(p, i, `fill="var(--piece)"`, 8) : ""; }).join("");
    // A shaped room's wall is its outline drawn twice as thick and clipped to the floor, so it sits inside like a rectangle's.
    const cid = `ht-${home.id}-${esc(r.id)}`, P = isShaped(r) && polyPath(r.outline);
    const s = P ? `<g transform="translate(${x} ${H - r.d})"><clipPath id="${cid}"><path d="${P}"/></clipPath><path d="${P}" fill="var(--floor)"/>${pieces}<path d="${P}" fill="none" stroke="var(--wall)" stroke-width="${t * 2}" clip-path="url(#${cid})"/></g>`
      : `<g transform="translate(${x} ${H - r.d})"><rect width="${r.w}" height="${r.d}" fill="var(--floor)"/>${pieces}<rect x="${t / 2}" y="${t / 2}" width="${r.w - t}" height="${r.d - t}" fill="none" stroke="var(--wall)" stroke-width="${t}"/></g>`;
    x += r.w + gap; return s;
  });
  return `<svg viewBox="0 0 ${x - gap} ${H}" preserveAspectRatio="${isAr ? "xMaxYMax" : "xMinYMax"} meet" aria-hidden="true">${parts.join("")}</svg>`;
}
/* The key strip: every room of the home drawn to one shared scale, bottom-aligned, the current one in blue.
   Each room is a button that switches to it; a room too small to tap still gets a 44 px target. */
function keyStrip(el, H) {
  const rooms = U.home ? U.home.rooms : [];
  if (!rooms.length) { el.innerHTML = ""; return; }
  const gap = 12, avail = el.clientWidth || (el.parentElement && el.parentElement.clientWidth) || 320;
  const sumW = rooms.reduce((n, r) => n + r.w, 0), maxD = Math.max(...rooms.map((r) => r.d));
  const sc = Math.min(H / maxD, Math.max(0.02, (avail - gap * (rooms.length - 1) - 4) / sumW)), cur = room();
  el.innerHTML = rooms.map((r) => {
    const w = r.w * sc, d = r.d * sc, k = 1 / sc, wall = Math.max(1.5, Math.min(3.5, w / 36)) * k;
    const items = r.items.map((i) => { const p = prodOf(i); return p && p.cat !== "rug" ? shapeEl(p, i, 'class="kp"', 6) : ""; }).join("");
    return `<button class="kroom" type="button" data-room="${esc(r.id)}" aria-pressed="${!!cur && cur.id === r.id}" aria-label="${esc(t("roomAt", { room: r.name, size: `${r.w} × ${cm(r.d)}` }))}" title="${esc(r.name)}" style="width:${Math.max(44, Math.round(w))}px">
      <svg width="${r1(w)}" height="${r1(d)}" viewBox="0 0 ${r.w} ${r.d}" aria-hidden="true">${isShaped(r)
        ? `<clipPath id="kc${H}-${esc(r.id)}"><path d="${polyPath(r.outline)}"/></clipPath><path class="kf" d="${polyPath(r.outline)}"/>${items}<path class="kw" d="${polyPath(r.outline)}" stroke-width="${r1(wall * 2)}" clip-path="url(#kc${H}-${esc(r.id)})"/>`
        : `<rect class="kf" width="${r.w}" height="${r.d}"/>${items}<rect class="kw" x="${r1(wall / 2)}" y="${r1(wall / 2)}" width="${r1(r.w - wall)}" height="${r1(r.d - wall)}" stroke-width="${r1(wall)}"/>`}</svg>
      <span class="kl" dir="auto" aria-hidden="true">${esc(r.name)}</span></button>`;
  }).join("");
}
const roomCost = (r) => r.items.reduce((n, i) => n + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
/** The floor a room's furniture leaves free, in m². Rugs lie under other things, so they take none. */
function freeArea(r) {
  const used = r.items.reduce((n, i) => {
    const p = prodOf(i); if (!p || p.cat === "rug") return n;
    const f = footprintOf(p, i);
    return n + (f.ell ? Math.PI * f.ell.rx * f.ell.ry : f.polys ? f.polys.reduce((m, Q) => m + polyArea(Q), 0) : f.rects.reduce((m, q) => m + q.w * q.d, 0));
  }, 0);
  return Math.max(0, floorArea(r) - used) / 10000;
}

/* Scan complete: walls draw, furniture settles in, a blue rule runs. Resolves when it's done. */
function showBuilding(r) {
  const box = $("#buildOverlay"), svgEl = box.querySelector(".building-plan");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wt = Math.max(r.w, r.d) / 34, pad = wt * 2; // wall thickness in plan units
  const items = (r.items || []).filter((i) => prodOf(i));
  const shaped = isShaped(r);
  const doors = (r.doors || []).map((dr) => {
    if (shaped) { const sg = openingSeg(r, dr); return sg ? doorArc(sg) : ""; }
    const o = dr.off, w = dr.w;
    if (dr.wall === "S") return `M${o} ${r.d}L${o} ${r.d - w}A${w} ${w} 0 0 1 ${o + w} ${r.d}`;
    if (dr.wall === "N") return `M${o} 0L${o} ${w}A${w} ${w} 0 0 0 ${o + w} 0`;
    if (dr.wall === "W") return `M0 ${o}L${w} ${o}A${w} ${w} 0 0 1 0 ${o + w}`;
    return `M${r.w} ${o}L${r.w - w} ${o}A${w} ${w} 0 0 0 ${r.w} ${o + w}`;
  });
  svgEl.setAttribute("viewBox", `${-pad} ${-pad} ${r.w + 2 * pad} ${r.d + 2 * pad}`);
  const len = shaped ? wallsOf(r).reduce((n, wl) => n + wl.len, 0) : 2 * (r.w + r.d);
  svgEl.innerHTML = `${shaped ? `<path class="bp-floor" d="${polyPath(r.outline)}"/>` : `<rect class="bp-floor" width="${r.w}" height="${r.d}"/>`}
    ${doors.map((d) => `<path class="bp-open" d="${d}" stroke-width="${wt / 3}" stroke-dasharray="${wt} ${wt * .8}"/>`).join("")}
    ${items.map((i, n) => { const p = prodOf(i); return shapeEl(p, { ...i, rot: i.rot || 0 }, `class="bp-piece" style="animation-delay:${(1.05 + n * 0.14).toFixed(2)}s" fill="${p.color}" fill-opacity="${p.cat === "rug" ? 0.35 : 0.5}" stroke="var(--wall)" stroke-opacity=".5" stroke-width="${r1(wt / 6)}"`); }).join("")}
    ${shaped ? `<path class="bp-wall" d="${polyPath(r.outline)}"` : `<rect class="bp-wall" width="${r.w}" height="${r.d}"`} stroke-width="${wt}" style="--len:${Math.ceil(len) + 20}"/>`;
  $("#buildText").innerHTML = `${esc(t("settingUpRoom", { room: isAr ? r.name : r.name.toLowerCase() }))}<small>${r.w} × ${cm(r.d)}${items.length ? ` · ${esc(t("placing", { pieces: count(items.length, "piece") }))}` : ""}</small>`;
  box.classList.remove("leaving"); box.hidden = false;
  // Hold until the walls are drawn and the furniture has settled, longer when there is more of it; the blue rule runs that long.
  const hold = reduce ? 700 : Math.max(2800, 1500 + items.length * 140 + 700);
  box.style.setProperty("--hold", `${hold}ms`);
  const bar = box.querySelector(".buildbar i"); bar.style.animation = "none"; void bar.offsetWidth; bar.style.animation = "";
  sfx.build(items.length, hold / 1000, reduce);
  // Resolve first so the new room renders underneath, then fade the overlay away to reveal it.
  return new Promise((done) => setTimeout(() => {
    done();
    box.classList.add("leaving");
    setTimeout(() => { box.hidden = true; box.classList.remove("leaving"); }, reduce ? 0 : 420);
  }, hold));
}

/* ---------- who makes Arcasa: the footer and the About sheet (brand.js; an empty value hides its line) ---------- */
const BR = brandLines(lang);
const contactLinks = (cls) => (BR.email ? `<a class="${cls}" href="${esc(BR.mailto)}"><span dir="ltr">${esc(BR.email)}</span></a>` : "")
  + (BR.wa ? `<a class="${cls}" href="${esc(BR.wa)}" target="_blank" rel="noopener">${t("whatsApp")}</a>` : "");
const footerMarkup = () => `${BR.company ? `<p class="footwho">${esc([BR.company, BR.city].filter(Boolean).join(" · "))}</p>` : ""}
  <div class="footlinks">${contactLinks("footlink")}<button class="footlink" type="button" data-about>${t("about")}</button><a class="footlink" href="/privacy.html">${t("privacyShort")}</a></div>`;
document.querySelectorAll("[data-sitefoot]").forEach((f) => (f.innerHTML = footerMarkup()));
function openAbout() {
  const who = BR.company ? t(BR.city ? "aboutWho" : "aboutWhoNoCity", { company: BR.company, city: BR.city || "" }) : "";
  const contact = contactLinks("btn");
  $("#aboutBody").innerHTML = `${who ? `<p class="aboutwho">${esc(who)}</p>` : ""}<p>${t("aboutTool")}</p><p>${t("aboutBuy")}</p>
    <p class="fine">${t("sampleNote")}</p>
    ${contact ? `<div class="aboutcontact">${contact}</div>` : ""}
    <a class="linkbtn aboutpriv" href="/privacy.html">${t("privacy")}</a>`;
  $("#aboutDlg").showModal();
}
document.addEventListener("click", (e) => { if (e.target.closest("[data-about]")) openAbout(); });
$("#aboutClose").onclick = () => $("#aboutDlg").close();
$("#aboutDlg").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

/* ---------- auth ---------- */
// Modes: "in" (sign in), "up" (create account), "forgot" (ask for a reset link), "reset" (new password from a link).
let authMode = "in", resetToken = null;
function setAuthMode(m) {
  authMode = m;
  const tabs = m === "in" || m === "up", newPass = m === "up" || m === "reset";
  $("#authTabs").hidden = !tabs;
  $("#authHead").hidden = tabs;
  if (!tabs) {
    $("#authTitle").textContent = t(m === "forgot" ? "forgotTitle" : "newPassTitle");
    $("#authLede").textContent = t(m === "forgot" ? "forgotLede" : "newPassLede");
  }
  $("#tabIn").setAttribute("aria-pressed", m === "in");
  $("#tabUp").setAttribute("aria-pressed", m === "up");
  $("#nameField").hidden = m !== "up";
  $("#emailField").hidden = m === "reset";
  $("#passField").hidden = m === "forgot";
  $("#forgotBtn").hidden = m !== "in";
  $("#authBack").hidden = tabs;
  $("#guestBtn").hidden = !tabs;
  $("#wcSampleRow").hidden = !tabs;
  $("#passLabel").textContent = t(m === "reset" ? "newPassword" : "password");
  $("#aSubmit").textContent = t({ in: "signIn", up: "createAccount", forgot: "sendResetLink", reset: "saveNewPass" }[m]);
  $("#aPass").autocomplete = newPass ? "new-password" : "current-password";
  $("#aPass").placeholder = newPass ? t("passPh") : "";
  $("#aErr").textContent = "";
  $("#aOk").hidden = true;
}
$("#tabIn").onclick = () => setAuthMode("in");
$("#tabUp").onclick = () => setAuthMode("up");
$("#forgotBtn").onclick = () => { setAuthMode("forgot"); $("#aEmail").focus(); };
$("#authBack").onclick = () => {
  if (resetToken) { resetToken = null; history.replaceState(null, "", "/"); }
  setAuthMode("in");
};
/* Signing in is the quieter path: a line under the guest button that opens the form. The form opens by itself when
   it's what the visit is for: creating an account, a reset link, or a session that ended. */
function setAuthOpen(open) {
  $("#authCard").hidden = !open;
  $("#haveAcct").hidden = open;
  $("#authView").classList.toggle("signing", open); // the form's own button leads then, and the guest button steps back
}
$("#showSignIn").onclick = () => { setAuthOpen(true); setAuthMode("in"); $("#aEmail").focus(); };
function showAuth(mode = "in", open = mode !== "in") {
  show("authView"); setAuthMode(mode); setAuthOpen(open); syncRoute("replace");
  api("/health").then(() => ($("#serverState").textContent = ""), (e) => {
    $("#serverState").textContent = e.offline ? t("offlineTry") : t("serverDown");
  });
}
$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#aSubmit"); btn.disabled = true; $("#aErr").textContent = ""; $("#aOk").hidden = true;
  try {
    if (authMode === "forgot") {
      const email = $("#aEmail").value.trim();
      await api("/auth/forgot", { method: "POST", body: { email, lang: isAr ? "ar" : "en" } });
      $("#aOk").textContent = t("resetSent", { email: "\u2068" + email + "\u2069" }); // isolated, so it reads right in Arabic
      $("#aOk").hidden = false;
      return;
    }
    if (authMode === "reset") {
      const res = await api("/auth/reset", { method: "POST", body: { token: resetToken, password: $("#aPass").value } });
      session.set({ token: res.token, user: res.user });
      LS.del("arcasa.guest");
      $("#aPass").value = "";
      resetToken = null;
      history.replaceState(null, "", "/");
      await importGuestHomes();
      openHomes();
      toast(t("passChanged"));
      return;
    }
    const body = { email: $("#aEmail").value, password: $("#aPass").value, name: $("#aName").value };
    const res = await api(authMode === "up" ? "/auth/signup" : "/auth/login", { method: "POST", body });
    session.set({ token: res.token, user: res.user });
    LS.del("arcasa.guest");
    $("#aPass").value = "";
    await importGuestHomes();
    openHomes();
  } catch (err) {
    $("#aErr").textContent = err.message;
  } finally { btn.disabled = false; }
});
$("#guestBtn").onclick = () => { LS.set("arcasa.guest", true); openHomes(); };
$("#wcSample").onclick = (e) => { e.currentTarget.disabled = true; LS.set("arcasa.guest", true); createAndOpen(sampleHome(lang)).finally(() => (e.currentTarget.disabled = false)); };
async function importGuestHomes() {
  const g = Object.values(guestHomes());
  if (!g.length) return;
  let n = 0;
  for (const h of g) {
    try { await api("/homes", { method: "POST", body: h }); n++; } catch { /* keep it locally */ }
  }
  if (n === g.length) LS.del(GUEST);
  if (n) toast(t("movedHomes", { homes: count(n, "home") }));
}

/* ---------- homes ---------- */
async function openHomes(resume = false) {
  show("homesView"); syncRoute("replace");
  const s = session.get();
  $("#who").textContent = s ? t("signedInAs", { email: s.user.email }) : t("guestWho");
  $("#signOut").textContent = s ? t("signOut") : t("signInOrCreate");
  $("#deleteAccount").hidden = !s;
  $("#dangerZone").hidden = !s;
  $("#guestNote").hidden = !!s;
  renderIdeas();
  $("#homesList").innerHTML = loader(t("loadingHomes"));
  let homes;
  await saver.idle(); // a home just left may still be saving
  try { homes = await repo.list(() => toast(t("offlineHomes"))); }
  catch (e) { if (e.status === 401) return showAuth("in", true); $("#homesList").innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  const last = LS.get("arcasa.lastHome", null);
  if (resume && last && homes.some((h) => h.id === last)) return openHome(last);
  renderHomes(homes);
}
function renderHomes(homes) {
  const when = (d) => (d ? fmtDate(d) : "");
  const full = (id) => (signedIn() ? cachedHome(id) : guestHomes()[id]);
  $("#homesList").innerHTML = homes.length ? homes.map((h) => {
    const armed = U.confirm === "del:" + h.id;
    return `<article class="hcard">
      <button class="open" type="button" data-open="${h.id}">
        <span class="thumb">${homeThumb(full(h.id))}</span>
        <span><span class="hn" dir="auto">${esc(h.name)}</span>
        <span class="meta num">${count(h.rooms, "room")} · ${h.area_m2} ${m2} · ${count(h.items, "piece")} · ${esc(t("edited", { date: when(h.updatedAt) }))}${h.shared ? " · " + t("shared") : ""}</span></span>
        <span class="foot">${h.issues ? `<span class="fit tight">${esc(attention(h.issues))}</span>` : h.items ? `<span class="fit">${t("everythingFits")}</span>` : `<span class="fit none">${t("noFurnitureYet")}</span>`}
          <span class="price num">${AED(h.total_aed)}</span></span>
      </button>
      <div class="row"><button class="btn small danger ghost${armed ? " armed" : ""}" data-del="${h.id}" type="button">${armed ? t("tapAgainDelete") : t("del")}</button></div>
    </article>`;
  }).join("")
    : emptyHomes();
  U.lastList = homes;
}
/** No homes yet: what to do, and the furnished sample flat as a card of its own, its rooms drawn to one scale. */
function emptyHomes() {
  const s = sampleHome(lang);
  return `<div class="emptyhomes"><div class="eh-text"><h2>${t("noHomesTitle")}</h2><p>${t("noHomesP")}</p></div>
    <button class="samplecard" type="button" data-sample><span class="thumb">${homeThumb(s)}</span><span class="hn" dir="auto">${esc(s.name)}</span>
    <span class="go"><span class="cap">${t("exploreSample")}</span><svg class="ic flip" aria-hidden="true"><use href="#i-arrow"/></svg></span></button></div>`;
}
$("#homesList").addEventListener("click", async (e) => {
  const o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
  if (o) return openHome(o.dataset.open);
  if (e.target.closest("[data-sample]")) return createAndOpen(sampleHome(lang));
  if (d) {
    const id = d.dataset.del;
    if (U.confirm !== "del:" + id) { U.confirm = "del:" + id; renderHomes(U.lastList); setTimeout(() => { if (U.confirm === "del:" + id) { U.confirm = null; renderHomes(U.lastList); } }, 4000); return; }
    U.confirm = null;
    try { await repo.remove(id); sfx.remove(); toast(t("homeDeleted")); if (LS.get("arcasa.lastHome") === id) LS.del("arcasa.lastHome"); openHomes(); }
    catch (err) { toast(err.message); }
  }
});
async function createAndOpen(h) {
  try { const home = await repo.create(h); openHome(home.id, home); }
  catch (e) { toast(e.message); }
}
$("#newHomeForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("#newHomeName").value.trim();
  if (!name) { $("#newHomeName").focus(); toast(t("nameFirst")); return; }
  $("#newHomeName").value = "";
  createAndOpen({ name, partner: { on: false, name: "" }, rooms: [] });
});
$("#sampleBtn").onclick = () => createAndOpen(sampleHome(lang));

/* ---------- room ideas: photographed rooms made only of catalog pieces ---------- */
const ideaName = (o) => o.name[isAr ? 1 : 0];
const ideaTotal = (o) => o.items.reduce((sum, i) => sum + CAT[i.sku].price, 0);
const ideaPhoto = (o) => `<img src="/img/rooms/${o.id}.webp" width="1200" height="900" alt="" loading="lazy" decoding="async">`;
function renderIdeas() {
  $("#ideasList").innerHTML = IDEAS.map((o) => `<button class="idea" type="button" data-idea="${o.id}">
    ${ideaPhoto(o)}
    <span class="hn">${esc(ideaName(o))}</span>
    <span class="meta num">${styleName(o.style, STYLES[o.style])} · ${o.w} × ${cm(o.d)}</span>
    <span class="foot num"><span>${count(o.items.length, "piece")}</span><span class="price">${AED(ideaTotal(o))}</span></span>
  </button>`).join("");
  fadeInImages($("#ideasList"));
}
$("#ideasList").addEventListener("click", (e) => { const b = e.target.closest("[data-idea]"); if (b) showIdea(IDEAS.find((o) => o.id === b.dataset.idea)); });
function showIdea(o) {
  $("#ideaTitle").textContent = ideaName(o);
  // The same piece twice (two bedside tables) is one line with its count.
  const rows = new Map();
  for (const i of o.items) { const k = i.sku + (i.finish?.color || ""); rows.has(k) ? rows.get(k).n++ : rows.set(k, { i, n: 1 }); }
  $("#ideaBody").innerHTML = `<div class="ideapic">${ideaPhoto(o)}</div>
    <p class="fine num ideafacts"><span>${styleName(o.style, STYLES[o.style])} · ${o.w} × ${cm(o.d)}</span>${fitBtn("fit", t("everythingFits"), "idea:" + o.id)}</p>
    <button class="btn primary big" type="button" id="ideaGo">${t("ideaOpen")}</button>
    <section class="retailer"><ul>${[...rows.values()].map(({ i, n }) => { const p = CAT[i.sku]; return `<li>${fpSwatch(lookOf(i))}<span class="t">${esc(pName(p))}<small>${n > 1 ? `<span class="num">${num(n)} ×</span> ` : ""}${esc(retailer(p.retailer))}</small></span><span class="price num">${num(p.price * n)}</span></li>`; }).join("")}</ul></section>
    <div class="listsum"><span class="lbl">${t("total")}</span><b class="num">${AED(ideaTotal(o))}</b></div><p class="totnote">${t("totalNote")}</p>
    <p class="fine">${t("ideaStyling")} ${t("sampleNote")}</p>`;
  $("#ideaGo").onclick = (e) => { e.currentTarget.disabled = true; $("#ideaDlg").close(); createAndOpen({ name: ideaName(o), partner: { on: false, name: "" }, rooms: [ideaRoom(o, lang)] }); };
  $("#ideaDlg").showModal(); $("#ideaBody").scrollTop = 0; $("#ideaDlg").scrollTop = 0;
}
$("#ideaClose").onclick = () => $("#ideaDlg").close();
$("#ideaDlg").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$("#acctBtn").onclick = () => { $("#soundOn").checked = soundOn(); showTheme(); $("#acctDlg").showModal(); };
// Appearance: Auto, White or Black (theme.js); the choice shows at once.
function showTheme() { const c = themeChoice(); document.querySelectorAll("[data-theme-pick]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themePick === c))); }
document.querySelectorAll("[data-theme-pick]").forEach((b) => (b.onclick = () => {
  const pick = () => { setTheme(b.dataset.themePick); showTheme(); }, html = document.documentElement;
  const next = resolveTheme(b.dataset.themePick, window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (next === html.dataset.theme || !document.startViewTransition || calm()) return pick();
  // The new appearance opens as a circle from the button (320 ms), over the whole screen.
  const box = b.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  html.classList.add("vt-theme");
  const vt = document.startViewTransition(pick);
  vt.ready.then(() => html.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] },
    { duration: 320, easing: EASE, pseudoElement: "::view-transition-new(root)" })).catch(() => {});
  vt.finished.finally(() => html.classList.remove("vt-theme"));
}));
// Loops (the breathing dots) pause while the app is in the background.
document.addEventListener("visibilitychange", () => document.documentElement.classList.toggle("app-hidden", document.visibilityState === "hidden"));
// The plan works out its labels' colours, and the 3D view its background and outlines, when drawn: draw them again.
addEventListener("arcasa:theme", () => { if (U.home && room() && !$("#editorView").hidden) { renderPlan(); if (U.mode === "3d") build3D(); } });
$("#soundOn").addEventListener("change", (e) => setSound(e.target.checked));
$("#acctClose").onclick = () => $("#acctDlg").close();
$("#signOut").onclick = () => { $("#acctDlg").close(); session.set(null); LS.del("arcasa.guest"); LS.del("arcasa.lastHome"); showAuth(); };
$("#guestSignup").onclick = () => showAuth("up");
$("#deleteAccount").onclick = async () => {
  if (!confirm(t("confirmDeleteAcct"))) return;
  const password = prompt(t("enterPassConfirm"));
  if (!password) return;
  try {
    await api("/me", { method: "DELETE", body: { password } });
    session.set(null); LS.del("arcasa.lastHome");
    $("#acctDlg").close();
    toast(t("acctDeleted"));
    showAuth();
  } catch (e) { toast(e.message); }
};

/* ---------- editor ---------- */
async function openHome(id, preloaded, { room: rid = null, tab = "rooms", nav = "push" } = {}) {
  let home = preloaded;
  if (!home) {
    try { home = await repo.get(id); } catch (e) { if (e.status === 401) return showAuth("in", true); toast(e.message); return openHomes(); }
  }
  if (!home) { toast(t("homeUnavailable")); LS.del("arcasa.lastHome"); return openHomes(); }
  U.home = home; U.active = home.rooms.some((r) => r.id === rid) ? rid : home.rooms[0] ? home.rooms[0].id : null; U.sel = null;
  LS.set("arcasa.lastHome", home.id);
  show("editorView");
  $("#homeName").value = home.name;
  $("#homeNameAr").value = home.nameAr || "";
  syncNameAr();
  requestAnimationFrame(fitName);
  $("#partnerOn").checked = !!(home.partner && home.partner.on);
  // Edits still waiting from an earlier visit, or a new guest home this device had no space for.
  U.save.edited = unsaved(home.id); U.save.lost = false;
  if (U.save.edited) { setSaveState("saving", t("saving")); doSave(); } else setSaveState("", signedIn() ? t("saved") : t("savedDevice"));
  setMTab(tab, null);
  syncRoute(nav);
  renderFilters();
  renderEditor();
}
let leavingHome = false;
$("#backBtn").onclick = async () => {
  if (leavingHome || H.after) return;
  leavingHome = true;
  try { if (await leaveHome()) toStart(); } finally { leavingHome = false; }
};
/* The home name is a textarea so long names wrap; keep it one logical line and sized to its text. */
const fitName = () => { for (const ta of [$("#homeName"), $("#homeNameAr")]) { ta.style.height = "auto"; if (ta.scrollHeight) ta.style.height = ta.scrollHeight + "px"; } };
/* The Arabic-name line is for homes named in another script; hide it when the name is already Arabic and no Arabic name is set. */
const syncNameAr = () => { $(".home-name-ar").hidden = /[\u0600-\u06FF]/.test(U.home.name) && !U.home.nameAr; };
$("#homeNameAr").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
$("#homeNameAr").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\s*\n\s*/g, " "); fitName(); U.home.nameAr = e.target.value.slice(0, 80).trim(); scheduleSave(); });
$("#homeName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
$("#homeName").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\s*\n\s*/g, " "); fitName(); U.home.name = e.target.value.slice(0, 80) || t("untitled"); syncNameAr(); scheduleSave(); });
$("#partnerOn").addEventListener("change", (e) => {
  U.home.partner = { ...(U.home.partner || {}), on: e.target.checked };
  scheduleSave();
  toast(e.target.checked ? t("partnerOn") : t("partnerOff"));
});

function renderEditor() {
  if (!U.home) return;
  const r = room();
  U.active = r ? r.id : null;
  renderTabs();
  $("#emptyRoom").hidden = !!r;
  $("#plan").toggleAttribute("hidden", !r || U.mode !== "2d"); // SVG elements have no .hidden property
  $("#three").hidden = !r || U.mode !== "3d";
  if (r) { renderPlan(); if (U.mode === "3d") build3D(); }
  renderRoomsPane(); renderCatalog(); renderInspector(); renderBoard(); renderBasket();
  syncRoute("replace");
}

/* ---------- rooms pane: the area schedule ---------- */
/** A room's status in a word or two, with its glyph: fits, tight, doesn't fit, or empty. */
function roomStatus(r) {
  const bad = r.items.filter((i) => issues(r, i).some((x) => x.lvl === "bad")).length, warn = r.items.filter((i) => issues(r, i).length).length;
  return bad ? `<span class="fit big">${esc(t("badN", { n: bad }))}</span>` : warn ? `<span class="fit tight">${esc(t("tightN", { n: warn }))}</span>`
    : r.items.length ? `<span class="fit">${t("fits")}</span>` : `<span class="fit none">${t("emptyRoom")}</span>`;
}
function renderRoomsPane() {
  const h = U.home, { total } = basketData(h), cur = room();
  // Every room carries the same fact line in the same place: name and AED, then size and free floor, then fit.
  $("#roomList").innerHTML = h.rooms.length ? `<div class="shead lbl" aria-hidden="true"><span>${t("thRoom")}</span><span>${t("thAED")}</span></div>`
    + h.rooms.map((r) => `<button class="srow${cur && cur.id === r.id ? " cur" : ""}" type="button" data-goroom="${esc(r.id)}">
      <span class="n" dir="auto">${esc(r.name)}</span><span class="a num">${num(roomCost(r))}</span>
      <span class="s num">${r.w} × ${cm(r.d)} · ${esc(t("freeFloor", { area: `${freeArea(r).toFixed(1)} ${m2}` }))}</span><span class="st">${roomStatus(r)}</span></button>`).join("")
    + `<button class="stot" type="button" data-golist aria-label="${esc(t("openList"))}: ${esc(AED(total))}"><span class="lbl">${t("total")}</span><b class="num">${num(total)}</b></button><p class="totnote">${t("totalNote")}</p>`
    : `<div class="emptyhomes"><h2>${t("addFirstRoom")}</h2><p>${t("addFirstRoomP")}</p></div>`;
  renderRoomEdit();
  renderEntrance();
}

/* ---------- getting it in: the front door and the lift, for the delivery check (delivery.js) ---------- */
/** Why catalog piece `p` won't get into the open home, in a sentence, or "" when it will or can't be checked. */
function wayText(p) {
  const x = U.home && deliveryIssue(p, U.home.entrance);
  if (!x) return "";
  const key = x.at === "lift" ? (x.need ? "wayLiftTall" : "wayLiftIn") : (x.need ? "wayNeed" : "waySlant") + (x.at === "door" ? "Door" : "LiftDoor");
  return t(key, { need: x.need, have: x.have });
}
function renderEntrance() {
  const el = $("#entranceEdit"), h = U.home;
  if (!h) { el.innerHTML = ""; return; }
  const n = h.rooms.reduce((sum, r) => sum + r.items.filter((it) => wayText(prodOf(it))).length, 0);
  const flag = n ? `<span class="fit tight">${esc(t("wayN", { pieces: count(n, "piece") }))}</span>` : "";
  // While a size is being typed, only the count changes: rebuilding the fields would take the cursor away.
  const open = el.querySelector("details");
  if (open && open.contains(document.activeElement)) { open.querySelector("[data-wayflag]").innerHTML = flag; return; }
  const e = h.entrance || {};
  const field = (k, label) => `<label class="field"><span>${t(label)}</span><input class="num" type="number" inputmode="numeric" data-way="${k}" min="${ENTRANCE[k][0]}" max="${ENTRANCE[k][1]}" value="${e[k] ?? ""}"></label>`;
  const cam = (kind) => (U.canBox ? `<button class="btn small" type="button" data-waycam="${kind}">${icon("ruler2")}<span>${t("wayMeasure")}</span></button>` : "");
  el.innerHTML = `<details class="roomedit entrance"${U.editWay ? " open" : ""}><summary><span>${t("wayTitle")}</span>${icon("chevron")}<span data-wayflag>${flag}</span></summary>
    <p class="fine">${t("wayNote")}</p>
    <fieldset><legend>${t("wayDoor")}</legend><div class="grid2">${field("doorW", "widthCm")}${field("doorH", "heightCm")}</div>${cam("door")}</fieldset>
    <fieldset><legend>${t("wayLift")}</legend><div class="boxsize">${field("liftW", "wayLiftW")}${field("liftH", "wayLiftH")}${field("liftD", "wayLiftD")}</div>${cam("lift")}</fieldset>
    <p class="err" id="wayErr" role="alert"></p></details>`;
}
/** Saves the entrance sizes in `sizes` (null clears one), then shows what that changes. */
function setWay(sizes) {
  const e = { ...(U.home.entrance || {}) };
  for (const [k, v] of Object.entries(sizes)) { if (v === null) delete e[k]; else e[k] = v; }
  if (Object.keys(e).length) U.home.entrance = e; else delete U.home.entrance;
  commit();
}
$("#entranceEdit").addEventListener("toggle", (e) => { U.editWay = e.target.open; }, true);
$("#entranceEdit").addEventListener("change", (e) => {
  const inp = e.target.closest("[data-way]"); if (!inp) return;
  const k = inp.dataset.way, [low, top] = ENTRANCE[k], v = inp.value.trim(), n = Math.round(+v);
  if (v && !(n >= low && n <= top)) { $("#wayErr").textContent = t("wayBad", { low, top }); return; }
  $("#wayErr").textContent = "";
  setWay({ [k]: v ? n : null });
});
$("#entranceEdit").addEventListener("click", (e) => { const b = e.target.closest("[data-waycam]"); if (b) measureWay(b.dataset.waycam); });
/** Measures the front door or the lift with the camera and saves it, then shows the sizes to check against a tape. */
async function measureWay(kind) {
  let res;
  try { res = await measureDoor(kind); }
  catch (e) { sfx.warn(); toast(t("msFailed", { msg: e.message })); return; }
  if (!res) return; // cancelled
  const s = res.sizes, ok = (v, k) => v >= ENTRANCE[k][0] && v <= ENTRANCE[k][1];
  const lift = kind === "lift";
  if (!s || !ok(s.w, lift ? "liftW" : "doorW") || !ok(s.h, lift ? "liftH" : "doorH") || (lift && !ok(s.d, "liftD"))) { sfx.warn(); toast(t("wayOdd")); return; }
  U.editWay = true;
  setWay(lift ? { liftW: s.w, liftH: s.h, liftD: s.d } : { doorW: s.w, doorH: s.h });
  sfx.place();
  toast(t(lift ? "waySavedLift" : "waySavedDoor", { size: cm(lift ? `${s.w} × ${s.h} × ${s.d}` : `${s.w} × ${s.h}`) }));
  setMTab("rooms");
  $("#entranceEdit").scrollIntoView({ block: "center" });
}
function renderRoomEdit() {
  // Each room: name, type, and a trash button. Armed, the confirm button takes the type's place for four seconds,
  // so no other row's columns shift.
  const h = U.home, el = $("#roomEdit");
  el.innerHTML = h.rooms.length ? `<details class="roomedit"${U.editRooms ? " open" : ""}><summary><span>${t("editRooms")}</span>${icon("chevron")}</summary>
    ${h.rooms.map((r) => { const armed = U.confirm === "room:" + r.id; return `<div class="re-row"><span class="n" dir="auto">${esc(r.name)}</span>
      ${armed ? `<button class="btn small danger armed re-confirm" type="button" data-rmroom="${esc(r.id)}" aria-label="${esc(t("tapAgainRoom"))}">${t("tapAgainDelete")}</button>`
        : `<select class="input" data-rtype="${esc(r.id)}" aria-label="${esc(t("roomTypeOf", { room: r.name }))}">${typeOptions(roomType(r))}</select>
      <button class="iconbtn danger" type="button" data-rmroom="${esc(r.id)}" aria-label="${esc(t("removeRoomN", { room: r.name }))}" title="${esc(t("removeRoomN", { room: r.name }))}">${icon("trash")}</button>`}</div>`; }).join("")}</details>` : "";
}
$("#roomEdit").addEventListener("toggle", (e) => { U.editRooms = e.target.open; }, true);
$("#roomEdit").addEventListener("change", (e) => {
  const sel = e.target.closest("[data-rtype]"); if (!sel) return;
  const r = U.home.rooms.find((x) => x.id === sel.dataset.rtype); if (!r) return;
  r.type = sel.value; commit();
  const again = $(`#roomEdit [data-rtype="${CSS.escape(r.id)}"]`); if (again) again.focus();
});
$("#roomEdit").addEventListener("click", (e) => {
  const b = e.target.closest("[data-rmroom]"); if (!b) return;
  const id = b.dataset.rmroom, key = "room:" + id;
  if (U.confirm !== key) {
    U.confirm = key; renderRoomEdit(); $(`#roomEdit [data-rmroom="${id}"]`).focus();
    setTimeout(() => { if (U.confirm === key) { U.confirm = null; renderRoomEdit(); } }, 4000); return;
  }
  U.confirm = null; U.home.rooms = U.home.rooms.filter((x) => x.id !== id); if (U.active === id) U.active = null;
  sfx.remove(); commit(); toast(t("roomRemoved"));
  const sum = $("#roomEdit summary"); if (sum) sum.focus();
});
$("#roomList").addEventListener("click", (e) => {
  if (e.target.closest("[data-golist]")) return crossFade(() => { setMTab("list"); window.scrollTo(0, 0); });
  const b = e.target.closest("[data-goroom]"); if (!b) return;
  crossFade(() => { U.active = b.dataset.goroom; U.sel = null; setMTab("plan"); renderEditor(); window.scrollTo(0, 0); });
});

/* ---------- plan SVG ---------- */
/** The lightness of colour hex laid over base at opacity a, 0 to 1. */
const mixLum = (hex, base, a) => {
  const n = parseInt(hex.slice(1), 16), m = /^#[0-9a-f]{6}$/i.test(base) ? parseInt(base.slice(1), 16) : 0xece7de;
  const ch = (sh) => ((n >> sh) & 255) * a + ((m >> sh) & 255) * (1 - a);
  return (0.299 * ch(16) + 0.587 * ch(8) + 0.114 * ch(0)) / 255;
};
function planMarkup(r, opts = {}) {
  const fs = Math.max(r.w, r.d) / 30, pad = Math.max(70, fs * 3.8), k = opts.k || "";
  // Screen pixels per plan unit, when the drawing width is known: text under 11 px on screen is shortened or left to the inspector.
  const ppu = opts.screenW ? Math.min(opts.screenW / (r.w + pad * 1.6), opts.screenH ? opts.screenH / (r.d + pad * 1.6) : Infinity) : null, minU = ppu ? 11 / ppu : 0;
  // The floor: a dot every 50 cm, where the old grid lines crossed.
  // In a shaped room the dots stop at its walls: the corners it doesn't have stay bare.
  const shaped = isShaped(r);
  let s = `${opts.edit ? `<defs><filter id="pcBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${r1(fs * 0.5)}"/></filter></defs>` : ""}${shaped ? `<clipPath id="fpc${k}"><path d="${polyPath(r.outline)}"/></clipPath>` : ""}<path class="fp-dots" d="${dotGrid(r.w, r.d)}" stroke-width="${r1(Math.max(4, fs * 0.28))}"${shaped ? ` clip-path="url(#fpc${k})"` : ""}/>`;
  const ordered = r.items.filter((i) => prodOf(i)).sort((a, b) => (prodOf(a).cat === "rug" ? 0 : 1) - (prodOf(b).cat === "rug" ? 0 : 1));
  // Labels: the name, or its first two words. When neither fits, or two different pieces would read the same
  // ("طاولة قهوة" twice), the piece shows its size instead ("Ø90", "72×76"), which is never ambiguous.
  const labels = new Map(), floorHex = tok("--floor");
  // While a piece is being edited (the Plan tab), every other piece drops to a faint outline: only the piece in hand is solid.
  const selOn = opts.edit && U.mtab === "plan" && U.sel && r.items.some((i) => i.u === U.sel);
  // Every label on a plan is one size (never under 11 px on screen); a label that can't fit at that size steps down
  // to its first two words, then to the piece's size, and otherwise stays off (the inspector names it).
  const L = Math.max(minU, fs * 0.62);
  for (const it of ordered) {
    const p = prodOf(it), f = footprintOf(p, it), a = f.box;
    // The label sits on the piece's biggest part: the whole box, the back run of an L, or the middle of a circle.
    const lb = f.polys ? angledLabelBox(p, f, it.rot) : f.kind === "L" ? f.rects[0] : f.ell ? { x: a.x + a.w * 0.15, y: a.y + a.d * 0.15, w: a.w * 0.7, d: a.d * 0.7 } : a;
    // The largest size a label fits at: Alexandria runs wide, about 0.66 em a letter, plus a little air at each end.
    const room = (l) => Math.min(lb.w / (l.length * 0.66 + 0.4), lb.d / 1.6);
    const name = pName(p).split(/[,،]/)[0], two = name.split(" ").slice(0, 2).join(" ");
    const lab = room(name) < L && two !== name ? two : name;
    labels.set(it.u, { lab, lb, room, name, ok: room(lab) >= L });
  }
  const seen = {};
  for (const [, l] of labels) (seen[l.lab] ||= new Set()).add(l.name);
  for (const [u, l] of labels) {
    if (!l.ok || seen[l.lab].size > 1) {
      const p = prodOf(ordered.find((i) => i.u === u)), a = rectOf(ordered.find((i) => i.u === u));
      const it = ordered.find((i) => i.u === u), [sw, sd] = isQuarter(it.rot) ? [a.w, a.d] : [p.w, p.d];
      l.lab = isCircle(p) ? `Ø${p.w}` : `${sw}×${sd}`; l.ok = l.room(l.lab) >= L;
    }
  }
  // On the printed sheet each piece carries its row number from the table instead: names that small can't be read.
  const keyNo = new Map(r.items.filter((i) => prodOf(i)).map((i, n) => [i.u, n + 1])), KF = Math.max(r.w, r.d) / 26;
  for (const it of ordered) {
    const p = prodOf(it), f = footprintOf(p, it), a = f.box, iss = issues(r, it), bad = iss.some((i) => i.lvl === "bad"), warn = iss.length && !bad, on = opts.edit && U.sel === it.u;
    const stroke = bad ? "var(--big)" : warn ? "var(--tight)" : on ? "var(--blue)" : "var(--wall)", color = colorOf(it), dim = selOn && !on;
    const fo = on ? 0.95 : dim ? 0.1 : p.cat === "rug" ? 0.35 : 0.5;
    const fx = opts.edit ? pieceFx(it.u, bad) : null, fxd = fx && fx.delay ? `;animation-delay:-${fx.delay}ms` : "";
    s += `<g data-uid="${esc(it.u)}" class="pc${on ? " on" : ""}${fx ? fx.cls : ""}" style="cursor:${opts.edit ? "grab" : "default"}${fxd}">`;
    // Held, dropped or just placed: a soft shadow under it, there while it's held and tightening away as it lands.
    if (fx && fx.cls) s += `<g class="pcsh" filter="url(#pcBlur)" transform="translate(0 ${r1(fs * 0.55)})"${fxd ? ` style="${fxd.slice(1)}"` : ""}>${shapeEl(p, it, `fill="rgb(var(--shade))" fill-opacity=".38"`)}</g>`;
    // A selected piece with a problem keeps its status dashes and gains a soft blue halo, so both read.
    if (on && (bad || warn)) s += shapeEl(p, it, `fill="none" stroke="var(--blue)" stroke-opacity=".3" stroke-width="12"`);
    s += shapeEl(p, it, `fill="${color}" fill-opacity="${fo}" stroke="${stroke}" stroke-opacity="${on || bad || warn ? 1 : dim ? 0.4 : 0.6}" stroke-width="${on ? 4 : bad || warn ? 4 : 1.5}" ${bad || warn ? 'stroke-dasharray="10 6"' : ""} stroke-linejoin="round"`);
    // Just stopped fitting: a wider brick outline pulses twice over the dashed one, which stays.
    if (fx && fx.pulse >= 0) s += shapeEl(p, it, `class="pulse" fill="none" stroke="var(--big)" stroke-opacity=".45" stroke-width="12" stroke-linejoin="round" style="animation-delay:-${fx.pulse}ms"`);
    const { lab, ok, lb } = labels.get(it.u);
    // Labels sit on the piece's colour as drawn (its tint over the floor): light text on dark, dark on light.
    const fill = dim ? "var(--ink-2)" : p.cat === "rug" ? "var(--ink)" : mixLum(color, floorHex, fo) < 0.5 ? "#FFFFFF" : "#0E1014";
    if (p.cat !== "rug" && f.kind !== "round") {
      // The front edge (where you sit or open a door), matching the way the 3D model faces: drawn in the piece's own
      // frame and turned with it. On an L it runs along the front of the back run, short of the return.
      const sw = Math.max(2.5, fs * 0.16), m = sw * 1.6;
      const side = f.side, line = f.kind === "L"
        ? (side === "left" ? [p.arm + p.w * 0.06, p.seat - m, p.w * 0.88, p.seat - m] : [p.w * 0.12, p.seat - m, p.w - p.arm - p.w * 0.06, p.seat - m])
        : [p.w * 0.2, p.d - m, p.w * 0.8, p.d - m];
      const [x1, y1] = turnPoint(line[0], line[1], p.w, p.d, it.rot), [x2, y2] = turnPoint(line[2], line[3], p.w, p.d, it.rot);
      s += `<line class="front" x1="${r1(a.x + x1)}" y1="${r1(a.y + y1)}" x2="${r1(a.x + x2)}" y2="${r1(a.y + y2)}" stroke="${fill}" stroke-opacity="${dim ? 0.3 : 0.55}" stroke-width="${sw}" stroke-linecap="round"/>`;
    }
    const cx = r1(lb.x + lb.w / 2), cy = r1(lb.y + lb.d / 2);
    if (opts.key) s += `<circle cx="${cx}" cy="${cy}" r="${r1(KF * 0.95)}" fill="var(--ink)"/><text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="600" font-size="${r1(KF)}" fill="var(--sheet)">${keyNo.get(it.u)}</text>`;
    else if (ok) s += `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="middle" font-family="Alexandria, sans-serif" font-weight="500" font-size="${r1(L)}" fill="${fill}">${esc(lab)}</text>`;
    s += `</g>`;
  }
  const t = 12;
  if (shaped) s += shapedWalls(r, fs, minU);
  else {
  s += `<rect x="${-t / 2}" y="${-t / 2}" width="${r.w + t}" height="${r.d + t}" fill="none" stroke="var(--wall)" stroke-width="${t}"/>`;
  for (const wn of r.windows) {
    if (wn.wall === "N" || wn.wall === "S") {
      const y = wn.wall === "N" ? 0 : r.d;
      s += `<rect x="${wn.off}" y="${y - t / 2 - 1}" width="${wn.w}" height="${t + 2}" fill="var(--floor)" stroke="var(--window)" stroke-width="2"/><line x1="${wn.off}" x2="${wn.off + wn.w}" y1="${y}" y2="${y}" stroke="var(--window)" stroke-width="2"/>`;
    } else {
      const x = wn.wall === "W" ? 0 : r.w;
      s += `<rect x="${x - t / 2 - 1}" y="${wn.off}" width="${t + 2}" height="${wn.w}" fill="var(--floor)" stroke="var(--window)" stroke-width="2"/><line y1="${wn.off}" y2="${wn.off + wn.w}" x1="${x}" x2="${x}" stroke="var(--window)" stroke-width="2"/>`;
    }
  }
  for (const dr of r.doors) {
    const o = dr.off, w = dr.w;
    let gap, path;
    if (dr.wall === "S") { gap = `x="${o}" y="${r.d - t / 2 - 1}" width="${w}" height="${t + 2}"`; path = `M${o} ${r.d}L${o} ${r.d - w}A${w} ${w} 0 0 1 ${o + w} ${r.d}`; }
    else if (dr.wall === "N") { gap = `x="${o}" y="${-t / 2 - 1}" width="${w}" height="${t + 2}"`; path = `M${o} 0L${o} ${w}A${w} ${w} 0 0 0 ${o + w} 0`; }
    else if (dr.wall === "W") { gap = `x="${-t / 2 - 1}" y="${o}" width="${t + 2}" height="${w}"`; path = `M0 ${o}L${w} ${o}A${w} ${w} 0 0 1 0 ${o + w}`; }
    else { gap = `x="${r.w - t / 2 - 1}" y="${o}" width="${t + 2}" height="${w}"`; path = `M${r.w} ${o}L${r.w - w} ${o}A${w} ${w} 0 0 0 ${r.w} ${o + w}`; }
    s += `<rect ${gap} fill="var(--floor)"/><path d="${path}" fill="none" stroke="var(--door)" stroke-width="2" stroke-dasharray="6 5"/>`;
  }
  const dy = -pad * 0.55, dx = -pad * 0.55;
  s += `<g stroke="var(--ink-2)" stroke-width="1.5"><line x1="0" x2="${r.w}" y1="${dy}" y2="${dy}"/><line x1="0" x2="0" y1="${dy - 8}" y2="${dy + 8}"/><line x1="${r.w}" x2="${r.w}" y1="${dy - 8}" y2="${dy + 8}"/><line y1="0" y2="${r.d}" x1="${dx}" x2="${dx}"/><line y1="0" y2="0" x1="${dx - 8}" x2="${dx + 8}"/><line y1="${r.d}" y2="${r.d}" x1="${dx - 8}" x2="${dx + 8}"/></g>`;
  s += `<text x="${r.w / 2}" y="${dy - fs * 0.6}" text-anchor="middle" font-family="Alexandria, sans-serif" font-weight="500" font-size="${Math.max(fs * 1.05, minU * 1.1)}" fill="var(--ink-2)">${cm(r.w)}</text>`;
  s += `<text transform="translate(${dx - fs * 0.6} ${r.d / 2}) rotate(-90)" text-anchor="middle" font-family="Alexandria, sans-serif" font-weight="500" font-size="${Math.max(fs * 1.05, minU * 1.1)}" fill="var(--ink-2)">${cm(r.d)}</text>`;
  }
  if (opts.edit && U.sel) {
    const it = r.items.find((i) => i.u === U.sel);
    if (it) {
      // The selected piece's size, in a blue pill where it covers the least of the other pieces: above, below, right
      // or left of it, or in the open corner of an L. Never over the piece itself; drawn last so nothing covers it.
      const p = prodOf(it), f = footprintOf(p, it), a = f.box, F = Math.max(fs * 0.7, minU);
      const txt = isQuarter(it.rot) ? sizeFoot(p, a.w, a.d) : `${sizeFoot(p)} · ${normRot(it.rot)}°`;
      const pw = txt.length * F * 0.62 + F * 1.3, ph = F * 1.7, gap = F * 0.5, mid = a.y + a.d / 2 - ph / 2;
      const others = r.items.filter((o) => o.u !== it.u && prodOf(o) && prodOf(o).cat !== "rug").map(rectOf);
      const above = a.y - gap - ph / 2, below = a.y + a.d + gap + ph / 2, lx = a.x + pw / 2, rx = a.x + a.w - pw / 2;
      const centres = [[a.x + a.w / 2, above], [a.x + a.w / 2, below], [a.x + a.w + gap + pw / 2, mid + ph / 2], [a.x - gap - pw / 2, mid + ph / 2], [lx, above], [rx, above], [lx, below], [rx, below]];
      if (f.kind === "L") {
        const open = f.side === "left" ? [p.w, p.seat, p.arm, p.d] : [0, p.seat, p.w - p.arm, p.d];
        const [x1, y1] = turnPoint(open[0], open[1], p.w, p.d, it.rot), [x2, y2] = turnPoint(open[2], open[3], p.w, p.d, it.rot);
        centres.push([a.x + (x1 + x2) / 2, a.y + (y1 + y2) / 2]);
      }
      const spots = centres.map(([cx, cy]) => ({ x: Math.max(-pad * 0.3, Math.min(r.w + pad * 0.5 - pw, cx - pw / 2)), y: Math.max(-pad * 0.3, Math.min(r.d + pad * 0.5 - ph, cy - ph / 2)), w: pw, d: ph }));
      const over = (b, o) => Math.max(0, Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x)) * Math.max(0, Math.min(b.y + b.d, o.y + o.d) - Math.max(b.y, o.y));
      // Covering the piece itself is worst, another piece next, the wall least of all.
      const own = f.rects || [f.hull || a], floor = { x: 0, y: 0, w: r.w, d: r.d };
      const cost = (b) => own.reduce((n, o) => n + over(b, o) * 20, 0) + others.reduce((n, o) => n + over(b, o), 0) + (b.w * b.d - over(b, floor)) * 0.3;
      const at = spots.reduce((best, b) => (cost(b) < cost(best) ? b : best), spots[0]);
      s += `<g class="readout" aria-hidden="true"><rect x="${r1(at.x)}" y="${r1(at.y)}" width="${r1(pw)}" height="${r1(ph)}" rx="${r1(ph / 2)}" fill="var(--blue)"/><text x="${r1(at.x + pw / 2)}" y="${r1(at.y + ph / 2)}" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="500" font-size="${r1(F)}" fill="var(--on-blue)">${esc(txt)}</text></g>`;
      s += turnHandle(r, it, p, minU || fs * 0.6);
    }
  }
  return { markup: s, viewBox: `${-pad} ${-pad} ${r.w + pad * 1.6} ${r.d + pad * 1.6}` };
}
const svg = $("#plan");
function renderPlan() {
  const r = room(); if (!r) return;
  // Measure the drawing after layout; while the plan pane is hidden there is nothing to measure, and the
  // resize observer below redraws it once it has a real width.
  const box = svg.getBoundingClientRect(), m = planMarkup(r, { edit: true, k: "e", screenW: box.width || null, screenH: box.height || null }), [, , vw, vh] = m.viewBox.split(" ").map(Number);
  svg.setAttribute("viewBox", m.viewBox); svg.style.setProperty("--ar", `${vw} / ${vh}`); svg.innerHTML = m.markup;
}

let planW = 0;
// Redraw whenever the plan gets a new rendered width; forget the width while hidden so showing it again always redraws.
new ResizeObserver(() => { const w = Math.round(svg.getBoundingClientRect().width); if (!w) { planW = 0; return; } if (w !== planW && U.home && U.mode === "2d") { planW = w; renderPlan(); } }).observe(svg);
let drag = null;
function toSvg(e) { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
let twist = null;
svg.addEventListener("pointerdown", (e) => {
  const r = room(); if (!r) return;
  if (e.target.closest("[data-turn]") && U.sel) {
    // The twist handle: the piece turns about its centre to point its front at the finger.
    const it = r.items.find((i) => i.u === U.sel); if (!it) return;
    const a = rectOf(it);
    twist = { it, x0: it.x, y0: it.y, r0: normRot(it.rot), cx: a.x + a.w / 2, cy: a.y + a.d / 2, moved: false, back: false };
    // Grabbed on the piece's back side (the front was out of view), the handle points away from the front.
    const p = toSvg(e), th = (twist.r0 * Math.PI) / 180;
    twist.back = (p.x - twist.cx) * Math.sin(th) + (p.y - twist.cy) * Math.cos(th) < 0;
    sfx.pick(); svg.setPointerCapture(e.pointerId);
    return;
  }
  const g = e.target.closest("[data-uid]");
  if (!g) { if (U.sel) { U.sel = null; renderEditor(); } return; }
  U.sel = g.dataset.uid;
  if (U.mtab !== "plan") setMTab("plan"); // on wide screens the piece's tile lives in the Plan tab's board
  const it = r.items.find((i) => i.u === U.sel);
  const p = toSvg(e);
  drag = { it, ox: p.x - it.x, oy: p.y - it.y, moved: false };
  sfx.pick();
  svg.setPointerCapture(e.pointerId);
  renderPlan(); renderInspector();
  svg.focus({ preventScroll: true, focusVisible: false }); // keyboard nudging works after a tap, without a keyboard focus ring
});
svg.addEventListener("pointermove", (e) => {
  if (twist) {
    const p = toSvg(e), t = twist;
    let deg = (Math.atan2(p.x - t.cx, p.y - t.cy) * 180) / Math.PI;
    if (t.back) deg += 180;
    const rot = snapTurn(room(), deg);
    if (rot !== normRot(t.it.rot)) {
      // Always turned from where it started, so a long twist never creeps across the floor.
      Object.assign(t.it, { x: t.x0, y: t.y0, rot: t.r0 }); turnTo(t.it, rot);
      t.moved = true; sfx.turn(doesntFit(t.it)); renderPlan(); renderInspector();
    }
    return;
  }
  if (!drag) return;
  const r = room(), p = toSvg(e), a = rectOf(drag.it);
  let x = Math.round((p.x - drag.ox) / 5) * 5, y = Math.round((p.y - drag.oy) / 5) * 5;
  x = Math.max(-a.w * 0.6, Math.min(r.w - a.w * 0.4, x)); y = Math.max(-a.d * 0.6, Math.min(r.d - a.d * 0.4, y));
  if (x !== drag.it.x || y !== drag.it.y) { if (!drag.moved) { sfx.lift(); FX.lift = drag.it.u; } drag.it.x = Math.round(x); drag.it.y = Math.round(y); drag.moved = true; renderPlan(); }
});
const endDrag = () => {
  if (twist) { const { moved } = twist; twist = null; if (moved) commit(); return; }
  if (!drag) return; const { moved, it } = drag; drag = null;
  if (FX.lift) { FX.land = { u: FX.lift, t: performance.now() }; FX.lift = null; }
  if (moved) { sfx.drop(doesntFit(it)); commit(); } };
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);
svg.addEventListener("keydown", (e) => {
  const r = room(); if (!U.sel || !r) return;
  const it = r.items.find((i) => i.u === U.sel); if (!it) return;
  const st = e.shiftKey ? 25 : 5, k = e.key;
  if (k === "Escape") { U.sel = null; renderEditor(); return; }
  if (k === "ArrowLeft") it.x -= st; else if (k === "ArrowRight") it.x += st; else if (k === "ArrowUp") it.y -= st; else if (k === "ArrowDown") it.y += st;
  else if (k === "r" || k === "R") rotate(it);
  else if (k === "e" || k === "E") turnBy(it, 15);
  else if (k === "q" || k === "Q") turnBy(it, -15);
  else if (k === "Delete" || k === "Backspace") { e.preventDefault(); return removeItem(it.u); }
  else return;
  e.preventDefault(); commit();
});
function rotate(it) { turnBy(it, 90); }
/** Turns a piece by deg about its centre. From a quarter turn to a quarter turn it lands on the 5 cm grid, as dragging does. */
function turnBy(it, deg) {
  const quarter = isQuarter(it.rot) && isQuarter((it.rot || 0) + deg), a = rectOf(it), x0 = it.x, y0 = it.y;
  turnTo(it, (it.rot || 0) + deg);
  if (quarter) { const b = rectOf(it); it.x = Math.round((x0 + (a.w - b.w) / 2) / 5) * 5; it.y = Math.round((y0 + (a.d - b.d) / 2) / 5) * 5; }
  sfx.turn(doesntFit(it));
}
function removeItem(u) { const r = room(); r.items = r.items.filter((i) => i.u !== u); if (U.sel === u) U.sel = null; sfx.remove(); commit(); toast(t("removedFromPlan")); }
/** True when a piece sticks out past a wall or overlaps another piece. A blocked door swing is only a warning, so it doesn't count. */
function doesntFit(it) { const r = room(); return !!r && issues(r, it).some((x) => x.lvl === "bad"); }

/* ---------- room switching: the key strips ---------- */
/* The plan's caption names the room; its key strip (two rooms or more) switches it. The Rooms tab has a larger one. */
function renderTabs() {
  if (!U.home) return;
  const r = room();
  $(".plantile .tilehead").hidden = !r;
  $("#pcName").textContent = r ? r.name : "";
  $("#pcSize").textContent = r ? `${r.w} × ${cm(r.d)}` : "";
  const ps = $("#planStrip"); ps.hidden = U.home.rooms.length < 2;
  if (!ps.hidden) keyStrip(ps, 40);
  keyStrip($("#roomStrip"), matchMedia("(min-width:1000px)").matches ? 150 : 108); // wider screens draw the rooms larger in the cover
}
let stripW = 0;
window.addEventListener("resize", () => { if (U.home && window.innerWidth !== stripW) { stripW = window.innerWidth; renderTabs(); } });
for (const id of ["#roomStrip", "#planStrip"]) $(id).addEventListener("click", (e) => {
  const b = e.target.closest("[data-room]"); if (!b) return;
  U.active = b.dataset.room; U.sel = null; sfx.pick();
  if (id === "#roomStrip") { setMTab("plan"); window.scrollTo(0, 0); }
  syncRoute();
  renderEditor();
  const again = $(`${id} [data-room="${U.active}"]`); if (again && id === "#planStrip") again.focus();
});

/* ---------- catalog ---------- */
function renderFilters() {
  const f = U.filters;
  $("#styleSel").innerHTML = [["all", t("allStyles")], ...Object.entries(STYLES).map(([k, v]) => [k, styleName(k, v)])].map(([k, v]) => `<option value="${k}" ${f.style === k ? "selected" : ""}>${v}</option>`).join("");
  $("#catSel").innerHTML = [["all", t("allCategories")], ...Object.entries(CATS).map(([k, v]) => [k, catName(k, v)])].map(([k, v]) => `<option value="${k}" ${f.cat === k ? "selected" : ""}>${v}</option>`).join("");
  $("#budgetSel").innerHTML = [0, 600, 1200, 2000, 3000].map((v) => `<option value="${v}">${v ? t("upTo", { amount: AED(v) }) : t("anyPrice")}</option>`).join("");
  $("#budgetSel").value = String(f.budget);
  $("#fitOnly").checked = f.fitOnly;
  for (const [id, n, label, clear] of [["#gapChip", f.gap, "msFits", "msClear"], ["#highChip", f.high, "msUnder", "msUnderClear"]]) {
    const chip = $(id), size = cm(n);
    chip.hidden = !(n > 0);
    chip.firstElementChild.textContent = t(label, { size });
    chip.setAttribute("aria-label", t(clear, { size }));
  }
  $("#sizeChips").hidden = !(f.gap > 0 || f.high > 0);
  document.querySelectorAll("#shapeSeg [data-shape]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.shape === f.shape));
  const extra = (f.style !== "all") + (+f.budget > 0) + (f.shape !== "all");
  $("#mfCount").textContent = extra ? String(extra) : "";
  if (extra) $("#moreFilters").open = true;
}
const saveFilters = () => LS.set("arcasa.filters", U.filters);
function renderCatalog() {
  const r = room(), f = U.filters;
  $("#catRoomNote").textContent = r ? t("checkingFit", { room: r.name, size: `${r.w} × ${cm(r.d)}` }) : t("addRoomFirst");
  // Balcony furniture shows for balcony rooms (first, there), or anywhere when its category is picked.
  const balcony = !!r && roomType(r) === "balcony";
  const list = CATALOG.filter((p) => (f.style === "all" || p.style === f.style) && (f.cat === "all" || p.cat === f.cat) && (f.shape === "all" || shapeOf(p) === f.shape) && fitsGap(p, f.gap) && fitsUnder(p, f.high) && (!f.budget || p.price <= f.budget) && (p.cat !== "outdoor" || balcony || f.cat === "outdoor"))
    .map((p) => ({ p, fit: r ? catFit(r, p) : null })).filter((x) => !f.fitOnly || !r || x.fit === "fits");
  const card = ({ p, fit }) => { const hex = (p.colors && U.pick[p.id]) || p.color, q = hex === p.color ? p : { ...p, color: hex }; return `<article class="prod">
    <div class="tile">${footprint(q, { tile: true })}${previewImg(q)}${fit ? fitBtn(FIT[fit][0], FIT[fit][1], "cat:" + p.id) : ""}<span class="dims num">${sizeText(p)}</span></div>
    <div class="body"><h3 class="nm">${esc(pName(p))}</h3><p class="meta">${esc(retailer(p.retailer))} · ${styleName(p.style, STYLES[p.style])}${shapeOf(p) !== "box" ? ` · ${shapeName(p)}` : ""}</p>
    ${p.colors ? swatches(p, hex, "data-pick") : ""}
    <div class="foot"><span class="price">${AED(p.price)}</span><span class="btns">${U.canBox ? `<button class="ar" type="button" data-ar="${p.id}" aria-label="${esc(t("bxTry", { name: pName(p) }))}" title="${esc(t("bxTitle"))}">${icon("ar")}</button>` : ""}<button class="add" type="button" data-add="${p.id}" ${!r || fit === "big" ? "disabled" : ""} aria-label="${esc(t("placeIn", { name: pName(p), room: r ? r.name : t("aRoom") }))}">${icon("plus")}</button></span></div></div>
  </article>`; };
  // With every category showing, the catalog reads as sections (Sofas, Chairs...), each with its count.
  const order = balcony ? ["outdoor", ...Object.keys(CATS).filter((c) => c !== "outdoor")] : Object.keys(CATS);
  const groups = f.cat === "all" ? order.map((c) => [c, list.filter((x) => x.p.cat === c)]).filter(([, a]) => a.length) : [[f.cat, list]];
  $("#catCount").textContent = list.length ? t("showingN", { n: list.length }) : "";
  // Pieces you already have go in by size, from a row after the catalog: the furniture leads the screen.
  const own = `<div class="ownbanner"><span class="t"><b>${t("notInCatalog")}</b><span>${t("ownTitle")}</span></span><span class="shapebtns">${ownShapeBtns()}</span></div>`;
  $("#catList").innerHTML = (list.length ? groups.map(([c, a]) => `${f.cat === "all" ? `<h3 class="catsec"><span>${catName(c, CATS[c])}</span><small class="num">${a.length}</small></h3>` : ""}${a.map(card).join("")}`).join("")
    : `<p class="empty">${t(f.gap > 0 || f.high > 0 ? "msNoMatch" : "noMatch")}</p>`) + own;
}
const ownShapeBtns = () => [["box", "shapeBox"], ["round", "shapeRound"], ["L", "shapeL"]].map(([k, l]) => `<button type="button" data-own="${k}" aria-label="${esc(t(l))}">${icon({ box: "box", round: "round", L: "lshape" }[k])}</button>`).join("");
$("#shapeSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-shape]"); if (!b) return; U.filters.shape = b.dataset.shape; saveFilters(); renderFilters(); renderCatalog(); });
$("#styleSel").addEventListener("change", (e) => { U.filters.style = e.target.value; saveFilters(); renderFilters(); renderCatalog(); });
$("#catSel").addEventListener("change", (e) => { U.filters.cat = e.target.value; saveFilters(); renderCatalog(); });
$("#budgetSel").addEventListener("change", (e) => { U.filters.budget = +e.target.value; saveFilters(); renderFilters(); renderCatalog(); });
$("#fitOnly").addEventListener("change", (e) => { U.filters.fitOnly = e.target.checked; saveFilters(); renderCatalog(); });
/** A size measured with the camera, in cm, as a filter: the "gap" a piece goes into, or how "high" it can be. 0 clears it. */
function setSize(key, size) { U.filters[key] = size; saveFilters(); renderFilters(); renderCatalog(); }
$("#gapChip").onclick = () => { setSize("gap", 0); $("#catSel").focus(); };
$("#highChip").onclick = () => { setSize("high", 0); $("#catSel").focus(); };
// Without the camera tools, a phone or tablet still gets the level, which needs only the motion sensor.
const hasMotion = () => "DeviceOrientationEvent" in window && matchMedia("(pointer: coarse)").matches;
measureModes().then((modes) => {
  const ok = modes.length > 0;
  // "Step inside": wherever the camera tools are (they track the phone the same way), from the room's row under the plan.
  U.canWalk = ok;
  if (ok && U.home) renderInspector();
  if (!ok && !hasMotion()) return;
  const find = (key) => (size) => { setSize(key, size); setMTab("cat"); window.scrollTo(0, 0); };
  setUpMeasure({
    modes, toast, debugOn, room, onGap: find("gap"), onHeight: find("high"),
    onCeiling: (r, h) => { r.h = h; commit(); toast(t("msCeilingSaved", { room: r.name, size: cm(h) })); },
    onBox: (size) => fitHere(size),
    onWay: (kind) => measureWay(kind),
    onRound: () => roundOne(),
  });
  $("#measureBtn").hidden = false;
  if (!modes.includes("box")) return; // "Will it fit here?", and the camera for doors: the iPhone app only
  U.canBox = true; // "Will it fit here?" on catalog cards and on a selected piece
  if (U.home) { renderCatalog(); renderInspector(); renderEntrance(); }
});

/* ---------- a round table or pillar, measured with the camera ---------- */
/** Measures a round thing, then opens the form for a piece of one's own with it filled in, to check and place. */
async function roundOne() {
  let res;
  try { res = await measureRound(); }
  catch (e) { sfx.warn(); toast(t("msFailed", { msg: e.message })); return; }
  if (!res) return; // cancelled
  const o = res.round, r = room();
  if (!o) { sfx.warn(); toast(t("rdBad")); return; }
  if (!r) { toast(t("rdAcrossOnly", { size: cm(o.d) })); return; }
  // Round a pillar's foot it goes up to the ceiling. On a table top, the height is the one measured, if the floor was found.
  const [low, top] = OWN_LIMITS.h, h = Math.max(low, Math.min(top, o.onFloor ? r.h || 260 : o.h ?? 75)); // 260: as the 3D view's walls
  openOwn("round", null, { name: t(o.onFloor ? "rdPillar" : "rdTable"), w: o.d, d: o.d, h, ...(!o.onFloor && { kind: "table" }) });
  toast(t("rdFound", { size: cm(o.d) }));
}

/* ---------- "Will it fit here?" ---------- */
/** Piece `p` at its own size. A catalog piece can then go into the open room, unless it's in the plan already. */
function fitPiece(p, inPlan = false) {
  fitHere({ w: p.w, d: p.d, h: p.h }, { name: pName(p), size: sizeText(p), price: p.own ? null : AED(p.price) }, inPlan || p.own ? null : p);
}
/** Shows a box of `size` (cm) on the real floor, then says whether it fits there. `piece` is null for a typed size. */
async function fitHere(size, piece = null, product = null) {
  let res;
  try { res = await tryBox(size); }
  catch (e) { sfx.warn(); toast(t("msFailed", { msg: e.message })); return; }
  if (!res) return; // cancelled
  if (!res.placed) { sfx.warn(); toast(t("bxBad")); return; }
  if (res.placed.fits) sfx.place(); else sfx.warn();
  const r = room();
  reviewBox({
    ...res, debug: debugOn(), toast, onAgain: () => fitHere(size, piece, product),
    piece: piece || { name: t("bxTyped"), size: `${size.w} × ${size.d} × ${cm(size.h)}` },
    add: product && r && catFit(r, product) !== "big" ? { label: t("placeIn", { name: pName(product), room: r.name }), run: () => placeProduct(r, product) } : null,
    // A typed size, once it fits: the furniture no wider and no taller than it.
    find: piece ? null : { label: t("bxFind", { w: size.w, h: size.h }), run: () => {
      U.filters.gap = size.w; U.filters.high = size.h; saveFilters(); renderFilters(); renderCatalog(); setMTab("cat"); window.scrollTo(0, 0);
    } },
  });
}
$("#catList").addEventListener("click", (e) => {
  const sw = e.target.closest("[data-pick]");
  if (sw) {
    const [id, hex] = sw.dataset.pick.split("|");
    U.pick[id] = hex; renderCatalog();
    const again = $(`#catList [data-pick="${id}|${hex}"]`); if (again) again.focus();
    return;
  }
  const ar = e.target.closest("[data-ar]");
  if (ar) { fitPiece(CAT[ar.dataset.ar]); return; }
  const b = e.target.closest("[data-add]"); const r = room(); if (!b || !r) return;
  placeProduct(r, CAT[b.dataset.add]);
});
/** Puts catalog piece `p` in room `r`: in a free spot, in the colour picked on its card, and selected. */
function placeProduct(r, p) {
  const spot = freeSpot(r, p) || { x: Math.max(0, Math.round((r.w - p.w) / 10) * 5), y: Math.max(0, Math.round((r.d - p.d) / 10) * 5), rot: 0 };
  const it = { u: uid("i"), sku: p.id, x: spot.x, y: spot.y, rot: spot.rot };
  // A colour picked on the card is kept as the piece's finish colour; the catalog colour needs none.
  const opt = colorOption(p, U.pick[p.id]);
  if (opt && opt.hex !== p.color) it.finish = { color: opt.hex };
  r.items.push(it); U.sel = it.u; markFresh(it.u);
  if (window.matchMedia("(max-width:999px)").matches) setMTab("plan");
  commit();
  const iss = issues(r, it).length;
  if (iss) sfx.warn(); else sfx.place();
  toast(iss ? t("placedWarn") : it.finish ? t("placedColour", { name: pName(p), colour: colourName(opt.name) }) : t("placed", { name: pName(p) }));
}

/* ---------- inspector ---------- */
function renderInspector() {
  const r = room(), el = $("#inspector");
  if (!r) { el.innerHTML = ""; return; }
  const it = U.sel && r.items.find((i) => i.u === U.sel), p = it && prodOf(it);
  // The board re-deals when the selection changes: the piece's tile takes the room's place with a short settle.
  const key = p ? "p:" + it.u : "r:" + r.id;
  if (el.dataset.key !== key) { el.dataset.key = key; el.classList.remove("deal"); void el.offsetWidth; el.classList.add("deal"); }
  if (it && p) {
    const iss = issues(r, it), alts = similar(p), isL = shapeOf(p) === "L";
    const bad = iss.some((i) => i.lvl === "bad"), open = U.altsFor === it.u && alts.length > 0;
    const status = bad ? "big" : iss.length ? "tight" : "fits", wf = wordFx(it.u, status);
    const fitWord = fitBtn(PLACED[status][0] + wf.cls, PLACED[status][1], "piece", wf.style);
    // Why it doesn't fit, only when it doesn't.
    const why = iss.map((i) => `<p class="issue">${esc(issueText(i, CAT))}</p>`).join("");
    el.classList.remove("collapsed");
    // A colour from the piece's own options shows as its chosen swatch; a photo's colour gets a note.
    const opt = optionOf(it);
    const fin = it.finish && !opt ? `<p class="finish-note"><i style="background:${colorOf(it)}"></i><span>${t(it.finish.tex ? "finishFromPhoto" : "finishColourOnly")}</span> <button class="linkbtn" id="finReset" type="button">${t("finishReset")}</button></p>` : "";
    // One fact line (name; size and fit; AED) and one row of actions. Cheaper matches wait behind their own button.
    const ib = (id, ic, label, cls = "", extra = "") => `<button class="iconbtn${cls}" id="${id}" type="button" aria-label="${esc(label)}" title="${esc(label)}"${extra}>${icon(ic)}</button>`;
    const altBtn = p.own || !alts.length ? "" : `<button class="iconbtn" id="altBtn" type="button" aria-expanded="${open}" aria-controls="extraTiles" aria-label="${esc(t("cheaperN", { n: alts.slice(0, 3).length }))}" title="${esc(t("similarLess"))}">${icon("swap")}<span class="n num" aria-hidden="true">${alts.slice(0, 3).length}</span></button>`;
    const deg = normRot(it.rot);
    const turn = `<div class="turnctl" role="group" aria-label="${esc(t("turnGroup"))}">${ib("turnL", "turnl", t("turnLeft"))}<output class="num" id="turnDeg" aria-live="polite">${deg}°</output>${ib("turnR", "turnr", t("turnRight"))}</div>`;
    const acts = turn + ib("rotBtn", "rotate", t("rotate")) + (isL ? ib("flipBtn", "flip", t("flipAria")) : "")
      + (p.own ? ib("ownEdit", "ruler2", t("ownChange")) : ib("finBtn", "photo", t("matchPhoto"))) + altBtn + (U.canBox ? ib("arBtn", "ar", t("bxTry", { name: pName(p) })) : "") + ib("delBtn", "trash", t("remove"), " danger");
    el.innerHTML = `<div class="ins-head">${fpSwatch(lookOf(it))}
        <div class="t"><h2>${esc(pName(p))}</h2><p class="meta num">${shapeOf(p) !== "box" ? `<span>${shapeName(p)}</span> · ` : ""}<span>${sizeFoot(p)}</span>${p.own ? ` · <span>${t("ownPiece")}</span>` : ""} ${fitWord}</p></div>
        ${p.own ? "" : `<span class="price">${AED(p.price)}</span>`}</div>
      ${why}
      ${wayText(p) ? `<p class="issue"><span class="fit tight">${t("wayShort")}</span>${esc(wayText(p))}</p>` : ""}
      <div class="ins-row"><div class="ins-acts">${acts}</div>${p.colors ? swatches(p, opt ? opt.hex : "", "data-colour") : ""}</div>${fin}`;
    $("#extraTiles").innerHTML = open ? `<section class="alts"><h3>${t("similarLess")}</h3>
      ${alts.slice(0, 3).map((q) => `<div class="alt">${fpSwatch(q)}<span class="t"><span>${esc(pName(q))}</span><small class="num">${q.w} × ${cm(q.d)} · ${esc(retailer(q.retailer))}</small><span class="save">${t("saveAmount", { amount: AED(p.price - q.price) })}</span></span><button class="btn small primary" type="button" data-swap="${q.id}">${t("swap")}</button></div>`).join("")}</section>` : "";
    if (altBtn) $("#altBtn").onclick = () => { U.altsFor = open ? null : it.u; renderInspector(); $("#altBtn").focus(); };
    $("#rotBtn").onclick = () => { rotate(it); commit(); };
    $("#turnL").onclick = () => { turnBy(it, -15); commit(); $("#turnL").focus(); };
    $("#turnR").onclick = () => { turnBy(it, 15); commit(); $("#turnR").focus(); };
    $("#delBtn").onclick = () => removeItem(it.u);
    if (U.canBox) $("#arBtn").onclick = () => fitPiece(p, true);
    if (isL) $("#flipBtn").onclick = () => { it.flip = !it.flip; if (!it.flip) delete it.flip; sfx.turn(doesntFit(it)); commit(); };
    if (p.own) $("#ownEdit").onclick = () => openOwn(p.shape, it);
    if (!p.own) $("#finBtn").onclick = () => openFinish({
      p, finish: it.finish, toast, canTexture: photoCount(U.home, it.u) < MAX_PHOTO,
      onApply: (f) => {
        it.finish = f; sfx.place(); commit();
        toast(t("fxApplied", { name: pName(p) }));
        if (U.mode !== "3d") setView("3d"); // the 3D view is where the finish shows
      },
    });
    if (fin) $("#finReset").onclick = () => { delete it.finish; sfx.remove(); commit(); toast(t("finishResetDone")); };
    el.querySelectorAll("[data-colour]").forEach((b) => (b.onclick = () => {
      const hex = b.dataset.colour.split("|")[1];
      if (hex === p.color) delete it.finish; else it.finish = { color: hex };
      sfx.place(); commit();
      const again = $(`#inspector [data-colour="${p.id}|${hex}"]`); if (again) again.focus();
    }));
    // A photo finish belongs to the piece it was matched to, so a swap goes back to catalog colours.
    $("#extraTiles").querySelectorAll("[data-swap]").forEach((b) => (b.onclick = () => { const q = CAT[b.dataset.swap]; toast(t("swapped", { name: pName(q), amount: AED(p.price - q.price) })); it.sku = q.id; delete it.finish; sfx.place(); commit(); }));
    return;
  }
  // No piece selected: the room's fact line, as on the Rooms tab (its name and size are in the caption above the plan).
  const n = r.items.length, bad = r.items.filter((i) => issues(r, i).length).length;
  el.classList.add("collapsed");
  $("#extraTiles").innerHTML = "";
  el.innerHTML = `<div class="roomfacts"><span class="s num">${esc(t("freeFloor", { area: `${freeArea(r).toFixed(1)} ${m2}` }))} · ${count(n, "piece")}</span><span class="a num">${AED(roomCost(r))}</span></div>
    <p class="issue">${bad ? `${fitBtn("fit tight", attention(bad), "room")}${t("tapToFix")}` : n ? `${fitBtn("fit", t("everythingFits"), "room")}${t("tapPiece")}` : t("emptyRoomAdd")}</p>
    ${!U.canScan ? "" : U.canTap
      ? `<div class="rescans"><button class="linkbtn rescan" id="rescanBtn" type="button">${t("rsLidar")}</button><button class="linkbtn rescan" id="rescanTapBtn" type="button">${t(autoOn() ? "asRescan" : "rsCorners")}</button></div>`
      : `<button class="linkbtn rescan" id="rescanBtn" type="button">${t("rescan")}</button>`}
    ${U.canWalk && n ? `<button class="btn small walkhere" id="walkHereBtn" type="button"><svg class="ic" aria-hidden="true"><use href="#i-ar"/></svg>${t("wSee")}</button>` : ""}`;
  if (U.canScan) $("#rescanBtn").onclick = () => realScan(r);
  if (U.canWalk && n) $("#walkHereBtn").onclick = () => stepInside({ room: r, pieces: walkPieces(r), toast,
    colours: { accent: tok("--dark-accent"), bad: tok("--big"), ink: tok("--wall"), ground: "#d3ccbf", sky: "#e4e9ec" } }); // daylight outside; ocean blue marks a piece over the camera
  if (U.canTap) $("#rescanTapBtn").onclick = () => noLidarScan(r);
}

/** What "Step inside" says about each piece the phone points at: its name, then its size and fit. */
function walkPieces(r) {
  const out = {};
  for (const it of r.items) {
    const p = prodOf(it); if (!p) continue;
    const iss = issues(r, it), bad = iss.some((i) => i.lvl === "bad");
    out[it.u] = [pName(p), `${sizeFoot(p)} · ${iss.length ? (bad ? t("doesntFit") : t("tightShort")) : t("fits")}`];
  }
  return out;
}

/* ---------- basket ---------- */
function basketData(home) {
  const by = {}, mine = []; let total = 0, n = 0;
  for (const r of home.rooms) for (const i of r.items) {
    const p = prodOf(i); if (!p) continue;
    // Pieces you already have are listed apart: no retailer, no price, not in the total.
    if (p.own) { mine.push({ p, it: i, room: r.name }); continue; }
    (by[p.retailer] ||= []).push({ p, room: r.name, color: colorOf(i), opt: optionOf(i) }); total += p.price; n++;
  }
  return { by, total, n, mine };
}
/* The home in one line under its name: floor area, rooms, pieces, and (away from Rooms) the total. */
function renderBoard() {
  const h = U.home, { total, n, mine } = basketData(h);
  const area = h.rooms.reduce((sum, r) => sum + floorArea(r), 0) / 10000;
  $("#homeFacts").innerHTML = h.rooms.length ? `<b>${area.toFixed(1)} ${m2}</b> · ${count(h.rooms.length, "room")} · ${count(n + mine.length, "piece")}<span class="ftot"> · ${AED(total)}</span>` : esc(t("noRoomsYet"));
}
function renderBasket() {
  const { by, total, n, mine } = basketData(U.home);
  const mc = $("#mCount"), had = +mc.textContent || 0;
  mc.textContent = n ? String(n) : "";
  if (n > had && renderBasket.home === U.home.id) bump(mc); // a piece went in (not a different home opening)
  renderBasket.home = U.home.id;
  const shops = Object.keys(by).length;
  // A preview, said plainly at the top: the retailers and prices are samples, and buying comes later. What works today
  // (sharing the list, saving it as a PDF) sits right under it; each piece's Buy button is there, marked as coming.
  const buy = `<span class="buy"><button class="buybtn" type="button" disabled>${t("buy")}</button><small>${t("comingSoon")}</small></span>`;
  $("#basket").innerHTML = `<p class="listmeta num">${count(n, "piece")}${shops ? ` · ${count(shops, "retailer")}` : ""}</p>
    <div class="preview" role="note">${icon("info")}<p><b>${t("previewTitle")}</b> <span>${t("previewNote")}</span></p></div>
    ${n ? `<div class="listacts"><button class="btn" type="button" id="shareListBtn">${icon("share")}<span>${t("shareList")}</span></button><button class="btn" type="button" id="pdfBtn">${icon("doc")}<span>${t("savePdf")}</span></button></div>` : ""}
    ${n ? Object.entries(by).map(([ret, arr]) => `<section class="retailer"><div class="rh"><h3>${esc(retailer(ret))}</h3><span class="price">${AED(arr.reduce((s, x) => s + x.p.price, 0))}</span></div>
      <ul>${arr.map((x) => `<li>${fpSwatch({ ...x.p, color: x.color })}<span class="t">${esc(pName(x.p))}<small dir="auto">${esc(x.room)}${x.opt ? ` · ${esc(colourName(x.opt.name))}` : ""}</small>${wayText(x.p) ? `<small class="waywarn">${esc(wayText(x.p))}</small>` : ""}</span><span class="endcol"><span class="price">${num(x.p.price)}</span>${buy}</span></li>`).join("")}</ul></section>`).join("")
      : `<p class="empty">${t("noFurniturePlaced")}</p>`}
    ${n ? `<div class="listsum"><span class="lbl">${t("total")}</span><b class="num">${AED(total)}</b></div><p class="totnote">${t("totalNote")}</p><p class="buynote">${t("buyNote")}</p>` : ""}
    ${mine.length ? `<section class="retailer mine"><div class="rh"><h3>${t("ownListTitle")}</h3><span class="fine">${t("ownListNote")}</span></div>
      <ul>${mine.map((x) => `<li>${fpSwatch(lookOf(x.it))}<span class="t"><span dir="auto">${esc(x.p.name)}</span><small><span dir="auto">${esc(x.room)}</span> · ${shapeOf(x.p) !== "box" ? `${shapeName(x.p)} · ` : ""}${sizeText(x.p)}</small></span></li>`).join("")}</ul></section>` : ""}
    <p class="fine">${t("commissionNote")}</p>`;
  if (n) { $("#shareListBtn").onclick = shareList; $("#pdfBtn").onclick = savePdf; }
}

/* ---------- why a badge says fits, tight or too big ----------
   The checks geometry.js makes, with the numbers it uses (fitwhy.js): the room's size and where it came from, each
   check and how it went, the room to spare, and what isn't checked yet. */
const ORIGIN = { lidar: "originLidar", autoscan: "originAutoscan", corners: "originCorners", scan: "originScan", typed: "originTyped", sample: "originSample" };
const CK = { ok: ["fit", "ckOk"], bad: ["fit big", "ckBad"], warn: ["fit tight", "ckWarn"], na: ["fit none", "ckNa"] };
const doorsText = (doors) => (doors.length === 1 ? t("ckDoor", { w: cm(doors[0]) }) : t("ckDoors", { list: cm(doors.join(", ")) }));
function checkRow(c, p) {
  const main = { room: () => t("ckRoom"), floor: () => t("ckFloor", { gap: cm(c.gap) }), walls: () => t("ckWalls"), pieces: () => t("ckPieces"),
    doors: () => (c.state === "na" ? t("ckNoDoors") : doorsText(c.doors)), way: () => (c.state === "na" ? t("ckWayUnset") : t("ckWay")) }[c.key]();
  const said = (c.issues || []).map((i) => issueText(i, CAT)), more = [];
  if (c.state === "bad" || c.state === "warn") {
    if (c.key === "room") more.push(t("ckRoomBad", { n: cm(c.over) }));
    if (c.key === "floor") more.push(c.shaped ? t("ckShapeBad") : t("ckFloorBad", { gap: cm(c.gap) }));
    if (c.key === "walls") more.push(...said);
    if (c.key === "pieces" && !c.together) more.push(...(said.length ? said : [t("ckPiecesBad")]));
    if (c.key === "doors") more.push(...(c.together ? [t("ckTogether")] : said.length ? said : [t("ckDoorBad")]));
    if (c.key === "way") more.push(wayText(p));
  }
  const [cls, word] = CK[c.state];
  return `<li class="ck ${c.state}"><span class="${cls}" aria-hidden="true"></span><span><span class="sr">${t(word)}: </span>${esc(main)}${more.length ? `<small>${more.map(esc).join(" ")}</small>` : ""}</span></li>`;
}
/** Opens the sheet for a piece (p, and it when placed) or, with neither, for a room: the open one or `room`. */
function openFitWhy({ p = null, it = null, room: r = room() } = {}) {
  if (!r) return;
  const dl = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const facts = dl(t("fitRoomLbl"), `<span dir="auto">${esc(r.name)}</span> · <span class="num">${r.w} × ${cm(r.d)}</span>`) + dl(t("fitFromLbl"), t(ORIGIN[roomOrigin(r)]));
  const acc = scanAccuracy(r);
  // (The number and its unit on one line.)
  const foot = `<p class="fine">${t("fitNotYet")}</p><p class="fine">${acc ? t("fitAccuracyScan", { n: cm(acc).replace(" ", "\u00a0") }) : t("fitAccuracy")}</p>`;
  let title, body;
  if (p) {
    const rep = fitReport(r, p, it, U.home && U.home.entrance), [cls, word] = (it ? PLACED : FIT)[rep.verdict];
    title = t(rep.placed && rep.verdict === "big" ? "fitWhyBad" : { fits: "fitWhyFits", tight: "fitWhyTight", big: "fitWhyBig" }[rep.verdict]);
    body = `<p class="fitverdict"><span class="${cls}">${word}</span><b dir="auto">${esc(pName(p))}</b></p>
      <dl class="fitfacts">${facts}${dl(t("fitPieceLbl"), `<span class="num">${sizeFoot(p)}</span>`)}</dl>
      <h3 class="fithead lbl">${t("fitChecked")}</h3>
      <ul class="fitchecks">${rep.checks.map((c) => checkRow(c, p)).join("")}</ul>
      ${rep.rug ? `<p class="fine">${t("ckRug")}</p>` : ""}
      ${rep.spare ? `<p class="fitspare num">${esc(t("fitSpare", { across: cm(rep.spare.across), deep: cm(rep.spare.deep) }))}</p>` : ""}${foot}`;
  } else {
    const rep = roomReport(r), need = rep.rows.filter((x) => x.verdict !== "fits");
    title = t("fitWhyRoom");
    body = `<dl class="fitfacts">${facts}</dl>
      <h3 class="fithead lbl">${t("fitEachPiece")}</h3>
      <ul class="fitchecks plain"><li>${t("ckWalls")}</li><li>${t("ckPieces")}</li><li>${esc(rep.doors.length ? doorsText(rep.doors) : t("ckNoDoors"))}</li></ul>
      ${need.length ? `<ul class="fitchecks">${need.map((x) => { const [cls, word] = PLACED[x.verdict];
        return `<li class="ck ${x.verdict === "big" ? "bad" : "warn"}"><span class="${cls}" aria-hidden="true"></span><span><span class="sr">${word}: </span><b dir="auto">${esc(x.p ? pName(x.p) : "")}</b><small>${x.issues.map((i) => esc(issueText(i, CAT))).join(" ")}</small></span></li>`; }).join("")}</ul>`
      : rep.rows.length ? `<p class="fitverdict"><span class="fit">${t("everythingFits")}</span></p>` : ""}${foot}`;
  }
  $("#fitTitle").textContent = title;
  $("#fitBody").innerHTML = body;
  if (!$("#fitDlg").open) $("#fitDlg").showModal();
  $("#fitBody").scrollTop = 0;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-fit]"); if (!b) return;
  const [kind, id] = b.dataset.fit.split(":"), r = room();
  if (kind === "cat" && CAT[id]) openFitWhy({ p: CAT[id] });
  if (kind === "piece" && r) { const it = r.items.find((i) => i.u === U.sel); if (it && prodOf(it)) openFitWhy({ p: prodOf(it), it }); }
  if (kind === "room") openFitWhy();
  if (kind === "idea") { const o = IDEAS.find((x) => x.id === id); if (o) openFitWhy({ room: ideaRoom(o, lang) }); }
});
$("#fitClose").onclick = () => $("#fitDlg").close();
$("#fitDlg").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

/* ---------- tabs ---------- */
function setMTab(tab, nav = "push") {
  U.mtab = tab; $("#app").dataset.mtab = tab;
  requestAnimationFrame(fitName); // the title changes size between tabs
  document.querySelectorAll(".tabbar button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mtab === tab));
  const tb = $(".tabbar");
  tb.style.setProperty("--ti", ["rooms", "plan", "cat", "list"].indexOf(tab)); // the blue dot slides to it (app.css)
  if (!tb.classList.contains("slides")) requestAnimationFrame(() => tb.classList.add("slides")); // not on the first showing
  if (tab === "list") renderShareBox();
  if (U.home) requestAnimationFrame(renderTabs); // the key strips measure their width now that they are visible
  if (tab === "plan" || U.mode !== "3d") requestAnimationFrame(() => { if (U.mode === "3d") draw3D(); else renderPlan(); }); // measured now that it's visible; leaving Plan lifts the fade
  if (nav && U.home) syncRoute(nav);
}
document.querySelector(".tabbar").addEventListener("click", (e) => { const b = e.target.closest("[data-mtab]"); if (b) crossFade(() => { setMTab(b.dataset.mtab); window.scrollTo(0, 0); }); });

/* ---------- 3D: orbit, and drag furniture across the floor; or walk through the room ---------- */
const T = { ok: false, groups: {}, pick: [] };
function init3D() {
  if (T.ok) return true;
  const box = $("#three");
  if (!window.THREE) { toast(t("need3dNet")); return false; }
  T.r = prepareRenderer(new THREE.WebGLRenderer({ antialias: true }));
  T.r.setPixelRatio(fullRatio());
  // Shadows are drawn again only when something that casts them changes (build3D, a piece moving, a wall
  // dropping to its stub), not on every turn of the view.
  T.r.shadowMap.enabled = true; T.r.shadowMap.type = THREE.PCFSoftShadowMap; T.r.shadowMap.autoUpdate = false;
  box.prepend(T.r.domElement);
  T.scene = new THREE.Scene();
  T.cam = new THREE.PerspectiveCamera(42, 1, 5, 20000);
  // Soft studio reflections, a sky, and a warm key light that casts soft shadows; it is aimed at each room in build3D.
  T.scene.environment = environmentFor(T.r);
  T.sun = addLights(T.scene, { shadowSize: 1024 }).sun;
  T.group = new THREE.Group(); T.scene.add(T.group);
  T.theta = 0.65; T.phi = 0.95; T.zoom = 1;
  notes3D();
  T.ray = new THREE.Raycaster();
  T.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const c = T.r.domElement, pts = new Map();
  let pinch = 0, drag = null, start = null, moved = false, twist3 = null;
  const fingerAngle = () => { const [a, b] = [...pts.values()]; return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI; };
  const ndc = (e) => { const b = c.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); };
  const floorAt = (e) => { T.ray.setFromCamera(ndc(e), T.cam); const p = new THREE.Vector3(); return T.ray.ray.intersectPlane(T.floor, p) ? p : null; };
  c.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture(e.pointerId);
    const seen = U.walk ? "arcasa.seenWalk" : "arcasa.seen3d";
    if (!LS.get(seen, false)) { LS.set(seen, true); notes3D(); }
    // Walking: one finger looks around and a tap walks (or picks a piece); nothing is dragged.
    if (U.walk) { start = pts.size === 1 ? { x: e.clientX, y: e.clientY } : null; moved = pts.size > 1; return; }
    if (pts.size > 1) {
      // A second finger while the first holds a piece: twisting the two turns the piece, instead of zooming.
      if (drag && pts.size === 2) { const it = drag.it; twist3 = { it, x0: it.x, y0: it.y, r0: normRot(it.rot), a0: fingerAngle(), moved: false }; }
      drag = null; return;
    }
    start = { x: e.clientX, y: e.clientY }; moved = false;
    T.ray.setFromCamera(ndc(e), T.cam);
    const hit = T.ray.intersectObjects(T.pick, false)[0];
    const r = room(), fp = floorAt(e);
    if (hit && r && fp) {
      const it = r.items.find((i) => i.u === hit.object.userData.u);
      if (it) {
        if (U.sel !== it.u) { U.sel = it.u; if (U.mtab !== "plan") setMTab("plan"); build3D(); renderInspector(); }
        drag = { it, ox: it.x - fp.x, oy: it.y - fp.z, lifted: false };
        sfx.pick();
      }
    }
  });
  c.addEventListener("pointermove", (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) moved = true;
    if (U.walk) {
      if (pts.size === 1 && moved && T.walk) { Object.assign(T.walk, lookBy(T.walk, e.clientX - prev.x, e.clientY - prev.y, { w: c.clientWidth, h: c.clientHeight, fov: (T.cam.fov * Math.PI) / 180 })); moving(); draw3D(); }
      return;
    }
    if (drag && pts.size === 1) {
      const fp = floorAt(e), r = room(); if (!fp || !r) return;
      const a = rectOf(drag.it);
      let x = Math.round((fp.x + drag.ox) / 5) * 5, y = Math.round((fp.z + drag.oy) / 5) * 5;
      x = Math.max(-a.w * 0.6, Math.min(r.w - a.w * 0.4, x)); y = Math.max(-a.d * 0.6, Math.min(r.d - a.d * 0.4, y));
      if (x !== drag.it.x || y !== drag.it.y) { if (!drag.lifted) { drag.lifted = true; sfx.lift(); } drag.it.x = x; drag.it.y = y; placeGroup(drag.it); moving(); draw3D(); }
      return;
    }
    if (pts.size === 2 && twist3) {
      // Fingers turning clockwise on screen turn the piece clockwise seen from above, which is a smaller angle.
      const t = twist3, rot = snapTurn(room(), t.r0 - (fingerAngle() - t.a0));
      if (rot !== normRot(t.it.rot)) {
        Object.assign(t.it, { x: t.x0, y: t.y0, rot: t.r0 }); turnTo(t.it, rot); t.moved = true;
        sfx.turn(doesntFit(t.it)); build3D(); renderInspector();
      }
      return;
    }
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) T.zoom = Math.max(0.35, Math.min(1.6, T.zoom * (pinch / d)));
      pinch = d;
    } else {
      T.theta -= (e.clientX - prev.x) * 0.008;
      T.phi = Math.max(0.2, Math.min(1.45, T.phi - (e.clientY - prev.y) * 0.006));
    }
    moving(); draw3D();
  });
  const up = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = 0;
    if (U.walk) { if (!pts.size) { if (!moved && start && e.type === "pointerup") walkTap(ndc(e)); start = null; } return; }
    if (twist3 && pts.size < 2) { const { moved: turned } = twist3; twist3 = null; moved = true; if (turned) commit(); }
    if (pts.size) return;
    if (drag) { const { it, lifted } = drag; drag = null; if (lifted) sfx.drop(doesntFit(it)); if (moved) commit(); else renderEditor(); }
    else if (!moved && U.sel) { U.sel = null; renderEditor(); }
    start = null;
  };
  c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
  c.addEventListener("wheel", (e) => { if (U.walk) return; e.preventDefault(); T.zoom = Math.max(0.35, Math.min(1.6, T.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); moving(); draw3D(); }, { passive: false });
  new ResizeObserver(() => { if (U.mode === "3d") draw3D(); }).observe(box);
  T.ok = true;
  return true;
}
const tok = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || "#888";
function placeGroup(it) {
  const g = T.groups[it.u]; if (g) placePiece(g, it);
  T.r.shadowMap.needsUpdate = true;
}
/* While a finger or the mouse moves the view it draws at 1.25x, about half the GPU work of 2x; a moment after it
   stops, one sharp frame at the full resolution. */
const fullRatio = () => Math.min(2, window.devicePixelRatio || 1);
function moving() {
  if (!T.ok || fullRatio() <= 1.25) return;
  if (!T.low) { T.low = true; T.r.setPixelRatio(1.25); }
  clearTimeout(T.settle);
  T.settle = setTimeout(() => { T.low = false; T.r.setPixelRatio(fullRatio()); draw3D(); }, 180);
}
/** Draws the shadows again when a wall or the ceiling has appeared or gone since the last frame. */
function shadowsIfChanged() {
  const sig = (T.walls || []).map((wl) => (wl.full.visible ? 1 : 0)).join("") + (T.ceiling && T.ceiling.visible ? "c" : "");
  if (sig !== T.shadowSig) { T.shadowSig = sig; T.r.shadowMap.needsUpdate = true; }
}
function build3D() {
  if (!T.ok) return;
  const r = room(), g = T.group; if (!r) return;
  // Shared textures (the floor's boards, the contact shadows, the fabric weave) are kept; their materials go.
  g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
  while (g.children.length) g.remove(g.children[0]);
  T.groups = {}; T.pick = [];
  // The floor, walls and ceiling (room3d.js). The ceiling shows only when walking through the room: from outside it would hide it.
  const shell = roomShell(r, { ink: tok("--wall") });
  g.add(shell.group);
  T.ground = shell.floor; T.ceiling = shell.ceiling; T.walls = shell.walls;
  T.ceiling.visible = U.walk;
  const S = Math.max(r.w, r.d), sc = T.sun.shadow.camera;
  T.sun.position.set(r.w / 2 - S * 0.45, S * 1.3, r.d / 2 + S * 0.6); T.sun.target.position.set(r.w / 2, 0, r.d / 2);
  sc.left = sc.bottom = -S * 0.85; sc.right = sc.top = S * 0.85; sc.near = 1; sc.far = S * 4; sc.updateProjectionMatrix();
  // The furniture: the same models "Step inside" shows (room3d.js).
  for (const { it, group, hit } of roomPieces(r, { sel: U.sel, accent: tok("--blue"), bad: tok("--big") })) { g.add(group); T.groups[it.u] = group; T.pick.push(hit); }
  T.r.setClearColor(tok("--ground"));
  // A room made smaller under you while walking: you step back inside it.
  if (T.walk && T.walk.room === r.id) Object.assign(T.walk, keepInside(r, T.walk.x, T.walk.y));
  T.r.shadowMap.needsUpdate = true;
  draw3D();
  if (U.rise === r.id && !U.walk) { U.rise = null; riseWalls(); }
}
/** A new room's walls rise from the floor (600 ms): frames only for that long, then drawing on change again. */
function riseWalls() {
  if (calm() || !T.walls) return;
  const walls = T.walls.flatMap((wl) => [wl.full, wl.stub]), mine = T.walls;
  let t0 = null;
  const step = (now) => {
    if (T.walls !== mine || U.mode !== "3d") { for (const w of walls) w.scale.y = 1; return; } // rebuilt or left meanwhile
    if (t0 === null) t0 = now;
    const u = Math.min(1, (now - t0) / 600);
    for (const w of walls) w.scale.y = Math.max(0.001, ease(u));
    T.r.shadowMap.needsUpdate = true; draw3D();
    if (u < 1) requestAnimationFrame(step);
  };
  for (const w of walls) w.scale.y = 0.001;
  draw3D();
  requestAnimationFrame(step);
}
onTextureLoad(() => draw3D()); // a photo finish's texture has loaded: show it
function draw3D() {
  if (!T.ok || U.mode !== "3d") return;
  const box = $("#three"), w = box.clientWidth, h = box.clientHeight, r = room(); if (!w || !h || !r) return;
  T.r.setSize(w, h); T.cam.aspect = w / h;
  if (U.walk) return drawWalk(r, w, h);
  if (T.ceiling) T.ceiling.visible = false;
  T.cam.fov = 42;
  // Frame the whole room, walls included, with room to spare on every side: the distance at which the room's
  // bounding sphere fits the narrower of the two fields of view, so a tall phone frame never clips the walls.
  const WALL = 260, rad = 0.5 * Math.hypot(r.w, r.d, WALL);
  const vf = (T.cam.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * T.cam.aspect);
  const R = (rad / Math.sin(Math.min(vf, hf) / 2)) * 1.04 * T.zoom, cx = r.w / 2, cz = r.d / 2, cy = WALL * 0.3;
  T.cam.near = Math.max(5, R / 200); T.cam.far = R * 6; T.cam.updateProjectionMatrix();
  T.cam.position.set(cx + R * Math.sin(T.phi) * Math.sin(T.theta), cy + R * Math.cos(T.phi), cz + R * Math.sin(T.phi) * Math.cos(T.theta));
  T.cam.lookAt(cx, cy, cz);
  // Walls between the camera and the room drop to their stubs.
  for (const wl of T.walls || []) { const out = (T.cam.position.x - wl.x) * wl.nx + (T.cam.position.z - wl.y) * wl.ny < 0; wl.full.visible = !out; wl.stub.visible = out; }
  shadowsIfChanged();
  T.r.render(T.scene, T.cam);
}
/* The walk: the 3D view's other camera, at eye height where you stand (T.walk, plan cm), looking where you look.
   You start a step inside the door; drag to look around, tap the floor (or a wall) to walk there. */
function drawWalk(r, w, h) {
  if (!T.walk || T.walk.room !== r.id) T.walk = { room: r.id, ...startSpot(r) };
  const W = T.walk, eye = eyeHeight(r), d = lookDir(W.yaw, W.pitch);
  T.cam.fov = walkFov(w / h); T.cam.near = 5; T.cam.far = 4 * Math.max(r.w, r.d, 500); T.cam.updateProjectionMatrix();
  T.cam.position.set(W.x, eye, W.y); T.cam.lookAt(W.x + d.x, eye + d.y, W.y + d.z);
  for (const wl of T.walls || []) { wl.full.visible = true; wl.stub.visible = false; }
  if (T.ceiling) T.ceiling.visible = true;
  shadowsIfChanged();
  T.r.render(T.scene, T.cam);
}
/** A tap while walking: on a piece it picks it (or lets it go); anywhere else it walks there. */
function walkTap(at) {
  const r = room(); if (!r || !T.walk) return;
  T.ray.setFromCamera(at, T.cam);
  const hit = T.ray.intersectObjects([...T.pick, T.ground, ...(T.walls || []).map((wl) => wl.full)], true)[0];
  const it = hit && T.pick.includes(hit.object) && r.items.find((i) => i.u === hit.object.userData.u);
  if (it) { U.sel = U.sel === it.u ? null : it.u; sfx.pick(); renderEditor(); return; }
  // Through a doorway or a window there's no floor of this room: head for where the tap meets the ground.
  const p = hit ? hit.point : T.ray.ray.intersectPlane(T.floor, new THREE.Vector3());
  if (p) walkTo(r, p.x, p.z);
}
/** Walks to (x, y) on the plan, eased and inside the walls; under reduced motion, in one step. */
function walkTo(r, x, y) {
  const W = T.walk, from = { x: W.x, y: W.y }, to = walkPath(r, from, { x, y }), dist = Math.hypot(to.x - from.x, to.y - from.y);
  cancelAnimationFrame(T.walking);
  if (dist < 5) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { Object.assign(W, to); draw3D(); return; }
  const ms = walkTime(dist);
  let t0 = null; // timed from the first frame, on the frames' own clock
  const step = (now) => {
    if (T.walk !== W || !U.walk || U.mode !== "3d") return; // left the walk, or the room
    if (t0 === null) t0 = now;
    const u = Math.min(1, (now - t0) / ms), k = ease(u);
    W.x = from.x + (to.x - from.x) * k; W.y = from.y + (to.y - from.y) * k; moving(); draw3D();
    if (u < 1) T.walking = requestAnimationFrame(step);
  };
  T.walking = requestAnimationFrame(step);
}
/** Plan, 3D (the room from above, turning) or Walk (through it, at eye height). */
function setView(v) {
  if (v !== "2d" && !window.THREE) {
    // The first time: three.js loads now (three-load.js); the button breathes until it's there.
    const b = $(v === "walk" ? "#vWalk" : "#v3d"); b.setAttribute("aria-busy", "true");
    needThree().then((ok) => { b.removeAttribute("aria-busy"); if (ok) setView(v); else toast(t("need3dNet")); });
    return;
  }
  if (v !== "2d" && !init3D()) return;
  U.mode = v === "2d" ? "2d" : "3d"; U.walk = v === "walk";
  for (const [id, on] of [["#v2d", v === "2d"], ["#v3d", v === "3d"], ["#vWalk", v === "walk"]]) $(id).setAttribute("aria-pressed", on);
  notes3D();
  renderEditor();
}
/** The how-to note for the 3D view's mode: it shows until the first time someone touches the view in that mode. */
function notes3D() {
  for (const n of $("#three").querySelectorAll(".note3d")) {
    const walk = n.dataset.note === "walk";
    n.hidden = walk !== U.walk;
    n.classList.toggle("gone", LS.get(walk ? "arcasa.seenWalk" : "arcasa.seen3d", false));
  }
}
$("#v2d").onclick = () => setView("2d");
$("#v3d").onclick = () => setView("3d");
$("#vWalk").onclick = () => setView("walk");

/* ---------- your own piece ----------
   A piece entered by size, in one of three shapes. It is checked like any other and never priced. */
const OWN_COLOURS = [["Sand", "#c9b89c"], ["Oak", "#b98a55"], ["Walnut", "#5e3d24"], ["Stone grey", "#8a9096"], ["Sage", "#a3ab94"], ["Ink blue", "#3d4b5f"], ["Clay", "#b48a72"], ["Ivory", "#e4ddd0"]];
const OWN_START = { box: { w: 120, d: 60, h: 75 }, round: { w: 90, d: 90, h: 45 }, L: { w: 240, d: 160, h: 80, seat: 90 } };
// A round piece is a circle by its diameter, unless "Oval" is on, which asks for its width and depth.
const ownOval = () => ownState.shape === "round" && $("#oOval").checked;
const ownDlg = $("#ownDlg");
let ownState = { shape: "box", color: OWN_COLOURS[0][1], edit: null, touched: false, kind: null };
const setOwnSizes = (v) => { $("#oW").value = v.w; $("#oD").value = v.d; $("#oH").value = v.h; $("#oSeat").value = v.seat || 90; };
/** Opens the form for a piece of one's own: a new one of `shape`, or `edit` (a plan item). `start` fills in a new one
    that was measured: { name, w, d, h, kind }. */
function openOwn(shape = "box", edit = null, start = null) {
  const r = room();
  if (!r) { toast(t("addRoomFirst")); return; }
  ownState = { shape: OWN_START[shape] ? shape : "box", color: OWN_COLOURS[0][1], edit, touched: !!(edit || start), kind: (!edit && start && start.kind) || null };
  if (edit) { const o = edit.own; ownState.color = o.color; $("#oName").value = o.name; setOwnSizes(o); $("#oOval").checked = o.shape === "round" && o.w !== o.d; }
  else { $("#oName").value = (start && start.name) || ""; setOwnSizes({ ...OWN_START[ownState.shape], ...start }); $("#oOval").checked = !!start && start.w !== start.d; }
  $("#ownDlgTitle").textContent = t(edit ? "ownEditTitle" : "ownTitle");
  $("#oSubmit").textContent = edit ? t("ownSave") : t("ownPlace", { room: r.name });
  $("#oErr").textContent = "";
  syncOwn();
  if (!ownDlg.open) ownDlg.showModal();
}
function readOwn() {
  const v = (id) => Math.round(+$(id).value);
  const w = v("#oW"), d = ownState.shape === "round" && !ownOval() ? w : v("#oD");
  return { name: $("#oName").value.trim().slice(0, 40), shape: ownState.shape, w, d, h: v("#oH"), color: ownState.color, ...(ownState.shape === "L" && { seat: v("#oSeat") }) };
}
const inRange = (n, [lo, hi]) => Number.isFinite(n) && n >= lo && n <= hi;
/** What's wrong with an own piece, in words, or "" when it's fine. */
function ownError(o) {
  if (!o.name) return t("ownErrName");
  if (!inRange(o.w, OWN_LIMITS.w) || !inRange(o.d, OWN_LIMITS.d) || !inRange(o.h, OWN_LIMITS.h)) return t("ownErrSize");
  if (o.shape === "L" && !(inRange(o.seat, OWN_LIMITS.seat) && o.seat <= Math.min(o.w, o.d) - 10)) return t("ownErrSeat");
  return "";
}
function syncOwn() {
  document.querySelectorAll("#oShape [data-shape]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.shape === ownState.shape));
  $("#oSeatF").hidden = ownState.shape !== "L";
  $("#oOvalF").hidden = ownState.shape !== "round";
  $("#oDF").hidden = ownState.shape === "round" && !ownOval();
  $("#oWLabel").textContent = ownState.shape === "round" && !ownOval() ? t("diaCm") : t("widthCm");
  $("#oColours").setAttribute("aria-label", t("colour"));
  $("#oColours").innerHTML = OWN_COLOURS.map(([n, hex]) => `<button class="swatch" type="button" data-ocol="${hex}" aria-pressed="${hex === ownState.color}" aria-label="${esc(colourName(n))}" title="${esc(colourName(n))}"><i style="background:${hex}"></i></button>`).join("");
  // A live drawing of the piece at its proportions, on the plan's dotted floor.
  const o = readOwn(), okSize = inRange(o.w, OWN_LIMITS.w) && inRange(o.d, OWN_LIMITS.d) && (o.shape !== "L" || (o.seat >= 20 && o.seat <= Math.min(o.w, o.d) - 10));
  const p = ownProduct({ ...o, h: inRange(o.h, OWN_LIMITS.h) ? o.h : 1 });
  $("#oPrev").innerHTML = okSize ? `${footprint(p, { tile: true })}<span class="dims num">${sizeText(p)}</span>` : "";
}
$("#oShape").addEventListener("click", (e) => {
  const b = e.target.closest("[data-shape]"); if (!b) return;
  ownState.shape = b.dataset.shape;
  if (!ownState.touched) setOwnSizes(OWN_START[ownState.shape]); // untouched sizes follow the shape's usual size
  syncOwn();
});
$("#oColours").addEventListener("click", (e) => { const b = e.target.closest("[data-ocol]"); if (!b) return; ownState.color = b.dataset.ocol; syncOwn(); $(`#oColours [data-ocol="${ownState.color}"]`).focus(); });
for (const id of ["#oW", "#oD", "#oH", "#oSeat"]) $(id).addEventListener("input", () => { ownState.touched = true; syncOwn(); });
$("#oOval").addEventListener("change", () => { if ($("#oOval").checked && +$("#oD").value === +$("#oW").value) $("#oD").value = Math.max(10, Math.round(+$("#oW").value * 0.6)); syncOwn(); });
$("#ownClose").onclick = () => ownDlg.close();
$("#ownForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const r = room(), o = readOwn(), err = ownError(o);
  $("#oErr").textContent = err;
  if (err || !r) return;
  const p = ownProduct(o);
  if (ownState.edit) {
    // A scanned piece stays the kind of furniture the scan found, so it keeps its model.
    const it = ownState.edit; it.own = it.own && it.own.kind ? { ...o, kind: it.own.kind } : o;
    ownDlg.close(); sfx.place(); commit(); toast(t("ownSaved", { name: o.name }));
    return;
  }
  const spot = freeSpot(r, p) || { x: Math.max(0, Math.round((r.w - p.w) / 10) * 5), y: Math.max(0, Math.round((r.d - p.d) / 10) * 5), rot: 0 };
  // A measured round table is drawn as one in 3D; a measured pillar stays a plain shape.
  const it = { u: uid("i"), sku: OWN, own: ownState.kind ? { ...o, kind: ownState.kind } : o, x: spot.x, y: spot.y, rot: spot.rot };
  r.items.push(it); U.sel = it.u; markFresh(it.u);
  ownDlg.close();
  setMTab("plan");
  commit();
  if (issues(r, it).length) sfx.warn(); else sfx.place();
  toast(issues(r, it).length ? t("placedWarn") : t("ownPlaced", { name: o.name }));
});
// Every "add your own piece" button (the board's tile, the catalog's banner) opens it with that shape.
document.addEventListener("click", (e) => { const b = e.target.closest("[data-own]"); if (b) openOwn(b.dataset.own); });
/** A piece just placed settles onto the plan once. */
function markFresh(u) { FX.place = { u, t: performance.now() }; }

/* ---------- add room ---------- */
const dlg = $("#scanDlg");
function openScan(m = "l") { $("#mErr").textContent = ""; mode(m); if (!dlg.open) dlg.showModal(); }
// How this phone can scan a real room: lidar with Apple's RoomPlan, corners by tapping them (any iPhone with ARKit, or
// Chrome on Android through WebXR), or by walking round it (Auto Scan, the iPhone app). None means a computer, Safari
// or an old phone, which get the demo scanner. Asked once.
const scanTools = Promise.all([canRoomPlan(), canMeasure(), canAutoScan()]).then(([lidar, corners, auto]) => ({ lidar, corners, auto }));
// While it's new, Auto Scan takes the place of tapping the corners only when this is on (docs/AUTOSCAN-PLAN.md).
const AUTO = "arcasa.autoscan";
const autoOn = () => !!U.canAuto && LS.get(AUTO, false) === true;
/** A scan without LiDAR: by walking round the room when Auto Scan is on, else by tapping the corners. */
const noLidarScan = (old = null) => (autoOn() ? walkScan(old) : cornerScan(old));
/** Scans a new room, or `old` again: with LiDAR when the phone has it, else as above. */
const realScan = async (old = null) => ((await scanTools).lidar ? nativeScan(old) : noLidarScan(old));
$("#addRoomBtn").onclick = () => openScan("l");
$("#emptyScan").onclick = () => openScan("l");
$("#scanClose").onclick = () => dlg.close();
function mode(m) { $("#modeLidar").setAttribute("aria-pressed", m === "l"); $("#modeManual").setAttribute("aria-pressed", m === "m"); $("#lidarPane").hidden = m !== "l"; $("#manualPane").hidden = m !== "m"; }
$("#modeLidar").onclick = () => mode("l");
$("#modeManual").onclick = () => mode("m");
$("#scanCam").onclick = () => { dlg.close(); launchScanner(); };
// The iPhone app scans the real room, and any room can be rescanned. A phone with LiDAR can use Apple RoomPlan or the
// other way, whichever the user picks; other iPhones use the other way: tapping the corners, or Auto Scan when it's on.
$("#scanCorners").onclick = () => { dlg.close(); noLidarScan(); };
/** The add-room sheet's words for how this phone scans. */
function scanWords(lidar) {
  const say = (sel, key) => { const el = $(sel); el.dataset.i18n = key; el.textContent = t(key); };
  const auto = autoOn();
  // In the browser a hidden corner can't be found from its walls, as in the iPhone app; aiming through the furniture works.
  if (!lidar) {
    say("#scanP1", auto ? "asIntro" : "crIntro");
    say("#scanP2", auto ? "asIntro2" : measuringInBrowser() ? "crIntro2Web" : "crIntro2");
    say("#scanCamText", auto ? "asOpenBtn" : "crOpen");
  } else {
    say("#scanP2", "lidarNative");
    if (U.canTap) say("#scanCamText", "lidarScan");
    say("#scanCorners", auto ? "asOpenBtn" : "crOpen");
  }
  $("#autoScanNote").hidden = !auto;
}
scanTools.then(({ lidar, corners, auto }) => {
  if (!lidar && !corners) return;
  U.canScan = true;
  U.canTap = lidar && corners; // both ways to scan, so both buttons
  U.canAuto = auto;
  $("#scanCorners").hidden = !U.canTap;
  $("#autoScanPick").hidden = !auto;
  $("#autoScanOn").checked = autoOn();
  $("#autoScanOn").onchange = (e) => { LS.set(AUTO, e.target.checked); scanWords(lidar); if (U.home) renderInspector(); };
  scanWords(lidar);
  if (U.home) renderInspector();
});
function addRoom(r) {
  const id = uid("r");
  // A scan's own pieces keep their size, and stay marked as scanned so a rescan can replace them.
  const items = (r.items || []).map((it) => copyPiece(it, uid("i")));
  // A scanned room has only a name, so its type is read from that; the user can change it in the inspector.
  U.home.rooms.push({ id, ...r, type: roomType(r), items });
  U.rise = id; // its walls rise from the floor the first time it's seen in 3D
  U.active = id; U.sel = null; commit();
}
async function launchScanner() {
  if (!U.home) return;
  const { lidar, corners } = await scanTools;
  if (lidar || corners) return realScan();
  await needThree(); // the camera scanner draws with three.js; without it, it says so and opens the manual form
  openScanner({ toast, onManual: () => openScan("m"), onDone: placeScannedRoom });
}
async function placeScannedRoom(r) {
  const n = U.home.rooms.filter((x) => x.name === r.name || x.name.startsWith(r.name + " ")).length;
  const named = { ...r, name: n ? `${r.name} ${n + 1}` : r.name };
  await showBuilding(named);
  addRoom(named);
  setMTab("plan");
  setView("3d");
  toast(t("roomAdded3d", { room: room().name }));
}
/** A RoomPlan scan: a new room, or a rescan of `old`. Native errors show as they are, so they can be reported. */
async function nativeScan(old = null) {
  let res;
  try { res = await runRoomPlan(); }
  catch (e) { sfx.warn(); toast(t("nsFailed", { msg: e.message })); return; }
  if (!res) return; // cancelled
  if (!res.room) { sfx.warn(); toast(t("nsNoWalls")); return; }
  const opts = { ...res, debug: debugOn(), toast };
  if (old) reviewRescan({ ...opts, old, onUpdate: () => updateScannedRoom(old.id, res.room) });
  else reviewScan({ ...opts, onAdd: placeScannedRoom, onAgain: () => nativeScan() });
}
/** A room tapped corner by corner: a new one, or `old` measured again. */
async function cornerScan(old = null) {
  let res;
  try { res = await tapRoom(); }
  catch (e) { sfx.warn(); toast(t("nsFailed", { msg: e.message })); return; }
  if (!res) return; // cancelled
  if (!res.tapped) { sfx.warn(); toast(t("crBadOutline")); return; }
  const opts = { ...res, debug: debugOn(), toast };
  reviewTapped({ ...opts, old, onAgain: () => cornerScan(old),
    onAdd: (r) => (old ? reviewRescan({ ...opts, old, room: r, onUpdate: () => updateScannedRoom(old.id, r) }) : placeScannedRoom(r)) });
}
/**
 * An Auto Scan: a new room, or `old` again. It finds no furniture yet, so a room scanned again loses the furniture an
 * earlier scan found, as a LiDAR rescan replaces it; pieces the user placed stay. A ceiling it didn't see isn't a missing
 * one: the old height stays. A side of the room it never saw is pointed out on the review card. Either way, what the
 * phone measured can be saved as a file (Save scan file), for a room that came out wrong to be looked into.
 */
async function walkScan(old = null) {
  let res;
  try { res = await autoScan(); }
  catch (e) { sfx.warn(); toast(t("nsFailed", { msg: e.message })); return; }
  if (!res) return; // cancelled
  if (!res.room) {
    sfx.warn();
    reviewNoRoom({ message: t("asNoRoom"), save: (card) => saveScanFile(card, res, toast), onAgain: () => walkScan(old) });
    return;
  }
  const room = old ? { ...res.room, name: old.name, ...(!res.room.h && old.h && { h: old.h }) } : res.room;
  const save = (card) => saveScanFile(card, { raw: res.raw, room }, toast);
  const opts = { ...res, room, note: res.closed ? "" : t("asOpenSide"), debug: debugOn(), toast, save };
  if (old) reviewRescan({ ...opts, old, onUpdate: () => updateScannedRoom(old.id, room) });
  else reviewScan({ ...opts, onAdd: placeScannedRoom, onAgain: () => walkScan() });
}
/** Puts a rescan into its room. Planned pieces never move: anything that no longer fits gets the usual warning. */
function updateScannedRoom(id, scan) {
  const i = U.home ? U.home.rooms.findIndex((x) => x.id === id) : -1;
  if (i < 0) return;
  const r = applyRescan(U.home.rooms[i], scan, () => uid("i"));
  U.home.rooms[i] = r; U.active = id; U.sel = null;
  setMTab("plan");
  commit();
  const n = r.items.filter((it) => issues(r, it).length).length;
  if (n) { sfx.warn(); toast(t("rsUpdatedWarn", { room: r.name, n })); } else { sfx.place(); toast(t("rsUpdated", { room: r.name })); }
}
$("#manualPane").addEventListener("submit", (e) => {
  e.preventDefault();
  const err = $("#mErr");
  const name = $("#mName").value.trim().slice(0, 40) || t("roomFallback");
  const w = Math.round(+$("#mW").value), d = Math.round(+$("#mD").value);
  const dw = $("#mDoorWall").value, dwd = Math.round(+$("#mDoorW").value), off = Math.round(+$("#mDoorOff").value);
  const ww = $("#mWinWall").value, wwd = Math.round(+$("#mWinW").value);
  const len = (wall) => (wall === "N" || wall === "S" ? w : d);
  if (!(w >= 100 && w <= 2000 && d >= 100 && d <= 2000)) return (err.textContent = t("errWD"));
  if (!(dwd >= 40 && dwd <= 400)) return (err.textContent = t("errDoorW"));
  if (!(off >= 0) || off + dwd > len(dw)) return (err.textContent = t("errDoorFit", { len: len(dw), max: len(dw) - dwd }));
  const windows = [];
  if (ww) {
    if (!(wwd >= 40 && wwd <= len(ww))) return (err.textContent = t("errWin", { len: len(ww) }));
    windows.push({ wall: ww, off: Math.round((len(ww) - wwd) / 2), w: wwd });
  }
  err.textContent = "";
  const r = { name, type: $("#mType").value, w, d, doors: [{ wall: dw, off, w: dwd }], windows };
  nameTyped = false;
  dlg.close();
  showBuilding(r).then(() => { addRoom(r); setMTab("plan"); toast(t("roomAddedFurn", { room: name })); });
});

/* ---------- layout sheet ---------- */
function sheetMarkup(home, { editable = false } = {}) {
  const { total } = basketData(home), pt = home.partner && home.partner.on, brand = pt ? home.partner.name || t("yourStudio") : "";
  const date = fmtDate(Date.now(), true);
  const area = home.rooms.reduce((s, r) => s + floorArea(r), 0) / 10000;
  return `<header><div><h2 dir="auto">${esc(home.name)}</h2>${home.nameAr ? `<p class="by" lang="ar" dir="rtl">${esc(home.nameAr)}</p>` : ""}<p class="by" id="sheetBrand">${pt ? esc(t("preparedBy", { name: brand })) : t("layoutPlan")}</p></div>
    <div class="docmeta"><div>${date}</div><div class="num">${count(home.rooms.length, "room")} · ${area.toFixed(1)} ${m2}</div><div>${t("furnitureTotal")}: <strong>${AED(total)}</strong></div></div></header>
    ${pt && editable ? `<label class="field" style="max-width:320px;margin-bottom:6px">${t("studioName")}<input id="pName" dir="auto" maxlength="60" value="${esc(home.partner.name)}" placeholder="${esc(t("studioPh"))}"></label>` : ""}
    ${home.rooms.length ? "" : `<p class="empty">${t("noRoomsYet")}</p>`}
    ${home.rooms.map((r, ix) => {
      const m = planMarkup(r, { k: "s" + ix, key: true }), cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
      return `<h3><span dir="auto">${esc(r.name)}</span> <span class="dimsize num">${r.w} × ${cm(r.d)}</span></h3>
      <div class="roomsheet"><svg viewBox="${m.viewBox}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(r.name)} plan">${m.markup}</svg>
      <div class="tbl"><table><thead><tr><th>${t("thPiece")}</th><th class="num">${t("thSize")} <span class="unit">(${t("unitCm")})</span></th><th class="num">${t("thAED")}</th></tr></thead><tbody>
      ${r.items.length ? r.items.filter((i) => prodOf(i)).map((i, no) => { const p = prodOf(i), iss = issues(r, i), opt = optionOf(i); return `<tr><td><span class="keyno num">${no + 1}</span><span dir="auto">${esc(pName(p))}</span><div class="meta">${p.own ? t("ownPiece") : esc(retailer(p.retailer))}${shapeOf(p) !== "box" ? ` · ${shapeName(p)}` : ""}${opt ? ` · ${esc(colourName(opt.name))}` : ""}${iss.length ? ` · <span style="color:var(--big)">${esc(issueText(iss[0], CAT))}</span>` : ""}</div></td><td class="num">${p.w}×${p.d}×${p.h}</td><td class="num">${p.own ? "—" : num(p.price)}</td></tr>`; }).join("") : `<tr><td colspan="3" style="color:var(--ink-2)">${t("noFurnitureShort")}</td></tr>`}
      <tr><td><strong>${t("roomTotal")}</strong></td><td></td><td class="num"><strong>${num(cost)}</strong></td></tr></tbody></table></div></div>`;
    }).join("")}
    <div class="foot">${t("sheetFoot")}${pt ? t("madeWith") : ""}</div>`;
}
function renderShareBox() {
  const box = $("#shareBox");
  if (!signedIn()) { box.innerHTML = `<p class="fine">${t("shareNeedAcct")}</p>`; return; }
  const tokn = U.home.shareToken;
  if (!tokn) { box.innerHTML = `<button class="btn primary" id="shareOn" type="button">${t("createShare")}</button><p class="fine">${t("shareNote")}</p>`; }
  else {
    const url = publicOrigin() + "/share/" + tokn;
    box.innerHTML = `<input class="input" id="shareUrl" dir="ltr" readonly value="${esc(url)}" aria-label="${t("shareLink")}"><button class="btn primary" id="shareCopy" type="button">${icon("copy")}${t("copy")}</button><button class="btn small danger" id="shareOff" type="button">${t("stopSharing")}</button>`;
    $("#shareCopy").onclick = () => copy(url, t("linkCopied"));
    $("#shareUrl").onfocus = (e) => e.target.select();
  }
  const on = $("#shareOn"), off = $("#shareOff");
  if (on) on.onclick = async () => {
    on.disabled = true;
    try { await doSave(); const r = await api(`/homes/${U.home.id}/share`, { method: "POST" }); U.home.shareToken = r.token; cacheHome(U.home); renderShareBox(); toast(t("shareCreated")); }
    catch (e) { toast(e.message); on.disabled = false; }
  };
  if (off) off.onclick = async () => {
    try { await api(`/homes/${U.home.id}/share`, { method: "DELETE" }); U.home.shareToken = null; cacheHome(U.home); renderShareBox(); toast(t("sharingStopped")); }
    catch (e) { toast(e.message); }
  };
}
function openSheet() {
  $("#sheetDoc").innerHTML = sheetMarkup(U.home, { editable: true });
  const pn = $("#pName");
  if (pn) pn.addEventListener("input", (e) => { U.home.partner.name = e.target.value.slice(0, 60); scheduleSave(); $("#sheetBrand").textContent = t("preparedBy", { name: U.home.partner.name || t("yourStudio") }); });
  $("#sheet").hidden = false; $("#sheet").scrollTop = 0;
}
$("#sheetBtn").onclick = openSheet;
/** The list as a PDF: the layout sheet, which has the plans and the list, and the browser's print dialog, where "Save as PDF" is. */
function savePdf() { openSheet(); setTimeout(() => window.print(), 250); }
/** The list to send: the phone's share sheet where there is one, else copied as text. A shared home's link goes with it. */
async function shareList() {
  const text = listText(U.home) + (signedIn() && U.home.shareToken ? `\n${publicOrigin()}/share/${U.home.shareToken}\n` : "");
  if (navigator.share) {
    try { await navigator.share({ title: t("listTitle", { home: U.home.name }), text }); return; }
    catch (e) { if (e && e.name === "AbortError") return; } // closed without sharing; anything else, copy instead
  }
  copy(text, t("listCopied"));
}
$("#sheetClose").onclick = () => ($("#sheet").hidden = true);
$("#printBtn").onclick = () => window.print();
function planJSON(home) {
  return JSON.stringify({
    home: home.name, units: "cm", generated: new Date().toISOString().slice(0, 10),
    rooms: home.rooms.map((r) => ({
      name: r.name, width_cm: r.w, depth_cm: r.d, ...(r.h && { ceiling_cm: r.h }),
      // A shaped room's real outline; its doors and windows then name a wall by number, from that corner to the next.
      ...(isShaped(r) && { outline_cm: r.outline }),
      doors: r.doors.map((d) => ({ ...(Number.isInteger(d.edge) ? { wall_number: d.edge } : { wall: d.wall }), offset_cm: d.off, width_cm: d.w })),
      windows: r.windows.map((d) => ({ ...(Number.isInteger(d.edge) ? { wall_number: d.edge } : { wall: d.wall }), offset_cm: d.off, width_cm: d.w })),
      furniture: r.items.filter((i) => prodOf(i)).map((i) => { const p = prodOf(i), a = rectOf(i); const opt = optionOf(i); return { sku: p.id, name: p.name, shape: shapeOf(p), ...(shapeOf(p) === "L" && { corner_side: sideOf(p, i) }), ...(opt && { colour: opt.name }), ...(p.own ? { already_owned: true } : { retailer: p.retailer, price_aed: p.price }), x_cm: a.x, y_cm: a.y, width_cm: a.w, depth_cm: a.d, height_cm: p.h, rotation: i.rot }; }),
    })),
  }, null, 2);
}
function listText(home) {
  const { by, total } = basketData(home);
  let out = t("listTitle", { home: home.name }) + "\n";
  for (const [ret, arr] of Object.entries(by)) { out += `\n${retailer(ret)}\n`; for (const x of arr) out += `  ${pName(x.p)} (${x.p.w}x${cm(x.p.d)}, ${x.room}${x.opt ? `, ${colourName(x.opt.name)}` : ""}) — ${AED(x.p.price)}\n`; }
  return out + `\n${t("total")}: ${AED(total)}\n${t("totalNote")}\n`;
}
function copy(text, msg) {
  const fallback = () => { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* blocked */ } ta.remove(); toast(ok ? msg : t("copyBlocked")); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(msg), fallback); else fallback();
}
$("#copyList").onclick = () => copy(listText(U.home), t("listCopied"));
$("#copyJson").onclick = () => copy(planJSON(U.home), t("dataCopied"));

/* ---------- public share page ---------- */
async function openShare(token) {
  show("shareView");
  $("#shareDoc").innerHTML = loader(t("loadingShared"));
  try {
    const { home } = await api("/share/" + token);
    document.title = home.name + " · " + t("brand");
    $("#shareDoc").innerHTML = sheetMarkup(home) + `<p style="margin-top:14px"><button class="btn primary" id="sharePrint" type="button">${icon("doc")}${t("print")}</button></p>`;
    $("#sharePrint").onclick = () => window.print();
  } catch (e) {
    $("#shareDoc").innerHTML = `<h2>${t("planUnavailable")}</h2><p class="empty">${esc(e.message)}</p>`;
  }
}

/* ============ start ============ */
async function boot() {
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
  const m = location.pathname.match(/^\/share\/([\w-]+)/);
  if (m) { H.off = true; return openShare(m[1]); }
  // A password reset link: /reset#token
  if (location.pathname === "/reset" && /^#[\w-]{20,64}$/.test(location.hash)) {
    resetToken = location.hash.slice(1);
    showAuth("reset");
    return;
  }
  if (step().dlgs.length) stepBack(); // reloaded with a dialog open (the language switch): the dialog's step goes with it
  const r = parseRoute(location.pathname);
  const open = () => (r.view === "home" ? openHome(r.id, null, { room: r.room, tab: r.tab, nav: "replace" }) : openHomes(true));
  if (signedIn()) {
    try { const me = await api("/me"); session.set({ ...session.get(), user: me.user }); }
    catch (e) { if (e.status === 401) return showAuth("in", true); }
    return open();
  }
  if (LS.get("arcasa.guest", false)) return open();
  showAuth();
}

/* Launch splash: let the home finish furnishing itself, then fade to whatever boot showed. */
const splashStart = performance.now();
function hideSplash() {
  const el = $("#splash"); if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = Math.max(0, (reduce ? 500 : 2600) - (performance.now() - splashStart));
  setTimeout(() => { el.classList.add("leaving"); el.addEventListener("animationend", (e) => { if (e.target === el) el.remove(); }); setTimeout(() => el.remove(), 800); }, wait);
}
boot().finally(hideSplash);
