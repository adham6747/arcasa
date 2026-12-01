# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

Shipped as a responsive web app (installable PWA) and, first among app stores, as an iPhone app that wraps the same web code with Capacitor (`ios-prep` branch). The design is Arcasa's own brand on both, not Apple's native look, but it must respect iPhone conventions: bottom navigation, sheets, safe areas, 44 pt touch targets.

## Users

Two audiences with equal weight:

- **People furnishing a home in the UAE**: renters and owners, often just moved into a flat, deciding what to buy and needing to know it fits before they order.
- **Interior designers and studios**: planning clients' homes and handing over a branded layout plan and shopping list ("partner mode" puts the studio's name on the layout sheet).

## Product Purpose

Arcasa lets someone capture a room (camera scan or measured by hand), place real furniture in it, see straight away whether each piece fits, and leave with a printable floor plan and a shopping list grouped by retailer. Success means people buy furniture that fits the first time, and designers get a plan they can hand to a client.

## Positioning

Every product is checked against the real room: overlaps, clearance from walls, and the door's swing. The catalog can be filtered to only what fits, and "similar for less" suggests cheaper pieces within 25 cm of the same size. Arcasa earns retailer commissions, and **commissions never change a fit result or the fit-first ordering**. That neutrality is the product's promise. It is built for the UAE: prices in AED, local retailers, and styles including Arabic / Majlis.

## Operating Context

- On a phone, standing in an empty or new flat, scanning rooms or typing in tape-measure numbers.
- Planning later at a desk or on the sofa, on phone or laptop.
- Sharing a read-only link with a partner, family, landlord or client; printing or saving the layout sheet as PDF.
- Often with poor or no connection: edits save on the device and sync later.

## Capabilities and Constraints

- **Homes and rooms:** up to 50 homes per account. Rooms are added by camera scan or by hand (width, depth, door wall, width and offset, optional window). All measurements are in centimetres, rounded to 5 cm, on a 50 cm grid.
- **Editing:** 2D plan and 3D view, both with drag to move. Rotate 90°, nudge 5 cm (25 cm with Shift), remove. Fit statuses: fits, tight (fits but no free space), too big.
- **Photo finishes:** "Match photo" gives a placed piece the colour and texture of a photo (camera or library on phones; file, drag-and-drop or paste on desktop). It changes only how the piece looks in 3D and its plan colour, never its size or fit. The photo stays on the device; the colour and a small sample (at most 256 px) are saved with the home, up to 24 textures per home.
- **Catalog:** filters by style, category and budget, plus "only show what fits". "Similar for less" swaps keep a running room and home total.
- **Outputs:** layout sheet (print or PDF), copy shopping list, copy plan data (JSON), and share links that are read-only and can be revoked.
- **Accounts:** guest mode saves on the device only with no account wall; homes move to an account when the guest signs up. Accounts sync across devices with autosave, conflict detection and offline queueing. Account deletion is in the app.
- **Tech:** plain HTML/CSS/ES modules with no build step. Netlify Functions and Netlify Blobs on the backend. three.js r128 from a CDN for 3D. iOS shell via Capacitor 8.
- **Scanning:** the browser scanner is a sandbox demo over the camera. Real LiDAR scanning (Apple RoomPlan) is planned for the iOS app.
- **App Store constraints:** must offer native value beyond a website (guideline 4.2), in-app account deletion (done), and no placeholder content at review.
- **Open decisions:**
  - real retailer partners and the catalog feed
  - commission terms and how affiliate links are disclosed
  - iOS bundle ID
  - support contact email

## Brand Commitments

- Name: **Arcasa**. App icons exist in `public/icons/`.
- Voice: plain, direct and practical. It explains what's wrong and how to fix it ("Overlaps the sofa", "Tap again to delete"), using centimetres and AED.
- No binding visual identity. The owner explicitly rejected the original look (teal, IBM Plex and Bricolage Grotesque, drafting-table layout) as generic and dated in November 2026, and a full redesign is in progress.

## Evidence on Hand

- A sample furnished 1BR flat (`public/js/sample.js`) and a sample catalog of about 40 products (`public/js/catalog.js`).
- **The retailers, products and prices are fictional placeholders.** Never present them as real partners, and replace them before App Store review.
- There are no users, testimonials, retailer partnerships, press or metrics yet. Do not fabricate any.

## Product Principles

1. **Fit is the truth.** Fit results are objective and never shaped by commissions or promotion.
2. **Confidence before purchase.** Show real dimensions, and when something doesn't fit, say why and how to fix it.
3. **Presentable to a third party.** Every output (sheet, list, share link) should be good enough for a homeowner to send to family, or a designer to hand to a client.
4. **Try first, sign up later.** No account wall. Nothing is lost when a guest becomes a user.
5. **Arabic and English as equals.** Neither language is a translation afterthought.

## Accessibility & Inclusion

- **English and Arabic at launch**, with full right-to-left mirroring of the interface, Arabic-capable typography, and localized copy. Floor-plan geometry stays true to the room. Only the UI chrome mirrors, never the plan.
- Light and dark appearance, following the system setting.
- 44 pt minimum touch targets. Phone-first and usable one-handed while standing in a room.
- Fit status must never rely on color alone. Text contrast must meet WCAG AA.
