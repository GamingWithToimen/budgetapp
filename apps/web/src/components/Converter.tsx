import { parseAmount } from "@budget/core";
import { useState } from "react";
import { useI18n } from "../i18n";

interface Props {
  /** Waarde van 1 NOK in euro, of null als er geen koers bekend is. */
  rate: number | null;
  /** Datum van de ECB-koers als die net is opgehaald; null = laatst bekende koers. */
  date: string | null;
}

/** Omrekenhulp: typ een bedrag in kronen en zie meteen hoeveel euro dat is. */
export function Converter({ rate, date }: Props) {
  const { t, money, locale } = useI18n();
  const [nokText, setNokText] = useState("");

  const nok = parseAmount(nokText);
  const result =
    nokText.trim() === "" || Number.isNaN(nok) ? null : rate === null ? t.rateUnavailable : `${money(nok, "NOK")} = ${money(nok * rate)}`;

  const rateText =
    rate === null
      ? null
      : new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(rate);
  const dateText = date ? new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(`${date}T12:00:00Z`)) : null;

  return (
    <>
      <label>
        {t.convertLabel}
        <input value={nokText} inputMode="decimal" placeholder="1000" onChange={(e) => setNokText(e.target.value)} />
      </label>
      {result && (
        <p data-testid="nok-result" className={rate === null ? "warn" : undefined}>
          {result}
        </p>
      )}
      {rateText && <p className="muted">{dateText ? t.rateEcb(dateText, rateText) : t.rateLast(rateText)}</p>}
    </>
  );
}
