import { describe, expect, test } from "vitest";
import { forecastToPayday, isSavings, nextPayday, spendingCounterparties, txId, type Transaction } from "../src";
import type { Item } from "../src";

const tx = (date: string, amount: number, counterparty: string, description = ""): Transaction => ({
  date,
  amount,
  currency: "EUR",
  counterparty,
  description,
  source: "bank",
});
const item = (name: string, amount: number, day: number | null, freq: Item["freq"] = "m"): Item => ({
  id: name,
  type: "cost",
  name,
  amount,
  day,
  freq,
  cat: "Overig",
  currency: "EUR",
});

// Drie maanden zoals bij de eigenaar: salaris rond de 19e, vrijdag 4 december 2026 is vandaag.
const history: Transaction[] = [
  tx("2026-09-20", 2749, "InnovaWare"),
  tx("2026-10-18", 2449, "InnovaWare"),
  tx("2026-11-19", 2772, "InnovaWare"),
  // dezelfde dagen (5–17 dec ↔ 5–17 sep/okt/nov)
  tx("2026-09-10", -100, "Jumbo"),
  tx("2026-10-10", -300, "Jumbo"),
  tx("2026-11-10", -200, "Jumbo"),
  // vaste last op naam: telt apart, niet in de schatting
  tx("2026-09-15", -166, "ASR Aanvullende Ziektekosten"),
  tx("2026-10-15", -166, "ASR Aanvullende Ziektekosten"),
  tx("2026-11-15", -166, "ASR Aanvullende Ziektekosten"),
  // sparen en eigen rekening tellen niet mee
  tx("2026-10-12", -1000, "Vrij Spaargeld"),
  tx("2026-11-12", -575, "TIJME LUCCA VERVOORT"),
  // buiten de periode (na het salaris)
  tx("2026-11-25", -900, "Amazon"),
  tx("2026-12-02", -40, "Jumbo"),
  // de sportschool schrijft onder dezelfde naam af, buiten de vergeleken dagen
  tx("2026-11-24", -10, "Sportschool"),
];
const today = "2026-12-04";
/** De eerste dag die de opgehaalde gegevens dekken (90 dagen terug). */
const since = "2026-09-05";

describe("nextPayday", () => {
  test("zelfde dag als de laatste keer; zaterdag wordt vrijdag", () => {
    // laatste salaris op de 19e; 19 december 2026 is een zaterdag
    expect(nextPayday(history, today, new Set())).toEqual({ date: "2026-12-18", from: "InnovaWare", amount: 2772 });
  });

  test("al ontvangen deze maand: volgende maand", () => {
    expect(nextPayday(history, "2026-11-25", new Set())?.date).toBe("2026-12-18");
    expect(nextPayday(history, "2026-11-19", new Set())?.date).toBe("2026-12-18");
  });

  test("een eenmalige grote bijschrijving is geen salaris", () => {
    expect(nextPayday([tx("2026-11-03", 1500, "Oma")], today, new Set())).toBeNull();
  });

  test("bijschrijvingen van een eigen rekening zijn geen salaris", () => {
    const own = [tx("2026-10-19", 1000, "T.L. Vervoort"), tx("2026-11-19", 1000, "T.L. Vervoort")];
    expect(nextPayday(own, today, new Set(["t.l. vervoort"]))).toBeNull();
  });
});

describe("isSavings", () => {
  test.each(["Vrij Spaargeld", "Sparen voor later", "Savings account", "Sparing BSU"])("%s is sparen", (name) => {
    expect(isSavings(tx(today, -1, name))).toBe(true);
  });
  test("ook op omschrijving", () => expect(isSavings(tx(today, -1, "Rabobank", "naar spaarrekening"))).toBe(true));
  test("gewone uitgave niet", () => expect(isSavings(tx(today, -1, "Jumbo"))).toBe(false));
});

