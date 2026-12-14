import { readJson, writeJson, SETTINGS_KEY, META_KEY } from "./storage.ts";

export interface Settings {
  lang: "en" | "de" | null;
  fx: number; // 0..1
  music: number; // 0..1
  vibration: boolean;
  reduced: boolean | null; // null = follow system
  quality: "auto" | "low" | "high";
  paper: boolean;
  sci: boolean;
  muted: boolean;
}

export const DEFAULT_SETTINGS: Settings = { lang: null, fx: 0.6, music: 0.6, vibration: true, reduced: null, quality: "auto", paper: false, sci: false, muted: false };

export function loadSettings(): Settings {
  return readJson(SETTINGS_KEY, DEFAULT_SETTINGS);
}
export function saveSettings(s: Settings): void {
  writeJson(SETTINGS_KEY, s);
}

/** small device-local flags */
export interface LocalMeta {
  lastExport: number; // ms
  iosHintShown: boolean;
  firstSeen: number;
  exportReminderStar: number;
}
export const DEFAULT_LOCAL: LocalMeta = { lastExport: 0, iosHintShown: false, firstSeen: 0, exportReminderStar: 0 };
export function loadLocal(): LocalMeta {
  return readJson(META_KEY, DEFAULT_LOCAL);
}
export function saveLocal(m: LocalMeta): void {
  writeJson(META_KEY, m);
}
