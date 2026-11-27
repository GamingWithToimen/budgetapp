import { clean, type Item } from "@budget/core";

/** Downloadt alle regels als JSON, in hetzelfde formaat als de oorspronkelijke app. */
export function downloadBackup(items: Item[]): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(items, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `budget-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Leest en controleert een back-up. Gooit bij een ongeldig bestand. */
export async function readBackup(file: File): Promise<Item[]> {
  return clean(JSON.parse(await file.text()));
}
