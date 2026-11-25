// Sound effects, made in code with the Web Audio API: no audio files, so they work offline and cost nothing to load.
// Every sound is short, soft and warm. Browsers keep audio silent until the first tap or key press, so nothing plays
// before that (the launch animation stays silent). On Android a short vibration goes with drops and warnings.
import { LS } from "./api.js";

const KEY = "arcasa.sound";
let on = LS.get(KEY, true);
let ctx = null, out = null, noiseBuf = null, lastCue = 0, lastTap = 0;

export const soundOn = () => on;
export function setSound(v) { on = !!v; LS.set(KEY, on); if (on) { wake(); sfx.place(); } }

/* Create or resume the audio engine. Only works inside a user gesture, so it runs on every tap and key press. */
function wake() {
  if (!on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!ctx) {
      // Mix with the person's music and follow the iPhone silent switch, like a game would.
      if (navigator.audioSession) navigator.audioSession.type = "ambient";
      ctx = new AC();
      // A gentle top cut keeps everything warm; the compressor stops stacked sounds from getting loud.
      const warm = ctx.createBiquadFilter(); warm.type = "lowpass"; warm.frequency.value = 5200;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
      out = ctx.createGain(); out.gain.value = 0.6;
      out.connect(warm).connect(comp).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
for (const ev of ["pointerdown", "touchend", "keydown", "click"]) document.addEventListener(ev, wake, { capture: true, passive: true });

const ready = () => on && ctx && ctx.state === "running" && !document.hidden;
const buzz = (p) => { if (on && navigator.vibrate) try { navigator.vibrate(p); } catch { /* not allowed */ } };

/* Building blocks: a pitched tone and a filtered noise burst, each with a soft attack and an exponential fade. */
function env(g, t, vol, a, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone({ f, f2, type = "sine", at = 0, a = 0.004, d = 0.1, vol = 0.08 }) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  env(g, t, vol, a, d); o.connect(g).connect(out); o.start(t); o.stop(t + a + d + 0.05);
}
function noise({ at = 0, a = 0.005, d = 0.08, vol = 0.06, type = "lowpass", f = 800, f2, q = 0.7 }) {
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  env(g, t, vol, a, d); s.connect(fl).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + a + d + 0.05);
}
/* A plucked string: a triangle with a quiet octave above, fading like an oud note. */
function pluck(f, at = 0, vol = 0.07, d = 0.45) {
  tone({ f, type: "triangle", at, a: 0.003, d, vol });
  tone({ f: f * 2, at, a: 0.002, d: d * 0.5, vol: vol * 0.3 });
}
// Every named sound marks the moment, so the general button tap that follows the same click stays quiet.
const cue = (fn) => (...args) => { lastCue = performance.now(); if (ready()) try { fn(...args); } catch { /* audio unavailable */ } };

const D5 = 587.3, E5 = 659.3, Fs5 = 740, A5 = 880, B5 = 987.8, D6 = 1174.7;

export const sfx = {
  /** The quietest sound: a soft tick for buttons, tabs and chips. */
  tap: () => { if (!ready()) return; tone({ f: 1500, f2: 1100, a: 0.002, d: 0.028, vol: 0.03 }); },
  /** Touching a piece to select it. */
  pick: cue(() => { tone({ f: 820, f2: 1000, a: 0.003, d: 0.05, vol: 0.045 }); }),
  /** The piece starts to move: a light lift. */
  lift: cue(() => {
    noise({ f: 350, f2: 1100, a: 0.02, d: 0.08, vol: 0.035 });
    tone({ f: 330, f2: 460, a: 0.01, d: 0.07, vol: 0.035 });
  }),
  /** The piece is set down. A second low bump follows when it no longer fits. */
  drop: cue((bad = false) => {
    tone({ f: 150, f2: 62, a: 0.003, d: 0.14, vol: 0.2 });
    noise({ f: 420, f2: 180, a: 0.002, d: 0.05, vol: 0.09 });
    if (bad) { bump(0.12); buzz([12, 60, 12]); } else buzz(10);
  }),
  /** A quarter turn: a quick swish that ends in a small click. */
  turn: cue((bad = false) => {
    noise({ type: "bandpass", f: 500, f2: 2400, q: 1.4, a: 0.03, d: 0.13, vol: 0.09 });
    tone({ f: 1400, at: 0.14, a: 0.002, d: 0.02, vol: 0.025 });
    if (bad) { bump(0.2); buzz([12, 60, 12]); }
  }),
  /** Placed and it fits: two rising plucks. */
  place: cue(() => { pluck(D5, 0, 0.06); pluck(A5, 0.09, 0.055, 0.6); }),
  /** Placed but tight or too big: a low, muted bump. */
  warn: cue(() => { bump(0); buzz([12, 60, 12]); }),
  /** Removed or deleted: a soft falling tone. */
  remove: cue(() => {
    tone({ f: 620, f2: 260, a: 0.006, d: 0.18, vol: 0.06 });
    noise({ f: 900, f2: 200, a: 0.005, d: 0.1, vol: 0.025 });
  }),
  /** A new room being set up: a swell while the walls draw, a pluck as each piece settles, then a chord. */
  build: cue((pieces = 0, hold = 2.8, reduce = false) => {
    if (!reduce) {
      noise({ f: 200, f2: 1400, a: 0.7, d: 0.6, vol: 0.03 });
      const scale = [D5, E5, Fs5, A5, B5, D6];
      // Pieces start falling at 1.05 s, one every 0.14 s, and land about 0.45 s after they start.
      for (let n = 0; n < Math.min(pieces, 10); n++) pluck(scale[n % scale.length], 1.5 + n * 0.14, 0.04, 0.3);
    }
    const end = Math.max(0.1, hold - 0.35);
    [D5, Fs5, A5, D6].forEach((f, i) => pluck(f, end + i * 0.035, 0.045, 0.9));
  }),
};
function bump(at) {
  tone({ f: 196, f2: 180, type: "triangle", at, a: 0.006, d: 0.13, vol: 0.09 });
  tone({ f: 185, f2: 170, type: "triangle", at: at + 0.14, a: 0.006, d: 0.16, vol: 0.07 });
}

/* Every button, chip and switch ticks softly, unless the click already made its own sound. */
const TAPPABLE = "button, a.btn, a.linkbtn, .chip, select, input[type=checkbox], [role=tab]";
document.addEventListener("click", (e) => {
  const el = e.target.closest && e.target.closest(TAPPABLE);
  if (!el || el.disabled) return;
  const now = performance.now();
  if (now - lastCue < 150 || now - lastTap < 60) return; // a named sound just played, or a label passed its click to its checkbox
  lastTap = now; sfx.tap();
});
