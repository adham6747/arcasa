import { CAT, STYLES, CATS, CATALOG } from "./catalog.js";
import { rectOf, issues, freeSpot, catFit, similar, homeSummary, uid } from "./geometry.js";
import { sampleHome } from "./sample.js";
import { api, session, LS, publicOrigin } from "./api.js";
import { openScanner } from "./scanner.js";

const $ = (s) => document.querySelector(s);
const AED = (n) => "AED " + Math.round(n).toLocaleString("en-US");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ============ state ============ */
const U = {
  home: null, active: null, sel: null, mode: "2d", mtab: "plan",
  filters: LS.get("arcasa.filters", { style: "all", cat: "all", budget: 0, fitOnly: false }),
  save: { timer: null, busy: false, again: false },
  confirm: null,
};
const signedIn = () => !!(session.get() && session.get().token);
const room = () => (U.home ? U.home.rooms.find((r) => r.id === U.active) || U.home.rooms[0] || null : null);

/* ============ storage: account (API) or guest (this device) ============ */
const GUEST = "arcasa.guest.homes";
const guestHomes = () => LS.get(GUEST, {});
const cacheHome = (h) => LS.set("arcasa.cache.home." + h.id, h);
const cachedHome = (id) => LS.get("arcasa.cache.home." + id, null);
const pendingKey = (id) => "arcasa.pending." + id;

const repo = {
  async list() {
    if (!signedIn()) return Object.values(guestHomes()).map(homeSummary).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    try {
      const { homes } = await api("/homes");
      LS.set("arcasa.cache.list", homes);
      return homes;
    } catch (e) {
      if (e.offline) { toast("You're offline. Showing homes saved on this device."); return LS.get("arcasa.cache.list", []); }
      throw e;
    }
  },
  async get(id) {
    if (!signedIn()) return guestHomes()[id] || null;
    try {
      const { home } = await api("/homes/" + id);
      const pending = LS.get(pendingKey(id), null);
      if (pending && pending.version === home.version) return pending; // unsynced edits win
      cacheHome(home);
      return home;
    } catch (e) {
      if (e.offline) return LS.get(pendingKey(id), null) || cachedHome(id);
      throw e;
    }
  },
  async create(h) {
    if (!signedIn()) {
      const now = new Date().toISOString();
      const n = { ...h, id: uid("h"), version: 1, createdAt: now, updatedAt: now };
      const g = guestHomes(); g[n.id] = n; LS.set(GUEST, g);
      return n;
    }
    const { home } = await api("/homes", { method: "POST", body: h });
    cacheHome(home);
    return home;
  },
  async save(h) {
    if (!signedIn()) {
      const g = guestHomes(); const n = { ...h, updatedAt: new Date().toISOString() }; g[h.id] = n; LS.set(GUEST, g);
      return n;
    }
    const { home } = await api("/homes/" + h.id, { method: "PUT", body: h });
    cacheHome(home);
    return home;
  },
  async remove(id) {
    if (!signedIn()) { const g = guestHomes(); delete g[id]; LS.set(GUEST, g); return; }
    await api("/homes/" + id, { method: "DELETE" });
    LS.del("arcasa.cache.home." + id); LS.del(pendingKey(id));
  },
};

/* ============ autosave ============ */
function setSaveState(state, text) {
  const el = $("#saveState");
  el.className = "pill " + state;
  el.textContent = text;
}
function scheduleSave() {
  if (!U.home) return;
  setSaveState("saving", "Saving…");
  clearTimeout(U.save.timer);
  U.save.timer = setTimeout(doSave, 700);
}
async function doSave() {
  if (!U.home) return;
  if (U.save.busy) { U.save.again = true; return; }
  U.save.busy = true;
  const snapshot = JSON.parse(JSON.stringify(U.home));
  try {
    const saved = await repo.save(snapshot);
    if (U.home && U.home.id === saved.id) { U.home.version = saved.version; U.home.updatedAt = saved.updatedAt; }
    LS.del(pendingKey(snapshot.id));
    setSaveState("", signedIn() ? "Saved" : "Saved on this device");
  } catch (e) {
    if (e.status === 409 && e.data && e.data.home) {
      U.home = e.data.home; cacheHome(U.home); LS.del(pendingKey(snapshot.id));
      toast(e.message); renderEditor();
      setSaveState("", "Saved");
    } else if (e.status === 401) {
      LS.set(pendingKey(snapshot.id), snapshot);
      setSaveState("error", "Sign in to save");
      toast("Your session ended. Sign in again and your changes will sync.");
    } else if (e.offline) {
      LS.set(pendingKey(snapshot.id), snapshot);
      setSaveState("offline", "Offline, saved on this device");
    } else {
      LS.set(pendingKey(snapshot.id), snapshot);
      setSaveState("error", "Not saved");
      toast(e.message);
    }
  } finally {
    U.save.busy = false;
    if (U.save.again) { U.save.again = false; doSave(); }
  }
}
window.addEventListener("online", () => { if (U.home && LS.get(pendingKey(U.home.id), null)) doSave(); });
const commit = () => { scheduleSave(); renderEditor(); };

/* ============ views ============ */
function show(id) {
  for (const v of ["authView", "homesView", "editorView", "shareView"]) $("#" + v).hidden = v !== id;
  $("#sheet").hidden = true;
  window.scrollTo(0, 0);
}
let tt;
function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 3200); }

