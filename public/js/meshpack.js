// The planned room as plain meshes, for "Step inside" in the iPhone app (ARWalkViewController): SceneKit can't read
// three.js, so the room's meshes go across as arrays, merged per piece (or part: "floor", "ground") and material, with
// the materials and textures they use. Only what's shown goes. Positions stay in the room's 3D frame (plan cm: x
// across, y up, z down the plan).
//
// { meshes: [{ u, m, p, n, t, i }], materials: [{ c, o, r, mt, e, t, flat, two, blend, depth }], textures: [base64], stats }
//   u: the piece's u, or the part's name (userData.part), or null; m: index into materials; p, n, t: base64 Float32 positions,
//   normals and texture coordinates (SceneKit's way up: v runs down the picture); i: base64 Uint32 triangles.
//   c and e: sRGB colour and glow, 0 to 1; o: opacity; r and mt: roughness and metalness; t: index into textures or -1;
//   flat: not lit (shadows, outlines); two: both sides drawn; blend: see-through; depth: writes depth.
//   textures: PNG (when see-through) or JPEG, base64 without the data: prefix.

const round = (v, k = 1000) => Math.round(v * k) / k;

/** A typed array as base64. */
export function base64(typed) {
  const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Packs parts: [{ u, object }], three.js objects with their transforms. maxTexture: the longest side a texture is sent at. */
export function packRoom(parts, { maxTexture = 512 } = {}) {
  const T = window.THREE, materials = [], matKeys = new Map(), textures = [], texKeys = new Map(), buckets = new Map();
  const v = new T.Vector3(), n = new T.Vector3(), nm = new T.Matrix3();

  const texture = (map, png) => {
    const img = map && map.image;
    const w = img && (img.naturalWidth || img.width), h = img && (img.naturalHeight || img.height);
    if (!w || !h) return -1; // a photo that hasn't loaded: the piece's colour instead
    const key = map.uuid + (png ? "p" : "j");
    if (texKeys.has(key)) return texKeys.get(key);
    const k = Math.min(1, maxTexture / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    try {
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      textures.push(c.toDataURL(png ? "image/png" : "image/jpeg", 0.85).split(",")[1]);
    } catch { return -1; }
    texKeys.set(key, textures.length - 1);
    return textures.length - 1;
  };
  const material = (m) => {
    const flat = !!m.isMeshBasicMaterial, blend = !!m.transparent;
    const c = (m.color || new T.Color(1, 1, 1)).clone().convertLinearToSRGB();
    const e = m.emissive && !flat ? m.emissive.clone().convertLinearToSRGB() : null;
    const entry = {
      c: [round(c.r), round(c.g), round(c.b)], o: round(m.opacity ?? 1), r: flat ? 1 : round(m.roughness ?? 1), mt: flat ? 0 : round(m.metalness ?? 0),
      e: e && e.r + e.g + e.b > 0.002 ? [round(e.r), round(e.g), round(e.b)] : null, t: m.map ? texture(m.map, blend) : -1,
      flat, two: m.side === T.DoubleSide, blend, depth: m.depthWrite !== false,
    };
    const key = JSON.stringify(entry);
    if (!matKeys.has(key)) { matKeys.set(key, materials.length); materials.push(entry); }
    return matKeys.get(key);
  };
  const bucket = (u, mi) => {
    const key = `${u}|${mi}`;
    if (!buckets.has(key)) buckets.set(key, { u, m: mi, p: [], n: [], t: [], i: [], count: 0 });
    return buckets.get(key);
  };

  for (const { u, object } of parts) {
    object.updateMatrixWorld(true);
    object.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const name = o.userData.part || u;
      const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, mw = o.matrixWorld;
      const mats = [].concat(o.material);
      if (mats.some((m) => !m || m.visible === false)) return; // the invisible box a tap picks
      nm.getNormalMatrix(mw);
      const mirrored = mw.determinant() < 0; // a left-hand L is the right-hand one mirrored: its triangles turn inside out
      const index = g.index ? g.index.array : null, total = index ? index.length : pos.count;
      const ranges = Array.isArray(o.material) && g.groups.length ? g.groups.map((gr) => [gr.start, gr.count, gr.materialIndex]) : [[0, total, 0]];
      for (const [start, count, mIndex] of ranges) {
        const m = mats[mIndex] || mats[0];
        if (!m || m.visible === false) continue;
        const b = bucket(name, material(m)), remap = new Map();
        const tm = m.map ? (m.map.updateMatrix(), m.map.matrix.elements) : null, flip = !m.map || m.map.flipY !== false;
        const end = Math.min(total, start + count);
        for (let k = start; k + 2 < end; k += 3) {
          const tri = [k, k + 1, k + 2].map((q) => (index ? index[q] : q));
          if (mirrored) [tri[1], tri[2]] = [tri[2], tri[1]];
          for (const vi of tri) {
            let j = remap.get(vi);
            if (j === undefined) {
              j = b.count++; remap.set(vi, j);
              v.fromBufferAttribute(pos, vi).applyMatrix4(mw); b.p.push(v.x, v.y, v.z);
              if (nor) { n.fromBufferAttribute(nor, vi).applyMatrix3(nm).normalize(); b.n.push(n.x, n.y, n.z); } else b.n.push(0, 1, 0);
              let s = uv ? uv.getX(vi) : 0, t = uv ? uv.getY(vi) : 0;
              if (tm) { const s2 = tm[0] * s + tm[3] * t + tm[6], t2 = tm[1] * s + tm[4] * t + tm[7]; s = s2; t = t2; }
              b.t.push(s, flip ? 1 - t : t);
            }
            b.i.push(j);
          }
        }
      }
    });
  }

  const meshes = [];
  let vertices = 0, triangles = 0;
  for (const b of buckets.values()) {
    if (!b.i.length) continue;
    vertices += b.count; triangles += b.i.length / 3;
    meshes.push({ u: b.u, m: b.m, p: base64(new Float32Array(b.p)), n: base64(new Float32Array(b.n)), t: base64(new Float32Array(b.t)), i: base64(new Uint32Array(b.i)) });
  }
  return { meshes, materials, textures, stats: { meshes: meshes.length, vertices, triangles, materials: materials.length, textures: textures.length } };
}
