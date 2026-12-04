import type { Transaction } from "./csv";
import type { Item } from "./model";

/** Datums als "YYYY-MM-DD", gerekend in UTC zodat zomer-/wintertijd niet meetelt. */
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
};
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
/** Zelfde dag n maanden verder (of terug); bestaat die dag niet, dan de laatste dag van die maand. */
const addMonths = (iso: string, n: number) => {
  const d = toDate(iso);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  target.setUTCDate(Math.min(d.getUTCDate(), daysIn(target.getUTCFullYear(), target.getUTCMonth())));
  return toIso(target);
};
const dayOfMonth = (iso: string) => Number(iso.slice(8, 10));

const SAVINGS = /spaar|sparen|savings|sparing/i;
const SALARY_MIN = 500;
/** Zoveel eerdere maanden vergelijken we (de bank geeft 90 dagen terug). */
const MONTHS_BACK = 3;

/** Overboeking naar of van sparen: telt nooit mee als uitgave of salaris. */
export const isSavings = (t: Transaction) => SAVINGS.test(`${t.counterparty} ${t.description}`);

const key = (name: string) => name.trim().toLowerCase();
const skip = (t: Transaction, excluded: Set<string>) => isSavings(t) || excluded.has(key(t.counterparty));

export interface Payday {
  /** De verwachte datum van het volgende salaris. */
  date: string;
  from: string;
  /** Het laatst ontvangen bedrag. */
  amount: number;
}

/**
 * Het volgende salaris: de afzender die in ten minste twee maanden ≥ € 500 overmaakte (grootste totaal), op dezelfde
 * dag als de laatste keer. Valt die in het weekend, dan de vrijdag ervoor.
 */
export function nextPayday(transactions: Transaction[], today: string, excluded: Set<string>): Payday | null {
  const groups = new Map<string, { months: Set<string>; total: number; last: Transaction }>();
  for (const t of transactions) {
    if (t.currency !== "EUR" || t.amount < SALARY_MIN || skip(t, excluded)) continue;
    const g = groups.get(key(t.counterparty)) ?? { months: new Set<string>(), total: 0, last: t };
    g.months.add(t.date.slice(0, 7));
    g.total += t.amount;
    if (t.date >= g.last.date) g.last = t;
    groups.set(key(t.counterparty), g);
  }
  const salary = [...groups.values()].filter((g) => g.months.size >= 2).sort((a, b) => b.total - a.total)[0];
  if (!salary) return null;

  const receivedThisMonth = transactions.some(
    (t) => key(t.counterparty) === key(salary.last.counterparty) && t.amount >= SALARY_MIN && t.date.slice(0, 7) === today.slice(0, 7) && t.date <= today,
  );
  const month = receivedThisMonth ? addMonths(`${today.slice(0, 7)}-01`, 1) : `${today.slice(0, 7)}-01`;
  const [y, m] = month.split("-").map(Number) as [number, number];
  let date = `${month.slice(0, 8)}${String(Math.min(dayOfMonth(salary.last.date), daysIn(y, m - 1))).padStart(2, "0")}`;
  const weekday = toDate(date).getUTCDay();
  if (weekday === 6) date = addDays(date, -1);
  if (weekday === 0) date = addDays(date, -2);
  // Te laat (nog niet binnen, dag al voorbij): verwacht het elk moment.
  if (date <= today) date = addDays(today, 1);
  return { date, from: salary.last.counterparty, amount: salary.last.amount };
}

export interface FixedDue {
  name: string;
  /** De dag van de maand; null bij per week (die tellen per volle week, los van de dag). */
  day: number | null;
  /** Bij per week: hoeveel volle weken er in de periode vallen. */
  weeks?: number;
  /** In euro. */
  amount: number;
}

export interface Forecast {
  payday: Payday | null;
  /** Van morgen tot en met de dag vóór het salaris. */
  period: { from: string; to: string } | null;
  fixed: FixedDue[];
  fixedTotal: number;
  /** Geschatte overige uitgaven in de periode, in euro. */
  variable: number;
  /** Hoeveel eerdere maanden de schatting dragen. */
  months: number;
  balance: number | null;
  /** Saldo − vaste lasten − overige uitgaven; null zonder saldo of salaris. */
  left: number | null;
}

