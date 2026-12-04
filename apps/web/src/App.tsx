import { applyPicks, csvToTransactions, decodeCsv, groupRecurring, type Candidate, type Item, type ItemType, type Transaction } from "@budget/core";
import { useEffect, useState } from "react";
import { Banks } from "./components/Banks";
import { Nav, type NavKey } from "./components/Nav";
import { Converter } from "./components/Converter";
import { Forecast } from "./components/Forecast";
import { Insights } from "./components/Insights";
import { getRate, sync, type SyncResult } from "./api";
import { useI18n } from "./i18n";
import { downloadBackup, readBackup } from "./backup";
import { useBudget } from "./store";
import { ChooseImport } from "./views/ChooseImport";
import { Home } from "./views/Home";
import { ItemForm } from "./views/ItemForm";
import { List } from "./views/List";

export type View =
  | { view: "home" }
  | { view: "list"; type: ItemType }
  | { view: "form"; item: Item | null; from: "home" | ItemType; type: ItemType }
  | { view: "choose"; candidates: Candidate[] };

export default function App() {
  const { t } = useI18n();
  const budget = useBudget();
  const { items, setItems, nokEur, setNokEur } = budget;
  const [view, setView] = useState<View>({ view: "home" });
  const [flash, setFlash] = useState<string | null>(null);
  const [rateDate, setRateDate] = useState<string | null>(null);

  // Een melding hoort bij één scherm, net als in de oorspronkelijke app.
  const go = (v: View, message: string | null = null) => {
    budget.setNotice(null);
    setFlash(message);
    setView(v);
  };
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  // Dagkoers NOK→EUR van de ECB ophalen; lukt dat niet, dan blijft de laatst bekende koers staan.
  useEffect(() => {
    getRate().then(
      (r) => {
        setNokEur(r.nokEur);
        setRateDate(r.date);
      },
      () => {},
    );
  }, [setNokEur]);

  // Terug van de bank: melding tonen en de URL opschonen.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const connected = q.get("connected");
    if (connected !== null) setFlash(t.banks.connected(connected));
    else if (q.has("connectError")) setFlash(t.banks.connectError);
    if (connected !== null || q.has("connectError")) history.replaceState(null, "", window.location.pathname);
  }, []);

  const notice = flash ?? (budget.notice ? t.notices[budget.notice] : null);
  const back = (from: "home" | ItemType) => go(from === "home" ? { view: "home" } : { view: "list", type: from });

  const navCurrent: NavKey | null =
    view.view === "home" ? "home" : view.view === "list" ? view.type : view.view === "form" && !view.item ? "add" : null;

  const onNav = (k: NavKey) => {
    if (k === "home") go({ view: "home" });
    else if (k === "add") go({ view: "form", item: null, from: "home", type: "cost" });
    else go({ view: "list", type: k });
  };

  /** Meldingen na een sync: welke banken opnieuw gekoppeld moeten worden of mislukten. */
  const syncMessage = (r: SyncResult) => {
    const name = (key: string) => key.split(":").slice(1).join(":") || key;
    const expired = r.errors.filter((e) => e.error === "expired").map((e) => name(e.bank));
    const failed = r.errors.filter((e) => e.error === "failed").map((e) => name(e.bank));
    const limit = r.errors.filter((e) => e.error === "limit").map((e) => name(e.bank));
    return (
      [expired.length ? t.banks.syncExpired(expired.join(", ")) : "", failed.length ? t.banks.syncFailed(failed.join(", ")) : "", limit.length ? t.banks.syncLimit(limit.join(", ")) : ""]
        .filter(Boolean)
        .join(" ") || null
    );
  };

  /** "Bijwerken" in Tot je salaris: ophalen en bewaren, zonder naar "Kies wat vast is" te gaan. */
  const refreshForecast = () =>
    sync().then(
      (r) => {
        budget.saveSync(r);
        const message = syncMessage(r);
        if (message) go({ view: "home" }, message);
      },
      (e) => {
        console.error(e);
        go({ view: "home" }, t.banks.syncFailed(""));
      },
    );

  /** Zelfde pad voor CSV en bank: transacties → kandidaten → "Kies wat vast is". */
  const chooseFrom = (tx: Transaction[], message: string | null = null) => go({ view: "choose", candidates: groupRecurring(tx) }, message);

  const importCsv = async (file: File) => {
    const tx = csvToTransactions(decodeCsv(await file.arrayBuffer()));
    if (!tx) go({ view: "home" }, t.notices.csvUnknown);
    else chooseFrom(tx);
  };

  const restoreBackup = async (file: File) => {
    let next: Item[];
    try {
      next = await readBackup(file);
    } catch {
      return go({ view: "home" }, t.notices.invalidBackup);
    }
    if (!window.confirm(t.confirmRestore(next.length))) return;
    setItems(next);
    go({ view: "home" });
  };

  let content;
  if (view.view === "list") {
    content = (
      <List
        type={view.type}
        items={items}
        nokEur={nokEur}
        onEdit={(item) => go({ view: "form", item, from: view.type, type: item.type })}
        onAdd={() => go({ view: "form", item: null, from: view.type, type: view.type })}
      />
    );
  } else if (view.view === "choose") {
    content = (
      <ChooseImport
        candidates={view.candidates}
        items={items}
        onApply={(picks) => {
          setItems(applyPicks(items, picks));
          go({ view: "home" }, t.imported(picks.length));
        }}
        onCancel={() => go({ view: "home" })}
      />
    );
  } else if (view.view === "form") {
    const { item, from } = view;
    content = (
      <ItemForm
        key={item?.id ?? "new"}
        item={item}
        type={view.type}
        onSave={(next) => {
          setItems(item ? items.map((i) => (i.id === item.id ? next : i)) : [...items, next]);
          back(from);
        }}
        onDelete={(del) => {
          if (!window.confirm(t.confirmDelete(del.name))) return;
          setItems(items.filter((i) => i.id !== del.id));
          back(from);
        }}
        onCancel={() => back(from)}
      />
    );
  } else {
    content = (
      <Home
        items={items}
        nokEur={nokEur}
        onList={(type) => go({ view: "list", type })}
        onEdit={(item) => go({ view: "form", item, from: "home", type: item.type })}
        onImportCsv={importCsv}
        onBackupDownload={() => downloadBackup(items)}
        onBackupRestore={restoreBackup}
        forecast={
          <>
            <Forecast
              items={items}
              nokEur={nokEur}
              snapshot={budget.snapshot}
              own={budget.own}
              setOwn={budget.setOwn}
              picked={budget.picked}
              setPicked={budget.setPicked}
              warnAt={budget.warnAt}
              setWarnAt={budget.setWarnAt}
              onSync={refreshForecast}
            />
            <Insights items={items} setItems={setItems} snapshot={budget.snapshot} own={budget.own} dismissed={budget.dismissed} setDismissed={budget.setDismissed} />
          </>
        }
      >
        <Converter rate={nokEur} date={rateDate} />
        <Banks
          onMessage={(m) => go({ view: "home" }, m)}
          onSynced={(r, message) => {
            budget.saveSync(r);
            if (r.transactions.length || !message) chooseFrom(r.transactions, message);
            else go({ view: "home" }, message);
          }}
        />
      </Home>
    );
  }

  return (
    <>
      <main id="app" aria-live="polite">
        {notice && (
          <p className="warn" role="alert">
            {notice}
          </p>
        )}
        {view.view === "form" || view.view === "choose" ? <div className="narrow">{content}</div> : content}
      </main>
      <Nav current={navCurrent} onGo={onNav} />
    </>
  );
}
