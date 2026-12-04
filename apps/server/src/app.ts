import type { Transaction } from "@budget/core";
import { randomUUID } from "node:crypto";
import express, { type Express } from "express";
import { MAX_CONSENT_DAYS, SYNC_DAYS } from "./config";
import { EbError, type EbClient } from "./eb";
import { normalizeTx } from "./normalize";
import { createRateSource, type RateSource } from "./rate";
import { loadSessions, saveSessions, type Session } from "./store";

export interface AppDeps {
  /** Null als Enable Banking (nog) niet is ingesteld; de app werkt dan zonder bankkoppeling. */
  eb: EbClient | null;
  storePath: string;
  redirectUrl: string;
  now?: () => Date;
  /** Bron van de NOK→EUR-koers; standaard de ECB. */
  rate?: RateSource;
}

const DAY = 86_400_000;
const STATE_TTL = 15 * 60_000;
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function createApp({ eb, storePath, redirectUrl, now = () => new Date(), rate = createRateSource() }: AppDeps): Express {
  const app = express();
  const pending = new Map<string, { name: string; country: string; at: number }>();

  // Alleen verzoeken voor localhost: beschermt tegen DNS-rebinding vanaf andere websites.
  app.use((req, res, next) => {
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (!ALLOWED_HOSTS.has(host)) return void res.status(403).end();
    next();
  });
  // Alleen de eigen app mag iets laten doen (geen CSRF vanaf andere websites).
  app.use("/api", (req, res, next) => {
    if (req.method === "GET" || req.method === "HEAD") return next();
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "same-site" && site !== "none") return void res.status(403).end();
    const origin = req.headers.origin;
    if (origin) {
      let host = "";
      try {
        host = new URL(origin).hostname;
      } catch {
        /* ongeldig */
      }
      if (!ALLOWED_HOSTS.has(host)) return void res.status(403).end();
    }
    if (req.method === "POST" && !req.is("application/json")) return void res.status(415).end();
    next();
  });
  app.use(express.json({ limit: "10kb" }));

  app.get("/api/banks", (_req, res) => {
    const banks = loadSessions(storePath).map(({ key, name, country, validUntil, accountIds }) => ({ key, name, country, validUntil, accounts: accountIds.length }));
    res.json({ configured: eb !== null, banks: eb ? banks : [] });
  });

  // Dagkoers NOK→EUR van de ECB; werkt ook zonder bankkoppeling.
  app.get("/api/rate", async (_req, res) => {
    try {
      res.json({ ...(await rate.get()), source: "ECB" });
    } catch (e) {
      console.error("Koers ophalen mislukt:", e instanceof Error ? e.message : e);
      res.status(502).json({ error: "rate-unavailable" });
    }
  });

  // Alles hieronder heeft Enable Banking nodig.
  app.use("/api", (_req, res, next) => (eb ? next() : void res.status(503).json({ error: "not-configured" })));
  const client = eb as EbClient;

  app.get("/api/aspsps", async (req, res, next) => {
    try {
      const country = String(req.query.country ?? "");
      const list = await client.listAspsps(country);
      const filtered = country === "NO" ? list.filter((a) => /sparebank\s*1/i.test(a.name)) : list;
      res.json({ aspsps: filtered.map(({ name, country }) => ({ name, country })) });
    } catch (e) {
      next(e);
    }
  });

  app.post("/api/connect", async (req, res, next) => {
    const { name, country } = (req.body ?? {}) as { name?: unknown; country?: unknown };
    if (typeof name !== "string" || !name.trim() || (country !== "NL" && country !== "NO")) return void res.status(400).json({ error: "invalid-bank" });
    try {
      const aspsp = (await client.listAspsps(country)).find((a) => a.name === name);
      const days = Math.min(aspsp?.maxConsentDays ?? 90, MAX_CONSENT_DAYS);
      const state = randomUUID();
      for (const [k, v] of pending) if (now().getTime() - v.at > STATE_TTL) pending.delete(k);
      pending.set(state, { name, country, at: now().getTime() });
      const url = await client.startAuth({ name, country }, redirectUrl, state, new Date(now().getTime() + days * DAY));
      res.json({ url });
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/callback", async (req, res) => {
    const state = String(req.query.state ?? "");
    const code = req.query.code;
    const p = pending.get(state);
    pending.delete(state);
    if (!p || typeof code !== "string" || req.query.error || now().getTime() - p.at > STATE_TTL) return res.redirect("/?connectError=1");
    try {
      const s = await client.createSession(code);
      const key = `${p.country}:${p.name}`;
      const next: Session = { key, name: p.name, country: p.country, ...s };
      saveSessions(storePath, [...loadSessions(storePath).filter((x) => x.key !== key), next]);
      res.redirect(`/?connected=${encodeURIComponent(p.name)}`);
    } catch (e) {
      console.error("Koppelen mislukt:", e instanceof Error ? e.message : e);
      res.redirect("/?connectError=1");
    }
  });

  app.delete("/api/banks/:key", async (req, res) => {
    const all = loadSessions(storePath);
    const gone = all.find((s) => s.key === req.params.key);
    saveSessions(storePath, all.filter((s) => s.key !== req.params.key));
    if (gone) {
      try {
        await client.deleteSession(gone.sessionId);
      } catch (e) {
        // Al verlopen of ingetrokken: lokaal is hij in elk geval weg.
        console.warn("Intrekken bij de bank mislukt:", e instanceof Error ? e.message : e);
      }
    }
    res.status(204).end();
  });

  app.post("/api/sync", async (_req, res) => {
    const dateFrom = new Date(now().getTime() - SYNC_DAYS * DAY).toISOString().slice(0, 10);
    const transactions: Transaction[] = [];
    const balances: { bank: string; amount: number; currency: string }[] = [];
    const errors: { bank: string; error: "expired" | "failed" | "limit" }[] = [];
    for (const s of loadSessions(storePath)) {
      if (new Date(s.validUntil).getTime() <= now().getTime()) {
        errors.push({ bank: s.key, error: "expired" });
        continue;
      }
      try {
        for (const id of s.accountIds) {
          for (const raw of await client.transactions(id, dateFrom)) {
            const t = normalizeTx(raw);
            if (t) transactions.push(t);
          }
          // Het saldo is een extra: lukt het niet, dan komen de transacties toch.
          try {
            const b = await client.balance(id);
            if (b) balances.push({ bank: s.key, ...b });
          } catch (e) {
            console.warn(`Saldo ${s.key} ophalen mislukt:`, e instanceof Error ? e.message : e);
          }
        }
      } catch (e) {
        const expired = e instanceof EbError && (e.status === 401 || e.status === 403);
        if (!expired) console.error(`Sync ${s.key} mislukt:`, e instanceof Error ? e.message : e);
        // 429: de bank staat maar een paar automatische ophaalacties per dag toe.
        const limit = e instanceof EbError && e.status === 429;
        errors.push({ bank: s.key, error: expired ? "expired" : limit ? "limit" : "failed" });
      }
    }
    res.json({ transactions, balances, since: dateFrom, errors });
  });

  app.use("/api", (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("API-fout:", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "bank-error" });
  });

  return app;
}