/* ---------- auth ---------- */
let authMode = "in";
function setAuthMode(m) {
  authMode = m;
  $("#tabIn").setAttribute("aria-pressed", m === "in");
  $("#tabUp").setAttribute("aria-pressed", m === "up");
  $("#nameField").hidden = m !== "up";
  $("#aSubmit").textContent = m === "up" ? "Create account" : "Sign in";
  $("#aPass").autocomplete = m === "up" ? "new-password" : "current-password";
  $("#aPass").placeholder = m === "up" ? "At least 8 characters" : "";
  $("#aErr").textContent = "";
}
$("#tabIn").onclick = () => setAuthMode("in");
$("#tabUp").onclick = () => setAuthMode("up");
function showAuth(mode = "in") {
  show("authView"); setAuthMode(mode);
  api("/health").then(() => ($("#serverState").textContent = ""), (e) => {
    $("#serverState").textContent = e.offline ? "You're offline. You can still try Arcasa without an account."
      : "The Arcasa server isn't reachable from this address. Accounts need the site deployed on Netlify with its functions.";
  });
}
$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#aSubmit"); btn.disabled = true; $("#aErr").textContent = "";
  try {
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
async function importGuestHomes() {
  const g = Object.values(guestHomes());
  if (!g.length) return;
  let n = 0;
  for (const h of g) {
    try { await api("/homes", { method: "POST", body: h }); n++; } catch { /* keep it locally */ }
  }
  if (n === g.length) LS.del(GUEST);
  if (n) toast(`Moved ${n} home${n > 1 ? "s" : ""} from this device to your account.`);
}

/* ---------- homes ---------- */
async function openHomes(resume = false) {
  show("homesView");
  const s = session.get();
  $("#who").textContent = s ? s.user.email : "Guest";
  $("#signOut").textContent = s ? "Sign out" : "Sign in";
  $("#deleteAccount").hidden = !s;
  $("#guestNote").hidden = !!s;
  $("#homesList").innerHTML = `<p class="empty">Loading homes…</p>`;
  let homes;
  try { homes = await repo.list(); }
  catch (e) { if (e.status === 401) return showAuth(); $("#homesList").innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  const last = LS.get("arcasa.lastHome", null);
  if (resume && last && homes.some((h) => h.id === last)) return openHome(last);
  renderHomes(homes);
}
function renderHomes(homes) {
  const when = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  $("#homesList").innerHTML = homes.length ? homes.map((h) => `<article class="panel hcard">
      <div class="eyebrow">Updated ${esc(when(h.updatedAt))}${h.shared ? " · shared" : ""}</div>
      <h3>${esc(h.name)}</h3>
      <div class="hstats"><span><strong class="mono">${h.rooms}</strong> rooms</span><span><strong class="mono">${h.area_m2}</strong> m²</span><span><strong class="mono">${h.items}</strong> pieces</span><span><strong class="mono">${AED(h.total_aed)}</strong></span></div>
      ${h.issues ? `<span class="badge b-tight">${h.issues} piece${h.issues > 1 ? "s" : ""} need attention</span>` : h.items ? `<span class="badge b-fits">Everything fits</span>` : ""}
      <div class="row"><button class="btn primary small" data-open="${h.id}" type="button">Open</button>
      <button class="btn small danger" data-del="${h.id}" type="button">${U.confirm === "del:" + h.id ? "Tap again to delete" : "Delete"}</button></div>
    </article>`).join("")
    : `<div class="panel emptyhomes"><h3>No homes yet</h3><p>Name your home above to start, or add the sample flat to see how Arcasa works.</p></div>`;
  U.lastList = homes;
}
$("#homesList").addEventListener("click", async (e) => {
  const o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
  if (o) return openHome(o.dataset.open);
  if (d) {
    const id = d.dataset.del;
    if (U.confirm !== "del:" + id) { U.confirm = "del:" + id; renderHomes(U.lastList); setTimeout(() => { if (U.confirm === "del:" + id) { U.confirm = null; renderHomes(U.lastList); } }, 4000); return; }
    U.confirm = null;
    try { await repo.remove(id); toast("Home deleted"); if (LS.get("arcasa.lastHome") === id) LS.del("arcasa.lastHome"); openHomes(); }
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
  if (!name) { $("#newHomeName").focus(); toast("Give the home a name first, for example “2BR, Dubai Marina”."); return; }
  $("#newHomeName").value = "";
  createAndOpen({ name, partner: { on: false, name: "" }, rooms: [] });
});
$("#sampleBtn").onclick = () => createAndOpen(sampleHome());
$("#signOut").onclick = () => { session.set(null); LS.del("arcasa.guest"); LS.del("arcasa.lastHome"); showAuth(); };
$("#guestSignup").onclick = () => showAuth("up");
$("#deleteAccount").onclick = async () => {
  if (!confirm("Delete your Arcasa account? All your saved homes and share links will be removed for good. This cannot be undone.")) return;
  const password = prompt("Enter your password to confirm.");
  if (!password) return;
  try {
    await api("/me", { method: "DELETE", body: { password } });
    session.set(null); LS.del("arcasa.lastHome");
    toast("Your account has been deleted.");
    showAuth();
  } catch (e) { toast(e.message); }
};

/* ---------- editor ---------- */
async function openHome(id, preloaded) {
  let home = preloaded;
  if (!home) {
    try { home = await repo.get(id); } catch (e) { if (e.status === 401) return showAuth(); toast(e.message); return openHomes(); }
  }
  if (!home) { toast("That home isn't available on this device."); LS.del("arcasa.lastHome"); return openHomes(); }
  U.home = home; U.active = home.rooms[0] ? home.rooms[0].id : null; U.sel = null; U.mtab = "plan";
  LS.set("arcasa.lastHome", home.id);
  show("editorView");
  $("#homeName").value = home.name;
  $("#partnerOn").checked = !!(home.partner && home.partner.on);
  setSaveState("", signedIn() ? "Saved" : "Saved on this device");
  if (LS.get(pendingKey(home.id), null)) doSave();
  setMTab("plan");
  renderFilters();
  renderEditor();
  if (!home.rooms.length) launchScanner();
}
$("#backBtn").onclick = () => { clearTimeout(U.save.timer); if (U.home) doSave(); U.home = null; LS.del("arcasa.lastHome"); openHomes(); };
$("#homeName").addEventListener("input", (e) => { U.home.name = e.target.value.slice(0, 80) || "Untitled home"; scheduleSave(); });
$("#partnerOn").addEventListener("change", (e) => {
  U.home.partner = { ...(U.home.partner || {}), on: e.target.checked };
  scheduleSave();
  toast(e.target.checked ? "Partner mode on. Your studio name appears on the layout sheet." : "Partner mode off");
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
  renderCatalog(); renderInspector(); renderBasket();
}

/* ---------- plan SVG ---------- */
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
function planMarkup(r, opts = {}) {
  const fs = Math.max(r.w, r.d) / 34, pad = Math.max(60, fs * 3.4), k = opts.k || "";
  let s = `<defs><pattern id="g${k}" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="var(--grid)" stroke-width="1.5"/></pattern></defs>`;
  s += `<rect x="0" y="0" width="${r.w}" height="${r.d}" fill="url(#g${k})"/>`;
  const ordered = r.items.filter((i) => CAT[i.sku]).sort((a, b) => (CAT[a.sku].cat === "rug" ? 0 : 1) - (CAT[b.sku].cat === "rug" ? 0 : 1));
  for (const it of ordered) {
    const p = CAT[it.sku], a = rectOf(it), iss = issues(r, it), bad = iss.some((i) => i.lvl === "bad"), warn = iss.length && !bad, on = opts.edit && U.sel === it.u;
    const stroke = bad ? "var(--bad)" : warn ? "var(--warn)" : on ? "var(--accent)" : "var(--wall)";
    s += `<g data-uid="${it.u}" style="cursor:${opts.edit ? "grab" : "default"}"><rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="4" fill="${p.color}" fill-opacity="${p.cat === "rug" ? 0.45 : 0.85}" stroke="${stroke}" stroke-width="${on ? 5 : bad || warn ? 4 : 2}" ${bad || warn ? 'stroke-dasharray="10 6"' : ""}/>`;
    const lab = p.name.split(",")[0];
    const lf = Math.min(fs * 0.62, a.w / (lab.length * 0.62), a.d / 2.4);
    const fill = p.cat === "rug" ? "var(--ink)" : lum(p.color) < 0.55 ? "#ffffff" : "#1b2a2d";
    if (lf >= fs * 0.34) s += `<text x="${a.x + a.w / 2}" y="${a.y + a.d / 2}" text-anchor="middle" dominant-baseline="middle" font-family="IBM Plex Sans, sans-serif" font-weight="500" font-size="${lf}" fill="${fill}">${esc(lab)}</text>`;
    s += `</g>`;
  }
  const t = 10;
  s += `<rect x="${-t / 2}" y="${-t / 2}" width="${r.w + t}" height="${r.d + t}" fill="none" stroke="var(--wall)" stroke-width="${t}"/>`;
  for (const wn of r.windows) {
    if (wn.wall === "N" || wn.wall === "S") {
      const y = wn.wall === "N" ? 0 : r.d;
      s += `<rect x="${wn.off}" y="${y - t / 2 - 1}" width="${wn.w}" height="${t + 2}" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"/><line x1="${wn.off}" x2="${wn.off + wn.w}" y1="${y}" y2="${y}" stroke="var(--accent)" stroke-width="2"/>`;
    } else {
      const x = wn.wall === "W" ? 0 : r.w;
      s += `<rect x="${x - t / 2 - 1}" y="${wn.off}" width="${t + 2}" height="${wn.w}" fill="var(--surface)" stroke="var(--accent)" stroke-width="2"/><line y1="${wn.off}" y2="${wn.off + wn.w}" x1="${x}" x2="${x}" stroke="var(--accent)" stroke-width="2"/>`;
    }
  }
  for (const dr of r.doors) {
    const o = dr.off, w = dr.w;
    let gap, path;
    if (dr.wall === "S") { gap = `x="${o}" y="${r.d - t / 2 - 1}" width="${w}" height="${t + 2}"`; path = `M${o} ${r.d}L${o} ${r.d - w}A${w} ${w} 0 0 1 ${o + w} ${r.d}`; }
    else if (dr.wall === "N") { gap = `x="${o}" y="${-t / 2 - 1}" width="${w}" height="${t + 2}"`; path = `M${o} 0L${o} ${w}A${w} ${w} 0 0 0 ${o + w} 0`; }
    else if (dr.wall === "W") { gap = `x="${-t / 2 - 1}" y="${o}" width="${t + 2}" height="${w}"`; path = `M0 ${o}L${w} ${o}A${w} ${w} 0 0 1 0 ${o + w}`; }
    else { gap = `x="${r.w - t / 2 - 1}" y="${o}" width="${t + 2}" height="${w}"`; path = `M${r.w} ${o}L${r.w - w} ${o}A${w} ${w} 0 0 0 ${r.w} ${o + w}`; }
    s += `<rect ${gap} fill="var(--surface)"/><path d="${path}" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="6 5"/>`;
  }
  const dy = -pad * 0.55, dx = -pad * 0.55;
  s += `<g stroke="var(--muted)" stroke-width="1.5"><line x1="0" x2="${r.w}" y1="${dy}" y2="${dy}"/><line x1="0" x2="0" y1="${dy - 8}" y2="${dy + 8}"/><line x1="${r.w}" x2="${r.w}" y1="${dy - 8}" y2="${dy + 8}"/><line y1="0" y2="${r.d}" x1="${dx}" x2="${dx}"/><line y1="0" y2="0" x1="${dx - 8}" x2="${dx + 8}"/><line y1="${r.d}" y2="${r.d}" x1="${dx - 8}" x2="${dx + 8}"/></g>`;
  s += `<text x="${r.w / 2}" y="${dy - fs * 0.45}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="${fs * 0.7}" fill="var(--ink)">${r.w} cm</text>`;
  s += `<text transform="translate(${dx - fs * 0.45} ${r.d / 2}) rotate(-90)" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="${fs * 0.7}" fill="var(--ink)">${r.d} cm</text>`;
  if (opts.edit && U.sel) {
    const it = r.items.find((i) => i.u === U.sel);
    if (it) { const a = rectOf(it); s += `<text x="${a.x + a.w / 2}" y="${a.y - fs * 0.35}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="${fs * 0.55}" fill="var(--accent)" paint-order="stroke" stroke="var(--surface)" stroke-width="${fs * 0.2}">${a.w}×${a.d} · ${Math.round(a.x)},${Math.round(a.y)}</text>`; }
  }
  return { markup: s, viewBox: `${-pad} ${-pad} ${r.w + pad * 1.6} ${r.d + pad * 1.6}` };
}
const svg = $("#plan");
function renderPlan() { const r = room(); if (!r) return; const m = planMarkup(r, { edit: true, k: "e" }); svg.setAttribute("viewBox", m.viewBox); svg.innerHTML = m.markup; }

let drag = null;
function toSvg(e) { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
svg.addEventListener("pointerdown", (e) => {
  const r = room(); if (!r) return;
  const g = e.target.closest("[data-uid]");
  if (!g) { if (U.sel) { U.sel = null; renderEditor(); } return; }
  U.sel = g.dataset.uid;
  const it = r.items.find((i) => i.u === U.sel);
  const p = toSvg(e);
  drag = { it, ox: p.x - it.x, oy: p.y - it.y, moved: false };
  svg.setPointerCapture(e.pointerId);
  renderPlan(); renderInspector();
  svg.focus({ preventScroll: true });
});
svg.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const r = room(), p = toSvg(e), a = rectOf(drag.it);
  let x = Math.round((p.x - drag.ox) / 5) * 5, y = Math.round((p.y - drag.oy) / 5) * 5;
  x = Math.max(-a.w * 0.6, Math.min(r.w - a.w * 0.4, x)); y = Math.max(-a.d * 0.6, Math.min(r.d - a.d * 0.4, y));
  if (x !== drag.it.x || y !== drag.it.y) { drag.it.x = Math.round(x); drag.it.y = Math.round(y); drag.moved = true; renderPlan(); }
});
const endDrag = () => { if (!drag) return; const m = drag.moved; drag = null; if (m) commit(); };
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);
svg.addEventListener("keydown", (e) => {
  const r = room(); if (!U.sel || !r) return;
  const it = r.items.find((i) => i.u === U.sel); if (!it) return;
  const st = e.shiftKey ? 25 : 5, k = e.key;
  if (k === "ArrowLeft") it.x -= st; else if (k === "ArrowRight") it.x += st; else if (k === "ArrowUp") it.y -= st; else if (k === "ArrowDown") it.y += st;
  else if (k === "r" || k === "R") rotate(it);
  else if (k === "Delete" || k === "Backspace") { e.preventDefault(); return removeItem(it.u); }
  else return;
  e.preventDefault(); commit();
});
function rotate(it) { const a = rectOf(it); it.rot = (it.rot + 90) % 180; const b = rectOf(it); it.x = Math.round((it.x + (a.w - b.w) / 2) / 5) * 5; it.y = Math.round((it.y + (a.d - b.d) / 2) / 5) * 5; }
function removeItem(u) { const r = room(); r.items = r.items.filter((i) => i.u !== u); if (U.sel === u) U.sel = null; commit(); toast("Removed from plan"); }

/* ---------- room tabs ---------- */
function renderTabs() {
  $("#roomTabs").innerHTML = U.home.rooms.map((r) => `<button class="rtab" role="tab" type="button" aria-selected="${r.id === U.active}" data-room="${r.id}">${esc(r.name)}<small>${r.w}×${r.d}</small></button>`).join("");
}
$("#roomTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-room]"); if (!b) return; U.active = b.dataset.room; U.sel = null; renderEditor(); });

