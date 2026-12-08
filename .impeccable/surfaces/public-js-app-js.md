---
version: 1
slug: "public-js-app-js"
primary_target: "public/js/app.js"
related_targets: ["public/css/app.css","public/index.html","public/js/geometry.js","public/js/models.js"]
---

# Arcasa room planner (home editor: plan, 3D, piece, rooms, catalog, list)

Scope: the home editor inside the app shell's world (The Unit Plan; see the app-shell brief, public/index.html): the plan with 2D/3D, the selected piece, the rooms schedule, the catalog grid, own pieces, the shopping list. Mode: Operate.

Task: place furniture in a real room and know it fits; phone-first, standing in the room, one-handed; desktop for longer planning.

2026-12-08: the bento board (Majlis at Dusk) is replaced along with its world. The editor follows the app-shell direction contract; nothing below overrides it.

## Direction contract

THESIS: The plan owns the Plan screen; everything else is one schedule row under it. It refuses stacked satellite tiles (piece, total, own-piece, hints) around the plan.

OWN-WORLD: As the app shell: stone ground, sheet-tone plan floor with a 50 cm dot grid, charcoal wall poché, pale pieces with hairline edges, bronze for the selected piece and the one action, basalt tab bar, Alexandria at three sizes.

STORY: People pick a room from the key strip, see it large, tap a piece and read its name, size, fit and price in the single row beneath, fix it there (rotate, flip, colour, swap, remove), and keep the home total one tap away in the List tab.

FIRST VIEWPORT: Phone Plan tab: back and Saved, the home name, the key strip as room switcher with Plan and 3D beside it, the plan filling the width, then the selected-piece row (name; size and fit; AED; rotate, flip, swap, remove), the basalt tab bar. Desktop: rooms schedule and piece row in a left column, the plan large on the right.

FORM: The Unit Plan (app shell), seed:6b0c9dd8cf74a874. Signature move: selecting a piece drops every other piece to a faint outline, so only the piece in hand is solid.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
