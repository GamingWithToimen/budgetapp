import { describe, expect, test } from "vitest";
import { categorize, laterPayments, missingRecurring, nextMonth, spendingByCategory, typicalMonthlySpending, type Item, type Transaction } from "../src";

const tx = (date: string, amount: number, counterparty: string, description = ""): Transaction => ({ date, amount, currency: "EUR", counterparty, description, source: "bank" });
const item = (name: string, amount: number, freq: Item["freq"] = "m"): Item => ({ id: name, type: "cost", name, amount, day: 1, freq, cat: "Overig", currency: "EUR" });

const since = "2026-09-05";
const today = "2026-12-04";
const history: Transaction[] = [
  tx("2026-09-08", -9.99, "Google Play Store via Global"),
  tx("2026-10-08", -9.99, "Google Play Store via Global"),
  tx("2026-11-08", -10.49, "Google Play Store via Global"),
  tx("2026-09-15", -166, "ASR Aanvullende Ziektekosten"),
  tx("2026-10-15", -166, "ASR Aanvullende Ziektekosten"),
  tx("2026-11-15", -166, "ASR Aanvullende Ziektekosten"),
  tx("2026-09-10", -100, "Jumbo Gameren"),
  tx("2026-10-10", -35, "Jumbo Gameren"),
  tx("2026-11-10", -80, "Jumbo Gameren"),
  tx("2026-10-20", -60, "BCK*Kant Argos Giessen"),
  tx("2026-11-20", -1000, "Vrij Spaargeld"),
  tx("2026-11-21", -575, "TIJME LUCCA VERVOORT"),
  tx("2026-10-02", -49.99, "Klarna Bank AB (publ)"),
  tx("2026-11-02", -49.99, "Klarna Bank AB (publ)"),
  tx("2026-11-19", 2772, "InnovaWare"),
];

describe("missingRecurring", () => {
  test("vaste afschrijvingen die niet in de lijst staan", () => {
    const found = missingRecurring(history, [item("ASR Aanvullende Ziektekosten", 166)], new Set(["tijme lucca vervoort"]), new Set());
    expect(found.map((f) => f.name)).toEqual(["Klarna Bank AB (publ)", "Google Play Store via Global"]);
    expect(found[1]).toEqual({ name: "Google Play Store via Global", amount: 10.49, day: 8, months: 3 });
  });

  test("wisselende bedragen (boodschappen), sparen en genegeerde namen niet", () => {
    const found = missingRecurring(history, [], new Set(), new Set(["klarna bank ab (publ)"]));
    expect(found.map((f) => f.name)).toEqual(["ASR Aanvullende Ziektekosten", "Google Play Store via Global"]);
  });
});

describe("laterPayments", () => {
  test("Klarna en andere achteraf-betalers per maand", () => {
    const r = laterPayments([...history, tx("2026-11-12", -25, "Riverty"), tx("2026-11-13", -10, "Bol.com", "in3 termijn 2")]);
    expect(r.months).toEqual([
      { month: "2026-10", total: 49.99 },
      { month: "2026-11", total: 84.99 },
    ]);
    expect(r.recent.map((x) => x.name)).toEqual(["Bol.com", "Riverty", "Klarna Bank AB (publ)", "Klarna Bank AB (publ)"]);
  });
});

describe("categorize", () => {
  test.each([
    ["Jumbo Gameren", "groceries"],
    ["Albert Heijn 1234", "groceries"],
    ["BCK*Kant Argos Giessen", "fuel"],
    ["Shell Gorinchem", "fuel"],
    ["Google Play Store via Global", "games"],
    ["VALVE CORPORATION via Nuvei", "games"],
    ["Amazon Payments Europe SCA", "shopping"],
    ["Thuisbezorgd.nl", "food"],
    ["Klarna Bank AB (publ)", "later"],
    ["ASR Aanvullende Ziektekosten", "other"],
  ])("%s → %s", (name, cat) => expect(categorize(tx(today, -1, name))).toBe(cat));
});

describe("spendingByCategory", () => {
  test("per kalendermaand, zonder sparen en eigen rekeningen; een maand die niet helemaal gedekt is staat als deels", () => {
    const r = spendingByCategory(history, since, today, new Set(["tijme lucca vervoort"]));
    expect(r.map((m) => [m.month, m.partial, m.total])).toEqual([
      ["2026-12", true, 0],
      ["2026-11", false, 306.48],
      ["2026-10", false, 320.98],
      ["2026-09", true, 275.99],
    ]);
    expect(r[1]!.byCat).toMatchObject({ groceries: 80, games: 10.49, later: 49.99, other: 166 });
  });
});

describe("typicalMonthlySpending en nextMonth", () => {
  test("normale uitgaven per maand: alles zonder vaste lasten, sparen en eigen rekeningen, omgerekend naar 30 dagen", () => {
    const items = [item("ASR Aanvullende Ziektekosten", 166)];
    // 9.99 + 9.99 + 10.49 + 100 + 35 + 80 + 60 + 49.99 × 2 = 405.45 in 91 dagen (5 sep t/m 4 dec)
    expect(typicalMonthlySpending(history, since, today, items, new Set(["tijme lucca vervoort"]))).toBeCloseTo((405.45 / 91) * 30.44, 1);
  });

  test("volgende maand: over bij het salaris + salaris − vaste lasten − normale uitgaven", () => {
    const n = nextMonth({ leftAtPayday: 300, salary: 2772, fixedPerMonth: 1200, typicalSpending: 400 });
    expect(n).toEqual({ start: 3072, end: 1472, canSave: 1172 });
  });

  test("sparen kan niet negatief", () => {
    expect(nextMonth({ leftAtPayday: 300, salary: 1000, fixedPerMonth: 1200, typicalSpending: 400 }).canSave).toBe(0);
  });
});
