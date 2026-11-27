import { suggestTarget, type Candidate, type Item, type Pick } from "@budget/core";
import { useState } from "react";
import { useI18n } from "../i18n";

interface Props {
  candidates: Candidate[];
  items: Item[];
  onApply(picks: Pick[]): void;
  onCancel(): void;
}

export function ChooseImport({ candidates, items, onApply, onCancel }: Props) {
  const { t, money } = useI18n();
  const [checked, setChecked] = useState<boolean[]>(() => candidates.map(() => false));
  const [targets, setTargets] = useState<string[]>(() => candidates.map((c) => suggestTarget(items, c) ?? ""));

  const apply = () =>
    onApply(candidates.flatMap((candidate, i) => (checked[i] ? [{ candidate, targetId: targets[i] || null }] : [])));

  return (
    <>
      <h1>{t.choose.title}</h1>
      <p className="muted">{candidates.length ? t.choose.help : t.choose.empty}</p>
      {candidates.map((c, i) => (
        <div key={`${c.type}|${c.name}`} style={{ background: "var(--card)", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={{ flexDirection: "row", alignItems: "center", color: "var(--text)" }}>
            <input
              type="checkbox"
              style={{ width: 24, minHeight: 24 }}
              checked={checked[i] ?? false}
              onChange={(e) => setChecked((old) => old.map((v, j) => (j === i ? e.target.checked : v)))}
            />
            <span style={{ flex: 1, overflowWrap: "anywhere" }}>
              {c.name}
              <small className="muted" style={{ display: "block" }}>
                {c.type === "cost" ? t.choose.expense : t.choose.income} · {t.choose.seen(c.count, c.date)}
              </small>
            </span>
            {money(c.amount, c.currency)}
          </label>
          <select
            aria-label={t.choose.link(c.name)}
            value={targets[i] ?? ""}
            onChange={(e) => setTargets((old) => old.map((v, j) => (j === i ? e.target.value : v)))}
          >
            <option value="">{t.choose.newRow}</option>
            {items
              .filter((it) => it.type === c.type)
              .map((it) => (
                <option key={it.id} value={it.id}>
                  {t.choose.update(it.name)}
                </option>
              ))}
          </select>
        </div>
      ))}
      <button className="primary" onClick={apply}>
        {t.choose.apply}
      </button>
      <button onClick={onCancel}>{t.form.cancel}</button>
    </>
  );
}
