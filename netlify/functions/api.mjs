// Netlify entry point. Every request to /api/* lands here.
import { getStore } from "@netlify/blobs";
import { createApp, ensureSecret } from "../../server/app.mjs";

export default async (req) => {
  const store = getStore({ name: "arcasa", consistency: "strong" });
  const app = createApp({
    store,
    getSecret: async () => process.env.ARCASA_SECRET || ensureSecret(store),
  });
  return app(req);
};

export const config = { path: "/api/*" };