export interface ForecastInput {
  transactions: Transaction[];
  /** De eerste dag die de opgehaalde transacties dekken. */
  since: string;
  /** Saldo nu in euro; null als de bank het niet gaf. */
  balance: number | null;
  items: Item[];
  nokEur: number | null;
  today: string;
  /** Namen (kleine letters) van eigen rekeningen die niet meetellen. */
  excluded: Set<string>;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Wat er over is tot het salaris (docs/superpowers/specs/2026-12-04-tot-salaris-design.md). */
export function forecastToPayday({ transactions, since, balance, items, nokEur, today, excluded }: ForecastInput): Forecast {
  const payday = nextPayday(transactions, today, excluded);
  const empty: Forecast = { payday, period: null, fixed: [], fixedTotal: 0, variable: 0, months: 0, balance, left: null };
  if (!payday) return empty;
  const from = addDays(today, 1);
  const to = addDays(payday.date, -1);
  if (to < from) return { ...empty, period: { from, to: from }, left: balance };

  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const rateOk = nokEur !== null && Number.isFinite(nokEur) && nokEur > 0;
  const eur = (i: Item) => (i.currency === "NOK" ? (rateOk ? (i.amount as number) * (nokEur as number) : null) : (i.amount as number));

  // Vaste lasten met een vaste plek in de periode.
  const fixed: FixedDue[] = [];
  const named = new Set<string>();
  for (const i of items) {
    if (i.type !== "cost" || i.amount === null) continue;
    const amount = eur(i);
    if (i.freq === "m" || i.freq === "v" || i.freq === "w") named.add(key(i.name));
    if (amount === null) continue;
    if (i.freq === "w") {
      const weeks = Math.floor(days.length / 7);
      if (weeks > 0) fixed.push({ name: i.name, day: null, weeks, amount: round(amount * weeks) });
    } else if ((i.freq === "m" || i.freq === "v") && i.day !== null) {
      const hits = days.filter((d) => {
        const [y, m] = d.split("-").map(Number) as [number, number];
        return dayOfMonth(d) === Math.min(i.day as number, daysIn(y, m - 1));
      }).length;
      if (hits > 0) fixed.push({ name: i.name, day: i.day, amount: round(amount * hits) });
    }
  }
  fixed.sort((a, b) => (a.day ?? 99) - (b.day ?? 99));
  const fixedTotal = round(fixed.reduce((s, f) => s + f.amount, 0));

  // Overige uitgaven: dezelfde dagen in eerdere maanden, alleen maanden die de gegevens helemaal dekken.
  const sums: number[] = [];
  for (let k = 1; k <= MONTHS_BACK; k++) {
    const start = addMonths(from, -k);
    const end = addMonths(to, -k);
    if (start < since) continue;
    let sum = 0;
    for (const t of transactions) {
      if (t.amount >= 0 || t.date < start || t.date > end || skip(t, excluded) || named.has(key(t.counterparty))) continue;
      if (t.currency === "NOK" && !rateOk) continue;
      sum += -t.amount * (t.currency === "NOK" ? (nokEur as number) : 1);
    }
    sums.push(sum);
  }
  const variable = sums.length ? round(sums.reduce((s, n) => s + n, 0) / sums.length) : 0;

  return {
    payday,
    period: { from, to },
    fixed,
    fixedTotal,
    variable,
    months: sums.length,
    balance,
    left: balance === null ? null : round(balance - fixedTotal - variable),
  };
}

/** Namen met de grootste afschrijvingen (zonder sparen), om eigen rekeningen aan te vinken. */
export function spendingCounterparties(transactions: Transaction[], limit = 12): { name: string; total: number }[] {
  const totals = new Map<string, { name: string; total: number }>();
  for (const t of transactions) {
    if (t.amount >= 0 || isSavings(t)) continue;
    const g = totals.get(key(t.counterparty)) ?? { name: t.counterparty, total: 0 };
    g.total = round(g.total - t.amount);
    totals.set(key(t.counterparty), g);
  }
  return [...totals.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}
