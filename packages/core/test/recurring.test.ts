import { describe, expect, test } from "vitest";
import type { Transaction } from "../src/csv";
import type { Item } from "../src/model";
import { applyPicks, groupRecurring, suggestTarget, type Candidate } from "../src/recurring";

const t = (date: string, amount: number, counterparty: string, currency: "EUR" | "NOK" = "EUR"): Transaction => ({
  date, amount, currency, counterparty, description: "", source: "bank",
});
const item = (p: Partial<Item>): Item => ({
  id: "x", type: "cost", name: "n", amount: 1, day: null, freq: "m", cat: "Overig", currency: "EUR", ...p,
});

describe("groupRecurring", () => {
  test("telt, neemt de laatste en sorteert op aantal", () => {
    expect(groupRecurring([t("2026-09-09", -9.99, "Netflix"), t("2026-10-09", -10.99, "NETFLIX"), t("2026-10-25", -50.25, "Verzekeraar")])).toEqual([
      { type: "cost", name: "NETFLIX", amount: 10.99, currency: "EUR", date: "2026-10-09", count: 2 },
      { type: "cost", name: "Verzekeraar", amount: 50.25, currency: "EUR", date: "2026-10-25", count: 1 },
    ]);
  });

  test("laatste blijft de laatste, ook als oudere later in de lijst staat", () => {
    const [c] = groupRecurring([t("2026-10-09", -10.99, "Netflix"), t("2026-09-09", -9.99, "Netflix")]);
    expect(c).toMatchObject({ amount: 10.99, date: "2026-10-09", count: 2 });
  });

  test("uitgave en inkomst met dezelfde naam blijven apart", () => {
    expect(groupRecurring([t("2026-10-01", -5, "Jan"), t("2026-10-02", 5, "Jan")]).map((c) => c.type).sort()).toEqual(["cost", "income"]);
  });

  test("bedrag 0 en lege naam worden overgeslagen", () => {
    expect(groupRecurring([t("2026-10-01", 0, "A"), t("2026-10-01", -3, " ")])).toEqual([]);
  });

  test("bewaart de valuta", () => {
    expect(groupRecurring([t("2026-10-01", -199, "Telenor", "NOK")])[0]?.currency).toBe("NOK");
  });
});

describe("suggestTarget", () => {
  const c: Candidate = { type: "cost", name: "netflix", amount: 1, currency: "EUR", date: "2026-10-09", count: 1 };
  test("zelfde type en naam, hoofdletterongevoelig", () => {
    expect(suggestTarget([item({ id: "a", type: "income", name: "Netflix" }), item({ id: "b", name: "Netflix" })], c)).toBe("b");
  });
  test("geen match geeft null", () => {
    expect(suggestTarget([item({ name: "Disney" })], c)).toBeNull();
  });
});

describe("applyPicks", () => {
  test("werkt een bestaande regel bij en voegt een nieuwe toe", () => {
    const items = [item({ id: "a", name: "Netflix", amount: 9.99, day: 1, freq: "k", cat: "Abonnement" })];
    const next = applyPicks(items, [
      { candidate: { type: "cost", name: "NETFLIX", amount: 10.99, currency: "NOK", date: "2026-10-09", count: 2 }, targetId: "a" },
      { candidate: { type: "income", name: "Loon", amount: 2000, currency: "EUR", date: "2026-10-19", count: 3 }, targetId: null },
    ]);
    expect(next[0]).toEqual({ ...items[0], amount: 10.99, day: 9, currency: "NOK" });
    expect(next[1]).toMatchObject({ type: "income", name: "Loon", amount: 2000, day: 19, freq: "m", cat: "Overig", currency: "EUR" });
    expect(next[1]?.id).toBeTruthy();
  });

  test("past de invoer niet aan", () => {
    const items = [item({ id: "a", amount: 1 })];
    applyPicks(items, [{ candidate: { type: "cost", name: "n", amount: 5, currency: "EUR", date: "2026-10-09", count: 1 }, targetId: "a" }]);
    expect(items[0]?.amount).toBe(1);
  });

  test("onbekend targetId wordt een nieuwe regel", () => {
    const next = applyPicks([], [{ candidate: { type: "cost", name: "X", amount: 5, currency: "EUR", date: "bad", count: 1 }, targetId: "weg" }]);
    expect(next).toHaveLength(1);
    expect(next[0]?.day).toBeNull();
  });
});
