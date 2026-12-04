import { importPKCS8, SignJWT } from "jose";

const BASE = "https://api.enablebanking.com";

export class EbError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "EbError";
  }
}

/** JWT voor Enable Banking: RS256, kid = application id, 1 uur geldig. */
export async function makeJwt(appId: string, privateKeyPem: string, now = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await importPKCS8(privateKeyPem, "RS256");
  return new SignJWT({})
    .setProtectedHeader({ typ: "JWT", alg: "RS256", kid: appId })
    .setIssuer("enablebanking.com")
    .setAudience("api.enablebanking.com")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
}

export interface Aspsp {
  name: string;
  country: string;
  maxConsentDays: number;
}

export interface EbClient {
  listAspsps(country: string): Promise<Aspsp[]>;
  startAuth(aspsp: { name: string; country: string }, redirectUrl: string, state: string, validUntil: Date): Promise<string>;
  createSession(code: string): Promise<{ sessionId: string; accountIds: string[]; validUntil: string }>;
  transactions(accountId: string, dateFrom: string): Promise<unknown[]>;
  /** Saldo nu: het beschikbare saldo als de bank dat geeft, anders het geboekte. Null zonder saldo. */
  balance(accountId: string): Promise<{ amount: number; currency: string } | null>;
  /** Trekt de toestemming bij de bank in. */
  deleteSession(sessionId: string): Promise<void>;
}

/** Voorkeur van soorten saldo (ISO 20022): beschikbaar en verwacht vóór geboekt. */
const BALANCE_ORDER = ["ITAV", "CLAV", "XPCD", "ITBD", "CLBD"];

export function createEbClient(opts: { appId: string; keyPem: string; fetch?: typeof fetch; base?: string }): EbClient {
  const doFetch = opts.fetch ?? fetch;
  const base = opts.base ?? BASE;
  let cached: { token: string; until: number } | null = null;

  const token = async () => {
    const now = Math.floor(Date.now() / 1000);
    if (!cached || cached.until < now + 60) cached = { token: await makeJwt(opts.appId, opts.keyPem, now), until: now + 3600 };
    return cached.token;
  };

  const call = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
    const res = await doFetch(base + path, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (res.status === 204 || init.method === "DELETE") {
      if (!res.ok) throw new EbError(res.status, `Enable Banking ${res.status}`);
      return undefined as T;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new EbError(res.status, `Enable Banking ${res.status}: ${text.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  };

  return {
    async listAspsps(country) {
      const q = new URLSearchParams({ country, psu_type: "personal", service: "AIS" });
      const r = await call<{ aspsps: { name: string; country: string; maximum_consent_validity?: number }[] }>(`/aspsps?${q}`);
      return r.aspsps.map((a) => ({ name: a.name, country: a.country, maxConsentDays: Math.floor((a.maximum_consent_validity ?? 7776000) / 86400) }));
    },

    async startAuth(aspsp, redirectUrl, state, validUntil) {
      const r = await call<{ url: string }>("/auth", {
        method: "POST",
        body: { access: { valid_until: validUntil.toISOString() }, aspsp, state, redirect_url: redirectUrl, psu_type: "personal" },
      });
      return r.url;
    },

    async createSession(code) {
      const r = await call<{ session_id: string; accounts: { uid: string }[]; access: { valid_until: string } }>("/sessions", { method: "POST", body: { code } });
      return { sessionId: r.session_id, accountIds: r.accounts.map((a) => a.uid), validUntil: r.access.valid_until };
    },

    async deleteSession(sessionId) {
      await call<void>(`/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
    },

    async balance(accountId) {
      const r = await call<{ balances?: { balance_type?: string; balance_amount?: { amount?: string; currency?: string } }[] }>(
        `/accounts/${encodeURIComponent(accountId)}/balances`,
      );
      const list = (r.balances ?? []).filter((b) => Number.isFinite(Number(b.balance_amount?.amount)) && b.balance_amount?.currency);
      const rank = (t?: string) => (BALANCE_ORDER.indexOf(t ?? "") + BALANCE_ORDER.length + 1) % (BALANCE_ORDER.length + 1);
      const best = [...list].sort((a, b) => rank(a.balance_type) - rank(b.balance_type))[0];
      return best ? { amount: Number(best.balance_amount!.amount), currency: best.balance_amount!.currency! } : null;
    },

    async transactions(accountId, dateFrom) {
      const out: unknown[] = [];
      let key: string | null | undefined;
      do {
        const q = new URLSearchParams({ date_from: dateFrom });
        if (key) q.set("continuation_key", key);
        const r = await call<{ transactions: unknown[]; continuation_key?: string | null }>(`/accounts/${encodeURIComponent(accountId)}/transactions?${q}`);
        out.push(...r.transactions);
        key = r.continuation_key;
      } while (key);
      return out;
    },
  };
}
