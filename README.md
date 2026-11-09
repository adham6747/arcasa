# Arcasa

Scan a home, place UAE furniture that fits, and leave with a printable plan and shopping list.
It runs in any browser and installs to the phone's home screen like an app.

## What's in this folder

| Folder or file | What it is |
|---|---|
| `public/` | The app people use: pages, styles, icons, offline support |
| `public/js/catalog.js` | The furniture catalog (sample data, fictional retailers) |
| `public/js/geometry.js` | Fit checks, shared by the app and the server |
| `server/` | The backend: accounts, saved homes, share links, catalog, fit checks |
| `netlify/functions/api.mjs` | Connects the backend to Netlify. Every `/api/...` request runs here |
| `netlify.toml` | Netlify settings. No changes needed |
| `scripts/local-server.mjs` | Runs everything on your own computer for testing |
| `tests/` | Automated checks for the backend (`npm test`) |

Data is stored in **Netlify Blobs**, Netlify's built-in storage. Nothing else to sign up for.

## 1. Try it on your computer (Windows)

1. Install **Node.js 22 LTS** from https://nodejs.org (the "LTS" button). Restart Command Prompt afterwards.
2. Unzip this folder, for example to `C:\Users\antix\arcasa-app`.
3. In Command Prompt:
   ```
   cd C:\Users\antix\arcasa-app
   npm install
   npm test
   node scripts\local-server.mjs
   ```
4. Open http://localhost:8888 in Chrome or Edge. Press `Ctrl + C` to stop.

Local data is saved in the `.localdata` folder. Delete it to start fresh.

## 2. Put it online with Netlify

Netlify Drop (dragging a folder onto the website) only publishes pages, not the backend, so sign-in won't work that way. Use one of these two options.

### Option A: Netlify CLI (fastest)

```
cd C:\Users\antix\arcasa-app
npm install
npx netlify login
npx netlify deploy --prod
```

- `login` opens your browser. Sign in or create a free Netlify account.
- On the first deploy, choose **Create & configure a new project**, pick your team, and give it a name such as `arcasa`. Your address becomes `https://arcasa.netlify.app` if that name is free.
- When asked for the publish directory, accept `public`.

To publish changes later, run `npx netlify deploy --prod` again.

### Option B: GitHub (updates itself on every push)

1. Upload the whole folder to a GitHub repository. Leave out `node_modules` and `.localdata`.
2. In Netlify: **Add new project → Import an existing project → GitHub**, then pick the repository.
3. Leave the build command empty. The publish directory is read from `netlify.toml`.
4. Click **Deploy**.

### Recommended setting

In Netlify, go to **Project configuration → Environment variables** and add `ARCASA_SECRET` with a long random value, at least 32 characters. This secret signs sign-in sessions. Without it, the app makes one and stores it for you, which is fine for testing. Changing it later signs everyone out.

### Check the backend is live

Open `https://YOUR-SITE.netlify.app/api/health`. You should see `{"ok":true,...}`.

## 3. Add it to your home screen

- **iPhone (Safari):** open your site, tap **Share**, then **Add to Home Screen**.
- **Android (Chrome):** open your site, tap the **⋮** menu, then **Install app** or **Add to Home screen**.
- **Windows or Mac (Chrome or Edge):** click the install icon at the right of the address bar.

It opens full screen with its own icon, and keeps working offline. Changes made offline sync when you reconnect.

## How it works

- **Accounts:** email and password. Passwords are hashed with scrypt, and sessions last 30 days.
- **Guest mode:** "Try it without an account" keeps homes on that device only. They move to the account when the user signs up.
- **Saving:** every change saves automatically. If the same home is edited on two devices, the newer saved version wins, and the other device is told and shows it.
- **Share links:** from the layout sheet, create a view-only link at `/share/...`. "Stop sharing" turns the link off.
- **PDF:** the layout sheet's **Print or save PDF** button uses the browser's print dialog. Choose "Save as PDF".

## The camera scanner (sandbox LiDAR demo)

New homes open the scanner first. You can also open it with **Add a room → Scan with camera**.

- **Open camera and start** asks for camera and motion access. Your real camera fills the screen, and a virtual sandbox room is drawn over it.
- **Turning your phone** looks around the room, using the motion sensors. On a computer, drag with the mouse or use the arrow keys.
- **What gets traced:** walls fill with a mesh as you point at them. Doors, windows and furniture get outlined and labelled, and the hints tell you which way to turn.
- **Finishing:** tap **Finish scan** once 55% is covered. You'll get the measurements, the list of furniture found, and an **Add room** button. The new room opens in 3D, where you can drag furniture across the floor.
- **Why the room is virtual:** browsers can't read the iPhone's LiDAR sensor. The iOS app will swap the sandbox for Apple RoomPlan and keep the same flow. The scanner code is in `public/js/scanner.js`.

The camera only works over **https**, so it works on your Netlify site but not on `http://` addresses on your local network. On iPhone, open the site in Safari and tap **Allow** for both the camera and motion prompts.

## API reference

All routes start with `/api`. Routes marked 🔒 need the header `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/health` | Check the server is up |
| GET | `/catalog?style=&cat=&maxPrice=` | Furniture list with filters |
| GET | `/catalog/{id}/similar` | Cheaper pieces of a similar size |
| POST | `/fit` | Check a room: `{ "room": {...} }` returns problems per piece |
| POST | `/auth/signup` | `{ email, password, name }` returns a token |
| POST | `/auth/login` | `{ email, password }` returns a token |
| GET 🔒 | `/me` | The signed-in user |
| GET 🔒 | `/homes` | Summaries of the user's homes |
| POST 🔒 | `/homes` | Create a home |
| GET / PUT / DELETE 🔒 | `/homes/{id}` | Read, update (send `version`), delete |
| POST / DELETE 🔒 | `/homes/{id}/share` | Turn the share link on or off |
| GET | `/share/{token}` | A shared home, read-only |

Rooms use centimetres, with (0,0) at the top-left corner of the plan. Walls are `N`, `S`, `E` and `W`.

## Not built yet

- Real LiDAR scanning. This needs the iOS app with Apple RoomPlan. The camera scanner uses virtual sandbox rooms.
- Real retailer catalog, prices and buy links. Replace `public/js/catalog.js` when you have feeds.
- Password reset by email, Arabic interface, AR view.

## About the earlier Python backend

Netlify doesn't run Python servers, so this backend is written in JavaScript to deploy in the same step as the app. The `arcasa-backend` FastAPI project on your computer still works for learning, but this one is what goes live.
