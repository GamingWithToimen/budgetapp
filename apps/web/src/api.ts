import type { Transaction } from "@budget/core";

export interface BankStatus {
  key: string;
  name: string;
  country: "NL" | "NO";
  validUntil: string;
  accounts: number;
}
export interface Balance {
  bank: string;
  amount: number;
  currency: string;
}
export interface SyncResult {
  transactions: Transaction[];
  balances: Balance[];
  /** De eerste dag die de transacties dekken. */
  since: string;
  errors: { bank: string; error: "expired" | "failed" | "limit" }[];
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const getBanks = () => call<{ configured: boolean; banks: BankStatus[] }>("/api/banks");
export const getAspsps = (country: "NL" | "NO") =>
  call<{ aspsps: { name: string; country: string }[] }>(`/api/aspsps?country=${country}`).then((r) => r.aspsps);
export const disconnect = (key: string) => call<void>(`/api/banks/${encodeURIComponent(key)}`, { method: "DELETE" });
export const getRate = () => call<{ nokEur: number; date: string; source: "ECB" }>("/api/rate");
export const sync = () => call<SyncResult>("/api/sync", post({}));

/** Vraagt de bank-URL op en stuurt de gebruiker daarheen om in te loggen. */
export async function connect(name: string, country: "NL" | "NO"): Promise<void> {
  const { url } = await call<{ url: string }>("/api/connect", post({ name, country }));
  window.location.assign(url);
}
