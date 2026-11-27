import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Eén gekoppelde bank. Bevat geen transacties, alleen wat nodig is om ze op te halen. */
export interface Session {
  /** country + ":" + name */
  key: string;
  name: string;
  country: string;
  sessionId: string;
  accountIds: string[];
  validUntil: string;
}

export function loadSessions(path: string): Session[] {
  if (!existsSync(path)) return [];
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveSessions(path: string, sessions: Session[]): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(sessions, null, 2), { mode: 0o600 });
  renameSync(tmp, path);
}
