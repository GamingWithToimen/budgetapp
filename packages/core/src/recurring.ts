import type { Transaction } from "./csv";
import { uid, type Currency, type Item, type ItemType } from "./model";

export interface Candidate {
  type: ItemType;
  name: string;
  /** Altijd positief; het type zegt of het een uitgave of inkomst is. */
  amount: number;
  currency: Currency;
  /** Datum van de laatste transactie, YYYY-MM-DD. */
  date: string;
  count: number;
}

export interface Pick {
  candidate: Candidate;
  /** Id van de regel die wordt bijgewerkt; null = nieuwe regel. */
  targetId: string | null;
}

/** Groepeert transacties per type + naam. Per groep het bedrag en de datum van de laatste. */
export function groupRecurring(tx: Transaction[]): Candidate[] {
  const found = new Map<string, Candidate>();
  for (const t of tx) {
    const name = t.counterparty.trim();
    if (!name || !t.amount) continue;
    const type: ItemType = t.amount < 0 ? "cost" : "income";
    const key = `${type}|${name.toLowerCase()}`;
    const old = found.get(key);
    const count = (old?.count ?? 0) + 1;
    if (!old || t.date >= old.date) {
      found.set(key, { type, name, amount: Math.abs(t.amount), currency: t.currency, date: t.date, count });
    } else {
      old.count = count;
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Bestaande regel met hetzelfde type en dezelfde naam (hoofdletterongevoelig). */
export function suggestTarget(items: Item[], c: Candidate): string | null {
  const name = c.name.toLowerCase();
  return items.find((i) => i.type === c.type && i.name.toLowerCase() === name)?.id ?? null;
}

const dayOf = (date: string): number | null => {
  const d = Number(date.slice(8, 10));
  return Number.isInteger(d) && d >= 1 && d <= 31 ? d : null;
};

/** Neemt de gekozen kandidaten over. Geeft een nieuwe lijst terug; de invoer blijft ongewijzigd. */
export function applyPicks(items: Item[], picks: Pick[]): Item[] {
  const next = items.map((i) => ({ ...i }));
  for (const { candidate: c, targetId } of picks) {
    const day = dayOf(c.date);
    const old = targetId ? next.find((i) => i.id === targetId) : undefined;
    if (old) {
      old.amount = c.amount;
      old.day = day;
      old.currency = c.currency;
    } else {
      next.push({ id: uid(), type: c.type, name: c.name.slice(0, 100), amount: c.amount, day, freq: "m", cat: "Overig", currency: c.currency });
    }
  }
  return next;
}
