import type { Item } from "@budget/core";
import { useI18n } from "../i18n";

export function Row({ item, onClick }: { item: Item; onClick(): void }) {
  const { t, money, freqLabel, catLabel } = useI18n();
  const sub = freqLabel(item.freq) + (item.day ? ` · ${t.day} ${item.day}` : "") + (item.type === "cost" ? ` · ${catLabel(item.cat)}` : "");
  return (
    <button className="row" onClick={onClick}>
      <span className="d">{item.day ?? "–"}</span>
      <span className="n">
        {item.name}
        <small>{sub}</small>
      </span>
      <span className={item.amount === null ? "warn" : ""}>{item.amount === null ? t.fillIn : money(item.amount, item.currency)}</span>
    </button>
  );
}

export const byDay = (items: Item[], type: Item["type"]) =>
  items.filter((i) => i.type === type).sort((a, b) => (a.day ?? 99) - (b.day ?? 99));
