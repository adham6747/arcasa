// Arcasa API. Framework-free: takes a Web Request, returns a Web Response.
// `store` is any object with get(key,{type:"json"}), setJSON(key,value), delete(key), list({prefix}).
import { CATALOG, CAT, STYLES, CATS } from "../public/js/catalog.js";
import { issues, similar, homeSummary } from "../public/js/geometry.js";
import { HttpError, validateHome, validateCredentials, isId } from "./validate.mjs";
import { hashPassword, verifyPassword, signToken, verifyToken, randomId, emailKey } from "./auth.mjs";
import { createThrottle, clientIp } from "./throttle.mjs";
import { resetEmail } from "./mail.mjs";
import { createHash } from "node:crypto";

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// A home holding the most photo textures (finish.js: 24 of at most 40 kB) still fits under HOME_MAX.
const HOME_MAX = 1_500_000;
async function readJSON(req, max = 400_000) {
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, "That request is too large.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
}

export async function ensureSecret(store) {
  const existing = await store.get("config/secret", { type: "json" });
  if (existing && existing.value) return existing.value;
  const value = randomId(32);
  await store.setJSON("config/secret", { value, created: new Date().toISOString() });
  return value;
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, created: u.created });
const homeKey = (uid, hid) => `homes/${uid}/${hid}`;
const resetKey = (token) => `resets/${createHash("sha256").update(token).digest("hex")}`;

// Wrong passwords: 5 per email and 30 per network address every 15 minutes, then a pause.
// Reset emails: 3 per email and 10 per network address every hour. A reset link works once, for an hour.
const MIN = 60_000;
const LIMITS = { loginEmail: [5, 15 * MIN], loginIp: [30, 15 * MIN], forgotEmail: [3, 60 * MIN], forgotIp: [10, 60 * MIN] };
const RESET_LIFE = 60 * MIN;
const TOO_MANY_LOGINS = "Too many wrong passwords. Wait 15 minutes, or reset your password.";
// A token carries the password's version, so choosing a new password signs every other device out.
const tokenFor = (user, ek, secret) => signToken({ sub: user.id, ek, pv: user.pv || 0 }, secret);

