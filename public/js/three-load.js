/* three.js (600 KB) loads the first time a 3D view, the camera scanner or AR opens, not on every screen: the
   welcome, homes, plan and list screens never need it, and the app starts sooner without it. The service worker
   still keeps a copy, so it loads offline once it has been cached. */
let loading = null;

/** Resolves true once window.THREE is there, or false if it couldn't load (offline on a first visit); a later call tries again. */
export function needThree() {
  if (window.THREE) return Promise.resolve(true);
  if (loading) return loading;
  loading = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "/vendor/three.min.js";
    s.async = true;
    s.onload = () => resolve(!!window.THREE);
    s.onerror = () => { s.remove(); loading = null; resolve(false); };
    document.head.append(s);
  });
  return loading;
}
