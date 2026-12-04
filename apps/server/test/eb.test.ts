import { exportPKCS8, generateKeyPair, jwtVerify, decodeProtectedHeader } from "jose";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { createEbClient, EbError, makeJwt } from "../src/eb";

let pem: string;
let publicKey: CryptoKey;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  pem = await exportPKCS8(pair.privateKey);
  publicKey = pair.publicKey;
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("makeJwt", () => {
  test("is verifieerbaar en heeft kid, iss, aud en 1 uur geldigheid", async () => {
    const token = await makeJwt("app-123", pem, 1_800_000_000);
    expect(decodeProtectedHeader(token)).toEqual({ typ: "JWT", alg: "RS256", kid: "app-123" });
    const { payload } = await jwtVerify(token, publicKey, { currentDate: new Date(1_800_000_000_000) });
    expect(payload).toMatchObject({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: 1_800_000_000, exp: 1_800_003_600 });
  });
});

describe("EbClient", () => {
  test("stuurt Bearer-token naar de juiste basis-URL", async () => {
    const fetch = vi.fn(async () => json({ aspsps: [{ name: "SpareBank 1 SR-Bank", country: "NO", maximum_consent_validity: 15552000 }] }));
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch });
    expect(await eb.listAspsps("NO")).toEqual([{ name: "SpareBank 1 SR-Bank", country: "NO", maxConsentDays: 180 }]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.enablebanking.com/aspsps?country=NO&psu_type=personal&service=AIS");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer ey/);
  });

  test("startAuth stuurt access, aspsp, state en redirect", async () => {
    const fetch = vi.fn(async () => json({ url: "https://bank/login" }));
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch });
    const url = await eb.startAuth({ name: "Rabobank", country: "NL" }, "http://localhost:5174/api/callback", "s1", new Date("2027-05-01T00:00:00Z"));
    expect(url).toBe("https://bank/login");
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      access: { valid_until: "2027-05-01T00:00:00.000Z" },
      aspsp: { name: "Rabobank", country: "NL" },
      state: "s1",
      redirect_url: "http://localhost:5174/api/callback",
      psu_type: "personal",
    });
  });

  test("createSession geeft session id, account-uids en geldigheid", async () => {
    const fetch = vi.fn(async () => json({ session_id: "sess", accounts: [{ uid: "u1" }, { uid: "u2" }], access: { valid_until: "2027-05-01T00:00:00Z" } }));
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch });
    expect(await eb.createSession("code")).toEqual({ sessionId: "sess", accountIds: ["u1", "u2"], validUntil: "2027-05-01T00:00:00Z" });
  });

  test("transactions volgt continuation_key", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ transactions: [{ a: 1 }, { a: 2 }], continuation_key: "next" }))
      .mockResolvedValueOnce(json({ transactions: [{ a: 3 }], continuation_key: null }));
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch });
    expect(await eb.transactions("u 1", "2026-09-01")).toHaveLength(3);
    expect(fetch.mock.calls[0]?.[0]).toBe("https://api.enablebanking.com/accounts/u%201/transactions?date_from=2026-09-01");
    expect(fetch.mock.calls[1]?.[0]).toBe("https://api.enablebanking.com/accounts/u%201/transactions?date_from=2026-09-01&continuation_key=next");
  });

  test("balance kiest het beschikbare saldo boven het geboekte", async () => {
    const fetch = vi.fn(async () =>
      json({
        balances: [
          { balance_type: "CLBD", balance_amount: { amount: "900.00", currency: "EUR" } },
          { balance_type: "ITAV", balance_amount: { amount: "1234.56", currency: "EUR" } },
        ],
      }),
    );
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch });
    expect(await eb.balance("u 1")).toEqual({ amount: 1234.56, currency: "EUR" });
    expect((fetch.mock.calls[0] as unknown[])[0]).toBe("https://api.enablebanking.com/accounts/u%201/balances");
  });

  test("balance met een onbekend soort saldo neemt het eerste; zonder saldo null", async () => {
    const one = vi.fn(async () => json({ balances: [{ balance_type: "OTHR", balance_amount: { amount: "-5", currency: "NOK" } }] }));
    expect(await createEbClient({ appId: "a", keyPem: pem, fetch: one }).balance("u")).toEqual({ amount: -5, currency: "NOK" });
    const none = vi.fn(async () => json({ balances: [] }));
    expect(await createEbClient({ appId: "a", keyPem: pem, fetch: none }).balance("u")).toBeNull();
  });

  test("deleteSession roept DELETE /sessions/{id} aan", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch });
    await eb.deleteSession("sess 1");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.enablebanking.com/sessions/sess%201");
    expect(init.method).toBe("DELETE");
  });

  test("http-fout wordt EbError met status", async () => {
    const eb = createEbClient({ appId: "a", keyPem: pem, fetch: vi.fn(async () => json({ error: "EXPIRED_SESSION" }, 401)) });
    await expect(eb.transactions("u", "2026-09-01")).rejects.toMatchObject({ status: 401 });
    await expect(eb.transactions("u", "2026-09-01")).rejects.toBeInstanceOf(EbError);
  });
});
