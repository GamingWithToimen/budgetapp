import { totalEur, type Item, type ItemType } from "@budget/core";
import { byDay, Row } from "../components/Row";
import { useI18n } from "../i18n";

interface Props {
  type: ItemType;
  items: Item[];
  nokEur: number | null;
  onEdit(item: Item): void;
  onAdd(): void;
}

export function List({ type, items, nokEur, onEdit, onAdd }: Props) {
  const { t, money } = useI18n();
  return (
    <>
      <h1>{type === "cost" ? t.fixedCosts : t.income}</h1>
      <p className="muted">{t.perMonthTap(money(totalEur(items, type, nokEur).total))}</p>
      {byDay(items, type).map((i) => (
        <Row key={i.id} item={i} onClick={() => onEdit(i)} />
      ))}
      <button className="primary" onClick={onAdd}>
        {t.addRow}
      </button>
    </>
  );
}
