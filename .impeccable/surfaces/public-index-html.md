---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: ["public/css/app.css","public/js/app.js","public/js/scanner.js"]
---

# Arcasa app shell (all screens)

Scope: the whole Arcasa web/iOS app UI: welcome and sign-in, homes, a home's rooms, room plan editor (2D/3D), furniture catalog, own pieces, photo match, shopping list and sharing, layout sheet, add-room flow and camera scanner, account, launch and scan-complete moments. Mode: Operate (the welcome screen does the persuading).

Audience and job: UAE homeowners/renters and interior designers, equal weight. Phone-first, often standing in a room; the job is to place furniture and know it fits, then leave with a plan and list.

User asks (2026-12-30): "redesign the front end using option B, white and navy" (docs/FRONTEND-DESIGN-OPTIONS.md). Drop the brown-on-dark look; a calm gallery, not a gadget; quiet colours so the furniture and rooms carry the colour. Always light: dark only for the camera scan, AR and walk mode. Rework the first screens too (welcome, guest demo, first room) with bigger photos and 3D views. Early access January 12: the first impression has to be great; deeper screens can follow. This replaces The Unit Plan's stone, basalt and bronze.

Still user-pinned: Alexandria for English and Arabic; 44 px touch targets; fit never by colour alone; calm motion (150 to 250 ms), the scan glow and the "Fits" tick the only showy moments; every feature kept.

## Direction contract

THESIS: Arcasa as a calm gallery for your rooms: white walls, and navy only for what you act on, so the furniture and the rooms carry the colour. It refuses the brown-on-dark gadget and the loud, bright startup look.

OWN-WORLD: Warm white ground #F7F7F4, white sheets for cards, dialogs and the plan, charcoal ink #23262B, warm grey secondary, hairline rules #E5E5E0. Navy #1E2A4A is the one accent: the main button, the current room, tab and selected piece; navy-soft #E4E8F1 tints selected rows and chips. Walls in charcoal, furniture pale. Soft offset shadows on sheets only, 12 to 16 px corners, no heavy borders. Fit in green, amber and brick, each with its glyph and words. Dark (#0F1115, light navy #9DB2E6) only where the camera or 3D walk is the star.

STORY: A visitor sees a real furnished room first, reads one sentence on what Arcasa does, signs in or tries it as a guest, opens the sample flat and sees its rooms drawn to scale, then its first room large in plan or 3D, with fit stated plainly.

FIRST VIEWPORT: Phone welcome: wordmark and language at the top; the rendered living room full width and square, a white gallery placard at its foot (room, size, Everything fits); the headline "Furnish your home knowing every piece fits." large in charcoal, the rest of the lede below it; then the sign-in sheet with its one navy Sign in button, and Try it without an account under it. Desktop: the photo fills the left side edge to edge, the white sign-in side on the right.

FORM: seed: none (pinned), "redesign the front end using option B, white and navy", and "Also rework the first screens: the welcome screen, guest demo and first room also get new layouts, with bigger photos and 3D views". Signature: the gallery placard under every room photo, and the plan and 3D stage run edge to edge on a phone.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Unresolved: native Arabic check of new labels; real catalog imagery comes with the retailer feed.