/* ---------- catalog ---------- */
function renderFilters() {
  const f = U.filters;
  $("#styleChips").innerHTML = [["all", "All styles"], ...Object.entries(STYLES)].map(([k, v]) => `<button class="chip" type="button" data-style="${k}" aria-pressed="${f.style === k}">${v}</button>`).join("");
  $("#catSel").innerHTML = [["all", "All categories"], ...Object.entries(CATS)].map(([k, v]) => `<option value="${k}" ${f.cat === k ? "selected" : ""}>${v}</option>`).join("");
  $("#budgetSel").value = String(f.budget);
  $("#fitOnly").checked = f.fitOnly;
}
const saveFilters = () => LS.set("arcasa.filters", U.filters);
function renderCatalog() {
  const r = room(), f = U.filters;
  $("#catRoomNote").textContent = r ? `Checked against ${r.name}, ${r.w} × ${r.d} cm. Sample retailers.` : "Add a room to check what fits.";
  const lbl = { fits: "Fits this room", tight: "Fits, but no free space", big: "Too big for this room" };
  const list = CATALOG.filter((p) => (f.style === "all" || p.style === f.style) && (f.cat === "all" || p.cat === f.cat) && (!f.budget || p.price <= f.budget))
    .map((p) => ({ p, fit: r ? catFit(r, p) : null })).filter((x) => !f.fitOnly || !r || x.fit === "fits");
  $("#catList").innerHTML = list.length ? list.map(({ p, fit }) => `<div class="prod"><div class="swatch" style="background:${p.color}"></div>
    <div style="min-width:0"><div class="nm">${esc(p.name)}</div><div class="meta"><span class="mono">${p.w}×${p.d}×${p.h} cm</span> · ${esc(p.retailer)}</div>
    <div class="meta"><strong style="color:var(--ink)">${AED(p.price)}</strong> · ${STYLES[p.style]}</div>${fit ? `<span class="badge b-${fit}">${lbl[fit]}</span>` : ""}</div>
    <button class="btn small" type="button" data-add="${p.id}" ${!r || fit === "big" ? "disabled" : ""} aria-label="Place ${esc(p.name)}">Place</button></div>`).join("")
    : `<p class="empty">Nothing matches these filters${r ? " in " + esc(r.name) : ""}. Try another style or turn off “Only show what fits”.</p>`;
}
$("#styleChips").addEventListener("click", (e) => { const b = e.target.closest("[data-style]"); if (!b) return; U.filters.style = b.dataset.style; saveFilters(); renderFilters(); renderCatalog(); });
$("#catSel").addEventListener("change", (e) => { U.filters.cat = e.target.value; saveFilters(); renderCatalog(); });
$("#budgetSel").addEventListener("change", (e) => { U.filters.budget = +e.target.value; saveFilters(); renderCatalog(); });
$("#fitOnly").addEventListener("change", (e) => { U.filters.fitOnly = e.target.checked; saveFilters(); renderCatalog(); });
$("#catList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-add]"); const r = room(); if (!b || !r) return;
  const p = CAT[b.dataset.add];
  const spot = freeSpot(r, p) || { x: Math.max(0, Math.round((r.w - p.w) / 10) * 5), y: Math.max(0, Math.round((r.d - p.d) / 10) * 5), rot: 0 };
  const it = { u: uid("i"), sku: p.id, x: spot.x, y: spot.y, rot: spot.rot };
  r.items.push(it); U.sel = it.u;
  if (window.matchMedia("(max-width:760px)").matches) setMTab("plan");
  commit();
  toast(issues(r, it).length ? "Placed. Drag it to a clear spot to fix the warning." : "Placed " + p.name);
});

