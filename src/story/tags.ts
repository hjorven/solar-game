// Speaker tags, world years and message age (plan 1.2 rules 7 and 9).
import type { GameState } from "../core/state.ts";
import type { Lang, Voice } from "./types.ts";

const NAME: Record<Voice, [en: string, de: string]> = {
  ground: ["KIRUNA", "KIRUNA"],
  ines: ["INES", "INES"],
  mika: ["MIKA", "MIKA"],
  archive: ["KIRUNA ARCHIVE", "ARCHIV KIRUNA"],
  sys: ["SYS", "SYS"],
  log: ["LOG", "LOGBUCH"],
};

/** light years to Earth per star (age of a message in years), stars 2..7 */
export const LIGHT_YEARS: Record<number, number> = { 2: 4, 3: 11, 4: 19, 5: 33, 6: 58, 7: 90 };

/** ring years 1..11 on star 1; final act 2104 */
const RING_YEAR = [2068, 2070, 2072, 2074, 2076, 2079, 2091, 2093, 2095, 2097, 2099, 2101];
const PHASE_YEAR = [2049, 2049, 2050, 2053, 2061, 2068];

/** world year on star 1 from the game state */
export function worldYear(s: GameState): number {
  if (s.finalAct || s.done) return 2104;
  if (s.phase >= 5) return RING_YEAR[Math.min(11, s.swarms[0]?.closed ?? 0)];
  return PHASE_YEAR[Math.max(1, Math.min(5, s.phase))];
}

/** context frozen when a line is shown, so the tag stays the same in the log */
export interface TagCtx {
  star: number;
  /** world year (star 1) */
  year?: number;
  /** star 1: phase >= 3 when shown, so the year goes behind the name */
  withYear: boolean;
}

export function voiceName(v: Voice, lang: Lang): string {
  return NAME[v][lang === "de" ? 1 : 0];
}

/** "KIRUNA", "INES · 2061", "MIKA · 11 Y AGO", "ARCHIV KIRUNA · VOR 58 J" */
export function tagFor(v: Voice, ctx: TagCtx, lang: Lang): string {
  const name = voiceName(v, lang);
  if (v === "sys") return name;
  const ly = LIGHT_YEARS[ctx.star];
  if (ly !== undefined && v !== "log") return lang === "de" ? `${name} · VOR ${ly} J` : `${name} · ${ly} Y AGO`;
  if (ctx.star === 1 && ctx.year !== undefined && (ctx.withYear || v === "log")) return `${name} · ${ctx.year}`;
  return name;
}

/** Ines' lines on other stars are system explanations (p3.auto, ring.3, ...): shown as SYS there.
 *  Ines is light years away; the archive tag with age would also be too long for 2 lines (wrap test). */
export function voiceOnStar(v: Voice, star: number): Voice {
  return star === 1 || v !== "ines" ? v : "sys";
}

/** voice of the "back" line (rule 9): ground until mark.lamp, then Ines, from ring 6 Mika, stars 5 to 7 and endless archive */
export function currentVoice(star: number, seen: ReadonlySet<string>, ring: number): Voice {
  if (star === 0 || star >= 5) return "archive";
  if (star >= 2) return "mika";
  if (ring >= 6 || seen.has("ring.6")) return "mika";
  if (seen.has("mark.lamp")) return "ines";
  return "ground";
}

/** "4 h", "23 h 59 min", "12 min" */
export function awayText(sec: number): string {
  const m = Math.max(0, Math.floor(sec / 60));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}
