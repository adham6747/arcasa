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
  home: null, active: null, sel: null, mode: "2d", mtab: "rooms",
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
function toast(m) { const t = $("#toast"); t.hidden = true; void t.offsetWidth; t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 3200); }
const icon = (id, cls = "ic") => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const loader = (text) => `<div class="loading"><div class="weave" aria-hidden="true"><i></i><i></i><i></i><i></i></div>${esc(text)}</div>`;
const FIT = { fits: ["fit", "Fits"], tight: ["fit tight", "Tight fit"], big: ["fit big", "Too big"] };

/* A piece's top-down footprint, drawn to its real proportions in the plan's line language.
   Tiles share one scale (0.5 units per cm) so a sofa reads bigger than a chair; small swatches fit their box. */
function footprint(p, { tile = false } = {}) {
  const W = tile ? 200 : 30, H = tile ? 118 : 30;
  const s = tile ? Math.min(0.5, (W - 24) / p.w, (H - 30) / p.d) : 24 / Math.max(p.w, p.d);
  const w = p.w * s, d = p.d * s, x = (W - w) / 2, y = tile ? (H - d) / 2 + 8 : (H - d) / 2;
  let g = "";
  if (tile) { const step = 50 * s; for (let gx = x % step; gx < W; gx += step) g += `<line class="fp-grid" x1="${gx}" x2="${gx}" y1="0" y2="${H}"/>`; for (let gy = y % step; gy < H; gy += step) g += `<line class="fp-grid" x1="0" x2="${W}" y1="${gy}" y2="${gy}"/>`; }
  return `<svg class="fp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${g}<rect x="${x}" y="${y}" width="${w}" height="${d}" rx="${Math.min(w, d) / 5}" fill="${p.color}" ${p.cat === "rug" ? 'fill-opacity=".55"' : ""} stroke="var(--wall)" stroke-opacity=".35" stroke-width="${tile ? 1.2 : 0.8}"/></svg>`;
}
const fpSwatch = (p) => `<span class="sw fpw">${footprint(p)}</span>`;

/* Mini plan of one room, for thumbnails. */
function thumbSvg(r) {
  const t = Math.max(r.w, r.d) / 26;
  const items = r.items.filter((i) => CAT[i.sku]).map((i) => { const a = rectOf(i), p = CAT[i.sku]; return `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="${Math.min(a.w, a.d) / 5}" fill="${p.color}" ${p.cat === "rug" ? 'fill-opacity=".5"' : ""}/>`; }).join("");
  return `<svg viewBox="${-t} ${-t} ${r.w + 2 * t} ${r.d + 2 * t}" aria-hidden="true">${items}<rect width="${r.w}" height="${r.d}" rx="${t}" fill="none" stroke="var(--wall)" stroke-width="${t}"/></svg>`;
}
/* Rooms of a home laid side by side, for the homes list. */
function homeThumb(home) {
  if (!home || !home.rooms || !home.rooms.length) return `<svg viewBox="0 0 24 24" class="ic" style="width:44px;height:44px;color:var(--muted)" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7v9h-17z"/></svg>`;
  let x = 0; const gap = 40, t = 14, H = Math.max(...home.rooms.map((r) => r.d));
  const parts = home.rooms.map((r) => { const s = `<g transform="translate(${x} 0)">${r.items.filter((i) => CAT[i.sku]).map((i) => { const a = rectOf(i); return `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="10" fill="${CAT[i.sku].color}"/>`; }).join("")}<rect width="${r.w}" height="${r.d}" rx="8" fill="none" stroke="var(--wall)" stroke-width="${t}"/></g>`; x += r.w + gap; return s; });
  return `<svg viewBox="${-t} ${-t} ${x - gap + 2 * t} ${H + 2 * t}" aria-hidden="true">${parts.join("")}</svg>`;
}

