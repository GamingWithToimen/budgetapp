import type { Transaction } from "@budget/core";

interface Party {
  name?: string | null;
}
interface RawTx {
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  status?: string;
  credit_debit_indicator?: string;
  transaction_amount?: { amount?: string; currency?: string };
  creditor?: Party | null;
  debtor?: Party | null;
  remittance_information?: string[] | null;
}

/** Zet een Enable Banking-transactie om naar het gedeelde formaat. Null = overslaan. */
export function normalizeTx(input: unknown): Transaction | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as RawTx;
  if (raw.status && raw.status !== "BOOK") return null;

  const currency = raw.transaction_amount?.currency;
  if (currency !== "EUR" && currency !== "NOK") return null;
  const value = Number(raw.transaction_amount?.amount);
  if (!Number.isFinite(value) || value === 0) return null;

  const debit = raw.credit_debit_indicator === "DBIT";
  const party = debit ? raw.creditor : raw.debtor;
  const description = (raw.remittance_information ?? []).join(" ").trim();
  const counterparty = (party?.name?.trim() || description).slice(0, 100);
  const date = raw.booking_date || raw.value_date || raw.transaction_date || "";
  if (!counterparty || !date) return null;

  return { date, amount: debit ? -Math.abs(value) : Math.abs(value), currency, counterparty, description, source: "bank" };
}
