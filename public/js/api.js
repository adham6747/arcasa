import { t, serverMsg } from "./i18n.js";
// Small client for the Arcasa API plus safe localStorage helpers.
export const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  /** False if it wasn't stored: storage is full or blocked. */
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

const SKEY = "arcasa.session";
export const session = {
  get: () => LS.get(SKEY, null),
  set: (s) => (s ? LS.set(SKEY, s) : LS.del(SKEY)),
};

// Inside the iOS/Android app the page is served from capacitor://localhost (or https://localhost),
// so API calls and share links must point at the live website instead of the page's own origin.
export const WEB_ORIGIN = "https://arcasa-app.netlify.app";
export const isNativeApp = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const API_BASE = (isNativeApp ? WEB_ORIGIN : "") + "/api";
export const publicOrigin = () => (isNativeApp ? WEB_ORIGIN : location.origin);

export async function api(path, { method = "GET", body } = {}) {
  const s = session.get();
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (s && s.token) headers.authorization = "Bearer " + s.token;
  let res;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    const err = new Error(t("offlineErr"));
    err.offline = true;
    throw err;
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    const err = new Error(serverMsg(data && data.error) || t("serverAnswered", { status: res.status }));
    err.status = res.status;
    err.data = data;
    if (res.status === 401 && path !== "/auth/login") session.set(null);
    throw err;
  }
  return data;
}
