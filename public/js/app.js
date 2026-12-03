import { CAT, STYLES, CATS, CATALOG, colorOption, OWN, OWN_LIMITS, ownProduct } from "./catalog.js";
import { rectOf, issues, freeSpot, catFit, similar, homeSummary, uid, ROOM_TYPES, roomType, prodOf, shapeOf, sideOf, footprintOf, lCorners, turnPoint, hit } from "./geometry.js";
import { sampleHome } from "./sample.js";
import { api, session, LS, publicOrigin } from "./api.js";
import { t, count, AED, cm, m2, num, fmtDate, pName, styleName, catName, colourName, roomTypeName, retailer, issueText, applyStatic, setLang, lang, isAr } from "./i18n.js";
import { openScanner } from "./scanner.js";
import { furnitureModel, onTextureLoad } from "./models.js";
import { openFinish } from "./finishdlg.js";
import { MAX_PHOTO } from "./finish.js";
import { sfx, soundOn, setSound } from "./sounds.js";
import { previewImg } from "./preview.js";

const $ = (s) => document.querySelector(s);
applyStatic();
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
  filters: { shape: "all", ...LS.get("arcasa.filters", { style: "all", cat: "all", budget: 0, fitOnly: false }) },
  save: { timer: null, busy: false, again: false },
  confirm: null,
  pick: {}, // catalog colour picked on a card before placing, by piece id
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
      if (e.offline) { toast(t("offlineHomes")); return LS.get("arcasa.cache.list", []); }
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
  setSaveState("saving", t("saving"));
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
    setSaveState("", signedIn() ? t("saved") : t("savedDevice"));
  } catch (e) {
    if (e.status === 409 && e.data && e.data.home) {
      U.home = e.data.home; cacheHome(U.home); LS.del(pendingKey(snapshot.id));
      toast(e.message); renderEditor();
      setSaveState("", t("saved"));
    } else if (e.status === 401) {
      LS.set(pendingKey(snapshot.id), snapshot);
      setSaveState("error", t("signInToSave"));
      toast(t("sessionEndedSync"));
    } else if (e.offline) {
      LS.set(pendingKey(snapshot.id), snapshot);
      setSaveState("offline", t("offlineSaved"));
    } else {
      LS.set(pendingKey(snapshot.id), snapshot);
      setSaveState("error", t("notSaved"));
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
const attention = (n) => (n === 1 ? t("needsAttention1") : t("needAttention", { pieces: count(n, "piece") }));
const FIT = { fits: ["fit", t("fits")], tight: ["fit tight", t("tight")], big: ["fit big", t("big")] };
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
  const f = footprintOf(p, pos), a = f.box, rad = radius ?? cornerOf(p, a);
  if (f.ell) return `<ellipse cx="${r1(f.ell.cx)}" cy="${r1(f.ell.cy)}" rx="${r1(f.ell.rx)}" ry="${r1(f.ell.ry)}" ${attrs}/>`;
  if (f.kind === "L") {
    const pts = lCorners(p, f.side).map(([x, y]) => { const [X, Y] = turnPoint(x, y, p.w, p.d, pos.rot); return [X + a.x, Y + a.y]; });
    return `<path d="${roundPath(pts, rad)}" ${attrs}/>`;
  }
  return `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.d}" rx="${r1(rad)}" ${attrs}/>`;
}
/** Dots every 50 cm across a w x d floor, drawn as one path (a dot is a zero-length round-capped line). */
const dotGrid = (w, d, x0 = 0, y0 = 0, step = 50) => { let p = ""; for (let y = y0; y <= y0 + d + 0.1; y += step) for (let x = x0; x <= x0 + w + 0.1; x += step) p += `M${r1(x)} ${r1(y)}h0`; return p; };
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

/* Mini plan of one room, for thumbnails. */
function thumbSvg(r) {
  const t = Math.max(r.w, r.d) / 26;
  const items = r.items.map((i) => { const p = prodOf(i); return p ? shapeEl(p, i, `fill="${colorOf(i)}" ${p.cat === "rug" ? 'fill-opacity=".5"' : ""}`) : ""; }).join("");
  return `<svg viewBox="${-t} ${-t} ${r.w + 2 * t} ${r.d + 2 * t}" aria-hidden="true"><path class="fp-dots" d="${dotGrid(r.w, r.d)}" stroke-width="${r1(t * 0.55)}"/>${items}<rect width="${r.w}" height="${r.d}" rx="${t}" fill="none" stroke="var(--wall)" stroke-width="${t}"/></svg>`;
}
/* Rooms of a home laid side by side, for the homes list. */
function homeThumb(home) {
  if (!home || !home.rooms || !home.rooms.length) return `<svg viewBox="0 0 24 24" class="ic" style="width:44px;height:44px;color:var(--muted)" aria-hidden="true"><path d="M3.5 11 12 4l8.5 7v9h-17z"/></svg>`;
  let x = 0; const gap = 40, t = 14, H = Math.max(...home.rooms.map((r) => r.d));
  const parts = home.rooms.map((r) => { const s = `<g transform="translate(${x} 0)">${r.items.map((i) => { const p = prodOf(i); return p ? shapeEl(p, i, `fill="${colorOf(i)}"`, 10) : ""; }).join("")}<rect width="${r.w}" height="${r.d}" rx="8" fill="none" stroke="var(--wall)" stroke-width="${t}"/></g>`; x += r.w + gap; return s; });
  return `<svg viewBox="${-t} ${-t} ${x - gap + 2 * t} ${H + 2 * t}" aria-hidden="true">${parts.join("")}</svg>`;
}

/* Scan complete: walls draw, furniture settles in, the band weaves. Resolves when it's done. */
function showBuilding(r) {
  const box = $("#buildOverlay"), svgEl = box.querySelector(".building-plan");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wt = Math.max(r.w, r.d) / 34, pad = wt * 2; // wall thickness in plan units
  const items = (r.items || []).filter((i) => prodOf(i));
  const doors = (r.doors || []).map((dr) => {
    const o = dr.off, w = dr.w;
    if (dr.wall === "S") return `M${o} ${r.d}L${o} ${r.d - w}A${w} ${w} 0 0 1 ${o + w} ${r.d}`;
    if (dr.wall === "N") return `M${o} 0L${o} ${w}A${w} ${w} 0 0 0 ${o + w} 0`;
    if (dr.wall === "W") return `M0 ${o}L${w} ${o}A${w} ${w} 0 0 1 0 ${o + w}`;
    return `M${r.w} ${o}L${r.w - w} ${o}A${w} ${w} 0 0 0 ${r.w} ${o + w}`;
  });
  svgEl.setAttribute("viewBox", `${-pad} ${-pad} ${r.w + 2 * pad} ${r.d + 2 * pad}`);
  svgEl.innerHTML = `<rect class="bp-floor" width="${r.w}" height="${r.d}" rx="${wt}"/>
    ${doors.map((d) => `<path class="bp-open" d="${d}" stroke-width="${wt / 3}" stroke-dasharray="${wt} ${wt * .8}"/>`).join("")}
    ${items.map((i, n) => { const p = prodOf(i); return shapeEl(p, { ...i, rot: i.rot || 0 }, `class="bp-piece" style="animation-delay:${(1.05 + n * 0.14).toFixed(2)}s" fill="${p.color}" ${p.cat === "rug" ? 'fill-opacity=".5"' : ""}`); }).join("")}
    <rect class="bp-wall" width="${r.w}" height="${r.d}" rx="${wt}" stroke-width="${wt}" style="--len:${2 * (r.w + r.d) + 20}"/>`;
  // The loom: each thread segment runs mid-cell to mid-cell across one warp line. Alternate segments pass
  // over it (drawn after the warp, hiding it) or under it (drawn before, so the warp shows), offset per thread.
  const cols = 15, cw = 300 / cols, rows = [["t1", 3], ["t2", 12], ["t3", 21]];
  const seg = (cls, c, y, i) => `<rect class="th ${cls}" style="animation-delay:${(0.3 + c * 0.07 + i * 0.12).toFixed(2)}s" x="${(c - 0.5) * cw + 0.6}" y="${y}" width="${cw - 1.2}" height="6" rx="3"/>`;
  let under = "", over = "", warp = "";
  rows.forEach(([cls, y], i) => { for (let c = 1; c < cols; c++) ((c + i) % 2 ? (over += seg(cls, c, y, i)) : (under += seg(cls, c, y, i))); });
  for (let c = 1; c < cols; c++) warp += `<line class="warp" x1="${c * cw}" x2="${c * cw}" y1="0" y2="30"/>`;
  box.querySelector(".loom").innerHTML = under + warp + over;
  $("#buildText").innerHTML = `${esc(t("settingUpRoom", { room: isAr ? r.name : r.name.toLowerCase() }))}<small>${r.w} × ${cm(r.d)}${items.length ? ` · ${esc(t("placing", { pieces: count(items.length, "piece") }))}` : ""}</small>`;
  box.classList.remove("leaving"); box.hidden = false;
  // Hold until the band is fully woven and has rested a moment, longer when furniture is settling in.
  const hold = reduce ? 700 : Math.max(2800, 1500 + items.length * 140 + 700);
  sfx.build(items.length, hold / 1000, reduce);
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
  $("#aSubmit").textContent = m === "up" ? t("createAccount") : t("signIn");
  $("#aPass").autocomplete = m === "up" ? "new-password" : "current-password";
  $("#aPass").placeholder = m === "up" ? t("passPh") : "";
  $("#aErr").textContent = "";
}
$("#tabIn").onclick = () => setAuthMode("in");
$("#tabUp").onclick = () => setAuthMode("up");
function showAuth(mode = "in") {
  show("authView"); setAuthMode(mode);
  api("/health").then(() => ($("#serverState").textContent = ""), (e) => {
    $("#serverState").textContent = e.offline ? t("offlineTry") : t("serverDown");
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
  if (n) toast(t("movedHomes", { homes: count(n, "home") }));
}

/* ---------- homes ---------- */
async function openHomes(resume = false) {
  show("homesView");
  const s = session.get();
  $("#who").textContent = s ? t("signedInAs", { email: s.user.email }) : t("guestWho");
  $("#signOut").textContent = s ? t("signOut") : t("signInOrCreate");
  $("#deleteAccount").hidden = !s;
  $("#dangerZone").hidden = !s;
  $("#guestNote").hidden = !!s;
  $("#homesList").innerHTML = loader(t("loadingHomes"));
  let homes;
  try { homes = await repo.list(); }
  catch (e) { if (e.status === 401) return showAuth(); $("#homesList").innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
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
      <button class="thumb" type="button" data-open="${h.id}" aria-label="${esc(t("openX", { name: h.name }))}">${homeThumb(full(h.id))}</button>
      <div class="body">
        <h2 dir="auto">${esc(h.name)}</h2>${h.nameAr ? `<p class="ar" lang="ar">${esc(h.nameAr)}</p>` : ""}
        <p class="meta">${count(h.rooms, "room")} · ${h.area_m2} ${m2} · ${count(h.items, "piece")} · ${esc(t("edited", { date: when(h.updatedAt) }))}${h.shared ? " · " + t("shared") : ""}</p>
        <div class="foot">
          ${h.issues ? `<span class="fit tight">${esc(attention(h.issues))}</span>` : h.items ? `<span class="fit">${t("everythingFits")}</span>` : `<span class="fine">${t("noFurnitureYet")}</span>`}
          <span class="price">${AED(h.total_aed)}</span>
        </div>
        <div class="row"><button class="btn small danger${armed ? " armed" : ""}" data-del="${h.id}" type="button">${armed ? t("tapAgainDelete") : t("del")}</button>
        <button class="btn small primary" data-open="${h.id}" type="button">${t("open")}</button></div>
      </div>
    </article>`;
  }).join("")
    : `<div class="emptyhomes"><svg class="eh-art" viewBox="-14 -14 548 438" aria-hidden="true"><rect width="520" height="410" rx="10" class="wp-floor"/><rect x="150" y="300" width="214" height="88" rx="22" class="wp-oxblood"/><rect x="197" y="205" width="120" height="60" rx="30" class="wp-brass"/><rect x="167" y="15" width="180" height="40" rx="10" class="wp-indigo"/><rect x="420" y="190" width="72" height="76" rx="20" class="wp-indigo"/><circle cx="62" cy="62" r="34" class="wp-olive"/><rect x="-6" y="-6" width="532" height="422" rx="14" class="wp-wall"/></svg><div class="eh-text"><h2>${t("noHomesTitle")}</h2><p>${t("noHomesP")}</p></div></div>`;
  U.lastList = homes;
}
$("#homesList").addEventListener("click", async (e) => {
  const o = e.target.closest("[data-open]"), d = e.target.closest("[data-del]");
  if (o) return openHome(o.dataset.open);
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
$("#acctBtn").onclick = () => { $("#soundOn").checked = soundOn(); $("#acctDlg").showModal(); };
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
async function openHome(id, preloaded) {
  let home = preloaded;
  if (!home) {
    try { home = await repo.get(id); } catch (e) { if (e.status === 401) return showAuth(); toast(e.message); return openHomes(); }
  }
  if (!home) { toast(t("homeUnavailable")); LS.del("arcasa.lastHome"); return openHomes(); }
  U.home = home; U.active = home.rooms[0] ? home.rooms[0].id : null; U.sel = null;
  LS.set("arcasa.lastHome", home.id);
  show("editorView");
  $("#homeName").value = home.name;
  $("#homeNameAr").value = home.nameAr || "";
  syncNameAr();
  requestAnimationFrame(fitName);
  $("#partnerOn").checked = !!(home.partner && home.partner.on);
  setSaveState("", signedIn() ? t("saved") : t("savedDevice"));
  if (LS.get(pendingKey(home.id), null)) doSave();
  setMTab("rooms");
  renderFilters();
  renderEditor();
}
$("#backBtn").onclick = () => { clearTimeout(U.save.timer); if (U.home) doSave(); U.home = null; LS.del("arcasa.lastHome"); openHomes(); };
/* The home name is a textarea so long names wrap; keep it one logical line and sized to its text. */
const fitName = () => { for (const ta of [$("#homeName"), $("#homeNameAr")]) { ta.style.height = "auto"; ta.style.height = ta.scrollHeight + "px"; } };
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
}

/* ---------- rooms pane ---------- */
function renderRoomsPane() {
  const h = U.home, { total, n, mine } = basketData(h);
  const area = h.rooms.reduce((s, r) => s + r.w * r.d, 0) / 10000;
  $("#homeStats").innerHTML = `<div class="stat"><small>${t("statArea")}</small><b class="num">${area.toFixed(1)} <i>${m2}</i></b></div><div class="stat"><small>${t("statPieces")}</small><b class="num">${n + mine.length}</b></div><button class="stat total" type="button" data-golist aria-label="${esc(t("openList"))}"><small>${t("statTotal")}</small><b class="num">${AED(total)}</b></button>`;
  $("#roomList").innerHTML = h.rooms.length ? h.rooms.map((r) => {
    const cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
    const bad = r.items.filter((i) => issues(r, i).some((x) => x.lvl === "bad")).length, warn = r.items.filter((i) => issues(r, i).length).length;
    const status = bad ? `<span class="fit big">${esc(attention(bad))}</span>` : warn ? `<span class="fit tight">${t("tightN", { n: warn })}</span>` : r.items.length ? `<span class="fit">${t("everythingFits")}</span>` : `<span class="fine">${t("emptyRoom")}</span>`;
    return `<button class="room" type="button" data-goroom="${r.id}">${thumbSvg(r)}
      <span class="info"><span class="rtop"><b dir="auto">${esc(r.name)}</b><span class="price">${AED(cost)}</span></span><small class="num">${r.w} × ${cm(r.d)} · ${count(r.items.length, "piece")}</small>${status}</span></button>`;
  }).join("") : `<div class="emptyhomes"><h2>${t("addFirstRoom")}</h2><p>${t("addFirstRoomP")}</p></div>`;
}
$("#homeStats").addEventListener("click", (e) => { if (e.target.closest("[data-golist]")) { setMTab("list"); window.scrollTo(0, 0); } });
$("#roomList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-goroom]"); if (!b) return;
  U.active = b.dataset.goroom; U.sel = null; setMTab("plan"); renderEditor(); window.scrollTo(0, 0);
});

/* ---------- plan SVG ---------- */
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
function planMarkup(r, opts = {}) {
  const fs = Math.max(r.w, r.d) / 30, pad = Math.max(70, fs * 3.8), k = opts.k || "";
  // Screen pixels per plan unit, when the drawing width is known: text under 11 px on screen is shortened or left to the inspector.
  const ppu = opts.screenW ? Math.min(opts.screenW / (r.w + pad * 1.6), opts.screenH ? opts.screenH / (r.d + pad * 1.6) : Infinity) : null, minU = ppu ? 11 / ppu : 0;
  // The floor: a dot every 50 cm, where the old grid lines crossed.
  let s = `<path class="fp-dots" d="${dotGrid(r.w, r.d)}" stroke-width="${r1(Math.max(4, fs * 0.28))}"/>`;
  const ordered = r.items.filter((i) => prodOf(i)).sort((a, b) => (prodOf(a).cat === "rug" ? 0 : 1) - (prodOf(b).cat === "rug" ? 0 : 1));
  // Labels: the name, or its first two words. When neither fits, or two different pieces would read the same
  // ("طاولة قهوة" twice), the piece shows its size instead ("Ø90", "72×76"), which is never ambiguous.
  const labels = new Map();
  for (const it of ordered) {
    const p = prodOf(it), f = footprintOf(p, it), a = f.box;
    // The label sits on the piece's biggest part: the whole box, the back run of an L, or the middle of a circle.
    const lb = f.kind === "L" ? f.rects[0] : f.ell ? { x: a.x + a.w * 0.15, y: a.y + a.d * 0.15, w: a.w * 0.7, d: a.d * 0.7 } : a;
    // Grow the label up to the 11 px floor when the piece has room for it; the box size is the only cap.
    const fitF = (l) => Math.min(Math.max(fs * 0.85, minU), lb.w / (l.length * 0.6), lb.d / 1.6);
    const name = pName(p).split(/[,،]/)[0], two = name.split(" ").slice(0, 2).join(" ");
    let lab = name, lf = fitF(name);
    if (lf < minU && two !== name && fitF(two) > lf) { lab = two; lf = fitF(two); }
    labels.set(it.u, { lab, lf, lb, fitF, name, short: lab !== name || lf < minU });
  }
  const seen = {};
  for (const [, l] of labels) (seen[l.lab] ||= new Set()).add(l.name);
  for (const [u, l] of labels) {
    if (l.lf < minU || seen[l.lab].size > 1) {
      const p = prodOf(ordered.find((i) => i.u === u)), a = rectOf(ordered.find((i) => i.u === u));
      const sz = isCircle(p) ? `Ø${p.w}` : `${a.w}×${a.d}`;
      if (l.fitF(sz) > l.lf || seen[l.lab].size > 1) { l.lab = sz; l.lf = l.fitF(sz); }
    }
  }
  for (const it of ordered) {
    const p = prodOf(it), f = footprintOf(p, it), a = f.box, iss = issues(r, it), bad = iss.some((i) => i.lvl === "bad"), warn = iss.length && !bad, on = opts.edit && U.sel === it.u;
    const stroke = bad ? "var(--big-ink)" : warn ? "var(--tight-ink)" : on ? "var(--oxblood)" : "var(--wall)", color = colorOf(it);
    s += `<g data-uid="${it.u}" class="pc${on ? " on" : ""}${U.fresh === it.u ? " fresh" : ""}" style="cursor:${opts.edit ? "grab" : "default"}">`;
    // A selected piece with a problem keeps its status dashes and gains a soft oxblood halo, so both read.
    if (on && (bad || warn)) s += shapeEl(p, it, `fill="none" stroke="var(--oxblood)" stroke-opacity=".28" stroke-width="12"`);
    s += shapeEl(p, it, `fill="${color}" fill-opacity="${p.cat === "rug" ? 0.5 : 0.92}" stroke="${stroke}" stroke-opacity="${on || bad || warn ? 1 : 0.35}" stroke-width="${on ? 5 : bad || warn ? 4 : 1.5}" ${bad || warn ? 'stroke-dasharray="10 6"' : ""} stroke-linejoin="round"`);
    const { lab, lf, lb } = labels.get(it.u);
    const fill = p.cat === "rug" ? "var(--ink)" : lum(color) < 0.55 ? "#F6ECDD" : "#241C17";
    if (p.cat !== "rug" && f.kind !== "round") {
      // The front edge (where you sit or open a door), matching the way the 3D model faces: drawn in the piece's own
      // frame and turned with it. On an L it runs along the front of the back run, short of the return.
      const sw = Math.max(2.5, fs * 0.16), m = sw * 1.6;
      const side = f.side, line = f.kind === "L"
        ? (side === "left" ? [p.arm + p.w * 0.06, p.seat - m, p.w * 0.88, p.seat - m] : [p.w * 0.12, p.seat - m, p.w - p.arm - p.w * 0.06, p.seat - m])
        : [p.w * 0.2, p.d - m, p.w * 0.8, p.d - m];
      const [x1, y1] = turnPoint(line[0], line[1], p.w, p.d, it.rot), [x2, y2] = turnPoint(line[2], line[3], p.w, p.d, it.rot);
      s += `<line class="front" x1="${r1(a.x + x1)}" y1="${r1(a.y + y1)}" x2="${r1(a.x + x2)}" y2="${r1(a.y + y2)}" stroke="${fill}" stroke-opacity=".55" stroke-width="${sw}" stroke-linecap="round"/>`;
    }
    if (lf >= Math.max(fs * 0.34, minU)) s += `<text x="${r1(lb.x + lb.w / 2)}" y="${r1(lb.y + lb.d / 2)}" text-anchor="middle" dominant-baseline="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${r1(lf)}" fill="${fill}">${esc(lab)}</text>`;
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
  s += `<text x="${r.w / 2}" y="${dy - fs * 0.6}" text-anchor="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${Math.max(fs * 1.05, minU * 1.1)}" fill="var(--ink)">${cm(r.w)}</text>`;
  s += `<text transform="translate(${dx - fs * 0.6} ${r.d / 2}) rotate(-90)" text-anchor="middle" font-family="Almarai, sans-serif" font-weight="700" font-size="${Math.max(fs * 1.05, minU * 1.1)}" fill="var(--ink)">${cm(r.d)}</text>`;
  if (opts.edit && U.sel) {
    const it = r.items.find((i) => i.u === U.sel);
    if (it) {
      // The selected piece's size, in an oxblood pill where it covers the least of the other pieces: above, below, right
      // or left of it, or in the open corner of an L. Never over the piece itself; drawn last so nothing covers it.
      const p = prodOf(it), f = footprintOf(p, it), a = f.box, F = Math.max(fs * 0.7, minU), txt = sizeFoot(p, a.w, a.d);
      const pw = txt.length * F * 0.55 + F * 1.3, ph = F * 1.7, gap = F * 0.5, mid = a.y + a.d / 2 - ph / 2;
      const others = r.items.filter((o) => o.u !== it.u && prodOf(o) && prodOf(o).cat !== "rug").map(rectOf);
      const centres = [[a.x + a.w / 2, a.y - gap - ph / 2], [a.x + a.w / 2, a.y + a.d + gap + ph / 2], [a.x + a.w + gap + pw / 2, mid + ph / 2], [a.x - gap - pw / 2, mid + ph / 2]];
      if (f.kind === "L") {
        const open = f.side === "left" ? [p.w, p.seat, p.arm, p.d] : [0, p.seat, p.w - p.arm, p.d];
        const [x1, y1] = turnPoint(open[0], open[1], p.w, p.d, it.rot), [x2, y2] = turnPoint(open[2], open[3], p.w, p.d, it.rot);
        centres.push([a.x + (x1 + x2) / 2, a.y + (y1 + y2) / 2]);
      }
      const spots = centres.map(([cx, cy]) => ({ x: Math.max(0, Math.min(r.w - pw, cx - pw / 2)), y: Math.max(0, Math.min(r.d - ph, cy - ph / 2)), w: pw, d: ph }));
      const over = (b, o) => Math.max(0, Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x)) * Math.max(0, Math.min(b.y + b.d, o.y + o.d) - Math.max(b.y, o.y));
      const own = f.rects || [a], cost = (b) => own.reduce((n, o) => n + over(b, o) * 20, 0) + others.reduce((n, o) => n + over(b, o), 0);
      const at = spots.reduce((best, b) => (cost(b) < cost(best) ? b : best), spots[0]);
      s += `<g class="readout" aria-hidden="true"><rect x="${r1(at.x)}" y="${r1(at.y)}" width="${r1(pw)}" height="${r1(ph)}" rx="${r1(ph / 2)}" fill="var(--oxblood)"/><text x="${r1(at.x + pw / 2)}" y="${r1(at.y + ph / 2)}" text-anchor="middle" dominant-baseline="central" font-family="Almarai, sans-serif" font-weight="700" font-size="${r1(F)}" fill="var(--on-oxblood)">${esc(txt)}</text></g>`;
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
svg.addEventListener("pointerdown", (e) => {
  const r = room(); if (!r) return;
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
  if (!drag) return;
  const r = room(), p = toSvg(e), a = rectOf(drag.it);
  let x = Math.round((p.x - drag.ox) / 5) * 5, y = Math.round((p.y - drag.oy) / 5) * 5;
  x = Math.max(-a.w * 0.6, Math.min(r.w - a.w * 0.4, x)); y = Math.max(-a.d * 0.6, Math.min(r.d - a.d * 0.4, y));
  if (x !== drag.it.x || y !== drag.it.y) { if (!drag.moved) sfx.lift(); drag.it.x = Math.round(x); drag.it.y = Math.round(y); drag.moved = true; renderPlan(); }
});
const endDrag = () => { if (!drag) return; const { moved, it } = drag; drag = null; if (moved) { sfx.drop(doesntFit(it)); commit(); } };
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);
svg.addEventListener("keydown", (e) => {
  const r = room(); if (!U.sel || !r) return;
  const it = r.items.find((i) => i.u === U.sel); if (!it) return;
  const st = e.shiftKey ? 25 : 5, k = e.key;
  if (k === "Escape") { U.sel = null; renderEditor(); return; }
  if (k === "ArrowLeft") it.x -= st; else if (k === "ArrowRight") it.x += st; else if (k === "ArrowUp") it.y -= st; else if (k === "ArrowDown") it.y += st;
  else if (k === "r" || k === "R") rotate(it);
  else if (k === "Delete" || k === "Backspace") { e.preventDefault(); return removeItem(it.u); }
  else return;
  e.preventDefault(); commit();
});
function rotate(it) { const a = rectOf(it); it.rot = ((it.rot || 0) + 90) % 360; const b = rectOf(it); it.x = Math.round((it.x + (a.w - b.w) / 2) / 5) * 5; it.y = Math.round((it.y + (a.d - b.d) / 2) / 5) * 5; sfx.turn(doesntFit(it)); }
function removeItem(u) { const r = room(); r.items = r.items.filter((i) => i.u !== u); if (U.sel === u) U.sel = null; sfx.remove(); commit(); toast(t("removedFromPlan")); }
/** True when a piece sticks out past a wall or overlaps another piece. A blocked door swing is only a warning, so it doesn't count. */
function doesntFit(it) { const r = room(); return !!r && issues(r, it).some((x) => x.lvl === "bad"); }

/* ---------- room tabs ---------- */
/* The room switcher in the plan tile's header: a native select under a pill that shows the room's name and size. */
function renderTabs() {
  const r = room(), sel = $("#roomSel");
  sel.innerHTML = U.home.rooms.map((x) => `<option value="${x.id}" ${r && x.id === r.id ? "selected" : ""}>${esc(x.name)} · ${x.w} × ${x.d}</option>`).join("");
  $(".plantile .tilehead").hidden = !r;
  $("#rpName").textContent = r ? r.name : "";
  $("#rpName").dir = "auto";
  $("#rpSize").textContent = r ? `${r.w} × ${cm(r.d)}` : "";
  requestAnimationFrame(fitPick);
}
/** The room's name always shows whole when it can: its size steps aside first. */
function fitPick() { const n = $("#rpName"), z = $("#rpSize"); z.hidden = false; if (n.scrollWidth > n.clientWidth + 1) z.hidden = true; }
window.addEventListener("resize", () => { if (U.home) fitPick(); });
$("#roomSel").addEventListener("change", (e) => { U.active = e.target.value; U.sel = null; sfx.pick(); renderEditor(); });

/* ---------- catalog ---------- */
function renderFilters() {
  const f = U.filters;
  $("#styleChips").innerHTML = [["all", t("allStyles")], ...Object.entries(STYLES).map(([k, v]) => [k, styleName(k, v)])].map(([k, v]) => `<button class="chip" type="button" data-style="${k}" aria-pressed="${f.style === k}">${v}</button>`).join("");
  $("#catSel").innerHTML = [["all", t("allCategories")], ...Object.entries(CATS).map(([k, v]) => [k, catName(k, v)])].map(([k, v]) => `<option value="${k}" ${f.cat === k ? "selected" : ""}>${v}</option>`).join("");
  $("#budgetSel").innerHTML = [0, 600, 1200, 2000, 3000].map((v) => `<option value="${v}">${v ? t("upTo", { amount: AED(v) }) : t("anyPrice")}</option>`).join("");
  $("#budgetSel").value = String(f.budget);
  $("#fitOnly").checked = f.fitOnly;
  document.querySelectorAll("#shapeSeg [data-shape]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.shape === f.shape));
}
const saveFilters = () => LS.set("arcasa.filters", U.filters);
function renderCatalog() {
  const r = room(), f = U.filters;
  $("#catRoomNote").textContent = r ? t("checkingFit", { room: r.name, size: `${r.w} × ${cm(r.d)}` }) : t("addRoomFirst");
  // Balcony furniture shows for balcony rooms (first, there), or anywhere when its category is picked.
  const balcony = !!r && roomType(r) === "balcony";
  const list = CATALOG.filter((p) => (f.style === "all" || p.style === f.style) && (f.cat === "all" || p.cat === f.cat) && (f.shape === "all" || shapeOf(p) === f.shape) && (!f.budget || p.price <= f.budget) && (p.cat !== "outdoor" || balcony || f.cat === "outdoor"))
    .map((p) => ({ p, fit: r ? catFit(r, p) : null })).filter((x) => !f.fitOnly || !r || x.fit === "fits");
  const card = ({ p, fit }) => { const hex = (p.colors && U.pick[p.id]) || p.color, q = hex === p.color ? p : { ...p, color: hex }; return `<article class="prod">
    <div class="tile">${footprint(q, { tile: true })}${previewImg(q)}${fit ? `<span class="${FIT[fit][0]}">${FIT[fit][1]}</span>` : ""}<span class="dims num">${sizeText(p)}</span></div>
    <div class="body"><h3 class="nm">${esc(pName(p))}</h3><p class="meta">${esc(retailer(p.retailer))} · ${styleName(p.style, STYLES[p.style])}${shapeOf(p) !== "box" ? ` · ${shapeName(p)}` : ""}</p>
    ${p.colors ? swatches(p, hex, "data-pick") : ""}
    <div class="foot"><span class="price">${AED(p.price)}</span><button class="add" type="button" data-add="${p.id}" ${!r || fit === "big" ? "disabled" : ""} aria-label="${esc(t("placeIn", { name: pName(p), room: r ? r.name : t("aRoom") }))}">${icon("plus")}</button></div></div>
  </article>`; };
  // With every category showing, the catalog reads as sections (Sofas, Chairs...), each with its count.
  const order = balcony ? ["outdoor", ...Object.keys(CATS).filter((c) => c !== "outdoor")] : Object.keys(CATS);
  const groups = f.cat === "all" ? order.map((c) => [c, list.filter((x) => x.p.cat === c)]).filter(([, a]) => a.length) : [[f.cat, list]];
  $("#catCount").textContent = list.length ? t("showingN", { n: list.length }) : "";
  // Pieces you already have go in by size, from a banner that leads the catalog.
  const own = `<div class="ownbanner"><span class="t"><b>${t("notInCatalog")}</b><span>${t("ownTitle")}</span></span><span class="shapebtns">${ownShapeBtns()}</span></div>`;
  $("#catList").innerHTML = own + (list.length ? groups.map(([c, a]) => `${f.cat === "all" ? `<h3 class="catsec"><span>${catName(c, CATS[c])}</span><small class="num">${a.length}</small></h3>` : ""}${a.map(card).join("")}`).join("")
    : `<p class="empty">${t("noMatch")}</p>`);
}
const ownShapeBtns = () => [["box", "shapeBox"], ["round", "shapeRound"], ["L", "shapeL"]].map(([k, l]) => `<button type="button" data-own="${k}" aria-label="${esc(t(l))}">${icon({ box: "box", round: "round", L: "lshape" }[k])}</button>`).join("");
$("#shapeSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-shape]"); if (!b) return; U.filters.shape = b.dataset.shape; saveFilters(); renderFilters(); renderCatalog(); });
$("#styleChips").addEventListener("click", (e) => { const b = e.target.closest("[data-style]"); if (!b) return; U.filters.style = b.dataset.style; saveFilters(); renderFilters(); renderCatalog(); });
$("#catSel").addEventListener("change", (e) => { U.filters.cat = e.target.value; saveFilters(); renderCatalog(); });
$("#budgetSel").addEventListener("change", (e) => { U.filters.budget = +e.target.value; saveFilters(); renderCatalog(); });
$("#fitOnly").addEventListener("change", (e) => { U.filters.fitOnly = e.target.checked; saveFilters(); renderCatalog(); });
$("#catList").addEventListener("click", (e) => {
  const sw = e.target.closest("[data-pick]");
  if (sw) {
    const [id, hex] = sw.dataset.pick.split("|");
    U.pick[id] = hex; renderCatalog();
    const again = $(`#catList [data-pick="${id}|${hex}"]`); if (again) again.focus();
    return;
  }
  const b = e.target.closest("[data-add]"); const r = room(); if (!b || !r) return;
  const p = CAT[b.dataset.add];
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
});

/* ---------- inspector ---------- */
function renderInspector() {
  const r = room(), el = $("#inspector");
  if (!r) { el.innerHTML = ""; return; }
  const it = U.sel && r.items.find((i) => i.u === U.sel), p = it && prodOf(it);
  // The board re-deals when the selection changes: the piece's tile takes the room's place with a short settle.
  const key = p ? "p:" + it.u : "r:" + r.id;
  if (el.dataset.key !== key) { el.dataset.key = key; el.classList.remove("deal"); void el.offsetWidth; el.classList.add("deal"); }
  if (it && p) {
    const a = rectOf(it), iss = issues(r, it), alts = similar(p), isL = shapeOf(p) === "L";
    const st = iss.length ? iss.map((i) => `<p class="issue"><span class="${i.lvl === "bad" ? "fit big" : "fit tight"}">${i.lvl === "bad" ? t("doesntFit") : t("tightShort")}</span>${esc(issueText(i, CAT))}</p>`).join("")
      : `<p class="issue"><span class="fit">${t("fits")}</span>${t("fitsClear")}</p>`;
    el.classList.remove("collapsed");
    // A colour from the piece's own options shows as its chosen swatch; a photo's colour gets a note.
    const opt = optionOf(it);
    const fin = it.finish && !opt ? `<p class="finish-note"><i style="background:${colorOf(it)}"></i><span>${t(it.finish.tex ? "finishFromPhoto" : "finishColourOnly")}</span> <button class="linkbtn" id="finReset" type="button">${t("finishReset")}</button></p>` : "";
    // A compact tile: what it is, whether it fits and why, and one row of actions. Tapping the floor (or Esc) deselects.
    const ib = (id, ic, label, cls = "") => `<button class="iconbtn${cls}" id="${id}" type="button" aria-label="${esc(label)}" title="${esc(label)}">${icon(ic)}</button>`;
    const acts = ib("rotBtn", "rotate", t("rotate")) + (isL ? ib("flipBtn", "flip", t("flipAria")) : "")
      + (p.own ? ib("ownEdit", "ruler2", t("ownChange")) : ib("finBtn", "photo", t("matchPhoto"))) + ib("delBtn", "trash", t("remove"), " danger");
    el.innerHTML = `<div class="ins-head">${fpSwatch(lookOf(it))}
        <div class="t"><h2>${esc(pName(p))}</h2><p class="meta num"><span>${shapeName(p)}</span> · <span>${sizeFoot(p)}</span>${p.own ? ` · <span>${t("ownPiece")}</span>` : ""}</p></div>
        ${p.own ? "" : `<span class="price">${AED(p.price)}</span>`}</div>
      ${st}
      <div class="ins-row"><div class="ins-acts">${acts}</div>${p.colors ? swatches(p, opt ? opt.hex : "", "data-colour") : ""}</div>${fin}`;
    $("#extraTiles").innerHTML = p.own ? "" : `<section class="tile alts"><h3>${t("similarLess")}</h3>
      ${alts.length ? alts.slice(0, 3).map((q) => `<div class="alt">${fpSwatch(q)}<span class="t"><span>${esc(pName(q))}</span><small class="num">${q.w} × ${cm(q.d)} · ${esc(retailer(q.retailer))}</small><span class="save">${t("saveAmount", { amount: AED(p.price - q.price) })}</span></span><button class="btn small primary" type="button" data-swap="${q.id}">${t("swap")}</button></div>`).join("")
        : `<p class="fine">${t("noCheaper")}</p>`}</section>`;
    $("#rotBtn").onclick = () => { rotate(it); commit(); };
    $("#delBtn").onclick = () => removeItem(it.u);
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
  const n = r.items.length, bad = r.items.filter((i) => issues(r, i).length).length, cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
  const armed = U.confirm === "room:" + r.id;
  el.classList.add("collapsed");
  // The room's type and its removal live in their own tile, below the total, so the room tile stays short.
  $("#extraTiles").innerHTML = `<section class="tile roomset" aria-label="${esc(t("roomSettings"))}"><div class="room-acts"><label class="field roomtype"><span>${t("roomType")}</span><select id="roomTypeSel">${typeOptions(roomType(r))}</select></label>
    <button class="btn small danger${armed ? " armed" : ""}" id="rmRoom" type="button">${armed ? t("tapAgainRoom") : t("removeRoom")}</button></div></section>`;
  el.innerHTML = `<div class="ins-head"><div class="t"><h2>${esc(r.name)}</h2>
      <p class="roomsum num"><span><b>${((r.w * r.d) / 10000).toFixed(1)}</b> ${m2}</span><span>${count(n, "piece")}</span><span>${count(r.doors.length, "door")} · ${count(r.windows.length, "window")}</span></p></div>
      <span class="price">${AED(cost)}</span></div>
    <p class="issue">${bad ? `<span class="fit tight">${esc(attention(bad))}</span>${t("tapToFix")}` : n ? `<span class="fit">${t("everythingFits")}</span>${t("tapPiece")}` : t("emptyRoomAdd")}</p>`;
  $("#roomTypeSel").onchange = (e) => { r.type = e.target.value; commit(); };
  $("#rmRoom").onclick = () => {
    if (!armed) { U.confirm = "room:" + r.id; renderInspector(); setTimeout(() => { if (U.confirm === "room:" + r.id) { U.confirm = null; renderInspector(); } }, 4000); return; }
    U.confirm = null; U.home.rooms = U.home.rooms.filter((x) => x.id !== r.id); U.active = null; sfx.remove(); commit(); toast(t("roomRemoved"));
  };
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
/* The board's satellite tiles: the home total (it opens the list). */
function renderBoard() {
  const { total, n } = basketData(U.home);
  $("#totalMeta").textContent = `${t("wholeHome")} · ${count(n, "piece")}`;
  $("#totalFig").textContent = AED(total);
}
$("#totalTile").onclick = () => { setMTab("list"); window.scrollTo(0, 0); };
function renderBasket() {
  const { by, total, n, mine } = basketData(U.home);
  $("#mCount").textContent = n ? String(n) : "";
  const shops = Object.keys(by).length;
  $("#basket").innerHTML = `<div class="total"><span>${t("wholeHome")} · ${count(n, "piece")}${shops ? ` · ${count(shops, "retailer")}` : ""}</span><strong>${AED(total)}</strong></div>
    ${n ? Object.entries(by).map(([ret, arr]) => `<section class="retailer"><div class="rh"><h3>${esc(retailer(ret))}</h3><span class="price">${AED(arr.reduce((s, x) => s + x.p.price, 0))}</span></div>
      <ul>${arr.map((x) => `<li>${fpSwatch({ ...x.p, color: x.color })}<span class="t">${esc(pName(x.p))}<small dir="auto">${esc(x.room)}${x.opt ? ` · ${esc(colourName(x.opt.name))}` : ""}</small></span><span class="price">${num(x.p.price)}</span></li>`).join("")}</ul></section>`).join("")
      : `<p class="empty">${t("noFurniturePlaced")}</p>`}
    ${mine.length ? `<section class="retailer mine"><div class="rh"><h3>${t("ownListTitle")}</h3><span class="fine">${t("ownListNote")}</span></div>
      <ul>${mine.map((x) => `<li>${fpSwatch(lookOf(x.it))}<span class="t"><span dir="auto">${esc(x.p.name)}</span><small><span dir="auto">${esc(x.room)}</span> · ${shapeName(x.p)} · ${sizeText(x.p)}</small></span></li>`).join("")}</ul></section>` : ""}
    <p class="fine">${t("commissionNote")}</p>`;
}

/* ---------- tabs ---------- */
function setMTab(tab) {
  U.mtab = tab; $("#app").dataset.mtab = tab;
  requestAnimationFrame(fitName); // the title changes size between tabs
  document.querySelectorAll(".tabbar button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mtab === tab));
  $(".tabbar").style.setProperty("--ti", ["rooms", "plan", "cat", "list"].indexOf(tab));
  if (tab === "list") renderShareBox();
  if (tab === "plan") requestAnimationFrame(() => { if (U.mode === "3d") draw3D(); else renderPlan(); fitPick(); }); // measured now that it's visible
}
document.querySelector(".tabbar").addEventListener("click", (e) => { const b = e.target.closest("[data-mtab]"); if (b) { setMTab(b.dataset.mtab); window.scrollTo(0, 0); } });

/* ---------- 3D: orbit, and drag furniture across the floor ---------- */
const T = { ok: false, groups: {}, pick: [] };
function init3D() {
  if (T.ok) return true;
  const box = $("#three");
  if (!window.THREE) { toast(t("need3dNet")); return false; }
  T.r = new THREE.WebGLRenderer({ antialias: true });
  T.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  T.r.shadowMap.enabled = true; T.r.shadowMap.type = THREE.PCFSoftShadowMap;
  box.prepend(T.r.domElement);
  T.scene = new THREE.Scene();
  T.cam = new THREE.PerspectiveCamera(42, 1, 5, 20000);
  T.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 0.5));
  // The sun casts soft shadows so pieces sit on the floor; it is aimed at each room in build3D.
  const dl = new THREE.DirectionalLight(0xffffff, 0.6); dl.castShadow = true;
  dl.shadow.mapSize.set(2048, 2048); dl.shadow.bias = -0.0006; dl.shadow.radius = 3;
  T.scene.add(dl, dl.target); T.sun = dl;
  const fill = new THREE.DirectionalLight(0xfff4e6, 0.22); fill.position.set(700, 500, -600); T.scene.add(fill);
  T.group = new THREE.Group(); T.scene.add(T.group);
  T.theta = 0.65; T.phi = 0.95; T.zoom = 1;
  // The how-to note shows until the first time someone turns or drags in 3D.
  if (LS.get("arcasa.seen3d", false)) box.querySelector(".note3d").classList.add("gone");
  T.ray = new THREE.Raycaster();
  T.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const c = T.r.domElement, pts = new Map();
  let pinch = 0, drag = null, start = null, moved = false;
  const ndc = (e) => { const b = c.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); };
  const floorAt = (e) => { T.ray.setFromCamera(ndc(e), T.cam); const p = new THREE.Vector3(); return T.ray.ray.intersectPlane(T.floor, p) ? p : null; };
  c.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture(e.pointerId);
    if (!LS.get("arcasa.seen3d", false)) { LS.set("arcasa.seen3d", true); box.querySelector(".note3d").classList.add("gone"); }
    if (pts.size > 1) { drag = null; return; }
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
    if (drag && pts.size === 1) {
      const fp = floorAt(e), r = room(); if (!fp || !r) return;
      const a = rectOf(drag.it);
      let x = Math.round((fp.x + drag.ox) / 5) * 5, y = Math.round((fp.z + drag.oy) / 5) * 5;
      x = Math.max(-a.w * 0.6, Math.min(r.w - a.w * 0.4, x)); y = Math.max(-a.d * 0.6, Math.min(r.d - a.d * 0.4, y));
      if (x !== drag.it.x || y !== drag.it.y) { if (!drag.lifted) { drag.lifted = true; sfx.lift(); } drag.it.x = x; drag.it.y = y; placeGroup(drag.it); draw3D(); }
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
    draw3D();
  });
  const up = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = 0;
    if (pts.size) return;
    if (drag) { const { it, lifted } = drag; drag = null; if (lifted) sfx.drop(doesntFit(it)); if (moved) commit(); else renderEditor(); }
    else if (!moved && U.sel) { U.sel = null; renderEditor(); }
    start = null;
  };
  c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
  c.addEventListener("wheel", (e) => { e.preventDefault(); T.zoom = Math.max(0.35, Math.min(1.6, T.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); draw3D(); }, { passive: false });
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
  // The floor carries the plan's dots, one every 50 cm from the room's top-left corner.
  const tex = dotTexture().clone(); tex.needsUpdate = true;
  tex.repeat.set(r.w / 50, r.d / 50); tex.offset.set(0.5, 0.5 - ((r.d / 50) % 1));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(r.w / 2, 0, r.d / 2); floor.receiveShadow = true; g.add(floor);
  const S = Math.max(r.w, r.d), sc = T.sun.shadow.camera;
  T.sun.position.set(r.w / 2 - S * 0.45, S * 1.3, r.d / 2 + S * 0.6); T.sun.target.position.set(r.w / 2, 0, r.d / 2);
  sc.left = sc.bottom = -S * 0.85; sc.right = sc.top = S * 0.85; sc.near = 1; sc.far = S * 4; sc.updateProjectionMatrix();
  const H = 260, t = 10;
  for (const [x, z, w, d] of [[r.w / 2, -t / 2, r.w + 2 * t, t], [r.w / 2, r.d + t / 2, r.w + 2 * t, t], [-t / 2, r.d / 2, t, r.d], [r.w + t / 2, r.d / 2, t, r.d]]) {
    const geo = new THREE.BoxGeometry(w, H, d);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tok("--floor"), transparent: true, opacity: 0.22, depthWrite: false }));
    m.position.set(x, H / 2, z); g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: tok("--wall") })); e.position.copy(m.position); g.add(e);
  }
  const accent = tok("--oxblood");
  for (const it of r.items) {
    const p = prodOf(it); if (!p) continue;
    const a = rectOf(it), h = Math.max(1, p.h), bad = issues(r, it).length, on = U.sel === it.u;
    const grp = new THREE.Group();
    // The real-looking model, built at catalog size with its front on +Z, turned with the piece,
    // in its photo finish when it has one.
    const model = furnitureModel(p, it.finish, sideOf(p, it));
    model.rotation.y = ((it.rot || 0) * Math.PI) / 180;
    if (bad) model.traverse((o) => { if (o.material && o.material.emissive) o.material.emissive.setHex(0x2a0505); });
    grp.add(model);
    // An invisible box over the footprint is what you grab, so thin legs and gaps are easy to pick.
    const geo = new THREE.BoxGeometry(a.w, h, a.d);
    const hit = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = h / 2; hit.userData.u = it.u; grp.add(hit);
    if (on || bad) {
      // The piece's own outline on the floor (a circle, an L or a box), with a soft fill: oxblood when selected, red when it doesn't fit.
      const pts = outline(p, it, a), c = on ? accent : 0xc0392b, y = p.cat === "rug" ? h + 0.4 : 0.8;
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((v) => new THREE.Vector3(v.x, y + 0.4, v.y))), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: on ? 0.95 : 0.8 }));
      const fill = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map((v) => new THREE.Vector2(v.x, -v.y)))), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: on ? 0.22 : 0.16, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.y = y;
      grp.add(fill, line);
    }
    g.add(grp); T.groups[it.u] = grp; T.pick.push(hit); placeGroup(it);
  }
  T.r.setClearColor(tok("--floor"));
  draw3D();
}
onTextureLoad(() => draw3D()); // a photo finish's texture has loaded: show it
/** A piece's floor outline in its group's frame (centred on its box), as plan x and y. */
function outline(p, it, a) {
  const f = footprintOf(p, it), cx = a.x + a.w / 2, cy = a.y + a.d / 2;
  if (f.ell) return Array.from({ length: 64 }, (_, i) => { const t = (i / 64) * Math.PI * 2; return { x: f.ell.rx * Math.cos(t), y: f.ell.ry * Math.sin(t) }; });
  if (f.kind === "L") return lCorners(p, f.side).map(([x, y]) => { const [X, Y] = turnPoint(x, y, p.w, p.d, it.rot); return { x: X + a.x - cx, y: Y + a.y - cy }; });
  return [{ x: -a.w / 2, y: -a.d / 2 }, { x: a.w / 2, y: -a.d / 2 }, { x: a.w / 2, y: a.d / 2 }, { x: -a.w / 2, y: a.d / 2 }];
}
/** One 50 cm tile of the floor: the floor colour with a dot at its centre. Redrawn when the theme's colours change. */
function dotTexture() {
  const key = tok("--floor") + tok("--dot");
  if (T.dots && T.dots.key === key) return T.dots.tex;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d");
  x.fillStyle = tok("--floor"); x.fillRect(0, 0, 64, 64);
  x.fillStyle = tok("--dot"); x.beginPath(); x.arc(32, 32, 3.4, 0, Math.PI * 2); x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = T.r.capabilities.getMaxAnisotropy();
  T.dots = { key, tex };
  return tex;
}
function draw3D() {
  if (!T.ok || U.mode !== "3d") return;
  const box = $("#three"), w = box.clientWidth, h = box.clientHeight, r = room(); if (!w || !h || !r) return;
  T.r.setSize(w, h); T.cam.aspect = w / h;
  // Frame the whole room, walls included, with room to spare on every side: the distance at which the room's
  // bounding sphere fits the narrower of the two fields of view, so a tall phone frame never clips the walls.
  const WALL = 260, rad = 0.5 * Math.hypot(r.w, r.d, WALL);
  const vf = (T.cam.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * T.cam.aspect);
  const R = (rad / Math.sin(Math.min(vf, hf) / 2)) * 1.04 * T.zoom, cx = r.w / 2, cz = r.d / 2, cy = WALL * 0.3;
  T.cam.near = Math.max(5, R / 200); T.cam.far = R * 6; T.cam.updateProjectionMatrix();
  T.cam.position.set(cx + R * Math.sin(T.phi) * Math.sin(T.theta), cy + R * Math.cos(T.phi), cz + R * Math.sin(T.phi) * Math.cos(T.theta));
  T.cam.lookAt(cx, cy, cz); T.r.render(T.scene, T.cam);
}
function setView(v) {
  if (v === "3d" && !init3D()) return;
  U.mode = v;
  $("#v2d").setAttribute("aria-pressed", v === "2d"); $("#v3d").setAttribute("aria-pressed", v === "3d");
  renderEditor();
}
$("#v2d").onclick = () => setView("2d");
$("#v3d").onclick = () => setView("3d");

