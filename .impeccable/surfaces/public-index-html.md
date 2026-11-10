---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: ["public/css/app.css","public/js/app.js","public/js/scanner.js"]
---

# Arcasa app shell (all screens)

Scope: the whole Arcasa web/iOS app UI: welcome and sign-in, homes, a home's rooms, room plan editor (2D/3D), furniture catalog, shopping list and sharing, layout sheet, add-room flow and camera scanner, account. Mode: Operate.

Audience and job: UAE homeowners/renters and interior designers, equal weight. Phone-first, often standing in a room; the job is to place furniture and know it fits, then leave with a plan and list.

User-pinned: warm colours; dim light (muted, low-glare warm mid-tones, never bright white, dark text; dark mode follows the phone and is also dim and warm); calm, cozy motion, never cartoonish; a calm loading moment after a scan finishes; modern feel (rounded, generous, floating tab bar), not dated.

## Direction contract

THESIS: Arcasa is the majlis where a family sits down at dusk to decide what goes where. It refuses the category default: the white retailer canvas with product photos and a blue button.

OWN-WORLD: Dim sand ground (#CDBFA8), raised cushion surfaces one step lighter, warm near-black ink. Oxblood (#6E2A22) carries identity and selection. Brass (#B08A3E) is the only primary-action colour. Indigo (#2E3A57) is the floating tab bar and calm chrome. One woven band (oxblood, brass, indigo proportions) is the single ornament, used as a thin rule under titles and around the scan-complete moment. Shapes are cushion-soft (18–28 px radii) and colours are flat: no gradients or glass. Almarai is the face for Arabic and Latin. Fit pills: olive for fits, saffron for tight, oxblood-red for too big. Each also carries a ring form (solid, dashed or struck), so status never relies on colour alone.

STORY: People see their home as rooms they recognise, know at a glance that everything fits and what it costs, place pieces that fit, and leave with a list they trust.

FIRST VIEWPORT: Homes screen. A back or account control on top, the large home title, and the Arabic line beneath it. A thin woven band, then stat chips (m², pieces, AED). Room rows show a plan thumbnail, size, fit pill and cost, with a brass "Add a room" pill. A floating indigo tab bar (Rooms, Furniture, List) has a brass active pill.

FORM: Majlis at Dusk, position 1 of 7 on my ordered list (chosen as IMPECCABLE'S PICK over the assigned Bilingual Heritage Print). seed:1c5ef2ce8f60e61e. Signature move: the woven band as the home's thread. It rules titles, and after a scan it weaves itself as the loading moment while the room's walls draw and the furniture settles in. Motion is slow, eased and settling, and respects reduced motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Unresolved: Arabic translations of every string (layout is built RTL-ready with logical properties; the dictionary is a follow-up); real catalog imagery.