/* Scan complete: walls draw, furniture settles in, the band weaves. Resolves when it's done. */
function showBuilding(r) {
  const box = $("#buildOverlay"), svgEl = box.querySelector(".building-plan");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t = Math.max(r.w, r.d) / 34, pad = t * 2;
  const items = (r.items || []).filter((i) => CAT[i.sku]);
  const doors = (r.doors || []).map((dr) => {
    const o = dr.off, w = dr.w;
    if (dr.wall === "S") return `M${o} ${r.d}L${o} ${r.d - w}A${w} ${w} 0 0 1 ${o + w} ${r.d}`;
    if (dr.wall === "N") return `M${o} 0L${o} ${w}A${w} ${w} 0 0 0 ${o + w} 0`;
    if (dr.wall === "W") return `M0 ${o}L${w} ${o}A${w} ${w} 0 0 1 0 ${o + w}`;
    return `M${r.w} ${o}L${r.w - w} ${o}A${w} ${w} 0 0 0 ${r.w} ${o + w}`;
  });
  svgEl.setAttribute("viewBox", `${-pad} ${-pad} ${r.w + 2 * pad} ${r.d + 2 * pad}`);
  svgEl.innerHTML = `<rect class="bp-floor" width="${r.w}" height="${r.d}" rx="${t}"/>
    ${doors.map((d) => `<path class="bp-open" d="${d}" stroke-width="${t / 3}" stroke-dasharray="${t} ${t * .8}"/>`).join("")}
    ${items.map((i, n) => { const a = rectOf({ ...i, rot: i.rot || 0 }), p = CAT[i.sku]; return `<rect class="bp-piece" style="animation-delay:${(1.05 + n * 0.14).toFixed(2)}s" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="${Math.min(a.w, a.d) / 5}" fill="${p.color}" ${p.cat === "rug" ? 'fill-opacity=".5"' : ""}/>`; }).join("")}
    <rect class="bp-wall" width="${r.w}" height="${r.d}" rx="${t}" stroke-width="${t}" style="--len:${2 * (r.w + r.d) + 20}"/>`;
  // The loom: each thread segment runs mid-cell to mid-cell across one warp line. Alternate segments pass
  // over it (drawn after the warp, hiding it) or under it (drawn before, so the warp shows), offset per thread.
  const cols = 15, cw = 300 / cols, rows = [["t1", 3], ["t2", 12], ["t3", 21]];
  const seg = (cls, c, y, i) => `<rect class="th ${cls}" style="animation-delay:${(0.3 + c * 0.07 + i * 0.12).toFixed(2)}s" x="${(c - 0.5) * cw + 0.6}" y="${y}" width="${cw - 1.2}" height="6" rx="3"/>`;
  let under = "", over = "", warp = "";
  rows.forEach(([cls, y], i) => { for (let c = 1; c < cols; c++) ((c + i) % 2 ? (over += seg(cls, c, y, i)) : (under += seg(cls, c, y, i))); });
  for (let c = 1; c < cols; c++) warp += `<line class="warp" x1="${c * cw}" x2="${c * cw}" y1="0" y2="30"/>`;
  box.querySelector(".loom").innerHTML = under + warp + over;
  $("#buildText").innerHTML =`Setting up your ${esc(r.name.toLowerCase())}<small>${r.w} × ${r.d} cm${items.length ? ` · placing ${items.length} piece${items.length > 1 ? "s" : ""}` : ""}</small>`;
  box.classList.remove("leaving"); box.hidden = false;
  // Hold until the band is fully woven and has rested a moment, longer when furniture is settling in.
  const hold = reduce ? 700 : Math.max(2800, 1500 + items.length * 140 + 700);
  // Resolve first so the new room renders underneath, then fade the overlay away to reveal it.
  return new Promise((done) => setTimeout(() => {
    done();
    box.classList.add("leaving");
    setTimeout(() => { box.hidden = true; box.classList.remove("leaving"); }, reduce ? 0 : 420);
  }, hold));
}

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
  $("#who").textContent = s ? `Signed in as ${s.user.email}` : "You're using Arcasa as a guest. Homes are saved on this phone only.";
  $("#signOut").textContent = s ? "Sign out" : "Sign in or create an account";
  $("#deleteAccount").hidden = !s;
  $("#dangerZone").hidden = !s;
  $("#guestNote").hidden = !!s;
  $("#homesList").innerHTML = loader("Loading your homes");
  let homes;
  try { homes = await repo.list(); }
  catch (e) { if (e.status === 401) return showAuth(); $("#homesList").innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  const last = LS.get("arcasa.lastHome", null);
  if (resume && last && homes.some((h) => h.id === last)) return openHome(last);
  renderHomes(homes);
}
function renderHomes(homes) {
  const when = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
  const full = (id) => (signedIn() ? cachedHome(id) : guestHomes()[id]);
  $("#homesList").innerHTML = homes.length ? homes.map((h) => {
    const armed = U.confirm === "del:" + h.id;
    return `<article class="hcard">
      <button class="thumb" type="button" data-open="${h.id}" aria-label="Open ${esc(h.name)}">${homeThumb(full(h.id))}</button>
      <div class="body">
        <h2>${esc(h.name)}</h2>${h.nameAr ? `<p class="ar" lang="ar">${esc(h.nameAr)}</p>` : ""}
        <p class="meta">${h.rooms} room${h.rooms === 1 ? "" : "s"} · ${h.area_m2} m² · ${h.items} piece${h.items === 1 ? "" : "s"} · edited ${esc(when(h.updatedAt))}${h.shared ? " · shared" : ""}</p>
        <div class="foot">
          ${h.issues ? `<span class="fit tight">${h.issues} piece${h.issues > 1 ? "s" : ""} need attention</span>` : h.items ? `<span class="fit">Everything fits</span>` : `<span class="fine">No furniture yet</span>`}
          <span class="price">${AED(h.total_aed)}</span>
        </div>
        <div class="row"><button class="btn small danger${armed ? " armed" : ""}" data-del="${h.id}" type="button">${armed ? "Tap again to delete" : "Delete"}</button>
        <button class="btn small primary" data-open="${h.id}" type="button">Open</button></div>
      </div>
    </article>`;
  }).join("")
    : `<div class="emptyhomes"><h2>No homes yet</h2><p>Name your home below to start, or explore the furnished sample flat to see how Arcasa works.</p></div>`;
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
$("#acctBtn").onclick = () => $("#acctDlg").showModal();
$("#acctClose").onclick = () => $("#acctDlg").close();
$("#signOut").onclick = () => { $("#acctDlg").close(); session.set(null); LS.del("arcasa.guest"); LS.del("arcasa.lastHome"); showAuth(); };
$("#guestSignup").onclick = () => showAuth("up");
$("#deleteAccount").onclick = async () => {
  if (!confirm("Delete your Arcasa account? All your saved homes and share links will be removed for good. This cannot be undone.")) return;
  const password = prompt("Enter your password to confirm.");
  if (!password) return;
  try {
    await api("/me", { method: "DELETE", body: { password } });
    session.set(null); LS.del("arcasa.lastHome");
    $("#acctDlg").close();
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
  U.home = home; U.active = home.rooms[0] ? home.rooms[0].id : null; U.sel = null;
  LS.set("arcasa.lastHome", home.id);
  show("editorView");
  $("#homeName").value = home.name;
  $("#homeNameAr").value = home.nameAr || "";
  requestAnimationFrame(fitName);
  $("#partnerOn").checked = !!(home.partner && home.partner.on);
  setSaveState("", signedIn() ? "Saved" : "Saved on this device");
  if (LS.get(pendingKey(home.id), null)) doSave();
  setMTab("rooms");
  renderFilters();
  renderEditor();
}
$("#backBtn").onclick = () => { clearTimeout(U.save.timer); if (U.home) doSave(); U.home = null; LS.del("arcasa.lastHome"); openHomes(); };
/* The home name is a textarea so long names wrap; keep it one logical line and sized to its text. */
const fitName = () => { for (const t of [$("#homeName"), $("#homeNameAr")]) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; } };
$("#homeNameAr").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
$("#homeNameAr").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\s*\n\s*/g, " "); fitName(); U.home.nameAr = e.target.value.slice(0, 80).trim(); scheduleSave(); });
$("#homeName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
$("#homeName").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\s*\n\s*/g, " "); fitName(); U.home.name = e.target.value.slice(0, 80) || "Untitled home"; scheduleSave(); });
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
  renderRoomsPane(); renderCatalog(); renderInspector(); renderBasket();
}

