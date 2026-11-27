import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { join } from "node:path";
import express, { type Express } from "express";
import { generate } from "selfsigned";
import { HOST } from "./config";

/**
 * Enable Banking accepteert in productie alleen https-redirects. Deze kleine https-ingang op
 * localhost ontvangt de terugkeer van de bank en stuurt die door naar de gewone app.
 */
export function createCallbackForwarder(appOrigin: string): Express {
  const app = express();
  app.use((req, res, next) => {
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (host !== "localhost" && host !== "127.0.0.1") return void res.status(403).end();
    next();
  });
  app.get("/api/callback", (req, res) => {
    const query = req.originalUrl.slice(req.path.length);
    res.redirect(`${appOrigin}/api/callback${query}`);
  });
  app.use((_req, res) => void res.status(404).end());
  return app;
}

/** Poort van een https://localhost-redirect, anders null. */
export function callbackPort(redirectUrl: string): number | null {
  try {
    const u = new URL(redirectUrl);
    if (u.protocol !== "https:" || (u.hostname !== "localhost" && u.hostname !== "127.0.0.1")) return null;
    return Number(u.port) || 443;
  } catch {
    return null;
  }
}

/** Start de https-ingang met een eenmalig aangemaakt, zelfondertekend certificaat voor localhost. */
export async function startCallbackServer(port: number, appOrigin: string, dataDir: string): Promise<void> {
  const keyPath = join(dataDir, "localhost-key.pem");
  const certPath = join(dataDir, "localhost-cert.pem");
  if (!existsSync(keyPath) || !existsSync(certPath)) {
    const pems = await generate([{ name: "commonName", value: "localhost" }], {
      keySize: 2048,
      algorithm: "sha256",
      notAfterDate: new Date(Date.now() + 5 * 365 * 86_400_000),
      extensions: [{ name: "subjectAltName", altNames: [{ type: 2, value: "localhost" }, { type: 7, ip: "127.0.0.1" }] }],
    });
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(keyPath, pems.private, { mode: 0o600 });
    writeFileSync(certPath, pems.cert);
  }
  const server = createServer({ key: readFileSync(keyPath), cert: readFileSync(certPath) }, createCallbackForwarder(appOrigin));
  await new Promise<void>((resolve) => server.listen(port, HOST, resolve));
  console.log(`Ingang voor de bank: https://localhost:${port}/api/callback`);
}
