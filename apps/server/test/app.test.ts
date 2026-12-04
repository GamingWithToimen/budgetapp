import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createApp } from "../src/app";
import { EbError, type EbClient } from "../src/eb";
import { HOST, PORT } from "../src/config";
import type { Session } from "../src/store";

const NOW = new Date("2026-11-28T12:00:00Z");
let dir: string;
let storePath: string;
let eb: { [K in keyof EbClient]: ReturnType<typeof vi.fn> };

const tx = (name: string, amount: string) => ({
  booking_date: "2026-11-01", status: "BOOK", credit_debit_indicator: "DBIT", transaction_amount: { amount, currency: "EUR" }, creditor: { name },
});
const session = (p: Partial<Session>): Session => ({
  key: "NL:Rabobank", name: "Rabobank", country: "NL", sessionId: "s", accountIds: ["acc"], validUntil: "2027-05-01T00:00:00Z", ...p,
});
const make = () => createApp({ eb: eb as unknown as EbClient, storePath, redirectUrl: "http://localhost:5174/api/callback", now: () => NOW });
const saved = (): Session[] => JSON.parse(readFileSync(storePath, "utf8"));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "budget-"));
  storePath = join(dir, "sessions.json");
  eb = {
    listAspsps: vi.fn(async () => [{ name: "Rabobank", country: "NL", maxConsentDays: 180 }]),
    startAuth: vi.fn(async () => "https://bank/login"),
    createSession: vi.fn(async () => ({ sessionId: "sess", accountIds: ["u1"], validUntil: "2027-05-27T12:00:00Z" })),
    transactions: vi.fn(async () => [tx("Netflix", "10.99")]),
    balance: vi.fn(async () => ({ amount: 1234.56, currency: "EUR" })),
    deleteSession: vi.fn(async () => undefined),
  };
});

describe("config", () => {
  test("luistert alleen op localhost", () => {
    expect(HOST).toBe("127.0.0.1");
    expect(PORT).toBe(5174);
  });
});

describe("koppelen", () => {
  test("connect geeft de bank-URL en vraagt maximaal 180 dagen", async () => {
    const res = await request(make()).post("/api/connect").send({ name: "Rabobank", country: "NL" });
    expect(res.body).toEqual({ url: "https://bank/login" });
    const [aspsp, redirect, state, validUntil] = eb.startAuth.mock.calls[0]!;
    expect(aspsp).toEqual({ name: "Rabobank", country: "NL" });
    expect(redirect).toBe("http://localhost:5174/api/callback");
    expect(state).toMatch(/^[0-9a-f-]{36}$/);
    expect((validUntil as Date).toISOString()).toBe("2027-05-27T12:00:00.000Z");
  });

  test("connect zonder geldige bank geeft 400", async () => {
    expect((await request(make()).post("/api/connect").send({ name: "", country: "XX" })).status).toBe(400);
  });

  test("callback met onbekende state geeft connectError en slaat niets op", async () => {
    const res = await request(make()).get("/api/callback?code=c&state=onbekend");
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/?connectError=1");
    expect(eb.createSession).not.toHaveBeenCalled();
  });

  test("callback met geldige state slaat de sessie op", async () => {
    const app = make();
    await request(app).post("/api/connect").send({ name: "Rabobank", country: "NL" });
    const state = eb.startAuth.mock.calls[0]![2] as string;
    const res = await request(app).get(`/api/callback?code=c&state=${state}`);
    expect(res.headers.location).toBe("/?connected=Rabobank");
    expect(saved()).toEqual([{ key: "NL:Rabobank", name: "Rabobank", country: "NL", sessionId: "sess", accountIds: ["u1"], validUntil: "2027-05-27T12:00:00Z" }]);
    // state is eenmalig
    expect((await request(app).get(`/api/callback?code=c&state=${state}`)).headers.location).toBe("/?connectError=1");
  });

  test("opnieuw koppelen vervangt de sessie met dezelfde key", async () => {
    writeFileSync(storePath, JSON.stringify([session({ sessionId: "oud" })]));
    const app = make();
    await request(app).post("/api/connect").send({ name: "Rabobank", country: "NL" });
    await request(app).get(`/api/callback?code=c&state=${eb.startAuth.mock.calls[0]![2]}`);
    expect(saved().map((s) => s.sessionId)).toEqual(["sess"]);
  });

  test("bank weigert (error in callback) geeft connectError", async () => {
    const res = await request(make()).get("/api/callback?error=access_denied&state=x");
    expect(res.headers.location).toBe("/?connectError=1");
  });
});

