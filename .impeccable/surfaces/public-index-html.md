---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: ["public/css/app.css","public/js/app.js","public/js/scanner.js"]
---

# Arcasa app shell (all screens)

Scope: the whole Arcasa web/iOS app UI: welcome and sign-in, homes, a home's rooms, room plan editor (2D/3D), furniture catalog, own pieces, photo match, shopping list and sharing, layout sheet, add-room flow and camera scanner, account, launch and scan-complete moments. Mode: Operate (the welcome screen does the persuading).

Audience and job: UAE homeowners/renters and interior designers, equal weight. Phone-first, often standing in a room; the job is to place furniture and know it fits, then leave with a plan and list.

User asks (2027-01-02): "proceed with the new color modes", from docs/whitemode.md as rewritten that day: "White mode and black mode: the ocean-blue dot". Two appearances from the newest logos: White (white and black) and Black (black and white), each with the ocean-blue dot. Settings > Appearance: Auto (follows the phone: White by day, Black by night), White, Black. These replace the navy look (2026-12-30), which itself replaced stone, basalt and bronze. Layouts and the first screens from the navy redesign stay; only colour changes.

Still user-pinned: Alexandria for English and Arabic; 44 px touch targets; fit never by colour alone; calm motion (150 to 250 ms); every feature kept. Fit stays green, amber and red, never blue; in White the app's existing fit colours stay (they hold 5:1 on every tint; the doc's lighter green drops to 4.3:1 on hover grey), told to the user before they said proceed.

## Direction contract

THESIS: Arcasa in black and white, with one ocean-blue light: blue means live or current, exactly like the dot in the logo, so the one blue thing on a screen is where you are. It refuses a brand accent spread over buttons and chrome.

OWN-WORLD: White: ground #F7F7F4, white sheets, ink #0E1014, grey #5B6068, hairlines #E4E4E0; main buttons black with white text; blue #3D9BFF only as shapes (dot, outlines of the current room and selected piece, tab dot, progress), blue text #1A66C4. Black: ground #0B0D10, sheets #16191F, ink #F4F5F7, grey #A3A8B0; main buttons blue with black text. Badges blue with black numbers. Glow only on the one live thing.

STORY: Unchanged from the navy build: a real room first, one sentence, sign in or try as a guest, the sample flat's rooms to scale, the first room large in plan or 3D, fit stated plainly. Appearance sits in Account beside Language.

FIRST VIEWPORT: Unchanged composition (welcome: photo with its gallery placard, headline, the sign-in sheet with one main button, Try it without an account under it). In White the main button is black; in Black the page is #0B0D10 and the button ocean blue.

FORM: seed: none (pinned), "White mode: white and black, with the ocean-blue dot", "Black mode: black and white, with the ocean-blue dot", "the app stays black and white, and blue means live or current". Signature: the selected tab's blue dot and the current room's blue outline.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Unresolved: app icon waits for the user's ocean-blue logo files (and which style, Scan wink or Framed a); the native launch screen stays light; native Arabic check of the new labels.
