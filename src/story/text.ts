// Read-only access to the UI dictionaries (names of buildings, projects, core hints). No DOM.
import en from "../i18n/en.json";
import de from "../i18n/de.json";
import type { Lang } from "./types.ts";

const DICT: Record<Lang, Record<string, string>> = { en, de };

export function i18n(key: string, lang: Lang): string | undefined {
  return DICT[lang][key] ?? DICT.en[key];
}

/** short building name (b.<id>.short from Team B), else the full name, else the id */
export function shortName(id: string, lang: Lang): string {
  return i18n(`b.${id}.short`, lang) ?? i18n(`b.${id}`, lang) ?? i18n(`u.${id}`, lang) ?? id;
}
