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
  dining: "Dining",
  bed: "Beds",
  storage: "Storage",
  desk: "Desks",
  tv: "TV units",
  rug: "Rugs",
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
  ["a1", "Rattan lounge chair", "chair", "scandinavian", 75, 78, 80, 690, "Palm & Oak", "#c49a62", "chair-rattan"],
  ["a2", "Velvet accent chair", "chair", "modern", 72, 76, 82, 850, "Dunes Living", "#3f6b6f", "chair-accent"],
  ["a3", "Carved armchair", "chair", "arabic", 80, 80, 95, 1150, "Majlis House", "#7a5130", "chair-carved-wood"],
  ["a4", "Boucle tub chair", "chair", "minimalist", 70, 72, 74, 620, "Saffron Home", "#e6e0d4", "chair-tub"],
  ["c1", "Round oak coffee table", "table", "scandinavian", 90, 90, 40, 520, "Palm & Oak", "#b98a55", "coffee-table-round-wood"],
  ["c2", "Marble coffee table", "table", "modern", 120, 60, 40, 1100, "Dunes Living", "#d7d4cf", "coffee-table-marble-plinth"],
  ["c3", "Brass tray table", "table", "arabic", 70, 70, 45, 480, "Majlis House", "#b38b2d", "coffee-table-brass-tray"],
  ["c4", "Steel frame coffee table", "table", "industrial", 110, 60, 42, 640, "Saffron Home", "#4a4a4a", "coffee-table-steel-frame"],
  ["c5", "Travertine coffee table", "table", "minimalist", 115, 60, 38, 980, "Saffron Home", "#cdbfa6", "coffee-table-travertine"],
  ["d1", "4-seat dining set", "dining", "minimalist", 120, 80, 75, 1450, "Saffron Home", "#d4c7b2", "dining-set-4-light-wood"],
  ["d2", "6-seat dining set", "dining", "modern", 180, 90, 75, 2600, "Dunes Living", "#5d5650", "dining-set-6-dark"],
  ["d3", "Round dining set", "dining", "scandinavian", 105, 105, 75, 1250, "Palm & Oak", "#c29a6b", "dining-set-round"],
  ["b1", "Queen bed, 160 x 200", "bed", "scandinavian", 172, 212, 100, 1950, "Palm & Oak", "#cbb99b", "bed-slatted-headboard"],
  ["b2", "King bed, 180 x 200", "bed", "modern", 194, 216, 110, 2750, "Dunes Living", "#7d8287", "bed-channel-headboard"],
  ["b3", "Upholstered queen bed", "bed", "arabic", 175, 215, 130, 2300, "Majlis House", "#9c7a5b", "bed-arched-headboard"],
  ["b4", "Low platform queen bed", "bed", "minimalist", 166, 206, 35, 1400, "Saffron Home", "#d9d1c3", "bed-low-platform"],
  ["w1", "2-door wardrobe", "storage", "minimalist", 100, 58, 200, 990, "Saffron Home", "#ece8e0", "wardrobe-2-door"],
  ["w2", "3-door wardrobe", "storage", "modern", 150, 60, 210, 1850, "Dunes Living", "#9aa0a6", "wardrobe-3-door"],
  ["w3", "Oak sideboard", "storage", "scandinavian", 160, 45, 75, 1200, "Palm & Oak", "#b9905d", "sideboard-wood"],
  ["w4", "Carved cabinet", "storage", "arabic", 120, 45, 90, 1600, "Majlis House", "#6e4a2c", "cabinet-carved-arches"],
  ["w5", "Metal shelving", "storage", "industrial", 80, 35, 180, 420, "Saffron Home", "#555b5e", "shelving-metal"],
  ["k1", "Work desk", "desk", "minimalist", 120, 60, 75, 590, "Saffron Home", "#e2dccf", "desk-wood"],
  ["k2", "Workshop desk", "desk", "industrial", 140, 65, 76, 780, "Dunes Living", "#5a4a3c", "desk-workshop"],
  ["k3", "Office chair", "chair", "modern", 65, 65, 100, 650, "Dunes Living", "#2f3a3d", "chair-office"],
  ["t1", "Low TV unit", "tv", "modern", 180, 40, 45, 890, "Dunes Living", "#3d4347", "tv-unit-fluted"],
  ["t2", "Steel TV unit", "tv", "industrial", 150, 40, 55, 560, "Saffron Home", "#4b4f52", "tv-unit-steel-shelf"],
  ["r1", "Jute rug, 200 x 300", "rug", "scandinavian", 200, 300, 1, 700, "Palm & Oak", "#cdb98f", "rug-jute"],
  ["r2", "Kilim rug, 160 x 230", "rug", "arabic", 160, 230, 1, 1250, "Majlis House", "#a3452f", "rug-kilim"],
];

export const CATALOG = RAW.map(([id, name, cat, style, w, d, h, price, retailer, color, model]) => ({
  id, name, cat, style, w, d, h, price, retailer, color, model,
}));

export const CAT = Object.fromEntries(CATALOG.map((p) => [p.id, p]));
