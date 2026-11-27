import { clean, type Item } from "@budget/core";
import { useCallback, useState } from "react";

export const ITEMS_KEY = "maandbudget-v2";
export const NOK_KEY = "budget-nok-eur";

export type NoticeKey = "storageRead" | "storageWrite" | "invalidBackup" | "csvUnknown";

function loadItems(): { items: Item[]; notice: NoticeKey | null } {
  try {
    const s = localStorage.getItem(ITEMS_KEY);
    return { items: s ? clean(JSON.parse(s)) : [], notice: null };
  } catch {
    return { items: [], notice: "storageRead" };
  }
}

function loadRate(): number | null {
  const n = Number(localStorage.getItem(NOK_KEY) ?? NaN);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Het budget in localStorage, net als de oorspronkelijke app. */
export function useBudget() {
  const [initial] = useState(loadItems);
  const [items, setItemsState] = useState<Item[]>(initial.items);
  const [notice, setNotice] = useState<NoticeKey | null>(initial.notice);
  const [nokEur, setNokEurState] = useState<number | null>(loadRate);

  const setItems = useCallback((next: Item[]) => {
    setItemsState(next);
    try {
      localStorage.setItem(ITEMS_KEY, JSON.stringify(next));
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  const setNokEur = useCallback((n: number | null) => {
    setNokEurState(n);
    try {
      if (n === null) localStorage.removeItem(NOK_KEY);
      else localStorage.setItem(NOK_KEY, String(n));
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  return { items, setItems, notice, setNotice, nokEur, setNokEur };
}
