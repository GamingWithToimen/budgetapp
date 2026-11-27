import { LANGS, useI18n, type Lang } from "../i18n";

export function LangSwitch() {
  const { t, lang, setLang } = useI18n();
  return (
    <label>
      {t.language}
      <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
        {(Object.keys(LANGS) as Lang[]).map((l) => (
          <option key={l} value={l}>
            {LANGS[l].label}
          </option>
        ))}
      </select>
    </label>
  );
}
