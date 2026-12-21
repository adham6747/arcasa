// Counts attempts per key in a sliding window, kept in the same store as everything else.
// Used to slow down password guessing and to stop reset emails being sent over and over.
import { createHash } from "node:crypto";

const hashed = (s) => createHash("sha256").update(String(s)).digest("hex").slice(0, 32);

export function createThrottle(store, now = () => Date.now()) {
  const key = (name, id) => `throttle/${name}/${hashed(id)}`;
  const recent = async (k, windowMs) => {
    const rec = await store.get(k, { type: "json" });
    const t = now();
    return (rec && Array.isArray(rec.hits) ? rec.hits : []).filter((h) => typeof h === "number" && h > t - windowMs);
  };
  return {
    /** True when `id` already has `limit` hits within the window. */
    async blocked(name, id, limit, windowMs) {
      if (!id) return false;
      return (await recent(key(name, id), windowMs)).length >= limit;
    },
    /** Records one hit. */
    async hit(name, id, windowMs) {
      if (!id) return;
      const k = key(name, id);
      const hits = await recent(k, windowMs);
      hits.push(now());
      await store.setJSON(k, { hits: hits.slice(-100) });
    },
    async clear(name, id) {
      if (id) await store.delete(key(name, id));
    },
  };
}

/** The caller's IP address as Netlify passes it on, or null when running without Netlify. */
export function clientIp(req) {
  const nf = req.headers.get("x-nf-client-connection-ip");
  if (nf) return nf.trim();
  const xff = req.headers.get("x-forwarded-for");
  return xff ? xff.split(",")[0].trim() : null;
}
