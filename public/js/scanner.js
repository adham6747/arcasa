// Sandbox LiDAR scanner.
// The phone's real camera and motion sensors drive the view; the room being "scanned" is a virtual
// sandbox room drawn over the camera. Browsers cannot read the iPhone LiDAR sensor, so the native
// iOS app will replace the sandbox with Apple RoomPlan while keeping this same flow and output.
import { CAT } from "./catalog.js";
import { t, isAr, pName, cm, count } from "./i18n.js";

export const SANDBOXES = [
  {
    id: "jlt", name: isAr ? "غرفة المعيشة" : "Living room", place: isAr ? "شقة استوديو، أبراج بحيرات جميرا" : "Studio flat, Jumeirah Lake Towers", w: 520, d: 410, h: 265,
    doors: [{ wall: "W", off: 300, w: 90 }], windows: [{ wall: "N", off: 150, w: 220 }],
    items: [{ sku: "s2", x: 160, y: 300, rot: 180 }, { sku: "c1", x: 215, y: 185, rot: 0 }, { sku: "t2", x: 185, y: 15, rot: 0 }, { sku: "a1", x: 420, y: 170, rot: 270 }],
  },
  {
    id: "marina", name: isAr ? "غرفة النوم" : "Bedroom", place: isAr ? "غرفة النوم الرئيسية، دبي مارينا" : "Master bedroom, Dubai Marina", w: 400, d: 360, h: 270,
    doors: [{ wall: "S", off: 290, w: 85 }], windows: [{ wall: "E", off: 100, w: 180 }],
    items: [{ sku: "b2", x: 103, y: 10, rot: 0 }, { sku: "w2", x: 10, y: 290, rot: 180 }],
  },
  {
    id: "majlis", name: isAr ? "المجلس" : "Majlis", place: isAr ? "مجلس فيلا، البرشاء" : "Villa majlis, Al Barsha", w: 600, d: 480, h: 300,
    doors: [{ wall: "S", off: 245, w: 110 }], windows: [{ wall: "N", off: 90, w: 160 }, { wall: "N", off: 350, w: 160 }],
    items: [{ sku: "r2", x: 220, y: 130, rot: 0 }, { sku: "s5", x: 150, y: 10, rot: 0 }, { sku: "c3", x: 265, y: 210, rot: 0 }, { sku: "a3", x: 20, y: 180, rot: 90 }],
  },
];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const CELL = 50;

