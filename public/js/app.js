import { CAT, STYLES, CATS, CATALOG, colorOption, OWN, OWN_LIMITS, ownProduct } from "./catalog.js";
import { rectOf, issues, freeSpot, catFit, similar, homeSummary, uid, ROOM_TYPES, roomType, prodOf, shapeOf, sideOf, footprintOf, lCorners, turnPoint, hit, isShaped, wallsOf, openingSeg, offsetPoly, floorArea } from "./geometry.js";
import { sampleHome } from "./sample.js";
import { api, session, LS, publicOrigin } from "./api.js";
import { t, count, AED, cm, m2, num, fmtDate, pName, styleName, catName, colourName, roomTypeName, retailer, issueText, applyStatic, setLang, lang, isAr } from "./i18n.js";
import { openScanner } from "./scanner.js";
import { canRoomPlan, runRoomPlan, reviewScan, reviewRescan, debugOn, toggleDebug } from "./nativescan.js";
import { copyPiece, applyRescan } from "./roomplan.js";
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
const loader = (text) => `<div class="loading"><span class="loadbar" aria-hidden="true"><i></i></span>${esc(text)}</div>`;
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
    const cid = `ht-${home.id}-${r.id}`, P = isShaped(r) && polyPath(r.outline);
    const s = P ? `<g transform="translate(${x} ${H - r.d})"><clipPath id="${cid}"><path d="${P}"/></clipPath><path d="${P}" fill="var(--floor)"/>${pieces}<path d="${P}" fill="none" stroke="var(--wall)" stroke-width="${t * 2}" clip-path="url(#${cid})"/></g>`
      : `<g transform="translate(${x} ${H - r.d})"><rect width="${r.w}" height="${r.d}" fill="var(--floor)"/>${pieces}<rect x="${t / 2}" y="${t / 2}" width="${r.w - t}" height="${r.d - t}" fill="none" stroke="var(--wall)" stroke-width="${t}"/></g>`;
    x += r.w + gap; return s;
  });
  return `<svg viewBox="0 0 ${x - gap} ${H}" preserveAspectRatio="${isAr ? "xMaxYMax" : "xMinYMax"} meet" aria-hidden="true">${parts.join("")}</svg>`;
}
/* The key strip: every room of the home drawn to one shared scale, bottom-aligned, the current one in bronze.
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
    return `<button class="kroom" type="button" data-room="${r.id}" aria-pressed="${!!cur && cur.id === r.id}" aria-label="${esc(t("roomAt", { room: r.name, size: `${r.w} × ${cm(r.d)}` }))}" title="${esc(r.name)}" style="width:${Math.max(44, Math.round(w))}px">
      <svg width="${r1(w)}" height="${r1(d)}" viewBox="0 0 ${r.w} ${r.d}" aria-hidden="true">${isShaped(r)
        ? `<clipPath id="kc${H}-${r.id}"><path d="${polyPath(r.outline)}"/></clipPath><path class="kf" d="${polyPath(r.outline)}"/>${items}<path class="kw" d="${polyPath(r.outline)}" stroke-width="${r1(wall * 2)}" clip-path="url(#kc${H}-${r.id})"/>`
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
    return n + (f.ell ? Math.PI * f.ell.rx * f.ell.ry : f.rects.reduce((m, q) => m + q.w * q.d, 0));
  }, 0);
  return Math.max(0, floorArea(r) - used) / 10000;
}

/* Scan complete: walls draw, furniture settles in, a bronze rule runs. Resolves when it's done. */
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
  // Hold until the walls are drawn and the furniture has settled, longer when there is more of it; the bronze rule runs that long.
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
    : `<div class="emptyhomes"><svg class="eh-art" viewBox="-14 -14 548 438" aria-hidden="true"><rect width="520" height="410" class="wp-floor"/><rect x="150" y="300" width="214" height="88" rx="16" class="wp-pc on"/><rect x="197" y="205" width="120" height="60" rx="10" class="wp-pc"/><rect x="167" y="15" width="180" height="40" rx="6" class="wp-pc"/><rect x="420" y="190" width="72" height="76" rx="14" class="wp-pc"/><circle cx="62" cy="62" r="34" class="wp-pc"/><rect x="-7" y="-7" width="534" height="424" class="wp-wall"/></svg><div class="eh-text"><h2>${t("noHomesTitle")}</h2><p>${t("noHomesP")}</p></div></div>`;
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
// Hidden: seven quick taps on the Account title turn Scan details on or off (see nativescan.js). The title says
// which for a moment, since a toast would sit under the open dialog.
{
  let taps = 0, reset = 0;
  $("#acctTitle").addEventListener("click", (e) => {
    clearTimeout(reset); reset = setTimeout(() => (taps = 0), 1500);
    if (++taps < 7) return;
    taps = 0;
    const h = e.currentTarget, was = h.textContent;
    h.textContent = t(toggleDebug() ? "nsDebugOn" : "nsDebugOff");
    setTimeout(() => (h.textContent = was), 2000);
  });
}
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
    + h.rooms.map((r) => `<button class="srow${cur && cur.id === r.id ? " cur" : ""}" type="button" data-goroom="${r.id}">
      <span class="n" dir="auto">${esc(r.name)}</span><span class="a num">${num(roomCost(r))}</span>
      <span class="s num">${r.w} × ${cm(r.d)} · ${esc(t("freeFloor", { area: `${freeArea(r).toFixed(1)} ${m2}` }))}</span><span class="st">${roomStatus(r)}</span></button>`).join("")
    + `<button class="stot" type="button" data-golist aria-label="${esc(t("openList"))}: ${esc(AED(total))}"><span class="lbl">${t("total")}</span><b class="num">${num(total)}</b></button>`
    : `<div class="emptyhomes"><h2>${t("addFirstRoom")}</h2><p>${t("addFirstRoomP")}</p></div>`;
  renderRoomEdit();
}
function renderRoomEdit() {
  // Each room: name, type, and a trash button. Armed, the confirm button takes the type's place for four seconds,
  // so no other row's columns shift.
  const h = U.home, el = $("#roomEdit");
  el.innerHTML = h.rooms.length ? `<details class="roomedit"${U.editRooms ? " open" : ""}><summary><span>${t("editRooms")}</span>${icon("chevron")}</summary>
    ${h.rooms.map((r) => { const armed = U.confirm === "room:" + r.id; return `<div class="re-row"><span class="n" dir="auto">${esc(r.name)}</span>
      ${armed ? `<button class="btn small danger armed re-confirm" type="button" data-rmroom="${r.id}" aria-label="${esc(t("tapAgainRoom"))}">${t("tapAgainDelete")}</button>`
        : `<select class="input" data-rtype="${r.id}" aria-label="${esc(t("roomTypeOf", { room: r.name }))}">${typeOptions(roomType(r))}</select>
      <button class="iconbtn danger" type="button" data-rmroom="${r.id}" aria-label="${esc(t("removeRoomN", { room: r.name }))}" title="${esc(t("removeRoomN", { room: r.name }))}">${icon("trash")}</button>`}</div>`; }).join("")}</details>` : "";
}
$("#roomEdit").addEventListener("toggle", (e) => { U.editRooms = e.target.open; }, true);
$("#roomEdit").addEventListener("change", (e) => {
  const sel = e.target.closest("[data-rtype]"); if (!sel) return;
  const r = U.home.rooms.find((x) => x.id === sel.dataset.rtype); if (!r) return;
  r.type = sel.value; commit();
  const again = $(`#roomEdit [data-rtype="${r.id}"]`); if (again) again.focus();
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
  if (e.target.closest("[data-golist]")) { setMTab("list"); window.scrollTo(0, 0); return; }
  const b = e.target.closest("[data-goroom]"); if (!b) return;
  U.active = b.dataset.goroom; U.sel = null; setMTab("plan"); renderEditor(); window.scrollTo(0, 0);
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
  let s = `${shaped ? `<clipPath id="fpc${k}"><path d="${polyPath(r.outline)}"/></clipPath>` : ""}<path class="fp-dots" d="${dotGrid(r.w, r.d)}" stroke-width="${r1(Math.max(4, fs * 0.28))}"${shaped ? ` clip-path="url(#fpc${k})"` : ""}/>`;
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
    const lb = f.kind === "L" ? f.rects[0] : f.ell ? { x: a.x + a.w * 0.15, y: a.y + a.d * 0.15, w: a.w * 0.7, d: a.d * 0.7 } : a;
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
      l.lab = isCircle(p) ? `Ø${p.w}` : `${a.w}×${a.d}`; l.ok = l.room(l.lab) >= L;
    }
  }
  // On the printed sheet each piece carries its row number from the table instead: names that small can't be read.
  const keyNo = new Map(r.items.filter((i) => prodOf(i)).map((i, n) => [i.u, n + 1])), KF = Math.max(r.w, r.d) / 26;
  for (const it of ordered) {
    const p = prodOf(it), f = footprintOf(p, it), a = f.box, iss = issues(r, it), bad = iss.some((i) => i.lvl === "bad"), warn = iss.length && !bad, on = opts.edit && U.sel === it.u;
    const stroke = bad ? "var(--big)" : warn ? "var(--tight)" : on ? "var(--bronze)" : "var(--wall)", color = colorOf(it), dim = selOn && !on;
    const fo = on ? 0.95 : dim ? 0.1 : p.cat === "rug" ? 0.35 : 0.5;
    s += `<g data-uid="${it.u}" class="pc${on ? " on" : ""}${U.fresh === it.u ? " fresh" : ""}" style="cursor:${opts.edit ? "grab" : "default"}">`;
    // A selected piece with a problem keeps its status dashes and gains a soft bronze halo, so both read.
    if (on && (bad || warn)) s += shapeEl(p, it, `fill="none" stroke="var(--bronze)" stroke-opacity=".3" stroke-width="12"`);
    s += shapeEl(p, it, `fill="${color}" fill-opacity="${fo}" stroke="${stroke}" stroke-opacity="${on || bad || warn ? 1 : dim ? 0.4 : 0.6}" stroke-width="${on ? 4 : bad || warn ? 4 : 1.5}" ${bad || warn ? 'stroke-dasharray="10 6"' : ""} stroke-linejoin="round"`);
    const { lab, ok, lb } = labels.get(it.u);
    // Labels sit on the piece's colour as drawn (its tint over the floor): light text on dark, dark on light.
    const fill = dim ? "var(--ink-2)" : p.cat === "rug" ? "var(--ink)" : mixLum(color, floorHex, fo) < 0.5 ? "#F4EFE7" : "#24221F";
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
      // The selected piece's size, in a bronze pill where it covers the least of the other pieces: above, below, right
      // or left of it, or in the open corner of an L. Never over the piece itself; drawn last so nothing covers it.
      const p = prodOf(it), f = footprintOf(p, it), a = f.box, F = Math.max(fs * 0.7, minU), txt = sizeFoot(p, a.w, a.d);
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
      const own = f.rects || [a], floor = { x: 0, y: 0, w: r.w, d: r.d };
      const cost = (b) => own.reduce((n, o) => n + over(b, o) * 20, 0) + others.reduce((n, o) => n + over(b, o), 0) + (b.w * b.d - over(b, floor)) * 0.3;
      const at = spots.reduce((best, b) => (cost(b) < cost(best) ? b : best), spots[0]);
      s += `<g class="readout" aria-hidden="true"><rect x="${r1(at.x)}" y="${r1(at.y)}" width="${r1(pw)}" height="${r1(ph)}" rx="${r1(ph / 2)}" fill="var(--bronze)"/><text x="${r1(at.x + pw / 2)}" y="${r1(at.y + ph / 2)}" text-anchor="middle" dominant-baseline="central" font-family="Alexandria, sans-serif" font-weight="500" font-size="${r1(F)}" fill="var(--on-bronze)">${esc(txt)}</text></g>`;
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
  keyStrip($("#roomStrip"), 108);
}
let stripW = 0;
window.addEventListener("resize", () => { if (U.home && window.innerWidth !== stripW) { stripW = window.innerWidth; renderTabs(); } });
for (const id of ["#roomStrip", "#planStrip"]) $(id).addEventListener("click", (e) => {
  const b = e.target.closest("[data-room]"); if (!b) return;
  U.active = b.dataset.room; U.sel = null; sfx.pick();
  if (id === "#roomStrip") { setMTab("plan"); window.scrollTo(0, 0); }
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
  // Pieces you already have go in by size, from a row after the catalog: the furniture leads the screen.
  const own = `<div class="ownbanner"><span class="t"><b>${t("notInCatalog")}</b><span>${t("ownTitle")}</span></span><span class="shapebtns">${ownShapeBtns()}</span></div>`;
  $("#catList").innerHTML = (list.length ? groups.map(([c, a]) => `${f.cat === "all" ? `<h3 class="catsec"><span>${catName(c, CATS[c])}</span><small class="num">${a.length}</small></h3>` : ""}${a.map(card).join("")}`).join("")
    : `<p class="empty">${t("noMatch")}</p>`) + own;
}
const ownShapeBtns = () => [["box", "shapeBox"], ["round", "shapeRound"], ["L", "shapeL"]].map(([k, l]) => `<button type="button" data-own="${k}" aria-label="${esc(t(l))}">${icon({ box: "box", round: "round", L: "lshape" }[k])}</button>`).join("");
$("#shapeSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-shape]"); if (!b) return; U.filters.shape = b.dataset.shape; saveFilters(); renderFilters(); renderCatalog(); });
$("#styleSel").addEventListener("change", (e) => { U.filters.style = e.target.value; saveFilters(); renderFilters(); renderCatalog(); });
$("#catSel").addEventListener("change", (e) => { U.filters.cat = e.target.value; saveFilters(); renderCatalog(); });
$("#budgetSel").addEventListener("change", (e) => { U.filters.budget = +e.target.value; saveFilters(); renderFilters(); renderCatalog(); });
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
    const bad = iss.some((i) => i.lvl === "bad"), open = U.altsFor === it.u && alts.length > 0;
    const fitWord = iss.length ? `<span class="fit ${bad ? "big" : "tight"}">${bad ? t("doesntFit") : t("tightShort")}</span>` : `<span class="fit">${t("fits")}</span>`;
    // Why it doesn't fit, only when it doesn't.
    const why = iss.map((i) => `<p class="issue">${esc(issueText(i, CAT))}</p>`).join("");
    el.classList.remove("collapsed");
    // A colour from the piece's own options shows as its chosen swatch; a photo's colour gets a note.
    const opt = optionOf(it);
    const fin = it.finish && !opt ? `<p class="finish-note"><i style="background:${colorOf(it)}"></i><span>${t(it.finish.tex ? "finishFromPhoto" : "finishColourOnly")}</span> <button class="linkbtn" id="finReset" type="button">${t("finishReset")}</button></p>` : "";
    // One fact line (name; size and fit; AED) and one row of actions. Cheaper matches wait behind their own button.
    const ib = (id, ic, label, cls = "", extra = "") => `<button class="iconbtn${cls}" id="${id}" type="button" aria-label="${esc(label)}" title="${esc(label)}"${extra}>${icon(ic)}</button>`;
    const altBtn = p.own || !alts.length ? "" : `<button class="iconbtn" id="altBtn" type="button" aria-expanded="${open}" aria-controls="extraTiles" aria-label="${esc(t("cheaperN", { n: alts.slice(0, 3).length }))}" title="${esc(t("similarLess"))}">${icon("swap")}<span class="n num" aria-hidden="true">${alts.slice(0, 3).length}</span></button>`;
    const acts = ib("rotBtn", "rotate", t("rotate")) + (isL ? ib("flipBtn", "flip", t("flipAria")) : "")
      + (p.own ? ib("ownEdit", "ruler2", t("ownChange")) : ib("finBtn", "photo", t("matchPhoto"))) + altBtn + ib("delBtn", "trash", t("remove"), " danger");
    el.innerHTML = `<div class="ins-head">${fpSwatch(lookOf(it))}
        <div class="t"><h2>${esc(pName(p))}</h2><p class="meta num">${shapeOf(p) !== "box" ? `<span>${shapeName(p)}</span> · ` : ""}<span>${sizeFoot(p)}</span>${p.own ? ` · <span>${t("ownPiece")}</span>` : ""} ${fitWord}</p></div>
        ${p.own ? "" : `<span class="price">${AED(p.price)}</span>`}</div>
      ${why}
      <div class="ins-row"><div class="ins-acts">${acts}</div>${p.colors ? swatches(p, opt ? opt.hex : "", "data-colour") : ""}</div>${fin}`;
    $("#extraTiles").innerHTML = open ? `<section class="alts"><h3>${t("similarLess")}</h3>
      ${alts.slice(0, 3).map((q) => `<div class="alt">${fpSwatch(q)}<span class="t"><span>${esc(pName(q))}</span><small class="num">${q.w} × ${cm(q.d)} · ${esc(retailer(q.retailer))}</small><span class="save">${t("saveAmount", { amount: AED(p.price - q.price) })}</span></span><button class="btn small primary" type="button" data-swap="${q.id}">${t("swap")}</button></div>`).join("")}</section>` : "";
    if (altBtn) $("#altBtn").onclick = () => { U.altsFor = open ? null : it.u; renderInspector(); $("#altBtn").focus(); };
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
  // No piece selected: the room's fact line, as on the Rooms tab (its name and size are in the caption above the plan).
  const n = r.items.length, bad = r.items.filter((i) => issues(r, i).length).length;
  el.classList.add("collapsed");
  $("#extraTiles").innerHTML = "";
  el.innerHTML = `<div class="roomfacts"><span class="s num">${esc(t("freeFloor", { area: `${freeArea(r).toFixed(1)} ${m2}` }))} · ${count(n, "piece")}</span><span class="a num">${AED(roomCost(r))}</span></div>
    <p class="issue">${bad ? `<span class="fit tight">${esc(attention(bad))}</span>${t("tapToFix")}` : n ? `<span class="fit">${t("everythingFits")}</span>${t("tapPiece")}` : t("emptyRoomAdd")}</p>
    ${U.canScan ? `<button class="linkbtn rescan" id="rescanBtn" type="button">${t("rescan")}</button>` : ""}`;
  if (U.canScan) $("#rescanBtn").onclick = () => nativeScan(r);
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
  $("#mCount").textContent = n ? String(n) : "";
  const shops = Object.keys(by).length;
  $("#basket").innerHTML = `<p class="listmeta num">${count(n, "piece")}${shops ? ` · ${count(shops, "retailer")}` : ""}</p>
    ${n ? Object.entries(by).map(([ret, arr]) => `<section class="retailer"><div class="rh"><h3>${esc(retailer(ret))}</h3><span class="price">${AED(arr.reduce((s, x) => s + x.p.price, 0))}</span></div>
      <ul>${arr.map((x) => `<li>${fpSwatch({ ...x.p, color: x.color })}<span class="t">${esc(pName(x.p))}<small dir="auto">${esc(x.room)}${x.opt ? ` · ${esc(colourName(x.opt.name))}` : ""}</small></span><span class="price">${num(x.p.price)}</span></li>`).join("")}</ul></section>`).join("")
      : `<p class="empty">${t("noFurniturePlaced")}</p>`}
    ${n ? `<div class="listsum"><span class="lbl">${t("total")}</span><b class="num">${AED(total)}</b></div>` : ""}
    ${mine.length ? `<section class="retailer mine"><div class="rh"><h3>${t("ownListTitle")}</h3><span class="fine">${t("ownListNote")}</span></div>
      <ul>${mine.map((x) => `<li>${fpSwatch(lookOf(x.it))}<span class="t"><span dir="auto">${esc(x.p.name)}</span><small><span dir="auto">${esc(x.room)}</span> · ${shapeOf(x.p) !== "box" ? `${shapeName(x.p)} · ` : ""}${sizeText(x.p)}</small></span></li>`).join("")}</ul></section>` : ""}
    <p class="fine">${t("commissionNote")}</p>`;
}

