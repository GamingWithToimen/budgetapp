import { describe, expect, test } from "vitest";
import { clean, parseAmount, totalEur, type Item } from "../src/model";

describe("clean", () => {
  test("oude back-up zonder currency krijgt EUR", () => {
    const [i] = clean([{ type: "cost", name: "Netflix", amount: 9.99, day: 9, freq: "m", cat: "Abonnement" }]);
    expect(i).toMatchObject({ name: "Netflix", amount: 9.99, day: 9, freq: "m", cat: "Abonnement", currency: "EUR" });
  });

  test("NOK blijft NOK", () => {
    const [i] = clean([{ type: "cost", name: "x", amount: 1, currency: "NOK" }]);
    expect(i?.currency).toBe("NOK");
  });

  test("onbekende freq/cat/day vallen terug", () => {
    const [i] = clean([{ type: "income", name: "x", amount: null, day: 40, freq: "z", cat: "Foo", currency: "USD" }]);
    expect(i).toMatchObject({ amount: null, day: null, freq: "m", cat: "Overig", currency: "EUR" });
  });

  test("gooit bij geen lijst of negatief bedrag", () => {
    expect(() => clean({})).toThrow();
    expect(() => clean([{ type: "cost", name: "x", amount: -1 }])).toThrow();
    expect(() => clean([{ type: "spaar", name: "x", amount: 1 }])).toThrow();
  });

  test("geeft elke regel een nieuw id", () => {
    const list = clean([{ type: "cost", name: "a", amount: 1 }, { type: "cost", name: "b", amount: 2 }]);
    expect(list[0]?.id).toBeTruthy();
    expect(list[0]?.id).not.toBe(list[1]?.id);
  });
});

describe("parseAmount", () => {
  test("Nederlandse notatie met euroteken en duizendtal-punt", () => {
    expect(parseAmount("€ 1.234,56")).toBe(1234.56);
  });
  test("punt als decimaal", () => {
    expect(parseAmount("12.5")).toBe(12.5);
  });
  test("ongeldig geeft NaN", () => {
    expect(parseAmount("12,345")).toBeNaN();
    expect(parseAmount("abc")).toBeNaN();
  });
});

describe("totalEur", () => {
  const it = (p: Partial<Item>): Item => ({
    id: "a", type: "cost", name: "n", amount: 100, day: null, freq: "m", cat: "Overig", currency: "EUR", ...p,
  });

  test("rekent frequenties om naar per maand", () => {
    expect(totalEur([it({ freq: "j", amount: 120 }), it({ freq: "w", amount: 12 })], "cost", null).total).toBeCloseTo(10 + 52);
    expect(totalEur([it({ freq: "t", amount: 60 })], "cost", null).total).toBeCloseTo(130);
  });
  test("rekent NOK om met de koers", () => {
    expect(totalEur([it({ currency: "NOK", amount: 1000 })], "cost", 0.085)).toEqual({ total: 85, skippedNok: 0 });
  });
  test("slaat NOK over zonder geldige koers", () => {
    expect(totalEur([it({ currency: "NOK" }), it({})], "cost", null)).toEqual({ total: 100, skippedNok: 1 });
    expect(totalEur([it({ currency: "NOK" })], "cost", 0)).toEqual({ total: 0, skippedNok: 1 });
  });
  test("negeert regels zonder bedrag en van het andere type", () => {
    expect(totalEur([it({ amount: null }), it({ type: "income" })], "cost", null).total).toBe(0);
  });
});
