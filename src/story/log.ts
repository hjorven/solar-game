// Log book: everything shown, with star, game time and world year (plan 1.2 rule 5). Max 400 entries.
import type { LogEntry } from "./types.ts";

export const LOG_MAX = 400;

export class LogBook {
  /** oldest first */
  entries: LogEntry[];
  constructor(entries: LogEntry[] = []) {
    this.entries = entries.slice(-LOG_MAX);
  }
  add(e: LogEntry): void {
    this.entries.push(e);
    if (this.entries.length > LOG_MAX) this.entries.splice(0, this.entries.length - LOG_MAX);
  }
}

export function validLogEntry(x: unknown): x is LogEntry {
  if (!x || typeof x !== "object") return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.star === "number" &&
    Number.isFinite(e.star) &&
    typeof e.runT === "number" &&
    Number.isFinite(e.runT) &&
    (e.year === undefined || typeof e.year === "number") &&
    (e.readBy === undefined || typeof e.readBy === "string")
  );
}
