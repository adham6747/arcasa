// The iPhone's own room scanner: Apple RoomPlan, through the RoomScan plugin in the iOS app
// (ios/App/App/RoomScanPlugin.swift). roomplan.js turns its measurements into an Arcasa room; this file runs the
// scan and shows the review card and the rescan comparison. On the website, and on phones without LiDAR, none of
// it appears and the sandbox scanner (scanner.js) runs as before.
import { convertRoomPlan, rescanChanges, floorArea } from "./roomplan.js";
import { ROOM_TYPES } from "./geometry.js";
import { t, cm, m2, count, roomTypeName } from "./i18n.js";
import { LS } from "./api.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The plugin, when this is the iPhone app. There's no bundler, so it's reached through the bridge's global. */
function plugin() {
  const cap = window.Capacitor;
  return (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && cap.Plugins && cap.Plugins.RoomScan) || null;
}

let supported = null;
/** Resolves true when this is the iPhone app on a phone that can run RoomPlan (one with LiDAR). Asked once. */
export function canRoomPlan() {
  if (!supported) {
    const p = plugin();
    supported = p ? p.isSupported().then((r) => !!(r && r.supported), () => false) : Promise.resolve(false);
  }
  return supported;
}

/* ---------- Scan details, for debugging without Xcode ----------
   Hidden. On with ?debug=1 in the address, off with ?debug=0.
   The review card then has a Scan details button that copies the raw scan and the room made from it. */
const DEBUG = "arcasa.debug";
{
  const q = new URLSearchParams(location.search).get("debug");
  if (q === "1") LS.set(DEBUG, true);
  else if (q === "0") LS.del(DEBUG);
}
export const debugOn = () => LS.get(DEBUG, false) === true;

/** Names in the user's language: what the scanner recognised, and the room it guessed from that. */
export const NAMES = {
  pieceName: (c, v) => t("rp_" + (v || c)), // v: what kind of sofa, table, chair or storage (iOS 17), e.g. "sofa_l"
  roomName: (k) => (ROOM_TYPES[k] ? roomTypeName(k, ROOM_TYPES[k]) : t("rm_" + k)),
};

/**
 * Opens the scanner. Resolves with { raw, room }, where room is null when the scan found no walls,
 * or with null when the user cancels. Rejects with the scanner's own message when something goes wrong.
 */
export async function runRoomPlan() {
  const p = plugin();
  if (!p) throw new Error(t("nsUnavailable"));
  let raw;
  try {
    raw = await p.scan({ hint: t("nsHint"), done: t("nsDone"), cancel: t("scCancel"), building: t("nsBuilding") });
  } catch (e) {
    const msg = e && typeof e === "object" ? e.message : String(e ?? "");
    if (msg === "cancelled" || (e && e.code === "cancelled")) return null;
    throw new Error(msg || t("nsUnknown"));
  }
  return { raw, room: convertRoomPlan(raw, NAMES) };
}

/** A full-screen card over the app, like the sandbox scanner's. Returns the card and a close function. */
export function sheet(label, html, onEscape) {
  const back = document.activeElement;
  const root = document.createElement("div");
  root.className = "scanner scanreview";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", label);
  root.innerHTML = `<div class="sc-card">${html}</div>`;
  document.body.appendChild(root);
  document.body.classList.add("scanning");
  const keys = (e) => { if (e.key === "Escape") { e.preventDefault(); onEscape(); } };
  document.addEventListener("keydown", keys);
  const close = () => {
    document.removeEventListener("keydown", keys);
    root.remove();
    document.body.classList.remove("scanning");
    if (back && document.contains(back) && back.focus) back.focus();
  };
  return { card: root.querySelector(".sc-card"), close };
}

