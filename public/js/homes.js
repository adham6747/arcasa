// Where homes are kept: in the account (through the API), or on this device for a guest.
// Nothing here touches the page, so all of it runs in tests/homes.test.mjs.
import { api, session, LS } from "./api.js";
import { t } from "./i18n.js";
import { homeSummary, uid } from "./geometry.js";

export const signedIn = () => !!(session.get() && session.get().token);
export const GUEST = "arcasa.guest.homes";
export const guestHomes = () => LS.get(GUEST, {});
export const cacheHome = (h) => LS.set("arcasa.cache.home." + h.id, h);
export const cachedHome = (id) => LS.get("arcasa.cache.home." + id, null);
const pendingKey = (id) => "arcasa.pending." + id; // edits the account doesn't have yet
/** Whether a home has edits its account doesn't have yet or, for a guest, isn't stored on this device. */
export const unsaved = (id) => (signedIn() ? !!LS.get(pendingKey(id), null) : !guestHomes()[id]);

// Homes that belong to an account. They stay so if the session ends, and never turn into guest homes.
const account = new WeakSet();
const ofAccount = (h) => { if (h) account.add(h); return h; };

export const repo = {
  async list(onOffline) {
    if (!signedIn()) return Object.values(guestHomes()).map(homeSummary).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    try {
      const { homes } = await api("/homes");
      LS.set("arcasa.cache.list", homes);
      return homes;
    } catch (e) {
      if (e.offline) { onOffline(); return LS.get("arcasa.cache.list", []); }
      throw e;
    }
  },
  async get(id) {
    if (!signedIn()) return guestHomes()[id] || null;
    const pending = LS.get(pendingKey(id), null); // unsynced edits win; save() deals with a newer version in the account
    try {
      const { home } = await api("/homes/" + id);
      cacheHome(home);
      return ofAccount(pending || home);
    } catch (e) {
      if (e.offline) return ofAccount(pending || cachedHome(id));
      throw e;
    }
  },
  async create(h) {
    if (!signedIn()) {
      const now = new Date().toISOString();
      const n = { ...h, id: uid("h"), version: 1, createdAt: now, updatedAt: now };
      LS.set(GUEST, { ...guestHomes(), [n.id]: n }); // with no space it still opens; unsaved() then says so
      return n;
    }
    const { home } = await api("/homes", { method: "POST", body: h });
    cacheHome(home);
    return ofAccount(home);
  },
  /** Saves h and brings its version up to date. When another device saved this home first, both are kept: h becomes
      a home of its own, named as a copy, and the answer is true. */
  async save(h) {
    if (!account.has(h)) {
      const updatedAt = new Date().toISOString();
      if (!LS.set(GUEST, { ...guestHomes(), [h.id]: { ...h, updatedAt } })) throw new Error(t("storageFull"));
      h.updatedAt = updatedAt;
      return false;
    }
    // Every try at saving over one version carries the same mark. If a save arrives but its answer is lost,
    // the mark on the account's version shows that it was ours and not another device's.
    h.attempt ||= uid("s");
    let home, copied = false;
    try {
      ({ home } = await api("/homes/" + h.id, { method: "PUT", body: h }));
    } catch (e) {
      const theirs = e.status === 409 && e.data && e.data.home;
      if (!theirs) throw e;
      if (theirs.savedBy === h.attempt) { h.version = theirs.version; delete h.attempt; return repo.save(h); }
      const name = h.name;
      ({ home } = await api("/homes", { method: "POST", body: { ...h, name: t("copyOf", { name: name.trim().slice(0, 70) }) } }));
      copied = true;
      cacheHome(theirs);
      if (h.name === name) h.name = home.name; // unless it was renamed meanwhile
    }
    LS.del(pendingKey(h.id));
    for (const k of ["id", "version", "createdAt", "updatedAt"]) h[k] = home[k];
    if (copied) h.shareToken = null; // the link stays with the other version
    delete h.attempt;
    cacheHome(home);
    return copied;
  },
  /** Keeps edits the account couldn't take on this device. False if they couldn't be: a guest has nowhere else, or no space. */
  keep: (h) => account.has(h) && LS.set(pendingKey(h.id), h),
  async remove(id) {
    if (!signedIn()) { const g = guestHomes(); delete g[id]; LS.set(GUEST, g); return; }
    await api("/homes/" + id, { method: "DELETE" });
    LS.del("arcasa.cache.home." + id); LS.del(pendingKey(id));
  },
};

/** Saves homes one at a time. A home edited again while it is being saved is saved again after, whichever home is open by then.
    onSaved(home, copied) and onFailed(home, error, kept) report each one. */
export function createSaver({ onSaved, onFailed }) {
  const queue = new Set();
  let run = null;
  async function saveAll() {
    try {
      for (const h of queue) {
        queue.delete(h);
        let copied;
        try { copied = await repo.save(h); } catch (e) { onFailed(h, e, repo.keep(h)); continue; }
        onSaved(h, copied);
      }
    } finally { run = null; }
  }
  return {
    save(h) { queue.add(h); return (run ||= Promise.resolve().then(saveAll)); },
    /** Resolves when no save is running or waiting. */
    idle: () => run || Promise.resolve(),
  };
}
