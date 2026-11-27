import { useI18n } from "../i18n";

export type NavKey = "home" | "cost" | "income" | "add";

export function Nav({ current, onGo }: { current: NavKey | null; onGo(k: NavKey): void }) {
  const { t } = useI18n();
  const keys: NavKey[] = ["home", "cost", "income", "add"];
  return (
    <nav aria-label={t.nav.label}>
      <div>
        {keys.map((k) => (
          <button key={k} onClick={() => onGo(k)} aria-current={current === k ? "page" : undefined}>
            {t.nav[k]}
          </button>
        ))}
      </div>
    </nav>
  );
}