/* ---------- rooms pane ---------- */
function renderRoomsPane() {
  const h = U.home, { total, n } = basketData(h);
  const area = h.rooms.reduce((s, r) => s + r.w * r.d, 0) / 10000;
  $("#homeStats").innerHTML = `<span><b>${area.toFixed(1)}</b> m²</span><span><b>${n}</b> piece${n === 1 ? "" : "s"}</span><span><b>${AED(total)}</b></span>`;
  $("#roomList").innerHTML = h.rooms.length ? h.rooms.map((r) => {
    const cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
    const bad = r.items.filter((i) => issues(r, i).some((x) => x.lvl === "bad")).length, warn = r.items.filter((i) => issues(r, i).length).length;
    const status = bad ? `<span class="fit big">${bad} need${bad > 1 ? "" : "s"} attention</span>` : warn ? `<span class="fit tight">${warn} tight</span>` : r.items.length ? `<span class="fit">Everything fits</span>` : `<span class="fine">Empty room</span>`;
    return `<button class="room" type="button" data-goroom="${r.id}">${thumbSvg(r)}
      <span class="info"><b>${esc(r.name)}</b><small class="num">${r.w} × ${r.d} cm · ${r.items.length} piece${r.items.length === 1 ? "" : "s"}</small>${status}</span>
      <span class="price">${AED(cost)}</span></button>`;
  }).join("") : `<div class="emptyhomes"><h2>Add your first room</h2><p>Scan it with your camera, or type in the measurements from a tape measure.</p></div>`;
}
$("#roomList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-goroom]"); if (!b) return;
  U.active = b.dataset.goroom; U.sel = null; setMTab("plan"); renderEditor(); window.scrollTo(0, 0);
});

