import { uid } from "./geometry.js";

// A furnished one-bedroom flat used for demos and first-time users. In Arabic the names are Arabic.
export function sampleHome(lang = "en") {
  const ar = lang === "ar";
  const it = (sku, x, y, rot = 0) => ({ u: uid("i"), sku, x, y, rot });
  return {
    name: ar ? "شقة نموذجية بغرفة نوم، أبراج بحيرات جميرا" : "Sample 1BR, Jumeirah Lake Towers",
    nameAr: ar ? "" : "شقة بغرفة نوم، أبراج بحيرات جميرا",
    partner: { on: false, name: "" },
    rooms: [
      {
        id: uid("r"), name: ar ? "غرفة المعيشة" : "Living room", type: "living", w: 520, d: 410,
        doors: [{ wall: "W", off: 300, w: 90 }], windows: [{ wall: "N", off: 150, w: 220 }],
        items: [it("s1", 150, 300, 180), it("c2", 197, 205), it("t1", 167, 15), it("a2", 420, 190, 270)],
      },
      {
        id: uid("r"), name: ar ? "غرفة النوم" : "Bedroom", type: "bedroom", w: 380, d: 340,
        doors: [{ wall: "S", off: 270, w: 85 }], windows: [{ wall: "E", off: 90, w: 160 }],
        items: [it("b1", 104, 10), it("w1", 10, 270, 180)],
      },
      {
        id: uid("r"), name: ar ? "المكتب" : "Study", type: "study", w: 260, d: 240,
        doors: [{ wall: "S", off: 20, w: 80 }], windows: [{ wall: "N", off: 70, w: 120 }],
        items: [it("k1", 130, 10), it("k3", 157, 78, 180)],
      },
    ],
  };
}