/* ---------- inspector ---------- */
function renderInspector() {
  const r = room(), el = $("#inspector");
  if (!r) { el.innerHTML = `<div class="eyebrow">Room</div><p class="empty">No rooms yet.</p>`; return; }
  const it = U.sel && r.items.find((i) => i.u === U.sel);
  if (it && CAT[it.sku]) {
    const p = CAT[it.sku], a = rectOf(it), iss = issues(r, it), alts = similar(p);
    const st = iss.length ? iss.map((i) => `<div class="status s-${i.lvl}">${i.lvl === "bad" ? "✕" : "!"}<span>${esc(i.msg)}</span></div>`).join("")
      : `<div class="status s-ok">✓<span>Fits with clear walls and door swing</span></div>`;
    el.innerHTML = `<div class="eyebrow">Selected in ${esc(r.name)}</div><h2 style="font-size:20px;margin-top:2px">${esc(p.name)}</h2>
      <dl class="kv"><dt>Retailer</dt><dd>${esc(p.retailer)}</dd><dt>Size</dt><dd class="mono">${p.w} × ${p.d} × ${p.h} cm</dd><dt>Position</dt><dd class="mono">${Math.round(a.x)}, ${Math.round(a.y)} cm${it.rot ? " · turned" : ""}</dd><dt>Style</dt><dd>${STYLES[p.style]}</dd><dt>Price</dt><dd><strong>${AED(p.price)}</strong></dd></dl>
      ${st}
      <div class="row" style="margin-top:12px"><button class="btn small" id="rotBtn" type="button">Rotate 90°</button><button class="btn small danger" id="delBtn" type="button">Remove</button><button class="btn small" id="deselBtn" type="button">Done</button></div>
      <h3 style="font-size:14px;margin-top:16px">Similar for less</h3>
      ${alts.length ? alts.slice(0, 3).map((q) => `<div class="alt"><div style="min-width:0"><div>${esc(q.name)}</div><div class="meta mono">${q.w}×${q.d} cm · ${esc(q.retailer)}</div></div><div style="text-align:right"><div class="save">−${AED(p.price - q.price)}</div><button class="btn small" type="button" data-swap="${q.id}">Swap</button></div></div>`).join("")
        : `<p class="meta" style="margin:4px 0 0">No cheaper match within 25 cm in this catalog.</p>`}`;
    $("#rotBtn").onclick = () => { rotate(it); commit(); };
    $("#delBtn").onclick = () => removeItem(it.u);
    $("#deselBtn").onclick = () => { U.sel = null; renderEditor(); };
    el.querySelectorAll("[data-swap]").forEach((b) => (b.onclick = () => { const q = CAT[b.dataset.swap]; toast(`Swapped to ${q.name}, saving ${AED(p.price - q.price)}`); it.sku = q.id; commit(); }));
    return;
  }
  const n = r.items.length, bad = r.items.filter((i) => issues(r, i).length).length, cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
  const armed = U.confirm === "room:" + r.id;
  el.innerHTML = `<div class="eyebrow">Room</div><h2 style="font-size:20px;margin-top:2px">${esc(r.name)}</h2>
    <dl class="kv"><dt>Size</dt><dd class="mono">${r.w} × ${r.d} cm</dd><dt>Floor area</dt><dd class="mono">${((r.w * r.d) / 10000).toFixed(1)} m²</dd><dt>Doors / windows</dt><dd class="mono">${r.doors.length} / ${r.windows.length}</dd><dt>Pieces placed</dt><dd class="mono">${n}</dd><dt>Room total</dt><dd><strong>${AED(cost)}</strong></dd></dl>
    ${bad ? `<div class="status s-warn">!<span>${bad} piece${bad > 1 ? "s" : ""} need${bad > 1 ? "" : "s"} attention. Tap ${bad > 1 ? "them" : "it"} on the plan.</span></div>` : n ? `<div class="status s-ok">✓<span>Everything fits</span></div>` : `<div class="status s-warn">!<span>Empty room. Place furniture from the catalog.</span></div>`}
    <p class="meta" style="margin:12px 0 0">Tap a piece on the plan to move, rotate, or find a cheaper match.</p>
    <button class="btn small danger" id="rmRoom" type="button" style="margin-top:12px">${armed ? "Tap again to remove this room" : "Remove room"}</button>`;
  $("#rmRoom").onclick = () => {
    if (!armed) { U.confirm = "room:" + r.id; renderInspector(); setTimeout(() => { if (U.confirm === "room:" + r.id) { U.confirm = null; renderInspector(); } }, 4000); return; }
    U.confirm = null; U.home.rooms = U.home.rooms.filter((x) => x.id !== r.id); U.active = null; commit(); toast("Room removed");
  };
}

