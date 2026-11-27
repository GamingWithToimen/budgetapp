import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";
import { en } from "../src/i18n/en";
import { I18nProvider, useI18n } from "../src/i18n";
import { nb } from "../src/i18n/nb";
import { nl } from "../src/i18n/nl";

const wrapper = ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider>;
const keysDeep = (o: object, p = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keysDeep(v, `${p}${k}.`) : [`${p}${k}`])).sort();

describe("i18n", () => {
  test("alle talen hebben dezelfde sleutels", () => {
    expect(keysDeep(en)).toEqual(keysDeep(nl));
    expect(keysDeep(nb)).toEqual(keysDeep(nl));
  });

  test("standaard Nederlands", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });
    expect(result.current.lang).toBe("nl");
    expect(result.current.t.leftAfter).toBe("Over na vaste lasten");
  });

  test("catLabel vertaalt, opslagwaarde blijft Nederlands", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });
    act(() => result.current.setLang("en"));
    expect(result.current.catLabel("Verzekering")).toBe("Insurance");
    expect(result.current.freqLabel("v")).toBe("Every 4 weeks");
  });

  test("taalkeuze wordt onthouden", () => {
    const first = renderHook(() => useI18n(), { wrapper });
    act(() => first.result.current.setLang("nb"));
    expect(localStorage.getItem("budget-lang")).toBe("nb");
    const second = renderHook(() => useI18n(), { wrapper });
    expect(second.result.current.lang).toBe("nb");
  });

  test("money volgt de taal", () => {
    const { result } = renderHook(() => useI18n(), { wrapper });
    expect(result.current.money(9.99).replace(/\s/g, " ")).toBe("€ 9,99");
    act(() => result.current.setLang("en"));
    expect(result.current.money(9.99)).toBe("€9.99");
    act(() => result.current.setLang("nb"));
    expect(result.current.money(1000, "NOK")).toMatch(/1\s000,00\s*kr/);
  });

  test("volgt de browsertaal als er niets is opgeslagen", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("nb-NO");
    expect(renderHook(() => useI18n(), { wrapper }).result.current.lang).toBe("nb");
  });

  test("ongeldige opgeslagen taal valt terug", () => {
    localStorage.setItem("budget-lang", "de");
    const { result } = renderHook(() => useI18n(), { wrapper });
    expect(["nl", "en", "nb"]).toContain(result.current.lang);
  });
});
