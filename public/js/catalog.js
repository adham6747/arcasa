// Sample catalog shared by the app and the API.
// Retailers and prices are fictional placeholders until real retailer feeds are connected.

export const STYLES = {
  modern: "Modern",
  minimalist: "Minimalist",
  scandinavian: "Scandinavian",
  arabic: "Arabic / Majlis",
  industrial: "Industrial",
};

export const CATS = {
  sofa: "Sofas",
  chair: "Chairs",
  table: "Coffee tables",
  sidetable: "Side tables",
  dining: "Dining",
  bed: "Beds",
  nightstand: "Bedside tables",
  storage: "Storage",
  desk: "Desks",
  tv: "TV units",
  rug: "Rugs",
  outdoor: "Balcony",
};

// id, name, category, style, width cm, depth cm, height cm, price AED, retailer, colour, model
// model names the 3D model the piece is drawn with (MODEL_TYPES in models.js). A real retailer's product
// picks the model that looks most like it; with no model it falls back to one of its category.
const RAW = [
  ["s1", "Sahil 3-seat sofa", "sofa", "modern", 214, 88, 82, 2450, "Dunes Living", "#8a9096", "sofa-metal-legs"],
  ["s2", "Noor 3-seat sofa", "sofa", "scandinavian", 200, 85, 80, 1890, "Palm & Oak", "#c9c2b4", "sofa-rounded-arms"],
  ["s3", "Lina 2-seat sofa", "sofa", "minimalist", 160, 82, 78, 1290, "Saffron Home", "#a7b3a4", "sofa-compact"],
  ["s4", "Corniche corner sofa", "sofa", "modern", 260, 170, 80, 3950, "Dunes Living", "#6b7178", "sofa-corner"],
  ["s5", "Majlis floor seating set", "sofa", "arabic", 300, 90, 45, 2800, "Majlis House", "#8c3b2e", "majlis-floor-set"],
  ["s6", "Hatta 3-seat sofa", "sofa", "scandinavian", 206, 88, 80, 1650, "Saffron Home", "#bfb8a8", "sofa-rounded-arms-wide"],
  ["s7", "Barsha L-shaped sofa", "sofa", "minimalist", 250, 175, 82, 3350, "Saffron Home", "#a7a08f", "sofa-corner"],
  ["a1", "Rattan lounge chair", "chair", "scandinavian", 75, 78, 80, 690, "Palm & Oak", "#c49a62", "chair-rattan"],
  ["a2", "Velvet accent chair", "chair", "modern", 72, 76, 82, 850, "Dunes Living", "#3f6b6f", "chair-accent"],
  ["a3", "Carved armchair", "chair", "arabic", 80, 80, 95, 1150, "Majlis House", "#7a5130", "chair-carved-wood"],
  ["a4", "Boucle tub chair", "chair", "minimalist", 70, 72, 74, 620, "Saffron Home", "#e6e0d4", "chair-tub"],
  ["c1", "Round oak coffee table", "table", "scandinavian", 90, 90, 40, 520, "Palm & Oak", "#b98a55", "coffee-table-round-wood"],
  ["c2", "Marble coffee table", "table", "modern", 120, 60, 40, 1100, "Dunes Living", "#d7d4cf", "coffee-table-marble-plinth"],
  ["c3", "Brass tray table", "table", "arabic", 70, 70, 45, 480, "Majlis House", "#b38b2d", "coffee-table-brass-tray"],
  ["c4", "Steel frame coffee table", "table", "industrial", 110, 60, 42, 640, "Saffron Home", "#4a4a4a", "coffee-table-steel-frame"],
  ["c5", "Travertine coffee table", "table", "minimalist", 115, 60, 38, 980, "Saffron Home", "#cdbfa6", "coffee-table-travertine"],
  ["c6", "Oval travertine coffee table", "table", "minimalist", 130, 75, 36, 1190, "Saffron Home", "#d3c4a8", "coffee-table-oval"],
  ["e1", "Round side table", "sidetable", "modern", 45, 45, 55, 260, "Dunes Living", "#36332f", "side-table-round-pedestal"],
  ["e2", "Brass drum side table", "sidetable", "arabic", 40, 40, 50, 340, "Majlis House", "#b38b2d", "side-table-brass-drum"],
  ["e3", "Narrow console table", "sidetable", "minimalist", 120, 35, 78, 640, "Saffron Home", "#6b4a30", "console-table-narrow"],
  ["d1", "4-seat dining set", "dining", "minimalist", 120, 80, 75, 1450, "Saffron Home", "#d4c7b2", "dining-set-4-light-wood"],
  ["d2", "6-seat dining set", "dining", "modern", 180, 90, 75, 2600, "Dunes Living", "#5d5650", "dining-set-6-dark"],
  ["d3", "Round dining set", "dining", "scandinavian", 105, 105, 75, 1250, "Palm & Oak", "#c29a6b", "dining-set-round"],
  ["d4", "Oval 6-seat dining set", "dining", "modern", 210, 120, 75, 3150, "Dunes Living", "#6f5a48", "dining-set-oval"],
  ["b1", "Queen bed, 160 x 200", "bed", "scandinavian", 172, 212, 100, 1950, "Palm & Oak", "#cbb99b", "bed-slatted-headboard"],
  ["b2", "King bed, 180 x 200", "bed", "modern", 194, 216, 110, 2750, "Dunes Living", "#7d8287", "bed-channel-headboard"],
  ["b3", "Upholstered queen bed", "bed", "arabic", 175, 215, 130, 2300, "Majlis House", "#9c7a5b", "bed-arched-headboard"],
  ["b4", "Low platform queen bed", "bed", "minimalist", 166, 206, 35, 1400, "Saffron Home", "#d9d1c3", "bed-low-platform"],
  ["n1", "Oak nightstand", "nightstand", "scandinavian", 45, 40, 55, 290, "Palm & Oak", "#c09a6b", "nightstand-oak-drawer"],
  ["n2", "Fluted bedside table", "nightstand", "modern", 50, 40, 50, 420, "Dunes Living", "#d6cfc4", "nightstand-fluted-plinth"],
  ["n3", "Brass-handled bedside chest", "nightstand", "arabic", 50, 42, 60, 520, "Majlis House", "#4a3020", "nightstand-carved-brass"],
  ["w1", "2-door wardrobe", "storage", "minimalist", 100, 58, 200, 990, "Saffron Home", "#ece8e0", "wardrobe-2-door"],
  ["w2", "3-door wardrobe", "storage", "modern", 150, 60, 210, 1850, "Dunes Living", "#9aa0a6", "wardrobe-3-door"],
  ["w3", "Oak sideboard", "storage", "scandinavian", 160, 45, 75, 1200, "Palm & Oak", "#b9905d", "sideboard-wood"],
  ["w4", "Carved cabinet", "storage", "arabic", 120, 45, 90, 1600, "Majlis House", "#6e4a2c", "cabinet-carved-arches"],
  ["w5", "Metal shelving", "storage", "industrial", 80, 35, 180, 420, "Saffron Home", "#555b5e", "shelving-metal"],
  ["w6", "6-drawer dresser", "storage", "minimalist", 140, 48, 80, 1150, "Saffron Home", "#e6e0d5", "dresser-6-drawer"],
  ["w7", "Shoe cabinet, 3 flaps", "storage", "modern", 90, 24, 110, 480, "Dunes Living", "#4f5559", "shoe-cabinet-3-flap"],
  ["w8", "Tall bookcase", "storage", "scandinavian", 80, 32, 200, 690, "Palm & Oak", "#c6a173", "bookcase-tall-open"],
  ["k1", "Work desk", "desk", "minimalist", 120, 60, 75, 590, "Saffron Home", "#e2dccf", "desk-wood"],
  ["k2", "Workshop desk", "desk", "industrial", 140, 65, 76, 780, "Dunes Living", "#5a4a3c", "desk-workshop"],
  ["k3", "Office chair", "chair", "modern", 65, 65, 100, 650, "Dunes Living", "#2f3a3d", "chair-office"],
  ["t1", "Low TV unit", "tv", "modern", 180, 40, 45, 890, "Dunes Living", "#3d4347", "tv-unit-fluted"],
  ["t2", "Steel TV unit", "tv", "industrial", 150, 40, 55, 560, "Saffron Home", "#4b4f52", "tv-unit-steel-shelf"],
  ["r1", "Jute rug, 200 x 300", "rug", "scandinavian", 200, 300, 1, 700, "Palm & Oak", "#cdb98f", "rug-jute"],
  ["r2", "Kilim rug, 160 x 230", "rug", "arabic", 160, 230, 1, 1250, "Majlis House", "#a3452f", "rug-kilim"],
  ["o1", "Balcony bistro set (table + 2 chairs)", "outdoor", "modern", 120, 70, 75, 790, "Saffron Home", "#2f4a3c", "balcony-bistro-set"],
  ["o2", "Teak lounge chair", "outdoor", "scandinavian", 70, 85, 75, 880, "Palm & Oak", "#a8784a", "lounge-chair-teak"],
  ["o3", "Outdoor majlis corner", "outdoor", "arabic", 220, 160, 70, 3200, "Majlis House", "#cdbb98", "majlis-outdoor-corner"],
];

