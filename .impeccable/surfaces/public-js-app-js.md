---
version: 1
slug: "public-js-app-js"
primary_target: "public/js/app.js"
related_targets: ["public/css/app.css","public/index.html","public/js/geometry.js","public/js/models.js"]
---

# Arcasa room planner (home editor: plan, 3D, piece, rooms, catalog, list)

Scope: the home editor inside the Majlis at Dusk world (see the app-shell brief and DESIGN.md, unchanged): the plan tile with 2D/3D, the selected piece, room summary, totals, own pieces, plus the grids it shares (rooms, homes, catalog) and the floor grid. Mode: Operate.

Task: place furniture in a real room and know it fits; phone-first, standing in the room, one-handed; desktop for longer planning.

User asks (2026-12-03): three modern layouts, then build the chosen one. 2D drawing stays; 3D needs more space around the room; furniture shapes (round and oval tables, L-shaped sofas, custom-size own pieces); modernise every grid (catalog, homes and room cards, editor layout, plan floor grid). Same colours. Tasteskill dials: variance 4, motion 5, density 3; its hover/press layer applies, its marketing-page rules do not.

## Direction contract

THESIS: The room is one bento board. The plan is the biggest tile; the selected piece, the room's figures, the home total and "add your own piece" each own a tile. It refuses the drafting-table editor of a canvas with a long inspector stacked under it.

OWN-WORLD: Majlis at Dusk unchanged: sand ground, cushion tiles (28 px radius, 14 px gaps on phones and 18 px on desktop, no shadow at rest), oxblood selection, brass as the single action, indigo for the tab bar and the total tile. The plan floor is a dot grid (a dot every 50 cm), the same in 2D, 3D, thumbnails and catalog tiles.

STORY: People see the room large, tap a piece and read its shape, size and fit in the tile beneath, fix it there (rotate, flip, colour, swap), and see the home total stay in view. Pieces they already own go in as boxes, rounds or Ls at their own sizes.

FIRST VIEWPORT: Phone Plan tab: back and status bar, the home title and Arabic line, then the plan tile spanning both columns. Its header has the room switcher pill (name, size, chevron) and Plan/3D. The floor fills the rest of the tile. Under it, the selected-piece tile (shape glyph, name, shape and size, fit pill with its reason, rotate and flip), then the indigo total tile beside the own-piece tile with Box, Round and L buttons, above the floating tab bar. Desktop: a 4-column side panel and an 8-column sticky plan tile.

FORM: Bento board, position 6 of 7 on my ordered list (dealt lead). seed:c1ff81f0a832cb27. Signature move: the plan tile and its satellite tiles act as one board, so selecting a piece re-deals the tiles beneath it (the piece tile takes the room tile's place) with a 200 ms settle, and 3D frames the whole room with space around it.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Unresolved: Arabic strings for the new labels need a native check; real catalog shapes come with the retailer feed.