/* ---------- basket ---------- */
function basketData(home) {
  const by = {}; let total = 0, n = 0;
  for (const r of home.rooms) for (const i of r.items) { const p = CAT[i.sku]; if (!p) continue; (by[p.retailer] ||= []).push({ p, room: r.name }); total += p.price; n++; }
  return { by, total, n };
}
function renderBasket() {
  const { by, total, n } = basketData(U.home);
  $("#mCount").textContent = n ? `(${n})` : "";
  $("#basket").innerHTML = `<div class="eyebrow">Shopping list · whole home</div>
    ${n ? Object.entries(by).map(([ret, arr]) => `<h3>${esc(ret)}</h3><ul>${arr.map((x) => `<li><span>${esc(x.p.name)} <span style="color:var(--muted)">· ${esc(x.room)}</span></span><span class="mono">${AED(x.p.price)}</span></li>`).join("")}</ul>`).join("") : `<p class="empty">No furniture placed yet.</p>`}
    <div class="total"><span>${n} item${n === 1 ? "" : "s"}</span><strong class="mono">${AED(total)}</strong></div>
    <p class="fine" style="margin-top:8px">Retailer links arrive with the real catalog. Commissions never change the fit check.</p>`;
}

/* ---------- phone tabs ---------- */
function setMTab(t) {
  U.mtab = t; $("#app").dataset.mtab = t;
  document.querySelectorAll(".mnav button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mtab === t));
  if (t === "plan" && U.mode === "3d") requestAnimationFrame(draw3D);
}
document.querySelector(".mnav").addEventListener("click", (e) => { const b = e.target.closest("[data-mtab]"); if (b) { setMTab(b.dataset.mtab); window.scrollTo(0, 0); } });

/* ---------- 3D: orbit, and drag furniture across the floor ---------- */
const T = { ok: false, groups: {}, pick: [] };
function init3D() {
  if (T.ok) return true;
  const box = $("#three");
  if (!window.THREE) { toast("The 3D viewer needs an internet connection the first time."); return false; }
  T.r = new THREE.WebGLRenderer({ antialias: true });
  T.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  box.prepend(T.r.domElement);
  T.scene = new THREE.Scene();
  T.cam = new THREE.PerspectiveCamera(42, 1, 5, 20000);
  T.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 0.75));
  const dl = new THREE.DirectionalLight(0xffffff, 0.7); dl.position.set(-400, 900, 600); T.scene.add(dl);
  T.group = new THREE.Group(); T.scene.add(T.group);
  T.theta = 0.65; T.phi = 0.95; T.zoom = 1;
  T.ray = new THREE.Raycaster();
  T.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const c = T.r.domElement, pts = new Map();
  let pinch = 0, drag = null, start = null, moved = false;
  const ndc = (e) => { const b = c.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); };
  const floorAt = (e) => { T.ray.setFromCamera(ndc(e), T.cam); const p = new THREE.Vector3(); return T.ray.ray.intersectPlane(T.floor, p) ? p : null; };
  c.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture(e.pointerId);
    if (pts.size > 1) { drag = null; return; }
    start = { x: e.clientX, y: e.clientY }; moved = false;
    T.ray.setFromCamera(ndc(e), T.cam);
    const hit = T.ray.intersectObjects(T.pick, false)[0];
    const r = room(), fp = floorAt(e);
    if (hit && r && fp) {
      const it = r.items.find((i) => i.u === hit.object.userData.u);
      if (it) {
        if (U.sel !== it.u) { U.sel = it.u; build3D(); renderInspector(); }
        drag = { it, ox: it.x - fp.x, oy: it.y - fp.z };
      }
    }
  });
  c.addEventListener("pointermove", (e) => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) moved = true;
    if (drag && pts.size === 1) {
      const fp = floorAt(e), r = room(); if (!fp || !r) return;
      const a = rectOf(drag.it);
      let x = Math.round((fp.x + drag.ox) / 5) * 5, y = Math.round((fp.z + drag.oy) / 5) * 5;
      x = Math.max(-a.w * 0.6, Math.min(r.w - a.w * 0.4, x)); y = Math.max(-a.d * 0.6, Math.min(r.d - a.d * 0.4, y));
      if (x !== drag.it.x || y !== drag.it.y) { drag.it.x = x; drag.it.y = y; placeGroup(drag.it); draw3D(); }
      return;
    }
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) T.zoom = Math.max(0.45, Math.min(2.4, T.zoom * (pinch / d)));
      pinch = d;
    } else {
      T.theta -= (e.clientX - prev.x) * 0.008;
      T.phi = Math.max(0.2, Math.min(1.45, T.phi - (e.clientY - prev.y) * 0.006));
    }
    draw3D();
  });
  const up = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = 0;
    if (pts.size) return;
    if (drag) { drag = null; if (moved) commit(); else renderEditor(); }
    else if (!moved && U.sel) { U.sel = null; renderEditor(); }
    start = null;
  };
  c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
  c.addEventListener("wheel", (e) => { e.preventDefault(); T.zoom = Math.max(0.45, Math.min(2.4, T.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); draw3D(); }, { passive: false });
  new ResizeObserver(() => { if (U.mode === "3d") draw3D(); }).observe(box);
  T.ok = true;
  return true;
}
const tok = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || "#888";
function placeGroup(it) {
  const g = T.groups[it.u]; if (!g) return;
  const a = rectOf(it); g.position.set(a.x + a.w / 2, 0, a.y + a.d / 2);
}
function build3D() {
  if (!T.ok) return;
  const r = room(), g = T.group; if (!r) return;
  g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  while (g.children.length) g.remove(g.children[0]);
  T.groups = {}; T.pick = [];
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshStandardMaterial({ color: tok("--floor"), roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(r.w / 2, 0, r.d / 2); g.add(floor);
  const size = Math.ceil(Math.max(r.w, r.d) / 50) * 50;
  const grid = new THREE.GridHelper(size, size / 50, tok("--muted"), tok("--muted"));
  grid.position.set(size / 2, 0.5, size / 2); grid.material.transparent = true; grid.material.opacity = 0.25; g.add(grid);
  const H = 260, t = 10;
  for (const [x, z, w, d] of [[r.w / 2, -t / 2, r.w + 2 * t, t], [r.w / 2, r.d + t / 2, r.w + 2 * t, t], [-t / 2, r.d / 2, t, r.d], [r.w + t / 2, r.d / 2, t, r.d]]) {
    const geo = new THREE.BoxGeometry(w, H, d);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tok("--surface"), transparent: true, opacity: 0.22, depthWrite: false }));
    m.position.set(x, H / 2, z); g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: tok("--wall") })); e.position.copy(m.position); g.add(e);
  }
  const accent = tok("--accent");
  for (const it of r.items) {
    const p = CAT[it.sku]; if (!p) continue;
    const a = rectOf(it), h = Math.max(1, p.h), geo = new THREE.BoxGeometry(a.w, h, a.d), bad = issues(r, it).length, on = U.sel === it.u;
    const grp = new THREE.Group();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.75, emissive: bad ? 0x551111 : 0x000000 }));
    m.position.y = h / 2; m.userData.u = it.u; grp.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: on ? accent : bad ? 0xc0392b : 0x1b2a2d, transparent: true, opacity: on ? 1 : 0.6 }));
    e.position.y = h / 2; grp.add(e);
    if (on) {
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(a.w + 16, a.d + 16), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.25, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.8; grp.add(ring);
    }
    g.add(grp); T.groups[it.u] = grp; T.pick.push(m); placeGroup(it);
  }
  T.r.setClearColor(tok("--surface"));
  draw3D();
}
function draw3D() {
  if (!T.ok || U.mode !== "3d") return;
  const box = $("#three"), w = box.clientWidth, h = box.clientHeight, r = room(); if (!w || !h || !r) return;
  T.r.setSize(w, h); T.cam.aspect = w / h; T.cam.updateProjectionMatrix();
  const R = Math.max(r.w, r.d) * 2.0 * T.zoom, cx = r.w / 2, cz = r.d / 2;
  T.cam.position.set(cx + R * Math.sin(T.phi) * Math.sin(T.theta), R * Math.cos(T.phi), cz + R * Math.sin(T.phi) * Math.cos(T.theta));
  T.cam.lookAt(cx, 40, cz); T.r.render(T.scene, T.cam);
}
function setView(v) {
  if (v === "3d" && !init3D()) return;
  U.mode = v;
  $("#v2d").setAttribute("aria-pressed", v === "2d"); $("#v3d").setAttribute("aria-pressed", v === "3d");
  renderEditor();
}
$("#v2d").onclick = () => setView("2d");
$("#v3d").onclick = () => setView("3d");

