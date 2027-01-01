// Where you are in the app, as an address, so the browser's Back goes to the previous screen inside Arcasa and a
// refresh opens the same screen again.
//   /                          the start: the welcome, or your homes
//   /home/<id>                 a home, on its Rooms tab
//   /home/<id>/<tab>           a home with no rooms yet, on another tab
//   /home/<id>/<room>/<tab>    a home, one of its rooms, and a tab: rooms, plan, furniture or list
// Share links (/share/<token>) and reset links (/reset#token) keep their own addresses.

/** The app's tabs and how they read in an address. */
const TAB_PATH = { rooms: "rooms", plan: "plan", cat: "furniture", list: "list" };
const PATH_TAB = Object.fromEntries(Object.entries(TAB_PATH).map(([k, v]) => [v, k]));
const seg = (s) => encodeURIComponent(String(s));

/** The address of a screen: { view: "start" } or { view: "home", id, room, tab }. */
export function routePath(r) {
  if (!r || r.view !== "home" || !r.id) return "/";
  const tab = TAB_PATH[r.tab] || "rooms";
  if (!r.room) return tab === "rooms" ? `/home/${seg(r.id)}` : `/home/${seg(r.id)}/${tab}`;
  return `/home/${seg(r.id)}/${seg(r.room)}/${tab}`;
}

/** The screen an address names. Anything it doesn't know is the start. */
export function parseRoute(pathname) {
  let parts;
  try { parts = String(pathname || "/").split("/").filter(Boolean).map(decodeURIComponent); }
  catch { return { view: "start" }; }
  if (parts[0] !== "home" || !parts[1] || parts.length > 4) return { view: "start" };
  const [, id, a, b] = parts;
  if (parts.length === 2) return { view: "home", id, room: null, tab: "rooms" };
  if (parts.length === 3) return PATH_TAB[a] ? { view: "home", id, room: null, tab: PATH_TAB[a] } : { view: "home", id, room: a, tab: "rooms" };
  return { view: "home", id, room: a, tab: PATH_TAB[b] || "rooms" };
}
