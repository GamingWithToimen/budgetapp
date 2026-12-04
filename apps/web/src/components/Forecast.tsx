import { forecastToPayday, spendingCounterparties, type Item } from "@budget/core";
import { useEffect, useMemo, useState } from "react";
import * as api from "../api";
import { useI18n } from "../i18n";
import type { Snapshot } from "../store";

interface Props {
  items: Item[];
  nokEur: number | null;
  snapshot: Snapshot | null;
  own: string[];
  setOwn(next: string[]): void;
  /** Haalt bij de bank op en bewaart; meldingen lopen via de app. */
  onSync(): Promise<void>;
}

/** Vandaag als YYYY-MM-DD in de tijdzone van de gebruiker. */
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** "Tot je salaris" (docs/superpowers/specs/2026-12-04-tot-salaris-design.md). */
export function Forecast({ items, nokEur, snapshot, own, setOwn, onSync }: Props) {
  const { t, money, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [hasBank, setHasBank] = useState(false);

  useEffect(() => {
    if (snapshot) return;
    api.getBanks().then(
      (r) => setHasBank(r.configured && r.banks.length > 0),
      () => setHasBank(false),
    );
  }, [snapshot]);

  const balance = useMemo(() => {
    if (!snapshot?.balances.length) return null;
    let sum = 0;
    for (const b of snapshot.balances) {
      if (b.currency === "EUR") sum += b.amount;
      else if (b.currency === "NOK" && nokEur) sum += b.amount * nokEur;
      else return null;
    }
    return sum;
  }, [snapshot, nokEur]);

  const f = useMemo(
    () =>
      snapshot
        ? forecastToPayday({ transactions: snapshot.transactions, since: snapshot.since, balance, items, nokEur, today: todayIso(), excluded: new Set(own) })
        : null,
    [snapshot, balance, items, nokEur, own],
  );
  const candidates = useMemo(() => (snapshot ? spendingCounterparties(snapshot.transactions) : []), [snapshot]);

  if (!snapshot && !hasBank) return null;

  const sync = () => {
    setBusy(true);
    onSync().finally(() => setBusy(false));
  };
  const longDate = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const toggle = (name: string) => {
    const k = name.trim().toLowerCase();
    setOwn(own.includes(k) ? own.filter((x) => x !== k) : [...own, k]);
  };
  const button = (
    <button className={snapshot ? undefined : "primary"} disabled={busy} onClick={sync}>
      {busy ? t.forecast.busy : snapshot ? t.forecast.refresh : t.forecast.fetch}
    </button>
  );

  return (
    <section className="forecast">
      <h2>{t.forecast.title}</h2>
      {!snapshot || !f ? (
        <>
          <p className="muted">{t.forecast.empty}</p>
          {button}
        </>
      ) : !f.payday ? (
        <>
          <p className="warn">{t.forecast.noSalary}</p>
          {button}
        </>
      ) : (
        <>
          <div className="hero">
            <span>{t.forecast.leftUntil(longDate(f.payday.date))}</span>
            <b data-testid="left">{f.left === null ? "€ –" : money(f.left)}</b>
            {f.left === null && t.forecast.noBalance}
          </div>
          <div className="lines">
            <div className="line">
              <span>{t.forecast.balance}</span>
              <b>{balance === null ? "–" : money(balance)}</b>
            </div>
            <div className="line">
              <span>{t.forecast.fixed}</span>
              <b>− {money(f.fixedTotal)}</b>
            </div>
            {f.fixed.map((x) => (
              <div key={x.name} className="line sub">
                <span>
                  {x.name}
                  {x.weeks ? <small> · {t.forecast.perWeek(x.weeks)}</small> : x.day !== null && <small> · {t.day} {x.day}</small>}
                </span>
                <span>− {money(x.amount)}</span>
              </div>
            ))}
            <div className="line">
              <span>
                {t.forecast.variable}
                <small>{t.forecast.variableHelp(f.months)}</small>
              </span>
              <b>− {money(f.variable)}</b>
            </div>
          </div>
          <p className="muted">{t.forecast.salary(f.payday.from, longDate(f.payday.date), money(f.payday.amount))}</p>
          <details>
            <summary>{t.forecast.own}</summary>
            <p className="muted">{t.forecast.ownHelp}</p>
            {candidates.map((c) => (
              <label key={c.name} className="check">
                <input type="checkbox" checked={own.includes(c.name.trim().toLowerCase())} onChange={() => toggle(c.name)} />
                {c.name} <small>{money(c.total)}</small>
              </label>
            ))}
          </details>
          <div className="two">
            {button}
            <span className="muted">{t.forecast.updated(new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date(snapshot.at)))}</span>
          </div>
        </>
      )}
    </section>
  );
}
