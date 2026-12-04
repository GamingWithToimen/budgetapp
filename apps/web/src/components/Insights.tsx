import { laterPayments, missingRecurring, SPEND_CATS, spendingByCategory, uid, type Item } from "@budget/core";
import { useMemo, useState } from "react";
import { useI18n } from "../i18n";
import type { Snapshot } from "../store";

interface Props {
  items: Item[];
  setItems(next: Item[]): void;
  snapshot: Snapshot | null;
  own: string[];
  dismissed: string[];
  setDismissed(next: string[]): void;
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Inzichten uit de bankgegevens: vergeten vaste lasten, achteraf betalen, waar je geld heen gaat. */
export function Insights({ items, setItems, snapshot, own, dismissed, setDismissed }: Props) {
  if (!snapshot) return null;
  return (
    <>
      <Missing items={items} setItems={setItems} snapshot={snapshot} own={own} dismissed={dismissed} setDismissed={setDismissed} />
      <Later snapshot={snapshot} />
      <Categories snapshot={snapshot} own={own} />
    </>
  );
}

function Missing({ items, setItems, snapshot, own, dismissed, setDismissed }: Props & { snapshot: Snapshot }) {
  const { t, money } = useI18n();
  const found = useMemo(() => missingRecurring(snapshot.transactions, items, new Set(own), new Set(dismissed)), [snapshot, items, own, dismissed]);
  if (!found.length) return null;
  return (
    <section className="insight">
      <h2>{t.insights.missingTitle}</h2>
      <p className="muted">{t.insights.missingHelp}</p>
      {found.map((m) => (
        <div key={m.name} className="row bank">
          <span className="n">
            {m.name}
            <small>{t.insights.missingSeen(money(m.amount), m.day, m.months)}</small>
          </span>
          <div className="two">
            <button
              onClick={() =>
                setItems([...items, { id: uid(), type: "cost", name: m.name.slice(0, 100), amount: m.amount, day: m.day, freq: "m", cat: "Abonnement", currency: "EUR" }])
              }
            >
              {t.insights.add}
            </button>
            <button onClick={() => setDismissed([...dismissed, m.name.trim().toLowerCase()])}>{t.insights.dismiss}</button>
          </div>
        </div>
      ))}
    </section>
  );
}

function Later({ snapshot }: { snapshot: Snapshot }) {
  const { t, money, locale } = useI18n();
  const r = useMemo(() => laterPayments(snapshot.transactions), [snapshot]);
  if (!r.recent.length) return null;
  const month = (m: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  return (
    <section className="insight">
      <h2>{t.insights.laterTitle}</h2>
      <div className="lines">
        {r.months.map((m) => (
          <div key={m.month} className="line">
            <span>{month(m.month)}</span>
            <b>{money(m.total)}</b>
          </div>
        ))}
      </div>
      <details>
        <summary>{t.insights.laterRecent}</summary>
        {r.recent.map((x, n) => (
          <div key={`${x.date}${x.name}${n}`} className="line sub">
            <span>
              {date(x.date)} {x.name}
            </span>
            <span>{money(x.amount)}</span>
          </div>
        ))}
      </details>
      <p className="muted">{t.insights.laterNote}</p>
    </section>
  );
}

function Categories({ snapshot, own }: { snapshot: Snapshot; own: string[] }) {
  const { t, money, locale } = useI18n();
  const months = useMemo(() => spendingByCategory(snapshot.transactions, snapshot.since, todayIso(), new Set(own)), [snapshot, own]);
  const [chosen, setChosen] = useState<string | null>(null);
  if (!months.length) return null;
  const current = months.find((m) => m.month === chosen) ?? months.find((m) => !m.partial) ?? months[0]!;
  const previous = months[months.indexOf(current) + 1];
  const label = (m: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
  const diff = (n: number) => (n === 0 ? money(0) : `${n > 0 ? "+" : "−"} ${money(Math.abs(n))}`);
  return (
    <section className="insight">
      <h2>{t.insights.catTitle}</h2>
      <label>
        {t.insights.month}
        <select value={current.month} onChange={(e) => setChosen(e.target.value)}>
          {months.map((m) => (
            <option key={m.month} value={m.month}>
              {label(m.month)}
              {m.partial ? ` (${t.insights.partial})` : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="lines">
        {SPEND_CATS.filter((c) => current.byCat[c] > 0 || (previous?.byCat[c] ?? 0) > 0).map((c) => (
          <div key={c} className="line cat">
            <span>{t.insights.cats[c]}</span>
            <b>{money(current.byCat[c])}</b>
            {previous && <small className={current.byCat[c] > previous.byCat[c] ? "up" : "down"}>{diff(current.byCat[c] - previous.byCat[c])}</small>}
          </div>
        ))}
        <div className="line">
          <span>{t.insights.total}</span>
          <b>{money(current.total)}</b>
          {previous && <small>{diff(current.total - previous.total)}</small>}
        </div>
      </div>
      <p className="muted">{previous ? t.insights.catNote(label(previous.month)) : t.insights.catNoteNone}</p>
    </section>
  );
}
