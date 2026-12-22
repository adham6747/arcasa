import { uid } from "./geometry.js";

// Ready-made rooms, one per look. Each is a real plan made only of catalog pieces at their real sizes, and its photo
// (/img/rooms/<id>.webp) was rendered from this same data, so the room you open is the room in the picture.
// Plants, art, curtains and lamps in the photos are styling: they aren't catalog pieces, so they aren't placed.
const it = (sku, x, y, rot = 0, color) => ({ sku, x, y, rot, ...(color && { finish: { color } }) });
export const IDEAS = [
  {
    id: "modern-living", style: "modern", type: "living", w: 480, d: 420,
    name: ["Stone and marble living room", "غرفة معيشة بالحجر والرخام"],
    doors: [{ wall: "S", off: 20, w: 85 }], windows: [{ wall: "W", off: 70, w: 200 }],
    items: [it("r1", 88, 72, 90, "#6a645a"), it("s1", 133, 6), it("c2", 180, 140), it("a2", 26, 150, 90), it("t1", 435, 110, 270), it("e1", 355, 14)],
  },
  {
    id: "scandi-living", style: "scandinavian", type: "living", w: 460, d: 420,
    name: ["Oak and oat living room", "غرفة معيشة بالبلوط والشوفان"],
    doors: [{ wall: "S", off: 350, w: 85 }], windows: [{ wall: "W", off: 80, w: 200 }],
    items: [it("r1", 60, 75, 90), it("s2", 110, 6), it("c1", 165, 138), it("a1", 352, 160, 270), it("n1", 60, 8), it("w8", 345, 4)],
  },
  {
    id: "majlis", style: "arabic", type: "majlis", w: 480, d: 440,
    name: ["Family majlis", "مجلس العائلة"],
    doors: [{ wall: "S", off: 40, w: 90 }], windows: [{ wall: "W", off: 60, w: 200 }],
    items: [it("r2", 125, 112, 90), it("s5", 90, 4), it("c3", 205, 157), it("a3", 22, 150, 90), it("a3", 378, 150, 270), it("e2", 44, 12), it("e2", 396, 12), it("w4", 431, 270, 270)],
  },
  {
    id: "calm-bedroom", style: "minimalist", type: "bedroom", w: 420, d: 400,
    name: ["Quiet bedroom", "غرفة نوم هادئة"],
    doors: [{ wall: "S", off: 310, w: 85 }], windows: [{ wall: "W", off: 90, w: 180 }],
    items: [it("r1", 60, 130, 90, "#e3dac6"), it("b4", 127, 4), it("n2", 72, 4), it("n2", 298, 4), it("w6", 368, 120, 270), it("a4", 24, 255, 60)],
  },
  {
    id: "oval-dining", style: "modern", type: "dining", w: 420, d: 360,
    name: ["Walnut dining room", "غرفة طعام بخشب الجوز"],
    doors: [{ wall: "S", off: 320, w: 85 }], windows: [{ wall: "W", off: 80, w: 190 }],
    items: [it("d4", 105, 130), it("w3", 130, 4)],
  },
  {
    id: "loft-study", style: "industrial", type: "study", w: 340, d: 320,
    name: ["Workshop study", "مكتب بطابع صناعي"],
    doors: [{ wall: "S", off: 240, w: 85 }], windows: [{ wall: "W", off: 60, w: 170 }],
    items: [it("k2", 70, 6), it("k3", 108, 82, 180), it("w5", 240, 4)],
  },
];

/** The room of idea o, ready to add to a home. */
export function ideaRoom(o, lang = "en") {
  const copy = (a) => a.map((v) => ({ ...v }));
  return {
    id: uid("r"), name: o.name[lang === "ar" ? 1 : 0], type: o.type, w: o.w, d: o.d,
    doors: copy(o.doors), windows: copy(o.windows),
    items: o.items.map((i) => ({ u: uid("i"), ...i, ...(i.finish && { finish: { ...i.finish } }) })),
  };
}
