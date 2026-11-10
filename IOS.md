# Releasing Arcasa on iOS

The iOS app is the same web app (`public/`) wrapped with [Capacitor](https://capacitorjs.com).
The Xcode project lives in `ios/`. Inside the app, API calls go to https://arcasa-app.netlify.app.

## Already done

- [x] Capacitor 8 added, iOS project generated (`ios/`), bundle ID `com.arcasa.app`
- [x] API calls and share links use the live site when running inside the app (`public/js/api.js`)
- [x] Server allows the app's origin (`capacitor://localhost`) through CORS (`server/app.mjs`)
- [x] In-app account deletion: `DELETE /api/me` (needs the password), plus a "Delete account" button on the homes screen
- [x] Camera and motion permission messages, and the encryption export flag, in `ios/App/App/Info.plist`
- [x] Privacy policy at `/privacy.html` (replace `[CONTACT EMAIL]` before publishing)

## Before the first build

- [ ] Decide the bundle ID. It can't change after the first App Store upload. Change `appId` in
      `capacitor.config.json` and the bundle ID in Xcode (Signing & Capabilities) together.
- [ ] Deploy the server changes (CORS + account deletion) to Netlify. The app talks to the live site.
- [ ] Replace the fictional catalog retailers with real products. Apple rejects placeholder content.
- [ ] Replace the app icon: `ios/App/App/Assets.xcassets/AppIcon.appiconset` (one 1024×1024 PNG, no transparency).
- [ ] Decide iPhone only or iPhone + iPad (currently both; iPad means iPad screenshots too).

## Every time the web app changes

```
npm run ios:sync
```

This copies `public/` into the iOS project. Then rebuild in Xcode.

## On a Mac (or a rented cloud Mac)

1. Install Xcode from the Mac App Store.
2. Clone the repo, run `npm install`, then `npm run ios:sync`.
3. Open `ios/App/App.xcodeproj` in Xcode (or `npm run ios:open`).
4. Signing & Capabilities: choose your Apple Developer team.
5. Run on a real iPhone over USB. Test: sign up, scan a room (camera + motion prompts), share link, delete account.
6. Product → Archive → Distribute App → App Store Connect → upload.
7. In App Store Connect: test the build with TestFlight, then submit for review.

## App Store Connect listing

- [ ] Apple Developer Program membership ($99/year)
- [ ] App name, subtitle, description, keywords
- [ ] Screenshots: 6.9" iPhone (required), 13" iPad if iPad is supported
- [ ] Privacy policy URL: https://arcasa-app.netlify.app/privacy.html
- [ ] Support URL
- [ ] Privacy questionnaire: email + name (account), user content (home plans); not used for tracking
- [ ] Age rating questionnaire
- [ ] Countries (e.g. United Arab Emirates) and price
- [ ] Review notes: a demo account email + password for the reviewer

## Review risk: "just a website" (guideline 4.2)

A wrapped website alone may be rejected. The planned answer is a native room scan using Apple's
RoomPlan (LiDAR, iPhone Pro models) through a Capacitor plugin, with the camera scanner as the
fallback on other phones.