/* ---------- plan SVG ---------- */
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
function planMarkup(r, opts = {}) {
  const fs = Math.max(r.w, r.d) / 30, pad = Math.max(70, fs * 3.8), k = opts.k || "";
  // Screen pixels per plan unit, when the drawing width is known: text under 11 px on screen is shortened or left to the inspector.
  const ppu = opts.screenW ? opts.screenW / (r.w + pad * 1.6) : null, minU = ppu ? 11 / ppu : 0;
  let s = `<defs><pattern id="g${k}" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M50 0H0V50" fill="none" stroke="var(--grid)" stroke-width="1.5"/></pattern></defs>`;
  s += `<rect x="0" y="0" width="${r.w}" height="${r.d}" fill="url(#g${k})"/>`;
  const ordered = r.items.filter((i) => CAT[i.sku]).sort((a, b) => (CAT[a.sku].cat === "rug" ? 0 : 1) - (CAT[b.sku].cat === "rug" ? 0 : 1));
  for (const it of ordered) {
    const p = CAT[it.sku], a = rectOf(it), iss = issues(r, it), bad = iss.some((i) => i.lvl === "bad"), warn = iss.length && !bad, on = opts.edit && U.sel === it.u;
    const stroke = bad ? "var(--big-ink)" : warn ? "var(--tight-ink)" : on ? "var(--oxblood)" : "var(--wall)";
    s += `<g data-uid="${it.u}" style="cursor:${opts.edit ? "grab" : "default"}"><rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="${Math.min(14, Math.min(a.w, a.d) / 5)}" fill="${p.color}" fill-opacity="${p.cat === "rug" ? 0.5 : 0.92}" stroke="${stroke}" stroke-opacity="${on || bad || warn ? 1 : 0.35}" stroke-width="${on ? 5 : bad || warn ? 4 : 1.5}" ${bad || warn ? 'stroke-dasharray="10 6"' : ""}/>`;
    let lab = p.name.split(",")[0];
    // Grow the label up to the 11 px floor when the piece has room for it; the box size is the only cap.
    const fitF = (l) => Math.min(Math.max(fs * 0.85, minU), a.w / (l.length * 0.6), a.d / 1.6);
    let lf = fitF(lab);
    if (lf < minU) { const short = lab.split(" ")[0]; if (fitF(short) > lf) { lab = short; lf = fitF(short); } }
    const fill = p.cat === "rug" ? "var(--ink)" : lum(p.color) < 0.55 ? "#F6ECDD" : "#241C17";
    if (lf >= Math.max(fs * 0.34, minU)) s += `<text x="${a.x + a.w / 2}" y="${a.y + a.d / 2}" text-anchor="middle" dominant-baseline="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${lf}" fill="${fill}">${esc(lab)}</text>`;
    s += `</g>`;
  }
  const t = 10;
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
  s += `<g stroke="var(--muted)" stroke-width="1.5"><line x1="0" x2="${r.w}" y1="${dy}" y2="${dy}"/><line x1="0" x2="0" y1="${dy - 8}" y2="${dy + 8}"/><line x1="${r.w}" x2="${r.w}" y1="${dy - 8}" y2="${dy + 8}"/><line y1="0" y2="${r.d}" x1="${dx}" x2="${dx}"/><line y1="0" y2="0" x1="${dx - 8}" x2="${dx + 8}"/><line y1="${r.d}" y2="${r.d}" x1="${dx - 8}" x2="${dx + 8}"/></g>`;
  s += `<text x="${r.w / 2}" y="${dy - fs * 0.6}" text-anchor="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${Math.max(fs * 1.05, minU * 1.1)}" fill="var(--ink)">${r.w} cm</text>`;
  s += `<text transform="translate(${dx - fs * 0.6} ${r.d / 2}) rotate(-90)" text-anchor="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${Math.max(fs * 1.05, minU * 1.1)}" fill="var(--ink)">${r.d} cm</text>`;
  if (opts.edit && U.sel) {
    const it = r.items.find((i) => i.u === U.sel);
    if (it) { const a = rectOf(it); s += `<text x="${a.x + a.w / 2}" y="${a.y - fs * 0.35}" text-anchor="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${Math.max(fs * 0.7, minU)}" fill="var(--oxblood)" paint-order="stroke" stroke="var(--floor)" stroke-width="${Math.max(fs * 0.7, minU) * 0.3}">${a.w}×${a.d} · ${Math.round(a.x)},${Math.round(a.y)}</text>`; }
  }
  return { markup: s, viewBox: `${-pad} ${-pad} ${r.w + pad * 1.6} ${r.d + pad * 1.6}` };
}
const svg = $("#plan");
function renderPlan() {
  const r = room(); if (!r) return;
  // Measure the drawing after layout; while the plan pane is hidden there is nothing to measure, and the
  // resize observer below redraws it once it has a real width.
  const m = planMarkup(r, { edit: true, k: "e", screenW: svg.getBoundingClientRect().width || null }), [, , vw, vh] = m.viewBox.split(" ").map(Number);
  svg.setAttribute("viewBox", m.viewBox); svg.style.setProperty("--ar", `${vw} / ${vh}`); svg.innerHTML = m.markup;
}

