import { parseAmount, type Currency } from "./model";

export interface Transaction {
  /** YYYY-MM-DD */
  date: string;
  /** Negatief = uitgave, positief = inkomst. */
  amount: number;
  currency: Currency;
  counterparty: string;
  description: string;
  source: "rabobank-csv" | "sparebank1-csv" | "bank";
}

/** Leest een bestand als UTF-8; valt terug op windows-1252 (oude Rabobank-exports). Haalt de BOM weg. */
export function decodeCsv(buf: ArrayBuffer): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    text = new TextDecoder("windows-1252").decode(buf);
  }
  return text.replace(/^﻿/, "");
}

/** Eenvoudige CSV-parser; kiest ; of , als scheidingsteken op basis van de eerste regel. */
export function parseCsv(text: string): string[][] {
  const first = text.split(/\r?\n/)[0] ?? "";
  const sep = first.split(";").length > first.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

const toCurrency = (v: string | undefined): Currency | null => {
  const c = (v ?? "EUR").trim().toUpperCase() || "EUR";
  return c === "EUR" || c === "NOK" ? c : null;
};

/** Herkent het bankformaat aan de kolomkoppen. Geeft null bij een onbekend formaat. */
export function csvToTransactions(text: string): Transaction[] | null {
  const [head, ...rows] = parseCsv(text);
  if (!head) return null;
  const col = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name);

  // Rabobank
  const D = col("datum"), A = col("bedrag"), N = col("naam tegenpartij"), O = col("omschrijving-1"), M = col("munt");
  if (D >= 0 && A >= 0 && N >= 0) {
    const out: Transaction[] = [];
    for (const r of rows) {
      const raw = (r[A] ?? "").replace(/[+\s]/g, "");
      const neg = raw.startsWith("-");
      const amount = parseAmount(raw.replace("-", ""));
      const description = O >= 0 ? (r[O] ?? "").trim() : "";
      const counterparty = ((r[N] ?? "").trim() || description).slice(0, 100);
      const currency = toCurrency(M >= 0 ? r[M] : undefined);
      if (!counterparty || !amount || !currency) continue;
      out.push({ date: (r[D] ?? "").trim(), amount: neg ? -amount : amount, currency, counterparty, description, source: "rabobank-csv" });
    }
    return out;
  }

  // TODO(sparebank1-csv): voorbeeldbestand van de gebruiker nodig om het formaat te herkennen.
  return null;
}