// Colours a piece comes in, as [name, hex]. The first is its catalog colour. Price and size don't change with colour;
// a piece placed in another colour keeps it as its finish colour, the same way a colour matched from a photo is kept.
const COLORS = {
  s1: [["Stone grey", "#8a9096"], ["Ink blue", "#3d4b5f"], ["Sand", "#c9b89c"]],
  s2: [["Oat", "#c9c2b4"], ["Sage", "#a3ab94"], ["Clay", "#b48a72"]],
  a2: [["Teal", "#3f6b6f"], ["Mustard", "#b8892e"], ["Blush", "#c99a8e"]],
  b2: [["Slate", "#7d8287"], ["Mink", "#9a8778"], ["Ivory", "#e4ddd0"]],
  r1: [["Natural", "#cdb98f"], ["Bleached", "#e3dac6"], ["Charcoal", "#6a645a"]],
};

// Pieces that aren't plain boxes. "round" is a circle or an oval filling the piece's width x depth.
// "L" is a corner piece: a back run the full width and `seat` deep, and a return `arm` wide down one side
// (`side`, as the piece faces you at no turn). The plan, the fit check and the 3D model all follow the shape.
const SHAPES = {
  c1: { shape: "round" }, c3: { shape: "round" }, c6: { shape: "round" }, e1: { shape: "round" }, e2: { shape: "round" },
  d3: { shape: "round" }, d4: { shape: "round" },
  s4: { shape: "L", seat: 90, arm: 90, side: "right" },
  s7: { shape: "L", seat: 92, arm: 92, side: "left" },
  o3: { shape: "L", seat: 75, arm: 75, side: "left" },
};

