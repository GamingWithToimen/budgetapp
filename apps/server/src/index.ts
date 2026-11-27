import dotenv from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app";
import { HOST, PORT } from "./config";
import { createEbClient } from "./eb";

const here = dirname(fileURLToPath(import.meta.url));
const serverRoot = resolve(here, "..");
// .env staat in apps/server, ongeacht vanuit welke map de app gestart wordt.
dotenv.config({ path: join(serverRoot, ".env"), quiet: true });

function loadEb() {
  const appId = process.env.EB_APP_ID?.trim();
  const keyPath = resolve(serverRoot, process.env.EB_KEY_PATH?.trim() || "enablebanking.pem");
  if (!appId || !existsSync(keyPath)) {
    console.warn("Enable Banking is niet ingesteld (EB_APP_ID / EB_KEY_PATH in apps/server/.env). Bankkoppeling staat uit.");
    return null;
  }
  return createEbClient({ appId, keyPem: readFileSync(keyPath, "utf8") });
}

const app = createApp({
  eb: loadEb(),
  storePath: join(serverRoot, "data", "sessions.json"),
  redirectUrl: process.env.EB_REDIRECT_URL?.trim() || `http://localhost:${PORT}/api/callback`,
});

// In productie serveert de server ook de gebouwde app.
const webDist = resolve(serverRoot, "..", "web", "dist");
if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(join(webDist, "index.html")));
}

app.listen(PORT, HOST, () => console.log(`Budgetapp draait op http://localhost:${PORT}`));