describe("forecastToPayday", () => {
  const items = [item("ASR Aanvullende Ziektekosten", 166, 15), item("Huur", 800, 1), item("Spotify", 11, 18), item("Sportschool", 10, null, "w")];
  const run = (excluded: string[] = ["tijme lucca vervoort"]) =>
    forecastToPayday({ transactions: history, since, balance: 1200, items, nokEur: null, today, excluded: new Set(excluded) });

  test("saldo min vaste lasten nog te gaan min wat aangevinkt is (standaard: dezelfde dagen vorige maand)", () => {
    const f = run();
    expect(f.payday?.date).toBe("2026-12-18");
    expect(f.period).toEqual({ from: "2026-12-05", to: "2026-12-17" });
    // ASR op de 15e valt erin; huur (1e) al geweest; Spotify (18e) valt op de salarisdag zelf; per week: 1 volle week
    expect(f.fixed.map((x) => [x.name, x.amount])).toEqual([
      ["ASR Aanvullende Ziektekosten", 166],
      ["Sportschool", 10],
    ]);
    expect(f.fixed[1]).toEqual({ name: "Sportschool", day: null, every: 1, times: 1, amount: 10 });
    expect(f.fixedTotal).toBe(176);
    // Standaard telt alleen de laatste maand: Jumbo 200; sparen, eigen rekening en ASR tellen niet
    expect(f.months).toBe(3);
    expect(f.variable).toBe(200);
    expect(f.left).toBe(1200 - 176 - 200);
  });

  test("een last per (2) week die de bank onder een andere naam kent, zit al in de schatting en telt niet dubbel", () => {
    const tanken = item("Tanken", 60, 28, "t");
    const f = forecastToPayday({ transactions: history, since, balance: 1200, items: [...items, tanken], nokEur: null, today, excluded: new Set(["tijme lucca vervoort"]) });
    expect(f.fixed.map((x) => x.name)).toEqual(["ASR Aanvullende Ziektekosten", "Sportschool"]);
    expect(f.inEstimate).toEqual(["Tanken"]);
    expect(f.left).toBe(1200 - 176 - 200);
  });

  test("per 2 weken telt per volle twee weken", () => {
    const kapper = item("Kapper", 30, null, "t");
    const withKapper = [...history, tx("2026-11-21", -30, "Kapper")];
    const f = forecastToPayday({ transactions: withKapper, since, balance: 1000, items: [kapper], nokEur: null, today: "2026-11-25", excluded: new Set() });
    // 26 nov – 17 dec = 22 dagen: één keer
    expect(f.fixed).toEqual([{ name: "Kapper", day: null, every: 2, times: 1, amount: 30 }]);
  });

  test("de schatting is uit te klappen: per eerdere maand elke afschrijving, alleen de laatste maand aangevinkt", () => {
    const f = run();
    expect(f.variableMonths.map((m) => [m.from, m.to, m.total])).toEqual([
      ["2026-11-05", "2026-11-17", 200],
      ["2026-10-05", "2026-10-17", 0],
      ["2026-09-05", "2026-09-17", 0],
    ]);
    expect(f.variableMonths[0]!.items).toEqual([{ id: txId(tx("2026-11-10", -200, "Jumbo")), date: "2026-11-10", name: "Jumbo", amount: 200, counted: true }]);
    expect(f.variableMonths[1]!.items).toEqual([{ id: txId(tx("2026-10-10", -300, "Jumbo")), date: "2026-10-10", name: "Jumbo", amount: 300, counted: false }]);
  });

  test("telt precies wat aangevinkt is: uit de laatste maand uit, uit een oudere maand aan", () => {
    const picked = new Map([
      [txId(tx("2026-11-10", -200, "Jumbo")), false],
      [txId(tx("2026-10-10", -300, "Jumbo")), true],
      [txId(tx("2026-09-10", -100, "Jumbo")), true],
    ]);
    const f = forecastToPayday({ transactions: history, since, balance: 1200, items, nokEur: null, today, excluded: new Set(["tijme lucca vervoort"]), picked });
    expect(f.variable).toBe(400);
    expect(f.variableMonths.map((m) => m.total)).toEqual([0, 300, 100]);
    expect(f.left).toBe(1200 - 176 - 400);
  });

  test("zonder vinkje bij eigen rekening telt de overboeking van vorige maand mee", () => {
    expect(run([]).variable).toBe(200 + 575);
  });

  test("maanden die niet helemaal in de opgehaalde gegevens vallen tellen niet mee", () => {
    const f = forecastToPayday({ transactions: history, since: "2026-09-12", balance: 0, items: [], nokEur: null, today, excluded: new Set() });
    expect(f.months).toBe(2);
  });

  test("zonder saldo geen uitkomst, wel de onderdelen", () => {
    const f = forecastToPayday({ transactions: history, since, balance: null, items, nokEur: null, today, excluded: new Set() });
    expect(f.left).toBeNull();
    expect(f.fixedTotal).toBe(176);
  });

  test("zonder salaris geen periode", () => {
    const f = forecastToPayday({ transactions: [tx("2026-11-10", -20, "Jumbo")], since, balance: 100, items, nokEur: null, today, excluded: new Set() });
    expect(f.payday).toBeNull();
    expect(f.left).toBeNull();
  });

  test("NOK-lasten tellen mee met de koers", () => {
    const nok: Item = { ...item("Mobil", 300, 10), currency: "NOK" };
    const f = forecastToPayday({ transactions: history, since, balance: 1000, items: [nok], nokEur: 0.08, today, excluded: new Set() });
    expect(f.fixed).toEqual([{ name: "Mobil", day: 10, amount: 24 }]);
  });

  test("periode over de maandgrens: na het salaris tot volgende maand", () => {
    const f = forecastToPayday({ transactions: history, since, balance: 1000, items: [item("Huur", 800, 1)], nokEur: null, today: "2026-11-25", excluded: new Set() });
    expect(f.period).toEqual({ from: "2026-11-26", to: "2026-12-17" });
    expect(f.fixed.map((x) => x.name)).toEqual(["Huur"]);
  });
});

describe("spendingCounterparties", () => {
  test("de grootste afschrijvingen per naam, zonder sparen", () => {
    expect(spendingCounterparties(history).slice(0, 3)).toEqual([
      { name: "Amazon", total: 900 },
      { name: "Jumbo", total: 640 },
      { name: "TIJME LUCCA VERVOORT", total: 575 },
    ]);
  });
});
