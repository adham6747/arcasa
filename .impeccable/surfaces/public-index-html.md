---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: ["public/css/app.css","public/js/app.js","public/js/scanner.js"]
---

# Arcasa app shell (all screens)

Scope: the whole Arcasa web/iOS app UI: welcome and sign-in, homes, a home's rooms, room plan editor (2D/3D), furniture catalog, own pieces, photo match, shopping list and sharing, layout sheet, add-room flow and camera scanner, account, launch and scan-complete moments. Mode: Operate.

Audience and job: UAE homeowners/renters and interior designers, equal weight. Phone-first, often standing in a room; the job is to place furniture and know it fits, then leave with a plan and list.

User asks (2026-12-08): the app feels cluttered; make it modern and minimal, simpler, every accessibility kept. Drop Majlis at Dusk entirely (sand, brass, oxblood, indigo, woven band, the Arabic line under every title). Keep every feature. Still warm and low-glare, never stark white. Declutter every screen equally.

Still user-pinned: warm colours, dim low-glare light, dark mode follows the phone and is also warm; calm motion; 44 px touch targets; fit never by colour alone.

## Direction contract

THESIS: Your home laid out the way a Dubai developer's brochure lays out a unit: one clean plan, one area schedule, nothing else. It refuses the cushioned bento of chips, tiles and ornaments, and the white retailer canvas.

OWN-WORLD: Stone ground (#E4DED3), one lighter sheet tone for plan floors, inputs and dialogs, charcoal ink. Walls are solid charcoal poché; furniture is pale fill with a hairline edge. Rows are separated by hairline rules, not boxes; no card shadows. Bronze (#8C6A3E) is the one accent: the primary action and whatever is current (room, piece, tab). Basalt (#34302B) owns the tab bar. Alexandria for Arabic and Latin, three sizes only, labels in tracked caps (never tracked in Arabic). Fit: sage, amber, brick, each with its own glyph and words.

STORY: People see their flat as a schedule of rooms with sizes, free floor, fit and cost; switch rooms from a strip of plans drawn to one scale; place pieces that fit; leave with a list they trust.

FIRST VIEWPORT: Phone Rooms tab: back and Saved, the home name, a facts line (m², rooms, pieces). The key strip: every room drawn to one shared scale, bottom-aligned, the current one bronze. Then the area schedule: Room and AED heads over a charcoal rule, one row per room (name; size and m² free; AED with fit glyph), a Total row. One bronze Add a room button above the basalt tab bar (Rooms, Plan, Furniture, List).

FORM: The Unit Plan, position 4 of 7 on my ordered list (dealt lead, chosen). seed:6b0c9dd8cf74a874. Signature move: the key strip, every room drawn at one scale, doubling as the room switcher on Rooms and Plan. Raises: from Datamatics, selecting a piece drops every other piece to a faint outline. From Timetable Slide Rack, three type sizes, rank by weight and caps. From Zoo Guide Map, one area owns each screen. From Character Goods Catalog, every room and piece carries the same fixed fact line in the same place. From Cassette J-card, each room's live figure is floor left free.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Unresolved: native Arabic check of new labels; real catalog imagery comes with the retailer feed.