/** Copies what the phone sent and what was made from it; with no clipboard, shows them in `card` to copy by hand. */
export async function copyDetails(card, details, toast) {
  const text = JSON.stringify(details, null, 1);
  try { await navigator.clipboard.writeText(text); toast(t("nsCopied")); return; } catch { /* no clipboard here: show it instead */ }
  let box = card.querySelector("[data-json]");
  if (!box) {
    box = document.createElement("textarea");
    box.className = "input mono scanjson";
    box.setAttribute("data-json", "");
    box.setAttribute("aria-label", t("nsDetails"));
    box.readOnly = true;
    box.rows = 6;
    box.value = text;
    card.appendChild(box);
  }
  box.focus();
  box.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { /* not allowed */ }
  toast(t(copied ? "nsCopied" : "nsCopyBox"));
}
const detailsBtn = (debug) => (debug ? `<button class="linkbtn" type="button" data-details>${t("nsDetails")}</button>` : "");
/** Auto Scan's "Save scan file", when the card is given `save`: what the phone measured, for a room that came out wrong. */
const saveBtn = (save) => (save ? `<p class="fine">${t("asSaveNote")}</p><button class="linkbtn" type="button" data-savescan>${t("asSave")}</button>` : "");

/** One scan, two rooms (docs/LIDAR-SCAN-PLAN.md): Empty room (walls, doors and windows only) or As it is (with the
    furniture it found, as the user's own pieces). Shown when the scan found furniture; `on` is the starting choice. */
const resultSwitch = (on = "asis") => `<div class="seg" role="group" aria-label="${t("scResult")}">
  <button type="button" data-result="empty" aria-pressed="${on === "empty"}">${t("scEmpty")}</button>
  <button type="button" data-result="asis" aria-pressed="${on === "asis"}">${t("scAsIs")}</button></div>`;
/** Wires the switch: fn(empty) runs on every change. Returns a getter for the current choice. */
function wireResult(card, fn) {
  const btns = [...card.querySelectorAll("[data-result]")];
  const isEmpty = () => btns.some((b) => b.dataset.result === "empty" && b.getAttribute("aria-pressed") === "true");
  for (const b of btns) b.onclick = () => { for (const x of btns) x.setAttribute("aria-pressed", String(x === b)); fn(isEmpty()); };
  fn(isEmpty());
  return isEmpty;
}

/**
 * What the scan found, before it becomes a room: its name (editable), size, ceiling, doors, windows and furniture,
 * with the Empty room / As it is switch when it found furniture.
 */
export function reviewScan({ raw, room, note = "", debug = false, toast = () => {}, save = null, onAdd, onAgain }) {
  const items = room.items;
  const { card, close } = sheet(t("scCaptured"), `<h2>${t("scCaptured")}</h2>
    <label class="field">${t("roomName")}<input data-name dir="auto" maxlength="40" value="${esc(room.name)}"></label>
    <dl class="kv"><dt>${t("scWidth")}</dt><dd class="mono">${cm(room.w)}</dd><dt>${t("scDepth")}</dt><dd class="mono">${cm(room.d)}</dd>
      ${room.h ? `<dt>${t("scCeiling")}</dt><dd class="mono">${cm(room.h)}</dd>` : ""}
      ${room.acc ? `<dt>${t("scAccuracy")}</dt><dd class="mono">±${cm(room.acc)}</dd>` : ""}
      <dt>${t("scFloorArea")}</dt><dd class="mono">${(floorArea(room) / 10000).toFixed(1)} ${m2}</dd>
      <dt>${t("scDoors")}</dt><dd class="mono">${room.doors.length}</dd><dt>${t("scWindows")}</dt><dd class="mono">${room.windows.length}</dd></dl>
    ${note ? `<p class="fine scannote">${esc(note)}</p>` : ""}
    ${items.length ? `${resultSwitch()}
      <div data-asis><h3>${t("scFurnFound")}</h3>
      <ul class="sc-list">${items.map((i) => `<li><span dir="auto">${esc(i.own.name)}</span><span class="mono">${i.own.w}×${i.own.d}</span></li>`).join("")}</ul>
      <p class="fine">${t("nsOwnNote")}</p></div>
      <p class="fine" data-emptynote>${t("scEmptyNote", { pieces: count(items.length, "piece") })}</p>` : `<p class="fine">${t("scNoFurn")}</p>`}
    <button class="btn primary big" type="button" data-add>${t("addRoomBtn")}</button>
    <button class="btn big" type="button" data-again>${t("scAgain")}</button>
    <button class="linkbtn" type="button" data-cancel>${t("scCancel")}</button>
    ${saveBtn(save)}
    ${detailsBtn(debug)}`, () => close());
  const $ = (s) => card.querySelector(s);
  const empty = items.length ? wireResult(card, (e) => { $("[data-asis]").hidden = e; $("[data-emptynote]").hidden = !e; }) : () => false;
  $("[data-add]").onclick = () => {
    const name = $("[data-name]").value.trim().slice(0, 40) || room.name;
    close();
    onAdd({ ...room, name, items: empty() ? [] : items });
  };
  $("[data-again]").onclick = () => { close(); onAgain(); };
  $("[data-cancel]").onclick = () => close();
  if (save) $("[data-savescan]").onclick = () => save(card);
  if (debug) $("[data-details]").onclick = () => copyDetails(card, { raw, room }, toast);
  $("[data-add]").focus();
}

