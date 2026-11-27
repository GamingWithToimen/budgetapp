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
  const { t } = useI18n();
  const [text, setText] = useState(value === null ? "" : String(value).replace(".", ","));
  const [err, setErr] = useState(false);

  const commit = () => {
    if (text.trim() === "") {
      setErr(false);
      return onChange(null);
    }
    const n = parseRate(text);
    setErr(Number.isNaN(n));
    if (!Number.isNaN(n)) onChange(n);
  };

  return (
    <label>
      {t.nokRate}
      <input value={text} inputMode="decimal" placeholder="0,085" onChange={(e) => setText(e.target.value)} onBlur={commit} />
      {err && <span className="warn">{t.nokRateError}</span>}
    </label>
  );
}