/* ---------- your own piece ----------
   A piece entered by size, in one of three shapes. It is checked like any other and never priced. */
const OWN_COLOURS = [["Sand", "#c9b89c"], ["Oak", "#b98a55"], ["Walnut", "#5e3d24"], ["Stone grey", "#8a9096"], ["Sage", "#a3ab94"], ["Ink blue", "#3d4b5f"], ["Clay", "#b48a72"], ["Ivory", "#e4ddd0"]];
const OWN_START = { box: { w: 120, d: 60, h: 75 }, round: { w: 90, d: 90, h: 45 }, L: { w: 240, d: 160, h: 80, seat: 90 } };
// A round piece is a circle by its diameter, unless "Oval" is on, which asks for its width and depth.
const ownOval = () => ownState.shape === "round" && $("#oOval").checked;
const ownDlg = $("#ownDlg");
let ownState = { shape: "box", color: OWN_COLOURS[0][1], edit: null, touched: false };
const setOwnSizes = (v) => { $("#oW").value = v.w; $("#oD").value = v.d; $("#oH").value = v.h; $("#oSeat").value = v.seat || 90; };
function openOwn(shape = "box", edit = null) {
  const r = room();
  if (!r) { toast(t("addRoomFirst")); return; }
  ownState = { shape: OWN_START[shape] ? shape : "box", color: OWN_COLOURS[0][1], edit, touched: !!edit };
  if (edit) { const o = edit.own; ownState.color = o.color; $("#oName").value = o.name; setOwnSizes(o); $("#oOval").checked = o.shape === "round" && o.w !== o.d; }
  else { $("#oName").value = ""; setOwnSizes(OWN_START[ownState.shape]); $("#oOval").checked = false; }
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
    const it = ownState.edit; it.own = o;
    ownDlg.close(); sfx.place(); commit(); toast(t("ownSaved", { name: o.name }));
    return;
  }
  const spot = freeSpot(r, p) || { x: Math.max(0, Math.round((r.w - p.w) / 10) * 5), y: Math.max(0, Math.round((r.d - p.d) / 10) * 5), rot: 0 };
  const it = { u: uid("i"), sku: OWN, own: o, x: spot.x, y: spot.y, rot: spot.rot };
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
function markFresh(u) { U.fresh = u; clearTimeout(markFresh.t); markFresh.t = setTimeout(() => { U.fresh = null; }, 700); }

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
  // A scanned room has only a name, so its type is read from that; the user can change it in the inspector.
  U.home.rooms.push({ id, ...r, type: roomType(r), items });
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
      toast(t("roomAdded3d", { room: room().name }));
    },
  });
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
  const area = home.rooms.reduce((s, r) => s + r.w * r.d, 0) / 10000;
  return `<header><div><h2 dir="auto">${esc(home.name)}</h2>${home.nameAr ? `<p class="by" lang="ar" dir="rtl">${esc(home.nameAr)}</p>` : ""}<p class="by" id="sheetBrand">${pt ? esc(t("preparedBy", { name: brand })) : t("layoutPlan")}</p></div>
    <div style="text-align:end;font-size:14px"><div>${date}</div><div class="num">${count(home.rooms.length, "room")} · ${area.toFixed(1)} ${m2}</div><div>${t("furnitureTotal")}: <strong>${AED(total)}</strong></div></div></header>
    ${pt && editable ? `<label class="field" style="max-width:320px;margin-bottom:6px">${t("studioName")}<input id="pName" dir="auto" maxlength="60" value="${esc(home.partner.name)}" placeholder="${esc(t("studioPh"))}"></label>` : ""}
    ${home.rooms.length ? "" : `<p class="empty">${t("noRoomsYet")}</p>`}
    ${home.rooms.map((r, ix) => {
      const m = planMarkup(r, { k: "s" + ix }), cost = r.items.reduce((s, i) => s + (CAT[i.sku] ? CAT[i.sku].price : 0), 0);
      return `<h3><span dir="auto">${esc(r.name)}</span> <span class="mono" style="font-weight:400;font-size:14px;color:var(--muted)">${r.w} × ${cm(r.d)}</span></h3>
      <div class="roomsheet"><svg viewBox="${m.viewBox}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(r.name)} plan">${m.markup}</svg>
      <div class="tbl"><table><thead><tr><th>${t("thPiece")}</th><th class="num">${t("thSize")}</th><th class="num">${t("thAED")}</th></tr></thead><tbody>
      ${r.items.length ? r.items.filter((i) => prodOf(i)).map((i) => { const p = prodOf(i), iss = issues(r, i), opt = optionOf(i); return `<tr><td><span dir="auto">${esc(pName(p))}</span><div class="meta">${p.own ? t("ownPiece") : esc(retailer(p.retailer))}${shapeOf(p) !== "box" ? ` · ${shapeName(p)}` : ""}${opt ? ` · ${esc(colourName(opt.name))}` : ""}${iss.length ? ` · <span style="color:var(--big-ink)">${esc(issueText(iss[0], CAT))}</span>` : ""}</div></td><td class="num">${p.w}×${p.d}×${p.h}</td><td class="num">${p.own ? "—" : num(p.price)}</td></tr>`; }).join("") : `<tr><td colspan="3" style="color:var(--muted)">${t("noFurnitureShort")}</td></tr>`}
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
$("#sheetBtn").onclick = () => {
  $("#sheetDoc").innerHTML = sheetMarkup(U.home, { editable: true });
  const pn = $("#pName");
  if (pn) pn.addEventListener("input", (e) => { U.home.partner.name = e.target.value.slice(0, 60); scheduleSave(); $("#sheetBrand").textContent = t("preparedBy", { name: U.home.partner.name || t("yourStudio") }); });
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
      furniture: r.items.filter((i) => prodOf(i)).map((i) => { const p = prodOf(i), a = rectOf(i); const opt = optionOf(i); return { sku: p.id, name: p.name, shape: shapeOf(p), ...(shapeOf(p) === "L" && { corner_side: sideOf(p, i) }), ...(opt && { colour: opt.name }), ...(p.own ? { already_owned: true } : { retailer: p.retailer, price_aed: p.price }), x_cm: a.x, y_cm: a.y, width_cm: a.w, depth_cm: a.d, height_cm: p.h, rotation: i.rot }; }),
    })),
  }, null, 2);
}
function listText(home) {
  const { by, total } = basketData(home);
  let out = t("listTitle", { home: home.name }) + "\n";
  for (const [ret, arr] of Object.entries(by)) { out += `\n${retailer(ret)}\n`; for (const x of arr) out += `  ${pName(x.p)} (${x.p.w}x${cm(x.p.d)}, ${x.room}${x.opt ? `, ${colourName(x.opt.name)}` : ""}) — ${AED(x.p.price)}\n`; }
  return out + `\n${t("total")}: ${AED(total)}\n`;
}
function copy(text, msg) {
  const fallback = () => { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* blocked */ } ta.remove(); toast(ok ? msg : t("copyBlocked")); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(msg), fallback); else fallback();
}
$("#copyList").onclick = () => copy(listText(U.home), t("listCopied"));
$("#copyListBtn").onclick = () => copy(listText(U.home), t("listCopied"));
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
  if (m) return openShare(m[1]);
  if (signedIn()) {
    try { const me = await api("/me"); session.set({ ...session.get(), user: me.user }); }
    catch (e) { if (e.status === 401) return showAuth(); }
    return openHomes(true);
  }
  if (LS.get("arcasa.guest", false)) return openHomes(true);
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