let planW = 0;
// Redraw whenever the plan gets a new rendered width; forget the width while hidden so showing it again always redraws.
new ResizeObserver(() => { const w = Math.round(svg.getBoundingClientRect().width); if (!w) { planW = 0; return; } if (w !== planW && U.home && U.mode === "2d") { planW = w; renderPlan(); } }).observe(svg);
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
  svg.focus({ preventScroll: true, focusVisible: false }); // keyboard nudging works after a tap, without a keyboard focus ring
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
  $("#catRoomNote").textContent = r ? `Checking fit in ${r.name}, ${r.w} × ${r.d} cm. Sample retailers and prices.` : "Add a room first, then Arcasa checks every piece against it.";
  const list = CATALOG.filter((p) => (f.style === "all" || p.style === f.style) && (f.cat === "all" || p.cat === f.cat) && (!f.budget || p.price <= f.budget))
    .map((p) => ({ p, fit: r ? catFit(r, p) : null })).filter((x) => !f.fitOnly || !r || x.fit === "fits");
  $("#catList").innerHTML = list.length ? list.map(({ p, fit }) => `<article class="prod">
    <div class="tile">${footprint(p, { tile: true })}${fit ? `<span class="${FIT[fit][0]}">${FIT[fit][1]}</span>` : ""}</div>
    <div class="body"><h3 class="nm">${esc(p.name)}</h3><p class="meta num">${p.w} × ${p.d} × ${p.h} cm</p><p class="meta">${esc(p.retailer)} · ${STYLES[p.style]}</p>
    <div class="foot"><span class="price">${AED(p.price)}</span><button class="add" type="button" data-add="${p.id}" ${!r || fit === "big" ? "disabled" : ""} aria-label="Place ${esc(p.name)} in ${r ? esc(r.name) : "a room"}">${icon("plus")}</button></div></div>
  </article>`).join("")
    : `<p class="empty">Nothing matches these filters${r ? " in the " + esc(r.name.toLowerCase()) : ""}. Try another style, or turn off “Fits only”.</p>`;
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
  if (window.matchMedia("(max-width:999px)").matches) setMTab("plan");
  commit();
  toast(issues(r, it).length ? "Placed. Drag it to a clear spot to fix the warning." : "Placed " + p.name);
});

