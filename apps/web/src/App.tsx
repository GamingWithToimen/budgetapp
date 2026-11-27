import type { Item, ItemType } from "@budget/core";
import { useEffect, useState } from "react";
import { Nav, type NavKey } from "./components/Nav";
import { useI18n } from "./i18n";
import { useBudget } from "./store";
import { Home } from "./views/Home";
import { ItemForm } from "./views/ItemForm";
import { List } from "./views/List";

export type View =
  | { view: "home" }
  | { view: "list"; type: ItemType }
  | { view: "form"; item: Item | null; from: "home" | ItemType; type: ItemType };

export default function App() {
  const { t } = useI18n();
  const budget = useBudget();
  const { items, setItems, nokEur } = budget;
  const [view, setView] = useState<View>({ view: "home" });
  const [flash, setFlash] = useState<string | null>(null);

  // Een melding hoort bij één scherm, net als in de oorspronkelijke app.
  const go = (v: View, message: string | null = null) => {
    budget.setNotice(null);
    setFlash(message);
    setView(v);
  };
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  const notice = flash ?? (budget.notice ? t.notices[budget.notice] : null);
  const back = (from: "home" | ItemType) => go(from === "home" ? { view: "home" } : { view: "list", type: from });

  const navCurrent: NavKey | null =
    view.view === "home" ? "home" : view.view === "list" ? view.type : view.view === "form" && !view.item ? "add" : null;

  const onNav = (k: NavKey) => {
    if (k === "home") go({ view: "home" });
    else if (k === "add") go({ view: "form", item: null, from: "home", type: "cost" });
    else go({ view: "list", type: k });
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
      />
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
        {content}
      </main>
      <Nav current={navCurrent} onGo={onNav} />
    </>
  );
}