/* ---------- add room ---------- */
const dlg = $("#scanDlg");
function openScan(m = "l") { $("#mErr").textContent = ""; mode(m); if (!dlg.open) dlg.showModal(); }
$("#scanBtn").onclick = () => openScan("l");
$("#emptyAdd").onclick = () => openScan("m");
$("#emptyScan").onclick = () => launchScanner();
$("#scanClose").onclick = () => dlg.close();
function mode(m) { $("#modeLidar").setAttribute("aria-pressed", m === "l"); $("#modeManual").setAttribute("aria-pressed", m === "m"); $("#lidarPane").hidden = m !== "l"; $("#manualPane").hidden = m !== "m"; }
$("#modeLidar").onclick = () => mode("l");
$("#modeManual").onclick = () => mode("m");
$("#scanCam").onclick = () => { dlg.close(); launchScanner(); };
function addRoom(r) {
  const id = uid("r");
  const items = (r.items || []).map((it) => ({ u: uid("i"), sku: it.sku, x: it.x, y: it.y, rot: it.rot || 0 }));
  U.home.rooms.push({ id, ...r, items });
  U.active = id; U.sel = null; commit();
}
function launchScanner() {
  if (!U.home) return;
  openScanner({
    toast,
    onManual: () => openScan("m"),
    onDone: (r) => {
      const n = U.home.rooms.filter((x) => x.name === r.name || x.name.startsWith(r.name + " ")).length;
      addRoom({ ...r, name: n ? `${r.name} ${n + 1}` : r.name });
      setMTab("plan");
      setView("3d");
      toast(`${room().name} added. Drag furniture in 3D to rearrange it.`);
    },
  });
}
$("#manualPane").addEventListener("submit", (e) => {
  e.preventDefault();
  const err = $("#mErr");
  const name = $("#mName").value.trim().slice(0, 40) || "Room";
  const w = Math.round(+$("#mW").value), d = Math.round(+$("#mD").value);
  const dw = $("#mDoorWall").value, dwd = Math.round(+$("#mDoorW").value), off = Math.round(+$("#mDoorOff").value);
  const ww = $("#mWinWall").value, wwd = Math.round(+$("#mWinW").value);
  const len = (wall) => (wall === "N" || wall === "S" ? w : d);
  if (!(w >= 100 && w <= 2000 && d >= 100 && d <= 2000)) return (err.textContent = "Width and depth must be between 100 and 2000 cm.");
  if (!(dwd >= 40 && dwd <= 400)) return (err.textContent = "Door width must be between 40 and 400 cm.");
  if (!(off >= 0) || off + dwd > len(dw)) return (err.textContent = `The door does not fit on that wall. The wall is ${len(dw)} cm, so the distance can be at most ${len(dw) - dwd} cm.`);
  const windows = [];
  if (ww) {
    if (!(wwd >= 40 && wwd <= len(ww))) return (err.textContent = `The window must be between 40 and ${len(ww)} cm wide on that wall.`);
    windows.push({ wall: ww, off: Math.round((len(ww) - wwd) / 2), w: wwd });
  }
  err.textContent = "";
  addRoom({ name, w, d, doors: [{ wall: dw, off, w: dwd }], windows });
  dlg.close(); toast(name + " added");
});

