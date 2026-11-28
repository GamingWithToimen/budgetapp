import { parseAmount } from "@budget/core";
import { useState } from "react";
import { useI18n } from "../i18n";

/** "0,085" of "0.085" → 0.085; ongeldig of ≤ 0 → NaN. */
export function parseRate(input: string): number {
  const t = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  const n = Number(t);
  return n > 0 ? n : NaN;
}

export function NokRate({ value, onChange }: { value: number | null; onChange(n: number | null): void }) {
  const { t, money } = useI18n();
  const [text, setText] = useState(value === null ? "" : String(value).replace(".", ","));
  const [err, setErr] = useState(false);

  // Tijdens het typen: een geldige koers telt meteen mee; een foutmelding pas bij het verlaten van het veld.
  const type = (next: string) => {
    setText(next);
    if (next.trim() === "") {
      setErr(false);
      return onChange(null);
    }
    const n = parseRate(next);
    if (!Number.isNaN(n)) {
      setErr(false);
      onChange(n);
    }
  };
  const check = () => setErr(text.trim() !== "" && Number.isNaN(parseRate(text)));

  // Omrekenhulp: typ een bedrag in kronen en zie meteen hoeveel euro dat is.
  const [nokText, setNokText] = useState("");
  const nok = parseAmount(nokText);
  const result =
    nokText.trim() === "" || Number.isNaN(nok)
      ? null
      : value === null
        ? t.convertNeedRate
        : `${money(nok, "NOK")} = ${money(nok * value)}`;

  return (
    <>
      <label>
        {t.nokRate}
        <input value={text} inputMode="decimal" placeholder="0,085" onChange={(e) => type(e.target.value)} onBlur={check} />
        {err && <span className="warn">{t.nokRateError}</span>}
      </label>
      <label>
        {t.convertLabel}
        <input value={nokText} inputMode="decimal" placeholder="1000" onChange={(e) => setNokText(e.target.value)} />
      </label>
      {result && (
        <p data-testid="nok-result" className={value === null ? "warn" : undefined}>
          {result}
        </p>
      )}
    </>
  );
}
