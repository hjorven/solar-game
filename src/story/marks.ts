// Power scale (plan 2.4): log ladder 1 W .. 1e27 W, anchors "humanity" and "sun" always visible.
import type { Lang, ScaleMark, ScaleView } from "./types.ts";

export interface MarkDef {
  id: string;
  w: number;
  en: string;
  de: string;
  anchor?: boolean;
}

export const MARKS: MarkDef[] = [
  { id: "nightlight", w: 1, en: "Nightlight", de: "Nachtlicht" },
  { id: "lamp", w: 10, en: "Reading lamp", de: "Leselampe" },
  { id: "fridge", w: 100, en: "Fridge", de: "Kühlschrank" },
  { id: "house", w: 1e3, en: "House", de: "Haus" },
  { id: "street", w: 1e4, en: "School", de: "Schule" },
  { id: "village", w: 1e5, en: "Village", de: "Dorf" },
  { id: "mw", w: 1e6, en: "Hospital", de: "Krankenhaus" },
  { id: "town", w: 1e7, en: "Small town", de: "Kleinstadt" },
  { id: "city", w: 1e9, en: "City", de: "Großstadt" },
  { id: "country", w: 1e11, en: "Country", de: "Land" },
  { id: "humanity", w: 1.9e13, en: "Humanity", de: "Menschheit", anchor: true },
  { id: "earthSun", w: 1.74e17, en: "Sunlight on Earth", de: "Sonnenlicht auf der Erde" },
  { id: "halfSun", w: 1.9e26, en: "Half the sun", de: "Halbe Sonne" },
  { id: "sun", w: 3.8e26, en: "Sun", de: "Sonne", anchor: true },
];

export const HUMANITY_W = 1.9e13;

/** Kardashev K = (log10 W - 6) / 10 */
export function kardashev(w: number): number {
  return (Math.log10(Math.max(w, 1)) - 6) / 10;
}

/** index of the first mark not reached yet (MARKS.length = all reached) */
export function nextMarkIndex(w: number): number {
  let i = 0;
  while (i < MARKS.length && w >= MARKS[i].w) i++;
  return i;
}

/** progress 0..1 towards mark i on a log scale from the previous mark (or 0.1 W) */
export function markProgress(w: number, i: number): number {
  if (i >= MARKS.length) return 1;
  const lo = i > 0 ? MARKS[i - 1].w : 0.1;
  const hi = MARKS[i].w;
  if (w <= lo) return 0;
  return Math.max(0, Math.min(1, Math.log(w / lo) / Math.log(hi / lo)));
}

/**
 * Scale builder with a cache: mark lists only change when the next-mark index or the language changes,
 * so update() does not rebuild arrays every frame (performance test).
 */
export class ScaleBuilder {
  private key = "";
  private marks: ScaleMark[] = [];
  private hidden: string[] = [];
  private next: ScaleMark | null = null;

  view(w: number, lang: Lang, kUnlocked: boolean): ScaleView {
    const ni = nextMarkIndex(w);
    const key = ni + lang;
    if (key !== this.key) {
      this.key = key;
      const marks: ScaleMark[] = [];
      const hidden: string[] = [];
      MARKS.forEach((m, i) => {
        const shown = i < ni || i === ni || i === ni + 1 || m.anchor;
        if (shown) marks.push({ id: m.id, w: m.w, label: lang === "de" ? m.de : m.en });
        else hidden.push(m.id);
      });
      this.marks = marks;
      this.hidden = hidden;
      this.next = ni < MARKS.length ? marks.find((m) => m.id === MARKS[ni].id) ?? null : null;
    }
    return { powerW: w, marks: this.marks, hidden: this.hidden, next: this.next, k: kUnlocked ? kardashev(w) : null };
  }
}

/** label of a mark by id */
export function markLabel(id: string, lang: Lang): string {
  const m = MARKS.find((x) => x.id === id);
  return m ? (lang === "de" ? m.de : m.en) : id;
}
