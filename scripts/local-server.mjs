// Run Arcasa on your own computer without Netlify: node scripts/local-server.mjs
// Serves the app on http://localhost:8888 and stores data as JSON files in ./.localdata
import { createServer } from "node:http";
import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { join, extname, dirname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/app.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");
const dataDir = join(root, ".localdata");
const PORT = Number(process.env.PORT || 8888);

const fileFor = (key) => join(dataDir, encodeURIComponent(key) + ".json");
const store = {
  async get(key) { try { return JSON.parse(await readFile(fileFor(key), "utf8")); } catch { return null; } },
  async setJSON(key, value) { await mkdir(dataDir, { recursive: true }); await writeFile(fileFor(key), JSON.stringify(value)); },
  async delete(key) { await rm(fileFor(key), { force: true }); },
  async list({ prefix = "" } = {}) {
    let names = [];
    try { names = await readdir(dataDir); } catch { /* no data yet */ }
    const keys = names.filter((n) => n.endsWith(".json")).map((n) => decodeURIComponent(n.slice(0, -5)));
    return { blobs: keys.filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
  },
};
// Reset emails aren't sent locally: the link is printed here instead.
const sendEmail = async ({ to, text }) => console.log(`\nPassword reset email for ${to}:\n${text}`);
const app = createApp({ store, sendEmail, siteUrl: `http://localhost:${PORT}`, getSecret: async () => process.env.ARCASA_SECRET || "local-dev-secret" });

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith("/api/")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const out = await app(new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
    return;
  }
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
  if (!path || path.startsWith("share") || path.startsWith("home/") || path === "reset") path = "index.html";
  const file = join(pub, path);
  if (!file.startsWith(pub)) { res.writeHead(403).end(); return; }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  }
}).listen(PORT, () => console.log(`Arcasa is running at http://localhost:${PORT}  (press Ctrl+C to stop)`));
