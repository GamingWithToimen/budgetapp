import dotenv from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { createApp } from "./app";
import { callbackPort, startCallbackServer } from "./callback";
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

const dataDir = join(serverRoot, "data");
const redirectUrl = process.env.EB_REDIRECT_URL?.trim() || `http://localhost:${PORT}/api/callback`;
const app = createApp({ eb: loadEb(), storePath: join(dataDir, "sessions.json"), redirectUrl });

// Productie vereist https: dan ontvangt een kleine https-ingang de terugkeer van de bank.
const httpsPort = callbackPort(redirectUrl);
if (httpsPort) startCallbackServer(httpsPort, `http://localhost:${PORT}`, dataDir).catch((e) => console.error("https-ingang starten mislukt:", e));

// In productie serveert de server ook de gebouwde app.
const webDist = resolve(serverRoot, "..", "web", "dist");
if (existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(join(webDist, "index.html")));
}

app.listen(PORT, HOST, () => console.log(`Budgetapp draait op http://localhost:${PORT}`));