export function openScanner({ onDone, onManual, toast = () => {} }) {
  const THREE = window.THREE; // loaded by the caller (three-load.js)
  if (!THREE) { toast(t("scNeedNet")); if (onManual) onManual(); return; }

  const root = document.createElement("div");
  root.className = "scanner";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", t("scAria"));
  root.innerHTML = `
    <video playsinline muted autoplay></video>
    <canvas class="sc-canvas"></canvas>
    <div class="sc-top">
      <button class="sc-btn" type="button" data-cancel>${t("scCancel")}</button>
      <div class="sc-pct mono" aria-live="polite"></div>
      <button class="sc-btn" type="button" data-cam hidden>${t("scHideCam")}</button>
    </div>
    <div class="sc-reticle" hidden></div>
    <div class="sc-bottom" hidden>
      <div class="sc-found mono"></div>
      <p class="sc-hint" aria-live="polite"></p>
      <div class="sc-bar"><i></i></div>
      <button class="btn primary big sc-finish" type="button" data-finish disabled>${t("scFinish")}</button>
    </div>
    <div class="sc-card" data-intro>
      <h2>${t("scanARoom")}</h2>
      <p>${t("scIntro1")}</p>
      <p class="fine">${t("scIntro2")}</p>
      <fieldset class="sc-opts"><legend>${t("scChoose")}</legend>
        ${SANDBOXES.map((s, i) => `<label class="sc-opt"><input type="radio" name="sb" value="${s.id}" ${i === 0 ? "checked" : ""}><span><strong>${esc(s.place)}</strong><span class="mono fine">${s.w} × ${cm(s.d)} · ${count(s.items.length, "piece")}</span></span></label>`).join("")}
      </fieldset>
      <button class="btn primary big" type="button" data-start>${t("scOpenStart")}</button>
      <button class="btn big" type="button" data-nocam>${t("scNoCam")}</button>
      <button class="linkbtn" type="button" data-manual>${t("scManual")}</button>
    </div>
    <div class="sc-card" data-result hidden></div>`;
  document.body.appendChild(root);
  document.body.classList.add("scanning");
  const $ = (s) => root.querySelector(s);
  const video = $("video"), canvas = $(".sc-canvas");

  /* ---------- renderer and camera ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 5, 20000);
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 0.55); sun.position.set(-300, 800, 500); scene.add(sun);
  const world = new THREE.Group(); scene.add(world);

  const S = {
    sb: SANDBOXES[0], camOn: false, stream: null, motion: false, orient: null, alpha0: null, yawOffset: 0,
    yaw: 0, pitch: -0.12, phase: "intro", raf: 0, surfaces: [], items: [], openings: [], targets: [],
    total: 0, done: 0, found: { walls: 0, doors: 0, windows: 0, items: 0 }, hintAt: 0, points: null, pIdx: 0, anim: null,
  };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w > h ? 58 : 66;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);

  /* ---------- labels ---------- */
  function label(text) {
    const c = document.createElement("canvas"), x = c.getContext("2d"), fs = 40;
    x.font = `500 ${fs}px Alexandria, system-ui, sans-serif`;
    const w = Math.ceil(x.measureText(text).width) + 36, h = 64;
    c.width = w; c.height = h;
    x.font = `500 ${fs}px Alexandria, system-ui, sans-serif`;
    x.fillStyle = "rgba(18,17,15,0.85)";
    const r = 18;
    x.beginPath(); x.moveTo(r, 0); x.lineTo(w - r, 0); x.quadraticCurveTo(w, 0, w, r); x.lineTo(w, h - r); x.quadraticCurveTo(w, h, w - r, h); x.lineTo(r, h); x.quadraticCurveTo(0, h, 0, h - r); x.lineTo(0, r); x.quadraticCurveTo(0, 0, r, 0); x.fill();
    x.fillStyle = "#F5F5F2"; x.textBaseline = "middle"; x.fillText(text, 18, h / 2 + 2);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.scale.set(w * 0.3, h * 0.3, 1);
    sp.renderOrder = 20;
    return sp;
  }

  // A small triangle-mesh texture so scanned areas look like a LiDAR mesh.
  const meshTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d");
    x.strokeStyle = "rgba(211,169,108,0.95)"; x.lineWidth = 2;
    x.strokeRect(1, 1, 62, 62);
    x.beginPath(); x.moveTo(0, 64); x.lineTo(64, 0); x.stroke();
    x.fillStyle = "rgba(211,169,108,0.2)"; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const cellMat = new THREE.MeshBasicMaterial({ map: meshTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: false });

  /* ---------- sandbox room ---------- */
  const mats = {};
  function setLook() {
    const cam = S.camOn;
    mats.wall.opacity = cam ? 0.12 : 1; mats.wall.color.set(cam ? 0xffffff : 0xe4e7e3);
    mats.floor.opacity = cam ? 0.1 : 1; mats.floor.color.set(cam ? 0xffffff : 0xc8b08a);
    mats.door.opacity = cam ? 0.35 : 1; mats.win.opacity = cam ? 0.35 : 0.85;
    for (const m of mats.items) m.opacity = cam ? 0.42 : 1;
    renderer.setClearColor(0x0f1115, cam ? 0 : 1);
    video.hidden = !cam;
    $("[data-cam]").textContent = cam ? t("scHideCam") : t("scShowCam");
  }

  function build() {
    while (world.children.length) world.remove(world.children[0]);
    const sb = S.sb, { w, d, h } = sb;
    mats.wall = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true });
    mats.floor = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true });
    mats.door = new THREE.MeshLambertMaterial({ color: 0x5b4636, transparent: true });
    mats.win = new THREE.MeshLambertMaterial({ color: 0x9fd3e6, transparent: true });
    mats.items = [];
    S.surfaces = []; S.items = []; S.openings = []; S.total = 0; S.done = 0;
    S.found = { walls: 0, doors: 0, windows: 0, items: 0 };

    // Each surface: plane mesh, plus a grid of cells that light up when scanned.
    const defs = [
      { id: "N", len: w, ht: h, pos: (u, v) => [u, v, 0], rot: [0, 0, 0] },
      { id: "S", len: w, ht: h, pos: (u, v) => [u, v, d], rot: [0, Math.PI, 0] },
      { id: "W", len: d, ht: h, pos: (u, v) => [0, v, u], rot: [0, Math.PI / 2, 0] },
      { id: "E", len: d, ht: h, pos: (u, v) => [w, v, u], rot: [0, -Math.PI / 2, 0] },
      { id: "F", len: w, ht: d, pos: (u, v) => [u, 0, v], rot: [-Math.PI / 2, 0, 0], floor: true },
    ];
    for (const df of defs) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(df.len, df.ht), df.floor ? mats.floor : mats.wall);
      mesh.position.set(...df.pos(df.len / 2, df.ht / 2));
      mesh.rotation.set(...df.rot);
      world.add(mesh);
      const cols = Math.ceil(df.len / CELL), rows = Math.ceil(df.ht / CELL), cells = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const cw = Math.min(CELL, df.len - i * CELL), ch = Math.min(CELL, df.ht - j * CELL);
        const cm = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.94, ch * 0.94), cellMat);
        const n = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...df.rot)).multiplyScalar(0.8);
        cm.position.set(...df.pos(i * CELL + cw / 2, j * CELL + ch / 2)).add(n);
        cm.rotation.set(...df.rot);
        cm.visible = false; cm.userData.t = 0;
        world.add(cm);
        cells.push({ mesh: cm, hits: 0, on: false });
      }
      const surf = { ...df, mesh, cols, rows, cells, done: 0, complete: false };
      mesh.userData = { kind: "surface", surf };
      S.surfaces.push(surf);
      S.total += cells.length;
    }

    // Doors and windows drawn on their walls.
    const addOpening = (o, type) => {
      const wall = S.surfaces.find((s) => s.id === o.wall);
      const y0 = type === "door" ? 0 : 95, oh = type === "door" ? 210 : 120;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(o.w, oh), type === "door" ? mats.door : mats.win);
      const n = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...wall.rot)).multiplyScalar(0.4);
      m.position.set(...wall.pos(o.off + o.w / 2, y0 + oh / 2)).add(n);
      m.rotation.set(...wall.rot);
      world.add(m);
      // Every scan cell that overlaps the opening; scanning any of them finds it.
      const cells = [];
      for (let j = Math.floor(y0 / CELL); j <= Math.min(wall.rows - 1, Math.floor((y0 + oh - 1) / CELL)); j++)
        for (let i = Math.floor(o.off / CELL); i <= Math.min(wall.cols - 1, Math.floor((o.off + o.w - 1) / CELL)); i++) cells.push(wall.cells[j * wall.cols + i]);
      S.openings.push({ wall: o.wall, off: o.off, w: o.w, type, surf: wall, cells, mesh: m, y0, oh, found: false });
    };
    sb.doors.forEach((o) => addOpening(o, "door"));
    sb.windows.forEach((o) => addOpening(o, "window"));

    // Furniture already in the sandbox room.
    sb.items.forEach((it, idx) => {
      const p = CAT[it.sku];
      const turned = it.rot % 180 !== 0, fw = turned ? p.d : p.w, fd = turned ? p.w : p.d, fh = Math.max(2, p.h);
      const mat = new THREE.MeshLambertMaterial({ color: p.color, transparent: true });
      mats.items.push(mat);
      const m = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), mat);
      m.position.set(it.x + fw / 2, fh / 2, it.y + fd / 2);
      m.userData = { kind: "item", idx };
      world.add(m);
      S.items.push({ ...it, p, fw, fd, fh, mesh: m, found: false });
    });

    // Point cloud.
    const N = 9000, geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setDrawRange(0, 0);
    S.points = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xaef4f8, size: 2.6, transparent: true, opacity: 0.85, depthWrite: false }));
    S.points.userData.n = N; S.pIdx = 0; S.pCount = 0;
    world.add(S.points);

    S.targets = [...S.surfaces.map((s) => s.mesh), ...S.items.map((i) => i.mesh)];
    camera.position.set(w * 0.52, 150, d * 0.55);
    S.yaw = 0; S.pitch = -0.12;
    setLook();
    updateUI();
  }

  /* ---------- scanning ---------- */
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  const RING = [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.12], [0, -0.12], [0.1, 0.09], [-0.1, 0.09], [0.1, -0.09], [-0.1, -0.09]];

  function addPoint(p) {
    const arr = S.points.geometry.attributes.position.array, i = S.pIdx * 3;
    arr[i] = p.x + (Math.random() - 0.5) * 18; arr[i + 1] = p.y + (Math.random() - 0.5) * 18; arr[i + 2] = p.z + (Math.random() - 0.5) * 18;
    S.pIdx = (S.pIdx + 1) % S.points.userData.n;
    S.pCount = Math.min(S.points.userData.n, S.pCount + 1);
  }

  function markSurface(surf, p, now) {
    let u, v;
    if (surf.id === "N" || surf.id === "S") { u = p.x; v = p.y; }
    else if (surf.id === "W" || surf.id === "E") { u = p.z; v = p.y; }
    else { u = p.x; v = p.z; }
    const i = Math.max(0, Math.min(surf.cols - 1, Math.floor(u / CELL)));
    const j = Math.max(0, Math.min(surf.rows - 1, Math.floor(v / CELL)));
    const c = surf.cells[j * surf.cols + i];
    if (c.on) return;
    c.hits += 1;
    if (c.hits < 3) return;
    c.on = true; c.mesh.visible = true; c.mesh.userData.t = now; c.mesh.scale.setScalar(0.2);
    surf.done += 1; S.done += 1;
    for (const o of S.openings) if (!o.found && o.cells.includes(c)) foundOpening(o);
    if (!surf.complete && !surf.floor && surf.done / surf.cells.length >= 0.7) completeWall(surf);
  }

  // Lock-on: what was just found snaps in from slightly too big to its outline (1.15 to 1 in 200 ms), like the logo's corners.
  const locks = [];
  const lock = (o) => { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; o.scale.setScalar(1.15); locks.push({ o, t: performance.now() }); };

  function completeWall(surf) {
    surf.complete = true; S.found.walls += 1;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(surf.len, surf.ht)), lineMat);
    edges.position.copy(surf.mesh.position); edges.rotation.copy(surf.mesh.rotation); edges.renderOrder = 15;
    world.add(edges); lock(edges);
    const lb = label(`${surf.len} cm`);
    lb.position.set(...surf.pos(surf.len / 2, surf.ht - 25));
    world.add(lb);
    buzz(12);
  }

  function foundOpening(o) {
    o.found = true; S.found[o.type === "door" ? "doors" : "windows"] += 1;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(o.w, o.oh)), lineMat);
    e.position.copy(o.mesh.position); e.rotation.copy(o.mesh.rotation); e.renderOrder = 15;
    world.add(e); lock(e);
    const lb = label(t(o.type === "door" ? "scDoor" : "scWindow", { w: o.w }));
    lb.position.set(...o.surf.pos(o.off + o.w / 2, o.y0 + o.oh / 2));
    world.add(lb);
    buzz(8);
  }

  function foundItem(it) {
    it.found = true; S.found.items += 1;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(it.fw + 4, it.fh + 4, it.fd + 4)), lineMat);
    e.position.copy(it.mesh.position); e.renderOrder = 15;
    world.add(e); lock(e);
    const lb = label(`${it.p.name.split(",")[0]} · ${it.p.w} cm`);
    lb.position.set(it.mesh.position.x, it.fh + 30, it.mesh.position.z);
    world.add(lb);
    buzz(8);
  }

  const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* not supported */ } };

  function scanStep(now) {
    for (const [ox, oy] of RING) {
      ray.setFromCamera(v2.set(ox, oy), camera);
      const hit = ray.intersectObjects(S.targets, false)[0];
      if (!hit || hit.distance > 1200) continue;
      const ud = hit.object.userData;
      if (ud.kind === "item") { const it = S.items[ud.idx]; if (!it.found) foundItem(it); }
      else markSurface(ud.surf, hit.point, now);
      addPoint(hit.point);
    }
    S.points.geometry.attributes.position.needsUpdate = true;
    S.points.geometry.setDrawRange(0, S.pCount);
    if (now - S.hintAt > 400) { S.hintAt = now; updateUI(); }
  }

  const coverage = () => (S.total ? S.done / S.total : 0);

  function hintText() {
    const pct = coverage();
    if (pct >= 0.9) return t("scCaptured90");
    if (pct < 0.04) return S.motion ? t("scTurnSlowly") : t("scDragLook");
    const walls = S.surfaces.filter((s) => !s.floor && !s.complete);
    if (!walls.length) {
      const fl = S.surfaces.find((s) => s.floor);
      if (fl.done / fl.cells.length < 0.5) return t("scTiltDown");
      return t("scNearly");
    }
    const target = walls.sort((a, b) => a.done / a.cells.length - b.done / b.cells.length)[0];
    const c = target.mesh.position, f = new THREE.Vector3();
    camera.getWorldDirection(f);
    const tx = c.x - camera.position.x, tz = c.z - camera.position.z, tl = Math.hypot(tx, tz) || 1;
    const fl = Math.hypot(f.x, f.z) || 1, fx = f.x / fl, fz = f.z / fl;
    const dot = (fx * tx + fz * tz) / tl, cross = (fx * tz - fz * tx) / tl;
    const has = S.openings.filter((o) => o.surf === target);
    const wall = t(has.some((o) => o.type === "door") ? "scWallDoor" : has.some((o) => o.type === "window") ? "scWallWindow" : "scWallPlain");
    if (dot > 0.8) return t("scKeepGoing", { wall });
    return t(cross > 0 ? "scTurnRight" : "scTurnLeft", { wall });
  }

  function updateUI() {
    const pct = coverage();
    $(".sc-pct").textContent = S.phase === "intro" ? "" : t("scPct", { n: Math.round(pct * 100) });
    $(".sc-bar i").style.width = Math.round(pct * 100) + "%";
    $(".sc-hint").textContent = hintText();
    const f = S.found;
    $(".sc-found").textContent = t("scFound", { walls: f.walls, openings: f.doors + f.windows, items: f.items });
    const fin = $("[data-finish]");
    fin.disabled = pct < 0.55;
    fin.textContent = pct < 0.55 ? t("scMore", { n: Math.round(55 - pct * 100) }) : t("scFinish");
  }

  /* ---------- looking around: motion sensors or drag ---------- */
  const zee = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  const rad = Math.PI / 180;
  function onOrient(e) {
    if (e.alpha == null && e.beta == null) return;
    if (S.alpha0 == null) S.alpha0 = e.alpha || 0;
    S.orient = e;
    if (!S.motion) { S.motion = true; updateUI(); }
  }
  function aimCamera() {
    if (S.phase !== "scan") return;
    if (S.motion && S.orient) {
      const e = S.orient;
      const screenAngle = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * rad;
      eul.set((e.beta || 0) * rad, ((e.alpha || 0) - S.alpha0) * rad + S.yawOffset, -(e.gamma || 0) * rad, "YXZ");
      camera.quaternion.setFromEuler(eul);
      camera.quaternion.multiply(q1);
      camera.quaternion.multiply(q0.setFromAxisAngle(zee, -screenAngle));
    } else {
      camera.rotation.set(S.pitch, S.yaw, 0, "YXZ");
    }
  }
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { if (S.phase !== "scan") return; drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY };
    if (S.motion) S.yawOffset += dx * 0.005;
    else { S.yaw += dx * 0.005; S.pitch = Math.max(-1.35, Math.min(1.2, S.pitch + dy * 0.004)); }
  });
  const endDrag = () => (drag = null);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  const keys = (e) => {
    if (S.phase !== "scan" || S.motion) return;
    const step = 0.08;
    if (e.key === "ArrowLeft") S.yaw += step; else if (e.key === "ArrowRight") S.yaw -= step;
    else if (e.key === "ArrowUp") S.pitch = Math.min(1.2, S.pitch + step); else if (e.key === "ArrowDown") S.pitch = Math.max(-1.35, S.pitch - step);
    else if (e.key === "Escape") return close();
    else return;
    e.preventDefault();
  };
  window.addEventListener("keydown", keys);

  /* ---------- frame loop ---------- */
  function frame(now) {
    S.raf = requestAnimationFrame(frame);
    aimCamera();
    if (S.phase === "scan") scanStep(now);
    for (const s of S.surfaces) for (const c of s.cells) {
      if (c.on && c.mesh.scale.x < 1) c.mesh.scale.setScalar(Math.min(1, 0.2 + (now - c.mesh.userData.t) / 260));
    }
    for (let i = locks.length - 1; i >= 0; i--) {
      const k = Math.min(1, (now - locks[i].t) / 200);
      locks[i].o.scale.setScalar(1.15 - 0.15 * (1 - Math.pow(1 - k, 3)));
      if (k >= 1) locks.splice(i, 1);
    }
    if (S.anim) {
      const k = Math.min(1, (now - S.anim.t0) / 1300), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(S.anim.p0, S.anim.p1, e);
      camera.quaternion.copy(S.anim.q0).slerp(S.anim.q1, e);
      if (k >= 1) { S.anim = null; showResult(); }
    }
    renderer.render(scene, camera);
  }

  /* ---------- start ---------- */
  async function askMotion() {
    const D = window.DeviceOrientationEvent;
    if (!D) return false;
    if (typeof D.requestPermission === "function") {
      try { return (await D.requestPermission()) === "granted"; } catch { return false; }
    }
    return true;
  }
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
      S.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      video.srcObject = S.stream;
      await video.play().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
  function begin(camOk, motionOk) {
    S.sb = SANDBOXES.find((s) => s.id === (root.querySelector("input[name=sb]:checked") || {}).value) || SANDBOXES[0];
    S.camOn = camOk;
    build();
    window.addEventListener("deviceorientation", onOrient); // events simply never arrive if motion access was refused
    S.phase = "scan";
    $("[data-intro]").hidden = true;
    $(".sc-bottom").hidden = false; $(".sc-reticle").hidden = false;
    $("[data-cam]").hidden = !S.stream;
    updateUI();
    setTimeout(() => {
      if (S.phase !== "scan") return;
      if (!S.motion) toast(window.matchMedia("(pointer:coarse)").matches ? t("scMotionTouch") : t("scMotionMouse"));
    }, 1200);
  }
  $("[data-start]").onclick = async (e) => {
    e.currentTarget.disabled = true;
    const [motionOk, camOk] = await Promise.all([askMotion(), startCamera()]);
    if (!camOk) toast(t("scCamNA"));
    begin(camOk, motionOk);
  };
  $("[data-nocam]").onclick = async () => { const motionOk = await askMotion(); begin(false, motionOk); };
  $("[data-manual]").onclick = () => { close(); if (onManual) onManual(); };
  $("[data-cancel]").onclick = () => close();
  $("[data-cam]").onclick = () => { S.camOn = !S.camOn; setLook(); };
  $("[data-finish]").onclick = () => finish();

  /* ---------- finish ---------- */
  function finish() {
    if (S.phase !== "scan") return;
    S.phase = "done";
    $(".sc-bottom").hidden = true; $(".sc-reticle").hidden = true;
    $(".sc-pct").textContent = "Building your room…";
    S.camOn = false; setLook();
    const { w, d } = S.sb, size = Math.max(w, d);
    const p1 = new THREE.Vector3(w / 2, size * 1.35, d / 2 + size * 0.75);
    const tmp = camera.clone(); tmp.position.copy(p1); tmp.lookAt(w / 2, 0, d / 2);
    S.anim = { t0: performance.now(), p0: camera.position.clone(), p1, q0: camera.quaternion.clone(), q1: tmp.quaternion.clone() };
    buzz(20);
  }

  function showResult() {
    const sb = S.sb, noise = () => Math.round(Math.random() * 4 - 2);
    const w = sb.w + noise(), d = sb.d + noise();
    const fit = (o) => { const len = o.wall === "N" || o.wall === "S" ? w : d; return { wall: o.wall, w: o.w, off: Math.max(0, Math.min(len - o.w, o.off)) }; };
    const doors = S.openings.filter((o) => o.found && o.type === "door").map(fit);
    const windows = S.openings.filter((o) => o.found && o.type === "window").map(fit);
    const items = S.items.filter((i) => i.found);
    const missed = S.openings.filter((o) => !o.found).length;
    const card = $("[data-result]");
    card.innerHTML = `<h2>${t("scCaptured")}</h2>
      <p class="fine">${t("scComplete", { n: Math.round(coverage() * 100) })}</p>
      <label class="field">${t("roomName")}<input data-name dir="auto" maxlength="40" value="${esc(sb.name)}"></label>
      <dl class="kv"><dt>${t("scWidth")}</dt><dd class="mono">${cm(w)}</dd><dt>${t("scDepth")}</dt><dd class="mono">${cm(d)}</dd><dt>${t("scCeiling")}</dt><dd class="mono">${cm(sb.h)}</dd>
        <dt>${t("scFloorArea")}</dt><dd class="mono">${((w * d) / 10000).toFixed(1)} ${isAr ? "م²" : "m²"}</dd><dt>${t("scDoors")}</dt><dd class="mono">${doors.length}</dd><dt>${t("scWindows")}</dt><dd class="mono">${windows.length}</dd></dl>
      ${missed ? `<p class="fine">${t("scMissed", { n: missed })}</p>` : ""}
      ${items.length ? `<div><h3>${t("scFurnFound")}</h3><ul class="sc-list">${items.map((i) => `<li><span>${esc(pName(i.p))}</span><span class="mono">${i.p.w}×${i.p.d}</span></li>`).join("")}</ul>
        <label class="toggle"><input type="checkbox" data-keep checked> ${t("scKeep")}</label></div>` : `<p class="fine">${t("scNoFurn")}</p>`}
      <button class="btn primary big" type="button" data-add>${t("addRoomBtn")}</button>
      <button class="btn big" type="button" data-again>${t("scAgain")}</button>`;
    card.hidden = false;
    $(".sc-pct").textContent = "";
    card.querySelector("[data-again]").onclick = () => { card.hidden = true; build(); S.phase = "scan"; S.alpha0 = S.orient ? S.orient.alpha || 0 : null; S.yawOffset = 0; S.camOn = !!S.stream; setLook(); $(".sc-bottom").hidden = false; $(".sc-reticle").hidden = false; updateUI(); };
    card.querySelector("[data-add]").onclick = () => {
      const keep = card.querySelector("[data-keep]");
      const name = card.querySelector("[data-name]").value.trim().slice(0, 40) || sb.name;
      const result = { name, w, d, h: sb.h, doors, windows, source: "sandbox", items: keep && keep.checked ? items.map(({ sku, x, y, rot }) => ({ sku, x, y, rot })) : [] };
      close();
      onDone(result);
    };
  }

  /* ---------- cleanup ---------- */
  function close() {
    cancelAnimationFrame(S.raf);
    window.removeEventListener("deviceorientation", onOrient);
    window.removeEventListener("resize", resize);
    window.removeEventListener("keydown", keys);
    if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
    renderer.dispose();
    root.remove();
    document.body.classList.remove("scanning");
  }

  S.raf = requestAnimationFrame(frame);
  return { close };
}
