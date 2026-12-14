// Tiny i18n: flat keys, {placeholders}, Intl.PluralRules, switch without reload.
import en from "./en.json";
import de from "./de.json";

export type Lang = "en" | "de";
const DICT: Record<Lang, Record<string, string>> = { en, de };
let cur: Lang = "en";
let pseudo = false;
const listeners: (() => void)[] = [];

/** pick from saved setting, else navigator.languages (de* -> German), else English */
export function detectLang(saved?: string | null): Lang {
  if (saved === "en" || saved === "de") return saved;
  const langs = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [];
  for (const l of langs) {
    if (!l) continue;
    if (l.toLowerCase().startsWith("de")) return "de";
    if (l.toLowerCase().startsWith("en")) return "en";
  }
  return "en";
}

export function setLang(l: Lang): void {
  cur = l;
  if (typeof document !== "undefined") document.documentElement.lang = l;
  for (const f of listeners) f();
}
export function lang(): Lang {
  return cur;
}
export function onLang(f: () => void): void {
  listeners.push(f);
}
/** test helper: all strings +40 % longer */
export function setPseudo(on: boolean): void {
  pseudo = on;
}

export function has(key: string): boolean {
  return key in DICT[cur] || key in DICT.en;
}

export function t(key: string, p?: Record<string, string | number>): string {
  let s = DICT[cur][key] ?? DICT.en[key] ?? key;
  if (p) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in p ? String(p[k]) : m));
  if (pseudo && s.length) s = s + " " + "·".repeat(Math.ceil(s.length * 0.4));
  return s;
}

const plurals: Partial<Record<Lang, Intl.PluralRules>> = {};
/** key + "." + plural category, falling back to key */
export function tp(key: string, n: number, p?: Record<string, string | number>): string {
  const pr = (plurals[cur] ??= new Intl.PluralRules(cur));
  const k2 = key + "." + pr.select(n);
  return t(has(k2) ? k2 : key, { n, ...p });
}
