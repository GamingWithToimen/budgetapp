export type ItemType = "cost" | "income";
export type Freq = "m" | "v" | "w" | "t" | "k" | "j";
export type Cat = "Wonen" | "Verzekering" | "Abonnement" | "Vervoer" | "Overig";
export type Currency = "EUR" | "NOK";

export interface Item {
  id: string;
  type: ItemType;
  name: string;
  amount: number | null;
  day: number | null;
  freq: Freq;
  cat: Cat;
  currency: Currency;
}

/** Factor om een bedrag met deze frequentie om te rekenen naar per maand. */
export const FREQ: Record<Freq, number> = { m: 1, v: 13 / 12, w: 52 / 12, t: 26 / 12, k: 1 / 3, j: 1 / 12 };
export const FREQ_KEYS = Object.keys(FREQ) as Freq[];
export const CATS: readonly Cat[] = ["Wonen", "Verzekering", "Abonnement", "Vervoer", "Overig"];

export const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const isFreq = (v: unknown): v is Freq => typeof v === "string" && Object.hasOwn(FREQ, v);
const isCat = (v: unknown): v is Cat => (CATS as readonly unknown[]).includes(v);

/** Controleert en normaliseert opgeslagen of geïmporteerde regels. Gooit bij ongeldige invoer. */
export function clean(list: unknown): Item[] {
  if (!Array.isArray(list)) throw new Error("geen lijst");
  return list.map((raw): Item => {
    const i = raw as Record<string, unknown> | null;
    if (!i || typeof i.name !== "string" || (i.type !== "cost" && i.type !== "income")) throw new Error("ongeldige regel");
    const a = i.amount === null || i.amount === undefined ? null : Number(i.amount);
    if (a !== null && !(Number.isFinite(a) && a >= 0)) throw new Error("ongeldig bedrag");
    const d = Number(i.day);
    return {
      id: uid(),
      type: i.type,
      name: i.name,
      amount: a,
      day: Number.isInteger(d) && d >= 1 && d <= 31 ? d : null,
      freq: isFreq(i.freq) ? i.freq : "m",
      cat: isCat(i.cat) ? i.cat : "Overig",
      currency: i.currency === "NOK" ? "NOK" : "EUR",
    };
  });
}

/** Leest "1.234,56", "€ 12,50" of "12.5". Geeft NaN bij ongeldige invoer. */
export function parseAmount(input: string): number {
  let t = String(input).replace(/[€\s]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}

/** Totaal per maand in euro. NOK-regels tellen alleen mee met een geldige koers. */
export function totalEur(items: Item[], type: ItemType, nokEur: number | null): { total: number; skippedNok: number } {
  const rateOk = nokEur !== null && Number.isFinite(nokEur) && nokEur > 0;
  let total = 0;
  let skippedNok = 0;
  for (const i of items) {
    if (i.type !== type || i.amount === null) continue;
    if (i.currency === "NOK" && !rateOk) {
      skippedNok++;
      continue;
    }
    total += i.amount * FREQ[i.freq] * (i.currency === "NOK" ? (nokEur as number) : 1);
  }
  return { total, skippedNok };
}
