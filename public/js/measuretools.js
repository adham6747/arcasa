// The AR measuring tools (docs/SCANNER-PLAN.md, Phase 2), through the ARMeasure plugin in the iPhone app
// (ios/App/App/ARMeasurePlugin.swift). It works on any iPhone with ARKit, with or without LiDAR. The phone sends the
// points that were tapped; measure.js does the maths. This file runs the camera and the Measure sheet. On the website,
// and in an app without the plugin, the Measure button stays hidden.
import { sizeBetween } from "./measure.js";
import { ROOM_LIMITS } from "./geometry.js";
import { copyDetails } from "./nativescan.js";
import { t, cm } from "./i18n.js";

const $ = (s) => document.querySelector(s);
const MAX = { gap: ROOM_LIMITS.w[1], height: ROOM_LIMITS.h[1] }; // cm: as long, or as high, as a room can be
const HINTS = { distance: ["msFirst", "msSecond"], floor: ["msFloorFirst", "msFloorSecond"], height: ["msHighFirst", "msHighSecond"] };

/** The plugin, when this is the iPhone app. There's no bundler, so it's reached through the bridge's global. */
function plugin() {
  const cap = window.Capacitor;
  return (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && cap.Plugins && cap.Plugins.ARMeasure) || null;
}

/** Resolves true when this is the iPhone app on a phone that can measure with its camera. */
export async function canMeasure() {
  const p = plugin();
  if (!p) return false;
  try { return !!(await p.isSupported()).supported; } catch { return false; }
}

/** The words on the camera screen, in the user's language. "{n}" is filled in by the phone. */
const labels = (mode) => ({
  add: t("msAdd"), undo: t("msUndo"), done: t("nsDone"), cancel: t("scCancel"), length: cm("{n}"),
  first: t(HINTS[mode][0]), second: t(HINTS[mode][1]), ready: t("msReady"),
  starting: t("msStarting"), noSurface: t("msNoSurface"), noTop: t("msNoTop"),
  floorFound: t("msFloorFound"), ceilingFound: t("msCeilingFound"), noCeiling: t("msNoCeiling"), slowly: t("msSlowly"), dark: t("msDark"), texture: t("msTexture"),
  noCamera: t("msNoCamera"),
});

/**
 * Opens the camera to tap two points. Resolves with { raw, size }, where size is whole cm (null when both taps landed in
 * one spot), or with null when the user cancels. Rejects with a sentence to show when something goes wrong.
 */
async function measure(mode) {
  const p = plugin();
  if (!p) throw new Error(t("msUnavailable"));
  let raw;
  try {
    raw = await p.measure({ mode, labels: labels(mode) });
  } catch (e) {
    const msg = e && typeof e === "object" ? e.message : String(e ?? "");
    if (msg === "cancelled" || (e && e.code === "cancelled")) return null;
    throw new Error(msg || t("msUnknown"));
  }
  return { raw, size: sizeBetween(raw && raw.points, mode) };
}

/**
 * Sets up the Measure sheet: pick a tool, measure, then use the result. `onGap` and `onHeight` get a size in whole cm to
 * find furniture for. A height a ceiling can have can also go to the open room (`room()`, or null) through `onCeiling`.
 * The size can be typed over, for anyone who checks it with a tape.
 */
export function setUpMeasure({ toast, room, onGap, onHeight, onCeiling, debugOn }) {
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
    $("#msTools").hidden = result; $("#msResult").hidden = !result; err.textContent = "";
    $("#measureTitle").textContent = t(!result ? "msTitle" : toCeiling() ? "msToCeiling" : high() ? "msHighTitle" : "msGapTitle");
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
  $("#msTools").addEventListener("click", (e) => { const b = e.target.closest("[data-measure]"); if (b) run(b.dataset.measure); });
  $("#msAgain").onclick = () => run(last.mode);
  $("#msDetails").onclick = () => copyDetails($("#msResult"), last, toast);
  size.addEventListener("input", offerCeiling);
  ceiling.onclick = () => { dlg.close(); onCeiling(room(), typed()); };
  $("#msResult").addEventListener("submit", (e) => {
    e.preventDefault();
    const cms = typed(), max = high() ? MAX.height : MAX.gap;
    if (!(cms >= 1 && cms <= max)) { err.textContent = t(high() ? "msBadHigh" : "msBadSize", { max }); size.focus(); return; }
    dlg.close();
    (high() ? onHeight : onGap)(cms);
  });
}