/* ---------- inspector ---------- */
function renderInspector() {
  const r = room(), el = $("#inspector");
  if (!r) { el.innerHTML = ""; return; }
  const it = U.sel && r.items.find((i) => i.u === U.sel);
  if (it && CAT[it.sku]) {
    const p = CAT[it.sku], a = rectOf(it), iss = issues(r, it), alts = similar(p);
    const st = iss.length ? iss.map((i) => `<p class="issue"><span class="${i.lvl === "bad" ? "fit big" : "fit tight"}">${i.lvl === "bad" ? "Doesn't fit" : "Tight"}</span>${esc(i.msg)}</p>`).join("")
      : `<p class="issue"><span class="fit">Fits</span>Clear of the walls and the door swing</p>`;
    el.classList.remove("collapsed");
    el.innerHTML = `<div class="ins-head">${fpSwatch(p)}
        <div class="t"><h2>${esc(p.name)}</h2><p class="meta num">${esc(p.retailer)} · ${p.w} × ${p.d} × ${p.h} cm · at ${Math.round(a.x)}, ${Math.round(a.y)}${it.rot ? " · turned" : ""}</p></div>
        <span class="price">${AED(p.price)}</span></div>
      ${st}
      <div class="ins-acts"><button class="btn quiet" id="rotBtn" type="button">${icon("rotate")}Rotate</button><button class="btn quiet" id="deselBtn" type="button">${icon("check")}Done</button><button class="btn danger" id="delBtn" type="button">${icon("trash")}Remove</button></div>
      <div class="alts"><h3>Similar for less</h3>
      ${alts.length ? alts.slice(0, 3).map((q) => `<div class="alt">${fpSwatch(q)}<span class="t">${esc(q.name)}<small class="num">${q.w} × ${q.d} cm · ${esc(q.retailer)}</small></span><span class="save">Save ${AED(p.price - q.price)}</span><button class="btn small primary" type="button" data-swap="${q.id}">Swap</button></div>`).join("")
        : `<p class="fine">No cheaper match within 25 cm of this size in the catalog.</p>`}</div>`;
    $("#rotBtn").onclick = () => { rotate(it); commit(); };
    $("#delBtn").onclick = () => removeItem(it.u);
    $("#deselBtn").onclick = () => { U.sel = null; renderEditor(); };
    el.querySelectorAll("[data-swap]").forEach((b) => (b.onclick = () => { const q = CAT[b.dataset.swap]; toast(`Swapped to ${q.name}, saving ${AED(p.price - q.price)}`); it.sku = q.id; commit(); }));
    return;
  }
  const n = r.items.length, bad = r.items.filter((i) => issues(r, i).length).length, cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
  const armed = U.confirm === "room:" + r.id;
  el.classList.add("collapsed");
  el.innerHTML = `<div class="ins-head"><div class="t"><h2>${esc(r.name)}</h2>
      <p class="roomsum num"><span><b>${((r.w * r.d) / 10000).toFixed(1)}</b> m²</span><span><b>${n}</b> piece${n === 1 ? "" : "s"}</span><span>${r.doors.length} door${r.doors.length === 1 ? "" : "s"} · ${r.windows.length} window${r.windows.length === 1 ? "" : "s"}</span></p></div>
      <span class="price">${AED(cost)}</span></div>
    <p class="issue">${bad ? `<span class="fit tight">${bad} need${bad > 1 ? "" : "s"} attention</span>Tap ${bad > 1 ? "them" : "it"} on the plan to fix.` : n ? `<span class="fit">Everything fits</span>Tap a piece to move it, turn it, or find a cheaper match.` : `Empty room. Add pieces from the Furniture tab.`}</p>
    <button class="btn small danger${armed ? " armed" : ""}" id="rmRoom" type="button" style="align-self:flex-start">${armed ? "Tap again to remove this room" : "Remove room"}</button>`;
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
  $("#mCount").textContent = n ? String(n) : "";
  const shops = Object.keys(by).length;
  $("#basket").innerHTML = `<div class="total"><span>Whole home · ${n} piece${n === 1 ? "" : "s"}${shops ? ` · ${shops} retailer${shops > 1 ? "s" : ""}` : ""}</span><strong>${AED(total)}</strong></div>
    ${n ? Object.entries(by).map(([ret, arr]) => `<section class="retailer"><div class="rh"><h3>${esc(ret)}</h3><span class="price">${AED(arr.reduce((s, x) => s + x.p.price, 0))}</span></div>
      <ul>${arr.map((x) => `<li>${fpSwatch(x.p)}<span class="t">${esc(x.p.name)}<small>${esc(x.room)}</small></span><span class="price">${x.p.price.toLocaleString("en-US")}</span></li>`).join("")}</ul></section>`).join("")
      : `<p class="empty">No furniture placed yet. Pieces you place in any room collect here, grouped by retailer.</p>`}
    <p class="fine">Retailer links arrive with the real catalog. Commissions never change a fit result.</p>`;
}