export function createApp({ store, getSecret, sendEmail = null, siteUrl = null, now = () => Date.now() }) {
  let secretCache = null;
  const throttle = createThrottle(store, now);
  const secret = async () => (secretCache ??= await getSecret());

  async function requireUser(req) {
    const h = req.headers.get("authorization") || "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    const payload = verifyToken(token, await secret());
    if (!payload) throw new HttpError(401, "Your session has ended. Sign in again.");
    const user = await store.get(`users/${payload.ek}`, { type: "json" });
    if (!user || user.id !== payload.sub || (user.pv || 0) !== (payload.pv || 0)) throw new HttpError(401, "Your session has ended. Sign in again.");
    return user;
  }

  async function loadHome(uid, hid) {
    const home = await store.get(homeKey(uid, hid), { type: "json" });
    if (!home) throw new HttpError(404, "That home was not found. It may have been deleted.");
    return home;
  }

  const routes = [
    ["GET", /^\/health$/, async () => json({ ok: true, service: "arcasa-api", time: new Date().toISOString() })],

    ["GET", /^\/catalog$/, async (req, url) => {
      const q = url.searchParams;
      const style = q.get("style"), cat = q.get("cat"), max = Number(q.get("maxPrice") || 0);
      const items = CATALOG.filter((p) => (!style || p.style === style) && (!cat || p.cat === cat) && (!max || p.price <= max));
      return json({ styles: STYLES, categories: CATS, count: items.length, items, note: "Sample catalog with fictional retailers." });
    }],

    ["GET", /^\/catalog\/([\w-]+)\/similar$/, async (req, url, [id]) => {
      const p = CAT[id];
      if (!p) throw new HttpError(404, "That catalog item does not exist.");
      return json({ item: p, cheaper: similar(p).map((q) => ({ ...q, saving_aed: p.price - q.price })) });
    }],

    ["POST", /^\/fit$/, async (req) => {
      const body = await readJSON(req);
      const clean = validateHome({ name: "Fit check", rooms: [body.room] });
      const r = clean.rooms[0];
      return json({ room: r.name, items: r.items.map((it) => ({ u: it.u, sku: it.sku, issues: issues(r, it) })) });
    }],

    ["POST", /^\/auth\/signup$/, async (req) => {
      const { email, password, name } = validateCredentials(await readJSON(req), true);
      const ek = emailKey(email);
      if (await store.get(`users/${ek}`, { type: "json" })) throw new HttpError(409, "An account with this email already exists. Sign in instead.");
      const user = { id: randomId(), email, name, created: new Date().toISOString(), ...hashPassword(password) };
      await store.setJSON(`users/${ek}`, user);
      return json({ token: tokenFor(user, ek, await secret()), user: publicUser(user) }, 201);
    }],

    ["POST", /^\/auth\/login$/, async (req) => {
      const { email, password } = validateCredentials(await readJSON(req), false);
      const ek = emailKey(email), ip = clientIp(req);
      if (await throttle.blocked("login-email", ek, ...LIMITS.loginEmail) || await throttle.blocked("login-ip", ip, ...LIMITS.loginIp)) {
        throw new HttpError(429, TOO_MANY_LOGINS);
      }
      const user = await store.get(`users/${ek}`, { type: "json" });
      if (!user || !verifyPassword(password, user.salt, user.hash)) {
        await throttle.hit("login-email", ek, LIMITS.loginEmail[1]);
        await throttle.hit("login-ip", ip, LIMITS.loginIp[1]);
        throw new HttpError(401, "That email and password do not match.");
      }
      await throttle.clear("login-email", ek);
      return json({ token: tokenFor(user, ek, await secret()), user: publicUser(user) });
    }],

    // Sends a reset link. The answer is the same whether or not the email has an account, so it can't be used to find accounts.
    ["POST", /^\/auth\/forgot$/, async (req, url) => {
      const body = await readJSON(req);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw new HttpError(400, "Enter a valid email address.");
      if (!sendEmail) throw new HttpError(503, "Password reset by email isn't set up yet.");
      const ek = emailKey(email), ip = clientIp(req);
      if (await throttle.blocked("forgot-ip", ip, ...LIMITS.forgotIp)) throw new HttpError(429, "Too many reset requests. Try again in an hour.");
      await throttle.hit("forgot-ip", ip, LIMITS.forgotIp[1]);
      const user = await store.get(`users/${ek}`, { type: "json" });
      if (user && !(await throttle.blocked("forgot-email", ek, ...LIMITS.forgotEmail))) {
        await throttle.hit("forgot-email", ek, LIMITS.forgotEmail[1]);
        const token = randomId(24);
        await store.setJSON(resetKey(token), { ek, uid: user.id, pv: user.pv || 0, exp: now() + RESET_LIFE });
        // The token goes after #, so it never reaches server logs or other sites.
        const link = `${(siteUrl || url.origin).replace(/\/+$/, "")}/reset#${token}`;
        try {
          await sendEmail({ to: user.email, ...resetEmail(link, body.lang === "ar" ? "ar" : "en") });
        } catch (e) {
          console.error(e);
          throw new HttpError(502, "The reset email couldn't be sent. Try again in a moment.");
        }
      }
      return json({ sent: true });
    }],

    // Sets a new password from a reset link, signs out every other device, and signs this one in.
    ["POST", /^\/auth\/reset$/, async (req) => {
      const body = await readJSON(req);
      const token = typeof body.token === "string" ? body.token : "";
      const rec = /^[\w-]{20,64}$/.test(token) ? await store.get(resetKey(token), { type: "json" }) : null;
      const user = rec && rec.exp > now() && (await store.get(`users/${rec.ek}`, { type: "json" }));
      if (!user || user.id !== rec.uid || (user.pv || 0) !== rec.pv) {
        throw new HttpError(410, "This reset link has expired or was already used. Ask for a new one.");
      }
      const { password } = validateCredentials({ email: user.email, password: body.password }, true);
      Object.assign(user, hashPassword(password), { pv: (user.pv || 0) + 1 });
      await store.setJSON(`users/${rec.ek}`, user);
      await store.delete(resetKey(token));
      await throttle.clear("login-email", rec.ek);
      return json({ token: tokenFor(user, rec.ek, await secret()), user: publicUser(user) });
    }],

    ["GET", /^\/me$/, async (req) => json({ user: publicUser(await requireUser(req)) })],

    // Permanently deletes the account, its homes and their share links. Apple requires in-app account deletion.
    ["DELETE", /^\/me$/, async (req) => {
      const user = await requireUser(req);
      const { password } = await readJSON(req);
      const ek = emailKey(user.email);
      if (await throttle.blocked("login-email", ek, ...LIMITS.loginEmail)) throw new HttpError(429, TOO_MANY_LOGINS);
      if (typeof password !== "string" || !verifyPassword(password, user.salt, user.hash)) {
        await throttle.hit("login-email", ek, LIMITS.loginEmail[1]);
        throw new HttpError(403, "That password is not right. Enter your current password to delete your account.");
      }
      const { blobs } = await store.list({ prefix: `homes/${user.id}/` });
      for (const b of blobs) {
        const home = await store.get(b.key, { type: "json" });
        if (home && home.shareToken) await store.delete(`shares/${home.shareToken}`);
        await store.delete(b.key);
      }
      await store.delete(`users/${emailKey(user.email)}`);
      return json({ deleted: true });
    }],

    ["GET", /^\/homes$/, async (req) => {
      const user = await requireUser(req);
      const { blobs } = await store.list({ prefix: `homes/${user.id}/` });
      const homes = (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
      homes.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
      return json({ homes: homes.map(homeSummary) });
    }],

    ["POST", /^\/homes$/, async (req) => {
      const user = await requireUser(req);
      const { blobs } = await store.list({ prefix: `homes/${user.id}/` });
      if (blobs.length >= 50) throw new HttpError(403, "You can keep up to 50 homes. Delete one to add another.");
      const now = new Date().toISOString();
      const home = { id: randomId(), ...validateHome(await readJSON(req, HOME_MAX)), version: 1, createdAt: now, updatedAt: now, shareToken: null };
      await store.setJSON(homeKey(user.id, home.id), home);
      return json({ home }, 201);
    }],

    ["GET", /^\/homes\/([\w-]+)$/, async (req, url, [hid]) => {
      const user = await requireUser(req);
      return json({ home: await loadHome(user.id, hid) });
    }],

    ["PUT", /^\/homes\/([\w-]+)$/, async (req, url, [hid]) => {
      const user = await requireUser(req);
      const current = await loadHome(user.id, hid);
      const body = await readJSON(req, HOME_MAX);
      if (body.version !== undefined && Number(body.version) !== current.version) {
        throw new HttpError(409, "This home was changed on another device. Showing the latest version.", { home: current });
      }
      // savedBy: the sender's mark for this save, so a device that never got the answer can tell its own save (public/js/homes.js).
      const home = { ...current, ...validateHome(body), version: current.version + 1, savedBy: isId(body.attempt) ? body.attempt : null, updatedAt: new Date().toISOString() };
      await store.setJSON(homeKey(user.id, hid), home);
      return json({ home });
    }],

    ["DELETE", /^\/homes\/([\w-]+)$/, async (req, url, [hid]) => {
      const user = await requireUser(req);
      const home = await loadHome(user.id, hid);
      if (home.shareToken) await store.delete(`shares/${home.shareToken}`);
      await store.delete(homeKey(user.id, hid));
      return json({ deleted: hid });
    }],

    ["POST", /^\/homes\/([\w-]+)\/share$/, async (req, url, [hid]) => {
      const user = await requireUser(req);
      const home = await loadHome(user.id, hid);
      if (!home.shareToken) {
        home.shareToken = randomId(12);
        await store.setJSON(`shares/${home.shareToken}`, { uid: user.id, hid, created: new Date().toISOString() });
        await store.setJSON(homeKey(user.id, hid), home);
      }
      return json({ token: home.shareToken, path: `/share/${home.shareToken}` });
    }],

    ["DELETE", /^\/homes\/([\w-]+)\/share$/, async (req, url, [hid]) => {
      const user = await requireUser(req);
      const home = await loadHome(user.id, hid);
      if (home.shareToken) {
        await store.delete(`shares/${home.shareToken}`);
        home.shareToken = null;
        await store.setJSON(homeKey(user.id, hid), home);
      }
      return json({ token: null });
    }],

    ["GET", /^\/share\/([\w-]+)$/, async (req, url, [token]) => {
      const link = await store.get(`shares/${token}`, { type: "json" });
      const home = link && (await store.get(homeKey(link.uid, link.hid), { type: "json" }));
      if (!home || home.shareToken !== token) throw new HttpError(404, "This share link is no longer active. Ask for a new one.");
      const shared = { ...home, readOnly: true };
      delete shared.shareToken;
      delete shared.savedBy;
      return json({ home: shared });
    }],
  ];

  async function route(req) {
    try {
      const url = new URL(req.url);
      const path = url.pathname.replace(/^\/(?:\.netlify\/functions\/api|api)/, "").replace(/\/+$/, "") || "/";
      let allowed = false;
      for (const [method, re, fn] of routes) {
        const m = path.match(re);
        if (!m) continue;
        allowed = true;
        if (method === req.method) return await fn(req, url, m.slice(1));
      }
      if (allowed) return json({ error: "That method is not supported here." }, 405);
      return json({ error: "No API route matches " + path }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      console.error(e);
      return json({ error: "Something went wrong on the server. Try again in a moment." }, 500);
    }
  }

  return async function handle(req) {
    const origin = req.headers.get("origin");
    const cors = APP_ORIGINS.has(origin)
      ? { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, PUT, DELETE", "access-control-max-age": "86400", vary: "origin" }
      : null;
    if (req.method === "OPTIONS") return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
    const res = await route(req);
    if (cors) for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  };
}

// Origins of the native app shells (Capacitor iOS and Android). The website itself is same-origin and needs no CORS.
const APP_ORIGINS = new Set(["capacitor://localhost", "https://localhost"]);
