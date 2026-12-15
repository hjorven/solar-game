// localStorage wrapper: one key constant, backup of the previous save, persist(), quota errors.
export const SAVE_KEY = "solarsails.save.v1";
export const SAVE_BAK = SAVE_KEY + ".bak";
export const SETTINGS_KEY = "solarsails.settings.v1";
export const META_KEY = "solarsails.meta.v1"; // small flags (hints shown, last export)

export type SaveResult = "ok" | "quota" | "unavailable";

function ls(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readSave(): { main: string | null; bak: string | null } {
  const s = ls();
  if (!s) return { main: null, bak: null };
  try {
    return { main: s.getItem(SAVE_KEY), bak: s.getItem(SAVE_BAK) };
  } catch {
    return { main: null, bak: null };
  }
}

export function writeSave(text: string): SaveResult {
  const s = ls();
  if (!s) return "unavailable";
  try {
    const prev = s.getItem(SAVE_KEY);
    if (prev) s.setItem(SAVE_BAK, prev);
    s.setItem(SAVE_KEY, text);
    return "ok";
  } catch (e) {
    const name = (e as { name?: string })?.name ?? "";
    return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" ? "quota" : "unavailable";
  }
}

export function clearSave(): void {
  const s = ls();
  if (!s) return;
  for (const k of [SAVE_KEY, SAVE_BAK, META_KEY]) s.removeItem(k);
}

export function readJson<T>(key: string, fallback: T): T {
  try {
    const v = ls()?.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}
export function writeJson(key: string, v: unknown): void {
  try {
    ls()?.setItem(key, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

/** ask the browser to keep our storage (where supported) */
export function requestPersist(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* ignore */
  }
}