/* ---------- tabs ---------- */
function setMTab(tab) {
  U.mtab = tab; $("#app").dataset.mtab = tab;
  requestAnimationFrame(fitName); // the title changes size between tabs
  document.querySelectorAll(".tabbar button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.mtab === tab));
  $(".tabbar").style.setProperty("--ti", ["rooms", "plan", "cat", "list"].indexOf(tab));
  if (tab === "list") renderShareBox();
  if (U.home) requestAnimationFrame(renderTabs); // the key strips measure their width now that they are visible
  if (tab === "plan" || U.mode !== "3d") requestAnimationFrame(() => { if (U.mode === "3d") draw3D(); else renderPlan(); }); // measured now that it's visible; leaving Plan lifts the fade
}
document.querySelector(".tabbar").addEventListener("click", (e) => { const b = e.target.closest("[data-mtab]"); if (b) { setMTab(b.dataset.mtab); window.scrollTo(0, 0); } });

/* ---------- 3D: orbit, and drag furniture across the floor ---------- */
const T = { ok: false, groups: {}, pick: [] };
/* The camera circles a point on the floor, the room's middle until the view is moved (px, pz in cm): turned by theta,
   tilted phi from straight down, at zoom times the distance that frames the whole room. The buttons glide it; fingers
   and the mouse move it directly. */
const CAM0 = { theta: 0.65, phi: 0.95, zoom: 1, px: 0, pz: 0 }, CAM_KEYS = Object.keys(CAM0);
const ZOOM = [0.25, 1.6], PHI = [0.02, 1.45], TOP = 0.1, TURN = Math.PI / 4;
const camNow = () => Object.fromEntries(CAM_KEYS.map((k) => [k, T[k]]));
function clampCam(v) {
  const r = room(), out = { ...v };
  out.zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], out.zoom));
  out.phi = Math.max(PHI[0], Math.min(PHI[1], out.phi));
  // The view can move as far as the room's edges, no further.
  if (r) { out.px = Math.max(-r.w / 2, Math.min(r.w / 2, out.px)); out.pz = Math.max(-r.d / 2, Math.min(r.d / 2, out.pz)); }
  return out;
}
function stopGlide() { if (T.glide) cancelAnimationFrame(T.glide); T.glide = 0; T.to = null; }
/** Puts the camera straight there (a gesture). */
function camSet(v) { stopGlide(); Object.assign(T, clampCam({ ...camNow(), ...v })); draw3D(); }
/** Glides the camera there (a button); repeated presses add up. With reduced motion it goes straight there. */
function camTo(v) {
  const to = clampCam({ ...(T.to || camNow()), ...v });
  seen3d();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { stopGlide(); Object.assign(T, to); draw3D(); syncCam(); return; }
  T.to = to; syncCam();
  if (!T.glide) { T.last = performance.now(); T.glide = requestAnimationFrame(glide); }
}
function glide(now) {
  const k = 1 - Math.exp(-(now - T.last) / 70);
  T.last = now;
  let done = true;
  for (const key of CAM_KEYS) {
    const d = T.to[key] - T[key];
    if (Math.abs(d) > (key === "px" || key === "pz" ? 0.3 : 0.0005)) { T[key] += d * k; done = false; } else T[key] = T.to[key];
  }
  draw3D();
  if (done) { T.glide = 0; T.to = null; syncCam(); } else T.glide = requestAnimationFrame(glide);
}
/** Where the view's middle goes when it moves `right` and `up` cm as seen on screen. */
const along = (v, right, up) => ({ px: v.px + right * Math.cos(v.theta) - up * Math.sin(v.theta), pz: v.pz - right * Math.sin(v.theta) - up * Math.cos(v.theta) });
/** The view when the floor is dragged dx, dy screen pixels: the floor follows the finger. A tilted floor stretches away from you. */
function dragged(dx, dy) {
  const s = T.R && T.vh ? (2 * T.R * Math.tan((T.cam.fov * Math.PI) / 360)) / T.vh : 1;
  return along(camNow(), -dx * s, (dy * s) / Math.max(0.35, Math.cos(T.phi)));
}
// What each control does, from where the camera is going; move steps shrink as you zoom in.
const nearTurn = (theta, to) => to + Math.round((theta - to) / (2 * Math.PI)) * 2 * Math.PI;
const CAM_ACTS = {
  in: (v) => ({ zoom: v.zoom * 0.8 }), out: (v) => ({ zoom: v.zoom / 0.8 }),
  turnL: (v) => ({ theta: v.theta - TURN }), turnR: (v) => ({ theta: v.theta + TURN }),
  left: (v, s) => along(v, -s, 0), right: (v, s) => along(v, s, 0), up: (v, s) => along(v, 0, s), down: (v, s) => along(v, 0, -s),
  // From above, turned the way the 2D plan is; pressed again, back to the usual tilt.
  top: (v) => (v.phi < TOP ? { phi: CAM0.phi } : { phi: PHI[0], theta: nearTurn(v.theta, 0) }),
  reset: (v) => ({ ...CAM0, theta: nearTurn(v.theta, CAM0.theta) }),
};
$("#three").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cam]"), r = room();
  if (!b || !T.ok || !r || b.getAttribute("aria-disabled") === "true") return;
  const v = T.to || camNow();
  camTo(CAM_ACTS[b.dataset.cam](v, Math.max(r.w, r.d) * 0.15 * v.zoom));
});
/** The controls show where the camera is going: the view from above pressed, zoom dimmed at its limits. */
function syncCam() {
  const v = T.to || camNow(), q = (k) => $(`#three [data-cam="${k}"]`);
  q("top").setAttribute("aria-pressed", v.phi < TOP);
  q("in").setAttribute("aria-disabled", v.zoom <= ZOOM[0] + 1e-6);
  q("out").setAttribute("aria-disabled", v.zoom >= ZOOM[1] - 1e-6);
}
// The how-to note shows until the first time someone turns, moves or drags in 3D.
function seen3d() { if (!LS.get("arcasa.seen3d", false)) LS.set("arcasa.seen3d", true); $("#three .note3d").classList.add("gone"); }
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
  Object.assign(T, CAM0);
  if (LS.get("arcasa.seen3d", false)) box.querySelector(".note3d").classList.add("gone");
  T.ray = new THREE.Raycaster();
  T.floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const c = T.r.domElement, pts = new Map();
  // pan: a mouse drag with the right or middle button, or with Shift held, moves the view instead of turning it.
  let pinch = 0, mid = null, pan = false, drag = null, start = null, moved = false;
  const ndc = (e) => { const b = c.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1); };
  const floorAt = (e) => { T.ray.setFromCamera(ndc(e), T.cam); const p = new THREE.Vector3(); return T.ray.ray.intersectPlane(T.floor, p) ? p : null; };
  c.addEventListener("pointerdown", (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); c.setPointerCapture(e.pointerId);
    seen3d(); stopGlide();
    if (pts.size > 1) { drag = null; pan = false; return; }
    start = { x: e.clientX, y: e.clientY }; moved = false;
    pan = e.pointerType === "mouse" && (e.button === 1 || e.button === 2 || e.shiftKey);
    if (pan) return;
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
      // Two fingers: spread to zoom, and move together to move the view.
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const v = mid ? dragged(m.x - mid.x, m.y - mid.y) : {};
      if (pinch) v.zoom = T.zoom * (pinch / d);
      pinch = d; mid = m;
      camSet(v);
    } else if (pan) camSet(dragged(e.clientX - prev.x, e.clientY - prev.y));
    else camSet({ theta: T.theta - (e.clientX - prev.x) * 0.008, phi: T.phi - (e.clientY - prev.y) * 0.006 });
  });
  c.addEventListener("contextmenu", (e) => e.preventDefault());
  const up = (e) => {
    pts.delete(e.pointerId); if (pts.size < 2) { pinch = 0; mid = null; }
    if (pts.size) return;
    syncCam();
    if (pan) { pan = false; start = null; return; }
    if (drag) { const { it, lifted } = drag; drag = null; if (lifted) sfx.drop(doesntFit(it)); if (moved) commit(); else renderEditor(); }
    else if (!moved && U.sel) { U.sel = null; renderEditor(); }
    start = null;
  };
  c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
  c.addEventListener("wheel", (e) => { e.preventDefault(); camSet({ zoom: (T.to || T).zoom * (e.deltaY > 0 ? 1.1 : 0.9) }); syncCam(); }, { passive: false });
  new ResizeObserver(() => { if (U.mode === "3d") draw3D(); }).observe(box);
  T.ok = true; syncCam();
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
  // A shaped room's floor is its own outline (plan x, y on the ground's x, z); its texture is laid in centimetres.
  const shaped = isShaped(r), v2 = (P) => P.map(([x, y]) => new THREE.Vector2(x, -y));
  if (shaped) { tex.repeat.set(1 / 50, 1 / 50); tex.offset.set(0.5, 0.5); }
  else { tex.repeat.set(r.w / 50, r.d / 50); tex.offset.set(0.5, 0.5 - ((r.d / 50) % 1)); }
  const floor = new THREE.Mesh(shaped ? new THREE.ShapeGeometry(new THREE.Shape(v2(r.outline))) : new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; if (!shaped) floor.position.set(r.w / 2, 0, r.d / 2); floor.receiveShadow = true; g.add(floor);
  const S = Math.max(r.w, r.d), sc = T.sun.shadow.camera;
  T.sun.position.set(r.w / 2 - S * 0.45, S * 1.3, r.d / 2 + S * 0.6); T.sun.target.position.set(r.w / 2, 0, r.d / 2);
  sc.left = sc.bottom = -S * 0.85; sc.right = sc.top = S * 0.85; sc.near = 1; sc.far = S * 4; sc.updateProjectionMatrix();
  // Walls rise to the scanned ceiling when the room has one.
  const H = r.h || 260, t = 10;
  if (shaped) {
    // The band between the outline and its outside edge, raised to the ceiling: every corner meets cleanly at any angle.
    const ring = new THREE.Shape(v2(offsetPoly(r.outline, t)));
    ring.holes.push(new THREE.Path(v2(r.outline)));
    const geo = new THREE.ExtrudeGeometry(ring, { depth: H, bevelEnabled: false });
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tok("--floor"), transparent: true, opacity: 0.22, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: tok("--wall") })); e.rotation.x = -Math.PI / 2; g.add(e);
  }
  else for (const [x, z, w, d] of [[r.w / 2, -t / 2, r.w + 2 * t, t], [r.w / 2, r.d + t / 2, r.w + 2 * t, t], [-t / 2, r.d / 2, t, r.d], [r.w + t / 2, r.d / 2, t, r.d]]) {
    const geo = new THREE.BoxGeometry(w, H, d);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tok("--floor"), transparent: true, opacity: 0.22, depthWrite: false }));
    m.position.set(x, H / 2, z); g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: tok("--wall") })); e.position.copy(m.position); g.add(e);
  }
  const accent = tok("--bronze"), badCol = tok("--big");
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
      // The piece's own outline on the floor (a circle, an L or a box), with a soft fill: bronze when selected, brick when it doesn't fit.
      const pts = outline(p, it, a), c = on ? accent : badCol, y = p.cat === "rug" ? h + 0.4 : 0.8;
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((v) => new THREE.Vector3(v.x, y + 0.4, v.y))), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: on ? 0.95 : 0.8 }));
      const fill = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map((v) => new THREE.Vector2(v.x, -v.y)))), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: on ? 0.22 : 0.16, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.y = y;
      grp.add(fill, line);
    }
    g.add(grp); T.groups[it.u] = grp; T.pick.push(hit); placeGroup(it);
  }
  T.r.setClearColor(tok("--ground"));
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
  // A new room starts with the view on its middle.
  if (T.roomId !== r.id) { T.roomId = r.id; stopGlide(); T.px = T.pz = 0; }
  const WALL = r.h || 260, rad = 0.5 * Math.hypot(r.w, r.d, WALL);
  const vf = (T.cam.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * T.cam.aspect);
  const R = (rad / Math.sin(Math.min(vf, hf) / 2)) * 1.04 * T.zoom, cx = r.w / 2 + T.px, cz = r.d / 2 + T.pz, cy = WALL * 0.3;
  T.R = R; T.vh = h;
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
    // A scanned piece stays the kind of furniture the scan found, so it keeps its model.
    const it = ownState.edit; it.own = it.own && it.own.kind ? { ...o, kind: it.own.kind } : o;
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
$("#addRoomBtn").onclick = () => openScan("l");
$("#emptyScan").onclick = () => openScan("l");
$("#scanClose").onclick = () => dlg.close();
function mode(m) { $("#modeLidar").setAttribute("aria-pressed", m === "l"); $("#modeManual").setAttribute("aria-pressed", m === "m"); $("#lidarPane").hidden = m !== "l"; $("#manualPane").hidden = m !== "m"; }
$("#modeLidar").onclick = () => mode("l");
$("#modeManual").onclick = () => mode("m");
$("#scanCam").onclick = () => { dlg.close(); launchScanner(); };
// The iPhone app on a phone with LiDAR scans the real room with Apple RoomPlan, and any room can be rescanned.
canRoomPlan().then((ok) => {
  if (!ok) return;
  U.canScan = true;
  const p = $('#lidarPane [data-i18n="lidarP2"]');
  if (p) { p.dataset.i18n = "lidarNative"; p.textContent = t("lidarNative"); }
  if (U.home) renderInspector();
});
function addRoom(r) {
  const id = uid("r");
  // A scan's own pieces keep their size, and stay marked as scanned so a rescan can replace them.
  const items = (r.items || []).map((it) => copyPiece(it, uid("i")));
  // A scanned room has only a name, so its type is read from that; the user can change it in the inspector.
  U.home.rooms.push({ id, ...r, type: roomType(r), items });
  U.active = id; U.sel = null; commit();
}
async function launchScanner() {
  if (!U.home) return;
  if (await canRoomPlan()) return nativeScan();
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
