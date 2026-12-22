// The AR measuring tools (docs/SCANNER-PLAN.md, Phase 2), through the ARMeasure plugin in the iPhone app
// (ios/App/App/ARMeasurePlugin.swift). It works on any iPhone with ARKit, with or without LiDAR. The phone sends the
// points that were tapped; measure.js does the maths. This file runs the camera and the Measure sheet. On the website,
// and in an app without the plugin, the Measure button stays hidden.
import { gapBetween } from "./measure.js";
import { copyDetails } from "./nativescan.js";
import { t, cm } from "./i18n.js";

const $ = (s) => document.querySelector(s);
export const MAX_GAP = 2000; // cm: as long as a room can be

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
  first: t(mode === "floor" ? "msFloorFirst" : "msFirst"), second: t(mode === "floor" ? "msFloorSecond" : "msSecond"), ready: t("msReady"),
  starting: t("msStarting"), noSurface: t("msNoSurface"), slowly: t("msSlowly"), dark: t("msDark"), texture: t("msTexture"),
  noCamera: t("msNoCamera"),
});

/**
 * Opens the camera to tap two points. Resolves with { raw, gap }, where gap is whole cm (null when both taps landed in
 * one spot), or with null when the user cancels. Rejects with a sentence to show when something goes wrong.
 */
export async function measureGap(mode) {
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
  return { raw, gap: gapBetween(raw && raw.points, mode === "floor") };
}

/**
 * Sets up the Measure sheet: pick a tool, measure, then use the result. `onGap` gets the gap in whole cm.
 * The width can be typed over, for anyone who checks it with a tape.
 */
export function setUpMeasure({ toast, onGap, debugOn }) {
  const dlg = $("#measureDlg"), size = $("#msSize"), err = $("#msErr");
  let last = null, busy = false; // the last measurement, and whether the camera is open
  const pane = (result) => {
    $("#msTools").hidden = result; $("#msResult").hidden = !result; err.textContent = "";
    $("#measureTitle").textContent = t(result ? "msGapTitle" : "msTitle");
    $("#msDetails").hidden = !(result && debugOn());
  };
  const run = async (mode) => {
    if (busy) return; // a second tap while the camera is opening
    busy = true;
    try {
      const r = await measureGap(mode);
      if (!r || !dlg.open) return;
      if (r.gap === null) { pane(false); err.textContent = t("msSameSpot"); return; }
      last = { mode, ...r };
      size.value = r.gap;
      pane(true);
      $("#msFind").focus();
    } catch (e) { err.textContent = t("msFailed", { msg: e.message }); } finally { busy = false; }
  };
  $("#measureBtn").onclick = () => { pane(false); dlg.showModal(); };
  $("#measureClose").onclick = () => dlg.close();
  $("#msTools").addEventListener("click", (e) => { const b = e.target.closest("[data-measure]"); if (b) run(b.dataset.measure); });
  $("#msAgain").onclick = () => run(last.mode);
  $("#msDetails").onclick = () => copyDetails($("#msResult"), last, toast);
  $("#msResult").addEventListener("submit", (e) => {
    e.preventDefault();
    const gap = Math.floor(+size.value);
    if (!(gap >= 1 && gap <= MAX_GAP)) { err.textContent = t("msBadSize", { max: MAX_GAP }); size.focus(); return; }
    dlg.close();
    onGap(gap);
  });
}
