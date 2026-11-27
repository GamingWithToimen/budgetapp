import { act, renderHook } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { useBudget } from "../src/store";

describe("useBudget", () => {
  test("start leeg zonder opgeslagen gegevens", () => {
    const { result } = renderHook(() => useBudget());
    expect(result.current.items).toEqual([]);
    expect(result.current.notice).toBeNull();
  });

  test("leest oude opslag in en vult valuta aan", () => {
    localStorage.setItem("maandbudget-v2", JSON.stringify([{ type: "cost", name: "Netflix", amount: 9.99, day: 9, freq: "m", cat: "Abonnement" }]));
    const { result } = renderHook(() => useBudget());
    expect(result.current.items[0]).toMatchObject({ name: "Netflix", currency: "EUR" });
  });

  test("corrupte opslag geeft lege lijst en een melding", () => {
    localStorage.setItem("maandbudget-v2", "{x");
    const { result } = renderHook(() => useBudget());
    expect(result.current.items).toEqual([]);
    expect(result.current.notice).toBe("storageRead");
  });

  test("setItems schrijft naar maandbudget-v2", () => {
    const { result } = renderHook(() => useBudget());
    act(() => result.current.setItems([{ id: "a", type: "cost", name: "x", amount: 1, day: null, freq: "m", cat: "Overig", currency: "EUR" }]));
    expect(JSON.parse(localStorage.getItem("maandbudget-v2")!)).toHaveLength(1);
    expect(result.current.items).toHaveLength(1);
  });

  test("NOK-koers wordt opgeslagen en ongeldig wordt null", () => {
    const { result } = renderHook(() => useBudget());
    act(() => result.current.setNokEur(0.085));
    expect(localStorage.getItem("budget-nok-eur")).toBe("0.085");
    localStorage.setItem("budget-nok-eur", "abc");
    expect(renderHook(() => useBudget()).result.current.nokEur).toBeNull();
  });
});