/* ---------- layout sheet ---------- */
function sheetMarkup(home, { editable = false } = {}) {
  const { total } = basketData(home), pt = home.partner && home.partner.on, brand = pt ? home.partner.name || "Your studio" : "";
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const area = home.rooms.reduce((s, r) => s + r.w * r.d, 0) / 10000;
  return `<header><div><div class="eyebrow" id="sheetBrand">${pt ? "Prepared by " + esc(brand) : "Home layout plan"}</div><h2>${esc(home.name)}</h2></div>
    <div style="text-align:right;font-size:13px"><div>${date}</div><div class="mono">${home.rooms.length} rooms · ${area.toFixed(1)} m²</div><div><strong>${AED(total)}</strong> furniture total</div></div></header>
    ${pt && editable ? `<label class="field" style="max-width:320px;margin-bottom:6px">Studio name on this sheet<input id="pName" maxlength="60" value="${esc(home.partner.name)}" placeholder="e.g. Studio Rimal Interiors"></label>` : ""}
    ${home.rooms.length ? "" : `<p class="empty">This home has no rooms yet.</p>`}
    ${home.rooms.map((r, ix) => {
      const m = planMarkup(r, { k: "s" + ix }), cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
      return `<h3>${esc(r.name)} <span class="mono" style="font-weight:400;font-size:14px;color:var(--muted)">${r.w} × ${r.d} cm</span></h3>
      <div class="roomsheet"><svg viewBox="${m.viewBox}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(r.name)} plan">${m.markup}</svg>
      <div class="tbl"><table><thead><tr><th>Piece</th><th class="num">Size cm</th><th class="num">AED</th></tr></thead><tbody>
      ${r.items.length ? r.items.filter((i) => CAT[i.sku]).map((i) => { const p = CAT[i.sku], iss = issues(r, i); return `<tr><td>${esc(p.name)}<div class="meta">${esc(p.retailer)}${iss.length ? ` · <span style="color:var(--bad)">${esc(iss[0].msg)}</span>` : ""}</div></td><td class="num">${p.w}×${p.d}×${p.h}</td><td class="num">${p.price.toLocaleString("en-US")}</td></tr>`; }).join("") : `<tr><td colspan="3" style="color:var(--muted)">No furniture placed</td></tr>`}
      <tr><td><strong>Room total</strong></td><td></td><td class="num"><strong>${cost.toLocaleString("en-US")}</strong></td></tr></tbody></table></div></div>`;
    }).join("")}
    <div class="foot">Measurements rounded to 5 cm. Check door and window openings before ordering made-to-measure items. Prices are sample data.${pt ? " Made with Arcasa." : ""}</div>`;
}
function renderShareBox() {
  const box = $("#shareBox");
  if (!signedIn()) { box.innerHTML = `<span class="fine">Create an account to share this plan with a link.</span>`; return; }
  const tokn = U.home.shareToken;
  if (!tokn) { box.innerHTML = `<button class="btn" id="shareOn" type="button">Create share link</button><span class="fine">Anyone with the link can view this plan. They can't edit it.</span>`; }
  else {
    const url = publicOrigin() + "/share/" + tokn;
    box.innerHTML = `<input class="input mono" id="shareUrl" readonly value="${esc(url)}" aria-label="Share link"><button class="btn" id="shareCopy" type="button">Copy link</button><button class="btn danger" id="shareOff" type="button">Stop sharing</button>`;
    $("#shareCopy").onclick = () => copy(url, "Link copied");
    $("#shareUrl").onfocus = (e) => e.target.select();
  }
  const on = $("#shareOn"), off = $("#shareOff");
  if (on) on.onclick = async () => {
    on.disabled = true;
    try { await doSave(); const r = await api(`/homes/${U.home.id}/share`, { method: "POST" }); U.home.shareToken = r.token; cacheHome(U.home); renderShareBox(); toast("Share link created"); }
    catch (e) { toast(e.message); on.disabled = false; }
  };
  if (off) off.onclick = async () => {
    try { await api(`/homes/${U.home.id}/share`, { method: "DELETE" }); U.home.shareToken = null; cacheHome(U.home); renderShareBox(); toast("Sharing stopped. The old link no longer works."); }
    catch (e) { toast(e.message); }
  };
}
$("#sheetBtn").onclick = () => {
  $("#sheetDoc").innerHTML = sheetMarkup(U.home, { editable: true });
  renderShareBox();
  const pn = $("#pName");
  if (pn) pn.addEventListener("input", (e) => { U.home.partner.name = e.target.value.slice(0, 60); scheduleSave(); $("#sheetBrand").textContent = "Prepared by " + (U.home.partner.name || "Your studio"); });
  $("#sheet").hidden = false; $("#sheet").scrollTop = 0;
};
$("#sheetClose").onclick = () => ($("#sheet").hidden = true);
$("#printBtn").onclick = () => window.print();
function planJSON(home) {
  return JSON.stringify({
    home: home.name, units: "cm", generated: new Date().toISOString().slice(0, 10),
    rooms: home.rooms.map((r) => ({
      name: r.name, width_cm: r.w, depth_cm: r.d,
      doors: r.doors.map((d) => ({ wall: d.wall, offset_cm: d.off, width_cm: d.w })),
      windows: r.windows.map((d) => ({ wall: d.wall, offset_cm: d.off, width_cm: d.w })),
      furniture: r.items.filter((i) => CAT[i.sku]).map((i) => { const p = CAT[i.sku], a = rectOf(i); return { sku: p.id, name: p.name, retailer: p.retailer, x_cm: a.x, y_cm: a.y, width_cm: a.w, depth_cm: a.d, height_cm: p.h, rotation: i.rot, price_aed: p.price }; }),
    })),
  }, null, 2);
}
function listText(home) {
  const { by, total } = basketData(home);
  let t = `${home.name} — shopping list\n`;
  for (const [ret, arr] of Object.entries(by)) { t += `\n${ret}\n`; for (const x of arr) t += `  ${x.p.name} (${x.p.w}x${x.p.d} cm, ${x.room}) — ${AED(x.p.price)}\n`; }
  return t + `\nTotal: ${AED(total)}\n`;
}
function copy(text, msg) {
  const fallback = () => { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* blocked */ } ta.remove(); toast(ok ? msg : "Copying was blocked. Select the text and copy it yourself."); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(msg), fallback); else fallback();
}
$("#copyList").onclick = () => copy(listText(U.home), "Shopping list copied");
$("#copyJson").onclick = () => copy(planJSON(U.home), "Plan data copied");

/* ---------- public share page ---------- */
async function openShare(token) {
  show("shareView");
  $("#shareDoc").innerHTML = `<p class="empty">Loading the shared plan…</p>`;
  try {
    const { home } = await api("/share/" + token);
    document.title = home.name + " · Arcasa";
    $("#shareDoc").innerHTML = sheetMarkup(home) + `<p class="fine" style="margin-top:12px"><button class="btn" id="sharePrint" type="button">Print or save PDF</button></p>`;
    $("#sharePrint").onclick = () => window.print();
  } catch (e) {
    $("#shareDoc").innerHTML = `<h2>This plan isn't available</h2><p class="empty">${esc(e.message)}</p>`;
  }
}

/* ============ start ============ */
async function boot() {
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
  const m = location.pathname.match(/^\/share\/([\w-]+)/);
  if (m) return openShare(m[1]);
  if (signedIn()) {
    try { const me = await api("/me"); session.set({ ...session.get(), user: me.user }); }
    catch (e) { if (e.status === 401) return showAuth(); }
    return openHomes(true);
  }
  if (LS.get("arcasa.guest", false)) return openHomes(true);
  showAuth();
}
boot();
