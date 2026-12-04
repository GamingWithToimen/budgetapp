import { totalEur, type Item, type ItemType } from "@budget/core";
import { useRef, type ReactNode } from "react";
import { byDay, Row } from "../components/Row";
import { LangSwitch } from "../components/LangSwitch";
import { useI18n } from "../i18n";

interface Props {
  items: Item[];
  nokEur: number | null;
  onList(type: ItemType): void;
  onEdit(item: Item): void;
  onImportCsv?(file: File): void;
  onBackupDownload?(): void;
  onBackupRestore?(file: File): void;
  /** Extra blokken onder Gegevens (koers, banken). */
  children?: ReactNode;
  /** "Tot je salaris", onder de maandtotalen. */
  forecast?: ReactNode;
}

export function Home({ items, nokEur, onList, onEdit, onImportCsv, onBackupDownload, onBackupRestore, children, forecast }: Props) {
  const { t, money } = useI18n();
  const csvInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);

  const known = items.some((i) => i.type === "income" && i.amount !== null);
  const missing = items.filter((i) => i.amount === null).length;
  const inc = totalEur(items, "income", nokEur);
  const cost = totalEur(items, "cost", nokEur);
  const skippedNok = inc.skippedNok + cost.skippedNok;

  const pickFile = (cb?: (f: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f && cb) cb(f);
  };

  return (
    <div className="cols">
      <section className="col">
        <h1>{t.myMonth}</h1>
        <div className="hero">
          {t.leftAfter}
          <b id="left">{known ? money(inc.total - cost.total) : "€ –"}</b>
          {known ? t.avgPerMonth : t.fillIncomeFirst}
        </div>
        <div className="two">
          <button className="card" onClick={() => onList("income")}>
            <span>{t.income}</span>
            <b>{known ? money(inc.total) : t.fillIn}</b>
          </button>
          <button className="card" onClick={() => onList("cost")}>
            <span>{t.fixedCosts}</span>
            <b>{money(cost.total)}</b>
          </button>
        </div>
        {missing > 0 && <p className="warn">{t.missing(missing)}</p>}
        {skippedNok > 0 && <p className="warn">{t.nokSkipped(skippedNok)}</p>}
        {forecast}
        <h2>{t.byDate}</h2>
        {byDay(items, "cost").map((i) => (
          <Row key={i.id} item={i} onClick={() => onEdit(i)} />
        ))}
      </section>
      <section className="col">
        <h2>{t.data}</h2>
        <button onClick={() => csvInput.current?.click()}>{t.importCsv}</button>
        <div className="two">
          <button onClick={onBackupDownload}>{t.downloadBackup}</button>
          <button onClick={() => backupInput.current?.click()}>{t.restoreBackup}</button>
        </div>
        <p className="muted">{t.localOnly}</p>
        <LangSwitch />
        {children}
      </section>
      <input ref={csvInput} type="file" accept=".csv,text/csv" hidden data-testid="csv-input" onChange={pickFile(onImportCsv)} />
      <input ref={backupInput} type="file" accept=".json,application/json" hidden data-testid="backup-input" onChange={pickFile(onBackupRestore)} />
    </div>
  );
}
