import { clean, type Item, type Transaction } from "@budget/core";
import type { Balance, SyncResult } from "./api";
import { useCallback, useState } from "react";

export const ITEMS_KEY = "maandbudget-v2";
export const NOK_KEY = "budget-nok-eur";
/** De laatst opgehaalde bankgegevens, voor "Tot je salaris". Blijft net als het budget in deze browser. */
export const SNAPSHOT_KEY = "budget-bank-snapshot";
/** Namen (kleine letters) van eigen rekeningen die niet als uitgave tellen. */
export const OWN_KEY = "budget-own-accounts";
/** Aan- (true) of uitgevinkte (false) afschrijvingen per txId, voor de overige uitgaven. */
export const PICKED_KEY = "budget-picked-tx";
/** Onder dit bedrag kleurt "Tot je salaris" oranje. */
export const WARN_KEY = "budget-warn-at";
/** Namen (kleine letters) die niet meer als vergeten vaste last worden voorgesteld. */
export const DISMISSED_KEY = "budget-dismissed";
/** Eerdere versie: alleen uitgevinkte afschrijvingen. Wordt bij het laden omgezet. */
const IGNORED_KEY = "budget-ignored-tx";

function loadPicked(): Record<string, boolean> {
  const isMap = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "boolean");
  const picked = readJson<Record<string, boolean>>(PICKED_KEY, isMap, {});
  for (const id of readJson<string[]>(IGNORED_KEY, (v) => Array.isArray(v) && v.every((x) => typeof x === "string"), [])) {
    if (!(id in picked)) picked[id] = false;
  }
  return picked;
}

export interface Snapshot {
  transactions: Transaction[];
  balances: Balance[];
  since: string;
  /** Wanneer opgehaald (ISO). */
  at: string;
}

function readJson<T>(key: string, ok: (v: unknown) => boolean, fallback: T): T {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    return ok(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}
const isSnapshot = (v: unknown) => {
  const s = v as Snapshot | null;
  return !!s && Array.isArray(s.transactions) && Array.isArray(s.balances) && typeof s.since === "string" && typeof s.at === "string";
};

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

  const [snapshot, setSnapshotState] = useState<Snapshot | null>(() => readJson<Snapshot | null>(SNAPSHOT_KEY, isSnapshot, null));
  const [own, setOwnState] = useState<string[]>(() => readJson<string[]>(OWN_KEY, (v) => Array.isArray(v) && v.every((x) => typeof x === "string"), []));

  /** Bewaart een nieuwe sync. Gaf de bank niets (verlopen, storing), dan blijven de vorige gegevens staan. */
  const saveSync = useCallback((r: SyncResult) => {
    // Een server van vóór "Tot je salaris" stuurt geen saldo en geen startdatum.
    const balances = r.balances ?? [];
    if (!r.transactions.length && !balances.length) return;
    const since = r.since ?? [...r.transactions].map((t) => t.date).sort()[0] ?? "";
    const next: Snapshot = { transactions: r.transactions, balances, since, at: new Date().toISOString() };
    setSnapshotState(next);
    try {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next));
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  const setOwn = useCallback((next: string[]) => {
    setOwnState(next);
    try {
      localStorage.setItem(OWN_KEY, JSON.stringify(next));
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  const [picked, setPickedState] = useState<Record<string, boolean>>(loadPicked);
  const setPicked = useCallback((next: Record<string, boolean>) => {
    setPickedState(next);
    try {
      localStorage.setItem(PICKED_KEY, JSON.stringify(next));
      localStorage.removeItem(IGNORED_KEY);
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  const [warnAt, setWarnAtState] = useState<number | null>(() => {
    const raw = localStorage.getItem(WARN_KEY);
    if (raw === null) return 100;
    const n = Number(raw);
    return raw !== "" && Number.isFinite(n) ? n : null;
  });
  const setWarnAt = useCallback((n: number | null) => {
    setWarnAtState(n);
    try {
      localStorage.setItem(WARN_KEY, n === null ? "" : String(n));
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  const [dismissed, setDismissedState] = useState<string[]>(() => readJson<string[]>(DISMISSED_KEY, (v) => Array.isArray(v) && v.every((x) => typeof x === "string"), []));
  const setDismissed = useCallback((next: string[]) => {
    setDismissedState(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      setNotice("storageWrite");
    }
  }, []);

  return { items, setItems, notice, setNotice, nokEur, setNokEur, snapshot, saveSync, own, setOwn, picked, setPicked, warnAt, setWarnAt, dismissed, setDismissed };
}
