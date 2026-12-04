import { useCallback, useEffect, useState } from "react";
import * as api from "../api";
import { useI18n } from "../i18n";

interface Props {
  /** Na ophalen: transacties naar "Kies wat vast is"; message = eventuele foutmelding. */
  onSynced(result: api.SyncResult, message: string | null): void;
  onMessage(message: string): void;
}

type State = { kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; configured: boolean; banks: api.BankStatus[] };

export function Banks({ onSynced, onMessage }: Props) {
  const { t, locale } = useI18n();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [sb1, setSb1] = useState<{ names: string[]; choice: string } | null>(null);

  const load = useCallback(() => {
    api.getBanks().then(
      (r) => setState({ kind: "ready", ...r }),
      () => setState({ kind: "unavailable" }),
    );
  }, []);
  useEffect(load, [load]);

  if (state.kind === "loading") return null;
  if (state.kind === "unavailable") return <p className="muted">{t.banks.unavailable}</p>;

  const fail = (e: unknown) => {
    console.error(e);
    setBusy(false);
    onMessage(t.banks.connectError);
  };
  const connect = (name: string, country: "NL" | "NO") => {
    setBusy(true);
    api.connect(name, country).catch(fail);
  };
  const startSb1 = () => {
    setBusy(true);
    api.getAspsps("NO").then((list) => {
      setBusy(false);
      const names = list.map((a) => a.name);
      setSb1({ names, choice: names[0] ?? "" });
    }, fail);
  };
  const runSync = () => {
    setBusy(true);
    api.sync().then(
      (r) => {
        setBusy(false);
        const name = (key: string) => (state.kind === "ready" ? state.banks.find((b) => b.key === key)?.name : undefined) ?? key;
        const expired = r.errors.filter((e) => e.error === "expired").map((e) => name(e.bank));
        const failed = r.errors.filter((e) => e.error === "failed").map((e) => name(e.bank));
        const limit = r.errors.filter((e) => e.error === "limit").map((e) => name(e.bank));
        const msg = [expired.length ? t.banks.syncExpired(expired.join(", ")) : "", failed.length ? t.banks.syncFailed(failed.join(", ")) : "", limit.length ? t.banks.syncLimit(limit.join(", ")) : ""]
          .filter(Boolean)
          .join(" ");
        onSynced(r, msg || null);
      },
      (e) => {
        console.error(e);
        setBusy(false);
        onMessage(t.banks.syncFailed(""));
      },
    );
  };
  const remove = (b: api.BankStatus) => {
    if (!window.confirm(t.banks.confirmDisconnect(b.name))) return;
    api.disconnect(b.key).then(load, fail);
  };

  const date = (iso: string) => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
  const has = (country: string, re: RegExp) => state.banks.some((b) => b.country === country && re.test(b.name));

  return (
    <>
      <h2>{t.banks.title}</h2>
      {!state.configured ? (
        <p className="muted">{t.banks.notConfigured}</p>
      ) : (
        <>
          {state.banks.length === 0 && <p className="muted">{t.banks.none}</p>}
          {state.banks.map((b) => {
            const expired = new Date(b.validUntil).getTime() <= Date.now();
            return (
              <div key={b.key} className="row bank">
                <span className="n">
                  {b.name}
                  <small className={expired ? "warn" : undefined}>{expired ? t.banks.expired : t.banks.validUntil(date(b.validUntil))}</small>
                </span>
                <div className="two">
                  <button disabled={busy} onClick={() => connect(b.name, b.country)}>
                    {t.banks.reconnect}
                  </button>
                  <button disabled={busy} className="danger" onClick={() => remove(b)}>
                    {t.banks.disconnect}
                  </button>
                </div>
              </div>
            );
          })}
          {state.banks.length > 0 && (
            <button className="primary" disabled={busy} onClick={runSync}>
              {busy ? t.banks.busy : t.banks.sync}
            </button>
          )}
          <div className="two">
            {!has("NL", /rabobank/i) && (
              <button disabled={busy} onClick={() => connect("Rabobank", "NL")}>
                {t.banks.connectRabo}
              </button>
            )}
            {!has("NO", /sparebank\s*1/i) && !sb1 && (
              <button disabled={busy} onClick={startSb1}>
                {t.banks.connectSb1}
              </button>
            )}
          </div>
          {sb1 && (
            <>
              <label>
                {t.banks.chooseSb1}
                <select value={sb1.choice} onChange={(e) => setSb1({ ...sb1, choice: e.target.value })}>
                  {sb1.names.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <div className="two">
                <button className="primary" disabled={busy || !sb1.choice} onClick={() => connect(sb1.choice, "NO")}>
                  {t.banks.connect}
                </button>
                <button onClick={() => setSb1(null)}>{t.form.cancel}</button>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