export const CATALOG = RAW.map(([id, name, cat, style, w, d, h, price, retailer, color, model]) => ({
  id, name, cat, style, w, d, h, price, retailer, color, model, shape: "box",
  ...SHAPES[id],
  ...(COLORS[id] && { colors: COLORS[id].map(([name, hex]) => ({ name, hex })) }),
}));

/** The colour option of piece p with this hex, if p comes in it. */
export const colorOption = (p, hex) => (p && p.colors && typeof hex === "string" ? p.colors.find((c) => c.hex === hex.toLowerCase()) : undefined) || null;

export const CAT = Object.fromEntries(CATALOG.map((p) => [p.id, p]));

/* ---------- your own pieces ----------
   A piece you already have (or one from a shop that isn't in the catalog), entered at its own size.
   It is placed as { sku: "own", own: { name, shape, w, d, h, color, seat } } and is checked for fit like any
   other piece, but it has no price and no retailer, so it never goes on the shopping list. */
export const OWN = "own";
export const OWN_SHAPES = ["box", "round", "L"];
export const OWN_LIMITS = { w: [10, 600], d: [10, 600], h: [1, 300], seat: [20, 300] };
/** What a piece found by a room scan is (own.kind), so the 3D view can draw it with the library's model of that kind. */
export const OWN_KINDS = ["sofa", "chair", "table", "bed", "storage"];
const atLeast = (o, w, d, h) => o.w >= w && o.d >= d && o.h >= h;
// For each kind, the library model (models.js) that suits a piece of this shape and size, or none.
const KIND_MODELS = {
  sofa: (o) => (o.shape === "L" ? atLeast(o, 150, 150, 50) && "sofa-corner" : o.shape === "box" && atLeast(o, 90, 60, 50) && "sofa-plain"),
  chair: (o) => o.shape === "box" && (atLeast(o, 58, 50, 45) ? "chair-accent" : atLeast(o, 35, 35, 50) && "chair-dining"),
  table: (o) => o.h >= 15 && (o.shape === "round" ? (o.w === o.d ? "coffee-table-round-wood" : "coffee-table-oval")
    : o.shape === "box" && (o.h > 55 ? "table-dining" : "coffee-table-steel-frame")),
  bed: (o) => o.shape === "box" && o.w >= 80 && o.d >= 150 && (o.h >= 70 ? "bed-channel-headboard" : o.h >= 25 && "bed-low-platform"),
  storage: (o) => o.shape === "box" && o.h >= 30 && (o.h > 120 ? (o.w > 120 ? "wardrobe-3-door" : "wardrobe-2-door") : o.w <= 60 && o.h <= 80 ? "nightstand-oak-drawer" : "sideboard-wood"),
};
/** The model an own piece is drawn with: its kind's library model at its own size when one suits it, else a soft block in its shape. */
export function ownModel(o) {
  const shape = OWN_SHAPES.includes(o.shape) ? o.shape : "box";
  return (OWN_KINDS.includes(o.kind) && KIND_MODELS[o.kind]({ ...o, shape })) || "own-" + shape.toLowerCase();
}
/** The product-like description of an own piece, shaped like a catalog row so every check and drawing can use it. */
export function ownProduct(o) {
  const shape = OWN_SHAPES.includes(o.shape) ? o.shape : "box";
  return {
    id: OWN, own: true, name: o.name, cat: "own", style: "", w: o.w, d: o.d, h: o.h, price: 0, retailer: "", color: o.color,
    shape, model: ownModel(o), ...(OWN_KINDS.includes(o.kind) && { kind: o.kind }),
    ...(shape === "L" && { seat: o.seat, arm: o.seat, side: "right" }),
  };
}
