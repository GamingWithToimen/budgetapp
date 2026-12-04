import type { Transaction } from "./csv";
import { isSavings } from "./forecast";
import type { Item } from "./model";

/** Inzichten uit de opgehaalde bankgegevens (docs/superpowers/specs/2026-12-04-inzichten-design.md). */

const key = (name: string) => name.trim().toLowerCase();
const round = (n: number) => Math.round(n * 100) / 100;
const outgoing = (t: Transaction, excluded: Set<string>) => t.amount < 0 && t.currency === "EUR" && !isSavings(t) && !excluded.has(key(t.counterparty));
const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;

export interface Missing {
  name: string;
  /** Het laatste bedrag, positief. */
  amount: number;
  /** De dag van de laatste afschrijving. */
  day: number;
  /** In hoeveel maanden hij voorkwam. */
  months: number;
}

/**
 * Vaste afschrijvingen die niet in de lijst staan: dezelfde naam in ten minste twee maanden, met steeds ongeveer
 * hetzelfde bedrag (binnen 10 % van de mediaan). Boodschappen wisselen te veel en vallen dus af.
 */
export function missingRecurring(transactions: Transaction[], items: Item[], excluded: Set<string>, dismissed: Set<string>): Missing[] {
  const listed = new Set(items.map((i) => key(i.name)));
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    const k = key(t.counterparty);
    if (!outgoing(t, excluded) || listed.has(k) || dismissed.has(k)) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const found: Missing[] = [];
  for (const list of groups.values()) {
    const months = new Set(list.map((t) => t.date.slice(0, 7)));
    if (months.size < 2 || list.length > months.size + 1) continue;
    const amounts = list.map((t) => -t.amount).sort((a, b) => a - b);
    const median = amounts[Math.floor(amounts.length / 2)]!;
    if (amounts.some((a) => Math.abs(a - median) > median * 0.1)) continue;
    const last = [...list].sort((a, b) => b.date.localeCompare(a.date))[0]!;
    found.push({ name: last.counterparty, amount: round(-last.amount), day: Number(last.date.slice(8, 10)), months: months.size });
  }
  return found.sort((a, b) => b.amount - a.amount);
}

const LATER = /klarna|afterpay|riverty|\bin3\b|billink/i;
export const isLaterPayment = (t: Transaction) => LATER.test(`${t.counterparty} ${t.description}`);

/** Achteraf betalen (Klarna en dergelijke): per maand en de laatste betalingen. */
export function laterPayments(transactions: Transaction[]): { months: { month: string; total: number }[]; recent: { date: string; name: string; amount: number }[] } {
  const list = transactions.filter((t) => t.amount < 0 && isLaterPayment(t));
  const totals = new Map<string, number>();
  for (const t of list) totals.set(t.date.slice(0, 7), round((totals.get(t.date.slice(0, 7)) ?? 0) - t.amount));
  return {
    months: [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, total]) => ({ month, total })),
    recent: list
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10)
      .map((t) => ({ date: t.date, name: t.counterparty, amount: round(-t.amount) })),
  };
}

export type SpendCat = "groceries" | "fuel" | "games" | "shopping" | "food" | "later" | "other";
export const SPEND_CATS: readonly SpendCat[] = ["groceries", "fuel", "games", "shopping", "food", "later", "other"];
const RULES: [SpendCat, RegExp][] = [
  ["later", LATER],
  ["groceries", /jumbo|albert heijn|\bah\b|lidl|aldi|\bplus\b|coop|dirk|spar\b|vomar|hoogvliet|picnic|kiwi|rema|meny|extra\b/i],
  ["fuel", /argos|shell|\bbp\b|esso|tango|tinq|totalenergies|\btotal\b|tamoil|gulf|texaco|circle k|\buno-x\b/i],
  ["games", /google play|steam|valve|playstation|xbox|nintendo|epic games|riot|blizzard|sammelkarten|cardmarket/i],
  ["food", /thuisbezorgd|uber ?eats|deliveroo|mcdonald|burger king|kfc|domino|new york pizza|subway|foodora|wolt|restaurant|cafe/i],
  ["shopping", /amazon|bol\.com|coolblue|mediamarkt|zalando|action|hema|ikea|aliexpress|temu|shein/i],
];

/** Een categorie op naam; zonder treffer "other". */
export function categorize(t: Transaction): SpendCat {
  const text = `${t.counterparty} ${t.description}`;
  return RULES.find(([, re]) => re.test(text))?.[0] ?? "other";
}

export interface MonthSpending {
  month: string;
  /** De maand is niet helemaal gedekt (begin van de gegevens, of de lopende maand). */
  partial: boolean;
  total: number;
  byCat: Record<SpendCat, number>;
}

/** Uitgaven per kalendermaand en categorie, nieuwste eerst; zonder sparen en eigen rekeningen. */
export function spendingByCategory(transactions: Transaction[], since: string, today: string, excluded: Set<string>): MonthSpending[] {
  const out: MonthSpending[] = [];
  for (let m = today.slice(0, 7); m >= since.slice(0, 7); ) {
    const byCat = Object.fromEntries(SPEND_CATS.map((c) => [c, 0])) as Record<SpendCat, number>;
    for (const t of transactions) {
      if (t.date.slice(0, 7) !== m || !outgoing(t, excluded)) continue;
      const c = categorize(t);
      byCat[c] = round(byCat[c] - t.amount);
    }
    const [y, mo] = m.split("-").map(Number) as [number, number];
    const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
    out.push({ month: m, partial: since > `${m}-01` || today < last, total: round(Object.values(byCat).reduce((s, n) => s + n, 0)), byCat });
    m = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
  }
  return out;
}

/** Normale uitgaven per maand: alles behalve vaste lasten (op naam), sparen en eigen rekeningen, per 30,44 dagen. */
export function typicalMonthlySpending(transactions: Transaction[], since: string, today: string, items: Item[], excluded: Set<string>): number {
  const fixed = new Set(items.filter((i) => i.type === "cost").map((i) => key(i.name)));
  const sum = transactions.filter((t) => outgoing(t, excluded) && !fixed.has(key(t.counterparty)) && t.date >= since && t.date <= today).reduce((s, t) => s - t.amount, 0);
  const span = days(since, today);
  return span > 0 ? round((sum / span) * 30.44) : 0;
}

/** Volgende maand: wat er bij het salaris is, wat er aan het eind over is, en hoeveel van het salaris kan sparen. */
export function nextMonth({ leftAtPayday, salary, fixedPerMonth, typicalSpending }: { leftAtPayday: number; salary: number; fixedPerMonth: number; typicalSpending: number }) {
  const start = round(leftAtPayday + salary);
  return { start, end: round(start - fixedPerMonth - typicalSpending), canSave: Math.max(0, round(salary - fixedPerMonth - typicalSpending)) };
}
