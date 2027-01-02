// Appearance: White, Black, or Auto, which follows the phone (White by day, Black at night). docs/whitemode.md.
// The script in index.html's <head> sets data-theme before the first paint, so the page never flashes the wrong
// colours; this module switches it afterwards, follows the phone while on Auto, and tells the iPhone app, which
// keeps its status bar readable (light clock and battery on Black, dark on White).

const KEY = "arcasa.theme";
export const THEMES = ["auto", "white", "black"];
const BAR = { white: "#F7F7F4", black: "#0B0D10" }; // the browser and status bar run into the page's ground
const phone = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;

/** The saved choice: "auto" (the default), "white" or "black". */
export function themeChoice() {
  let t = null;
  try { t = localStorage.getItem(KEY); } catch { /* storage blocked: Auto */ }
  return THEMES.includes(t) ? t : "auto";
}

/** The appearance a choice shows: Auto is Black when the phone is dark, otherwise White. */
export function resolveTheme(choice, phoneDark) {
  return choice === "white" || choice === "black" ? choice : phoneDark ? "black" : "white";
}

function apply() {
  const choice = themeChoice(), theme = resolveTheme(choice, !!(phone && phone.matches)), root = document.documentElement;
  const changed = root.dataset.theme !== theme;
  root.dataset.theme = theme;
  const bar = document.querySelector('meta[name="theme-color"]'); if (bar) bar.content = BAR[theme];
  const scheme = document.querySelector('meta[name="color-scheme"]'); if (scheme) scheme.content = theme === "black" ? "dark" : "light";
  // The iPhone app (MainViewController.swift): Auto hands the choice back to iOS, so the phone's setting keeps
  // reaching this page; White and Black fix it.
  const cap = window.Capacitor, native = cap && cap.Plugins && cap.Plugins.Appearance;
  if (native && native.set) native.set({ theme: choice }).catch(() => {});
  // The plan and the 3D view read some colours once when drawn; app.js redraws them.
  if (changed) dispatchEvent(new CustomEvent("arcasa:theme", { detail: theme }));
}

/** Saves a choice from Account > Appearance and shows it straight away. */
export function setTheme(choice) {
  try { localStorage.setItem(KEY, choice); } catch { /* storage blocked: the choice lasts this visit only */ }
  apply();
}

/** Called once at start: tells the iPhone app the saved choice, and on Auto follows the phone as it changes. */
export function startTheme() {
  apply();
  if (phone) phone.addEventListener("change", () => { if (themeChoice() === "auto") apply(); });
}