/* ---------- tabs ---------- */
function setMTab(t) {
  U.mtab = t; $("#app").dataset.mtab = t;
  requestAnimationFrame(fitName); // the title changes size between tabs
  document.querySelectorAll(".tabbar button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mtab === t));
  if (t === "list") renderShareBox();
  if (t === "plan") requestAnimationFrame(() => (U.mode === "3d" ? draw3D() : renderPlan())); // measured now that it's visible
}
document.querySelector(".tabbar").addEventListener("click", (e) => { const b = e.target.closest("[data-mtab]"); if (b) { setMTab(b.dataset.mtab); window.scrollTo(0, 0); } });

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
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tok("--floor"), transparent: true, opacity: 0.22, depthWrite: false }));
    m.position.set(x, H / 2, z); g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: tok("--wall") })); e.position.copy(m.position); g.add(e);
  }
  const accent = tok("--oxblood");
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
  T.r.setClearColor(tok("--floor"));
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
$("#scanBtn").onclick = () => launchScanner();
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
    onDone: async (r) => {
      const n = U.home.rooms.filter((x) => x.name === r.name || x.name.startsWith(r.name + " ")).length;
      const named = { ...r, name: n ? `${r.name} ${n + 1}` : r.name };
      await showBuilding(named);
      addRoom(named);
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
  const r = { name, w, d, doors: [{ wall: dw, off, w: dwd }], windows };
  dlg.close();
  showBuilding(r).then(() => { addRoom(r); setMTab("plan"); toast(name + " added. Add furniture from the Furniture tab."); });
});

