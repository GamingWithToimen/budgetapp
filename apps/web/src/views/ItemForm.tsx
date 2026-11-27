import { CATS, FREQ_KEYS, parseAmount, uid, type Cat, type Currency, type Freq, type Item, type ItemType } from "@budget/core";
import { useState, type FormEvent } from "react";
import { useI18n } from "../i18n";

interface Props {
  item: Item | null;
  type: ItemType;
  onSave(item: Item): void;
  onDelete(item: Item): void;
  onCancel(): void;
}

export function ItemForm({ item, type, onSave, onDelete, onCancel }: Props) {
  const { t, freqLabel, catLabel } = useI18n();
  const [kind, setKind] = useState<ItemType>(item?.type ?? type);
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item?.amount == null ? "" : String(item.amount).replace(".", ","));
  const [currency, setCurrency] = useState<Currency>(item?.currency ?? "EUR");
  const [freq, setFreq] = useState<Freq>(item?.freq ?? "m");
  const [day, setDay] = useState(item?.day ? String(item.day) : "");
  const [cat, setCat] = useState<Cat>(item?.cat ?? "Overig");
  const [err, setErr] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = amount.trim() === "" ? null : parseAmount(amount);
    const d = day.trim() === "" ? null : Number(day);
    if (!name.trim()) return setErr(t.form.errName);
    if (a !== null && Number.isNaN(a)) return setErr(t.form.errAmount);
    if (d !== null && !(Number.isInteger(d) && d >= 1 && d <= 31)) return setErr(t.form.errDay);
    onSave({ id: item?.id ?? uid(), type: kind, name: name.trim(), amount: a, day: d, freq, cat, currency });
  };

  return (
    <>
      <h1>{item ? t.editTitle : t.addTitle}</h1>
      <form onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <label>
          {t.form.type}
          <select value={kind} onChange={(e) => setKind(e.target.value as ItemType)}>
            <option value="cost">{t.form.cost}</option>
            <option value="income">{t.form.income}</option>
          </select>
        </label>
        <label>
          {t.form.name}
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </label>
        <label>
          {t.form.amount}
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0,00" />
        </label>
        <label>
          {t.form.currency}
          <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            <option value="EUR">EUR (€)</option>
            <option value="NOK">NOK (kr)</option>
          </select>
        </label>
        <label>
          {t.form.freq}
          <select value={freq} onChange={(e) => setFreq(e.target.value as Freq)}>
            {FREQ_KEYS.map((f) => (
              <option key={f} value={f}>
                {freqLabel(f)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.form.day}
          <input value={day} onChange={(e) => setDay(e.target.value)} inputMode="numeric" placeholder={t.form.dayPlaceholder} />
        </label>
        <label>
          {t.form.cat}
          <select value={cat} onChange={(e) => setCat(e.target.value as Cat)}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {catLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <p className="warn" role="alert">
          {err}
        </p>
        <button className="primary" type="submit">
          {t.form.save}
        </button>
        <button type="button" onClick={onCancel}>
          {t.form.cancel}
        </button>
        {item && (
          <button type="button" className="danger" onClick={() => onDelete(item)}>
            {t.form.delete}
          </button>
        )}
      </form>
    </>
  );
}
