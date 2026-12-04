import { forecastToPayday, nextMonth, spendingCounterparties, totalEur, typicalMonthlySpending, type Item } from "@budget/core";
import { useEffect, useMemo, useRef, useState } from "react";
import * as api from "../api";
import { useI18n } from "../i18n";
import type { Snapshot } from "../store";

interface Props {
  items: Item[];
  nokEur: number | null;
  snapshot: Snapshot | null;
  own: string[];
  setOwn(next: string[]): void;
  /** Aan- of uitgevinkte afschrijvingen per txId. */
  picked: Record<string, boolean>;
  setPicked(next: Record<string, boolean>): void;
  /** Onder dit bedrag kleurt het oranje; null = geen waarschuwing. */
  warnAt: number | null;
  setWarnAt(n: number | null): void;
  /** Haalt bij de bank op en bewaart; meldingen lopen via de app. */
  onSync(): Promise<void>;
}

/** Ouder dan dit: bij openen automatisch bijwerken (banken staan zo'n 4 automatische ophaalacties per dag toe). */
const STALE_MS = 6 * 3_600_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** Vandaag als YYYY-MM-DD in de tijdzone van de gebruiker. */
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** "Tot je salaris" (docs/superpowers/specs/2026-12-04-tot-salaris-design.md). */
export function Forecast({ items, nokEur, snapshot, own, setOwn, picked, setPicked, warnAt, setWarnAt, onSync }: Props) {
  const { t, money, locale } = useI18n();
  const [busy, setBusy] = useState(false);
  const [hasBank, setHasBank] = useState(false);

  // Alleen bij het openen: zijn de gegevens ouder dan 6 uur, dan stil bijwerken. Pas na de eerste keer "Ophalen".
  const opened = useRef({ snapshot, onSync });
  useEffect(() => {
    const { snapshot: atOpen, onSync: sync } = opened.current;
    if (!atOpen || Date.now() - Date.parse(atOpen.at) < STALE_MS) return;
    setBusy(true);
    sync().finally(() => setBusy(false));
  }, []);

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
        ? forecastToPayday({ transactions: snapshot.transactions, since: snapshot.since, balance, items, nokEur, today: todayIso(), excluded: new Set(own), picked: new Map(Object.entries(picked)) })
        : null,
    [snapshot, balance, items, nokEur, own, picked],
  );
  const candidates = useMemo(() => (snapshot ? spendingCounterparties(snapshot.transactions) : []), [snapshot]);
  const next = useMemo(() => {
    if (!snapshot || !f?.payday || f.left === null) return null;
    const fixedPerMonth = totalEur(items, "cost", nokEur).total;
    const typicalSpending = typicalMonthlySpending(snapshot.transactions, snapshot.since, todayIso(), items, new Set(own));
    return { fixedPerMonth, typicalSpending, ...nextMonth({ leftAtPayday: f.left, salary: f.payday.amount, fixedPerMonth, typicalSpending }) };
  }, [snapshot, f, items, nokEur, own]);

  if (!snapshot && !hasBank) return null;

  const sync = () => {
    setBusy(true);
    onSync().finally(() => setBusy(false));
  };
  const longDate = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const shortDate = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const toggleTx = (id: string, counted: boolean) => setPicked({ ...picked, [id]: !counted });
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
          <div className={`hero${f.left === null ? "" : f.left < 0 ? " neg" : warnAt !== null && f.left < warnAt ? " low" : ""}`}>
            <span>{t.forecast.leftUntil(longDate(f.payday.date))}</span>
            <b data-testid="left">{f.left === null ? "€ –" : money(f.left)}</b>
            {f.left === null && t.forecast.noBalance}
            {f.left !== null && f.period && (
              <small data-testid="per-day">
                {t.forecast.perDay(money(f.left / daysBetween(todayIso(), f.period.to)), daysBetween(todayIso(), f.period.to))}
              </small>
            )}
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
                  {x.every ? <small> · {t.forecast.repeat(x.every, x.times ?? 0)}</small> : x.day !== null && <small> · {t.day} {x.day}</small>}
                </span>
                <span>− {money(x.amount)}</span>
              </div>
            ))}
            {/* Uitklappen om zelf af te strepen wat niet had moeten meetellen. */}
            <details className="more">
              <summary className="line">
                <span>
                  {t.forecast.variable}
                  <small>{t.forecast.variableHelp(f.months)}</small>
                </span>
                <b>− {money(f.variable)}</b>
              </summary>
              <p className="muted">{t.forecast.variableTick}</p>
              {f.variableMonths.map((m) => (
                <div key={m.from} className="past">
                  <div className="line sub head">
                    <span>
                      {shortDate(m.from)} – {shortDate(m.to)}
                    </span>
                    <span>{money(m.total)}</span>
                  </div>
                  {m.items.length === 0 && <p className="muted">{t.forecast.nothing}</p>}
                  {m.items.map((x, n) => (
                    <label key={`${x.id}#${n}`} className={x.counted ? "check" : "check off"}>
                      <input type="checkbox" checked={x.counted} onChange={() => toggleTx(x.id, x.counted)} />
                      <span>
                        {shortDate(x.date)} {x.name}
                      </span>
                      <small>{money(x.amount)}</small>
                    </label>
                  ))}
                </div>
              ))}
              {f.months > 0 && (
                <p className="sum" data-testid="sum">
                  {t.forecast.sum(f.variableMonths.map((m) => money(m.total)).join(" + "), money(f.variable))}
                </p>
              )}
            </details>
          </div>
          {f.inEstimate.length > 0 && <p className="muted">{t.forecast.inEstimate(f.inEstimate.join(", "))}</p>}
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
          <label className="inline">
            {t.forecast.warnAt}
            <input type="number" inputMode="decimal" min="0" step="10" value={warnAt ?? ""} onChange={(e) => setWarnAt(e.target.value === "" ? null : Number(e.target.value))} />
          </label>
          {next && (
            <section className="next">
              <h3>{t.forecast.nextTitle}</h3>
              <div className="lines">
                <div className="line">
                  <span>{t.forecast.atPayday}</span>
                  <b>{money(next.start)}</b>
                </div>
                <div className="line sub">
                  <span>{t.forecast.fixedPerMonth}</span>
                  <span>− {money(next.fixedPerMonth)}</span>
                </div>
                <div className="line sub">
                  <span>{t.forecast.typicalPerMonth}</span>
                  <span>− {money(next.typicalSpending)}</span>
                </div>
                <div className="line">
                  <span>{t.forecast.endOfMonth}</span>
                  <b data-testid="next-end">{money(next.end)}</b>
                </div>
              </div>
              <p className="muted">{t.forecast.canSave(money(next.canSave))}</p>
            </section>
          )}
          <div className="two">
            {button}
            <span className="muted">{t.forecast.updated(new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(new Date(snapshot.at)))}</span>
          </div>
        </>
      )}
    </section>
  );
}