/* ---------- layout sheet ---------- */
function sheetMarkup(home, { editable = false } = {}) {
  const { total } = basketData(home), pt = home.partner && home.partner.on, brand = pt ? home.partner.name || "Your studio" : "";
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const area = home.rooms.reduce((s, r) => s + r.w * r.d, 0) / 10000;
  return `<header><div><h2>${esc(home.name)}</h2><p class="by" id="sheetBrand">${pt ? "Prepared by " + esc(brand) : "Home layout plan"}</p></div>
    <div style="text-align:end;font-size:14px"><div>${date}</div><div class="num">${home.rooms.length} rooms · ${area.toFixed(1)} m²</div><div><strong>${AED(total)}</strong> furniture total</div></div></header>
    ${pt && editable ? `<label class="field" style="max-width:320px;margin-bottom:6px">Studio name on this sheet<input id="pName" maxlength="60" value="${esc(home.partner.name)}" placeholder="e.g. Studio Rimal Interiors"></label>` : ""}
    ${home.rooms.length ? "" : `<p class="empty">This home has no rooms yet.</p>`}
    ${home.rooms.map((r, ix) => {
      const m = planMarkup(r, { k: "s" + ix }), cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
      return `<h3>${esc(r.name)} <span class="mono" style="font-weight:400;font-size:14px;color:var(--muted)">${r.w} × ${r.d} cm</span></h3>
      <div class="roomsheet"><svg viewBox="${m.viewBox}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(r.name)} plan">${m.markup}</svg>
      <div class="tbl"><table><thead><tr><th>Piece</th><th class="num">Size cm</th><th class="num">AED</th></tr></thead><tbody>
      ${r.items.length ? r.items.filter((i) => CAT[i.sku]).map((i) => { const p = CAT[i.sku], iss = issues(r, i); return `<tr><td>${esc(p.name)}<div class="meta">${esc(p.retailer)}${iss.length ? ` · <span style="color:var(--big-ink)">${esc(iss[0].msg)}</span>` : ""}</div></td><td class="num">${p.w}×${p.d}×${p.h}</td><td class="num">${p.price.toLocaleString("en-US")}</td></tr>`; }).join("") : `<tr><td colspan="3" style="color:var(--muted)">No furniture placed</td></tr>`}
      <tr><td><strong>Room total</strong></td><td></td><td class="num"><strong>${cost.toLocaleString("en-US")}</strong></td></tr></tbody></table></div></div>`;
    }).join("")}
    <div class="foot">Measurements rounded to 5 cm. Check door and window openings before ordering made-to-measure items. Prices are sample data.${pt ? " Made with Arcasa." : ""}</div>`;
}
function renderShareBox() {
  const box = $("#shareBox");
  if (!signedIn()) { box.innerHTML = `<p class="fine">Create an account to share this plan with a view-only link.</p>`; return; }
  const tokn = U.home.shareToken;
  if (!tokn) { box.innerHTML = `<button class="btn primary" id="shareOn" type="button">Create share link</button><p class="fine">Anyone with the link can view this plan. They can't edit it.</p>`; }
  else {
    const url = publicOrigin() + "/share/" + tokn;
    box.innerHTML = `<input class="input" id="shareUrl" readonly value="${esc(url)}" aria-label="Share link"><button class="btn primary" id="shareCopy" type="button">${icon("copy")}Copy</button><button class="btn small danger" id="shareOff" type="button">Stop sharing</button>`;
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
$("#copyListBtn").onclick = () => copy(listText(U.home), "Shopping list copied");
$("#copyJson").onclick = () => copy(planJSON(U.home), "Plan data copied");

/* ---------- public share page ---------- */
async function openShare(token) {
  show("shareView");
  $("#shareDoc").innerHTML = loader("Loading the shared plan");
  try {
    const { home } = await api("/share/" + token);
    document.title = home.name + " · Arcasa";
    $("#shareDoc").innerHTML = sheetMarkup(home) + `<p style="margin-top:14px"><button class="btn primary" id="sharePrint" type="button">${icon("doc")}Print or save PDF</button></p>`;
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
