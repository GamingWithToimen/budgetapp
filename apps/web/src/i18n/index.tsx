import type { Cat, Currency, Freq } from "@budget/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en } from "./en";
import { nb } from "./nb";
import { nl, type Messages } from "./nl";

export type Lang = "nl" | "en" | "nb";
export const LANGS: Record<Lang, { label: string; locale: string; messages: Messages }> = {
  nl: { label: "Nederlands", locale: "nl-NL", messages: nl },
  en: { label: "English", locale: "en-GB", messages: en },
  nb: { label: "Norsk", locale: "nb-NO", messages: nb },
};
const KEY = "budget-lang";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && Object.hasOwn(LANGS, saved)) return saved as Lang;
  } catch {
    /* geen opslag beschikbaar */
  }
  const nav = (typeof navigator !== "undefined" ? navigator.language : "").toLowerCase();
  if (nav.startsWith("en")) return "en";
  if (nav.startsWith("nb") || nav.startsWith("no") || nav.startsWith("nn")) return "nb";
  return "nl";
}

interface I18n {
  lang: Lang;
  locale: string;
  setLang(l: Lang): void;
  t: Messages;
  money(n: number, c?: Currency): string;
  catLabel(c: Cat): string;
  freqLabel(f: Freq): string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {
      /* negeren */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = LANGS[lang].messages.title;
  }, [lang]);

  const value = useMemo<I18n>(() => {
    const { locale, messages: t } = LANGS[lang];
    return {
      lang,
      locale,
      setLang,
      t,
      money: (n, c = "EUR") => new Intl.NumberFormat(locale, { style: "currency", currency: c }).format(n),
      catLabel: (c) => t.cats[c],
      freqLabel: (f) => t.freqs[f],
    };
  }, [lang, setLang]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n buiten I18nProvider");
  return v;
}