/** A scan that found no room: why, with Scan again, and Auto Scan's Save scan file when given `save`. */
export function reviewNoRoom({ message, save = null, onAgain }) {
  const { card, close } = sheet(message, `<p class="scannote">${esc(message)}</p>
    <button class="btn primary big" type="button" data-again>${t("scAgain")}</button>
    <button class="linkbtn" type="button" data-cancel>${t("close")}</button>
    ${saveBtn(save)}`, () => close());
  const $ = (s) => card.querySelector(s);
  $("[data-again]").onclick = () => { close(); onAgain(); };
  $("[data-cancel]").onclick = () => close();
  if (save) $("[data-savescan]").onclick = () => save(card);
  $("[data-again]").focus();
}

/**
 * A rescan of a room that already exists: what would change, then Update room or Keep the old one.
 * Updating is the caller's (roomplan.js applyRescan): planned pieces stay where they were.
 */
export function reviewRescan({ old, raw, room, note = "", debug = false, toast = () => {}, save = null, onUpdate }) {
  const c = rescanChanges(old, room), furn = (room.items || []).length > 0;
  // Before and after read left to right in both languages.
  const pair = ([a, b], unit = false) => `<span dir="ltr">${a ?? "–"} → ${unit ? cm(b) : b}</span>`;
  const { card, close } = sheet(t("rsTitle", { room: old.name }), `<h2 dir="auto">${esc(t("rsTitle", { room: old.name }))}</h2>
    <dl class="kv"><dt>${t("scWidth")}</dt><dd class="mono">${pair(c.w, true)}</dd><dt>${t("scDepth")}</dt><dd class="mono">${pair(c.d, true)}</dd>
      ${c.h[1] != null ? `<dt>${t("scCeiling")}</dt><dd class="mono">${pair(c.h, true)}</dd>` : ""}
      ${room.acc ? `<dt>${t("scAccuracy")}</dt><dd class="mono">±${cm(room.acc)}</dd>` : ""}
      <dt>${t("scDoors")}</dt><dd class="mono">${pair(c.doors)}</dd><dt>${t("scWindows")}</dt><dd class="mono">${pair(c.windows)}</dd>
      ${room.source === "corners" || room.source === "autoscan" ? "" : `<dt>${t("scFurnFound")}</dt><dd class="mono">${c.found}</dd>`}</dl>
    ${note ? `<p class="fine scannote">${esc(note)}</p>` : ""}
    ${furn ? resultSwitch() : ""}
    <p class="fine" data-rsnote>${t(furn ? "rsNote" : room.source !== "corners" && room.source !== "autoscan" ? "rsNote" : (old.items || []).some((i) => i.scanned) ? "crRescanGone" : "crRescanNote")}</p>
    <button class="btn primary big" type="button" data-update>${t("rsUpdate")}</button>
    <button class="btn big" type="button" data-keepold>${t("rsKeepOld")}</button>
    ${saveBtn(save)}
    ${detailsBtn(debug)}`, () => close());
  const $ = (s) => card.querySelector(s);
  // Empty room: the last scan's furniture goes and this scan's isn't added; pieces the user planned stay either way.
  const empty = furn ? wireResult(card, (e) => { $("[data-rsnote]").textContent = t(e ? "rsEmptyNote" : "rsNote"); }) : () => false;
  $("[data-update]").onclick = () => { close(); onUpdate(empty() ? { ...room, items: [] } : room); };
  $("[data-keepold]").onclick = () => close();
  if (save) $("[data-savescan]").onclick = () => save(card);
  if (debug) $("[data-details]").onclick = () => copyDetails(card, { raw, room }, toast);
  $("[data-update]").focus();
}