describe("banken", () => {
  test("lijst met status, zonder sessie-id", async () => {
    writeFileSync(storePath, JSON.stringify([session({})]));
    const res = await request(make()).get("/api/banks");
    expect(res.body).toEqual({ configured: true, banks: [{ key: "NL:Rabobank", name: "Rabobank", country: "NL", validUntil: "2027-05-01T00:00:00Z", accounts: 1 }] });
  });

  test("aspsps voor NO alleen SpareBank 1", async () => {
    eb.listAspsps.mockResolvedValue([
      { name: "DNB", country: "NO", maxConsentDays: 90 },
      { name: "SpareBank 1 Østlandet", country: "NO", maxConsentDays: 180 },
    ]);
    const res = await request(make()).get("/api/aspsps?country=NO");
    expect(res.body).toEqual({ aspsps: [{ name: "SpareBank 1 Østlandet", country: "NO" }] });
  });

  test("ontkoppelen verwijdert de sessie", async () => {
    writeFileSync(storePath, JSON.stringify([session({})]));
    const res = await request(make()).delete(`/api/banks/${encodeURIComponent("NL:Rabobank")}`);
    expect(res.status).toBe(204);
    expect(saved()).toEqual([]);
    expect(eb.deleteSession).toHaveBeenCalledWith("s");
  });

  test("ontkoppelen verwijdert lokaal ook als intrekken bij de bank mislukt", async () => {
    writeFileSync(storePath, JSON.stringify([session({})]));
    eb.deleteSession.mockRejectedValue(new EbError(404, "weg"));
    const res = await request(make()).delete(`/api/banks/${encodeURIComponent("NL:Rabobank")}`);
    expect(res.status).toBe(204);
    expect(saved()).toEqual([]);
  });

  test("zonder Enable Banking-configuratie", async () => {
    const app = createApp({ eb: null, storePath, redirectUrl: "x", now: () => NOW });
    expect((await request(app).get("/api/banks")).body).toEqual({ configured: false, banks: [] });
    expect((await request(app).post("/api/sync").set("Content-Type", "application/json").send("{}")).status).toBe(503);
  });
});

describe("sync", () => {
  test("haalt 90 dagen op en normaliseert", async () => {
    writeFileSync(storePath, JSON.stringify([session({})]));
    const res = await request(make()).post("/api/sync").set("Content-Type", "application/json").send("{}");
    expect(eb.transactions).toHaveBeenCalledWith("acc", "2026-08-30");
    expect(res.body).toEqual({
      transactions: [{ date: "2026-11-01", amount: -10.99, currency: "EUR", counterparty: "Netflix", description: "", source: "bank" }],
      balances: [{ bank: "NL:Rabobank", amount: 1234.56, currency: "EUR" }],
      since: "2026-08-30",
      errors: [],
    });
  });

  test("verlopen bank geeft expired, andere bank levert wel transacties", async () => {
    writeFileSync(storePath, JSON.stringify([
      session({ key: "NL:Rabobank", validUntil: "2026-11-01T00:00:00Z" }),
      session({ key: "NO:SpareBank 1", name: "SpareBank 1", country: "NO", accountIds: ["sb"] }),
    ]));
    const res = await request(make()).post("/api/sync").set("Content-Type", "application/json").send("{}");
    expect(res.body.errors).toEqual([{ bank: "NL:Rabobank", error: "expired" }]);
    expect(res.body.transactions).toHaveLength(1);
    expect(eb.transactions).toHaveBeenCalledTimes(1);
  });

  test("lukt het saldo niet, dan komen de transacties toch", async () => {
    writeFileSync(storePath, JSON.stringify([session({})]));
    eb.balance.mockRejectedValue(new Error("netwerk"));
    const res = await request(make()).post("/api/sync").set("Content-Type", "application/json").send("{}");
    expect(res.body.transactions).toHaveLength(1);
    expect(res.body.balances).toEqual([]);
    expect(res.body.errors).toEqual([]);
  });

  test("429 van de bank geeft limit (te vaak opgehaald vandaag)", async () => {
    writeFileSync(storePath, JSON.stringify([session({})]));
    eb.transactions.mockRejectedValue(new EbError(429, "ASPSP_RATE_LIMIT_EXCEEDED"));
    const res = await request(make()).post("/api/sync").set("Content-Type", "application/json").send("{}");
    expect(res.body.errors).toEqual([{ bank: "NL:Rabobank", error: "limit" }]);
  });

  test("401 van de bank geeft expired, andere fout geeft failed", async () => {
    writeFileSync(storePath, JSON.stringify([session({ key: "A", accountIds: ["a"] }), session({ key: "B", accountIds: ["b"] })]));
    eb.transactions.mockImplementation(async (id: string) => {
      throw id === "a" ? new EbError(401, "x") : new Error("netwerk");
    });
    const res = await request(make()).post("/api/sync").set("Content-Type", "application/json").send("{}");
    expect(res.body.errors).toEqual([{ bank: "A", error: "expired" }, { bank: "B", error: "failed" }]);
  });
});

describe("beveiliging", () => {
  test("weigert sync vanaf een andere website (Origin)", async () => {
    const res = await request(make()).post("/api/sync").set("Origin", "https://evil.example").set("Content-Type", "application/json").send("{}");
    expect(res.status).toBe(403);
    expect(eb.transactions).not.toHaveBeenCalled();
  });

  test("weigert cross-site verzoek (Sec-Fetch-Site)", async () => {
    const res = await request(make()).post("/api/sync").set("Sec-Fetch-Site", "cross-site").set("Content-Type", "application/json").send("{}");
    expect(res.status).toBe(403);
  });

  test("weigert POST zonder JSON (formulier vanaf andere site)", async () => {
    const res = await request(make()).post("/api/sync").set("Content-Type", "text/plain").send("x");
    expect(res.status).toBe(415);
  });

  test("staat POST vanaf de eigen app toe", async () => {
    const res = await request(make()).post("/api/sync").set("Origin", "http://localhost:5173").set("Sec-Fetch-Site", "same-site").set("Content-Type", "application/json").send("{}");
    expect(res.status).toBe(200);
  });

  test("weigert verzoeken met een vreemde Host-header", async () => {
    const res = await request(make()).get("/api/banks").set("Host", "evil.example:5174");
    expect(res.status).toBe(403);
  });
});
