// Netlify entry point. Every request to /api/* lands here.
import { getStore } from "@netlify/blobs";
import { createApp, ensureSecret } from "../../server/app.mjs";
import { mailerFromEnv } from "../../server/mail.mjs";

export default async (req) => {
  const store = getStore({ name: "arcasa", consistency: "strong" });
  const app = createApp({
    store,
    getSecret: async () => process.env.ARCASA_SECRET || ensureSecret(store),
    sendEmail: mailerFromEnv(),
    // Netlify sets URL to the site's main address. Reset links always point there, never at a guessed host.
    siteUrl: process.env.ARCASA_SITE_URL || process.env.URL || "https://arcasa-app.netlify.app",
  });
  return app(req);
};

export const config = { path: "/api/*" };
