// Starseeds, star chart, travel to the next star.
import { SEEDS_BASE, SEEDS_SPEED_MAX } from "./balance.ts";
import { pushEvent } from "./events.ts";
import { CARDS, newGame, type CardId, type GameState, type MetaState } from "./state.ts";

/** speed bonus: +1 per full 10 % under the reference time, max +5 */
export function speedBonus(refMin: number, timeS: number): number {
  if (refMin <= 0) return 0;
  const ref = refMin * 60;
  if (timeS >= ref) return 0;
  return Math.min(SEEDS_SPEED_MAX, Math.floor(((ref - timeS) / ref) * 10 + 1e-9));
}

/** deep copy of plain JSON data. structuredClone needs Safari 15.4; meta is plain JSON, so this works everywhere */
export function cloneJson<T>(v: T): T {
  return typeof structuredClone === "function" ? structuredClone(v) : (JSON.parse(JSON.stringify(v)) as T);
}

/** Called once at 100 %: freezes the seeds of this star. */
export function completeStar(s: GameState): void {
  if (s.wrap) return;
  const endless = s.starN === 0;
  const sb = endless ? 0 : speedBonus(s.star.refMin, s.t);
  const seeds = endless ? 0 : SEEDS_BASE + sb + (s.meta.cards.includes("stardust") ? 2 : 0);
  s.wrap = { seeds, speedBonus: sb, time: s.t };
  const key = endless ? "endless" : String(s.starN);
  if (!(s.meta.best[key] <= s.t)) s.meta.best[key] = s.t;
  pushEvent(s.events, { type: "starWrapped", seeds, speedBonus: sb });
  pushEvent(s.events, { type: "hint", id: "prestige" });
}

/** star chart points: 1 per wrapped star + 1 per 10 achievements */
export function cardPoints(meta: MetaState): number {
  return meta.starsDone + meta.endlessDone + Math.floor(meta.achievements.length / 10);
}

export function cardPointsFree(meta: MetaState): number {
  return cardPoints(meta) - meta.cards.length;
}

/** Cards that could be picked now (after this prestige the point of the current star counts). */
export function availableCards(meta: MetaState): CardId[] {
  return CARDS.filter((c) => !meta.cards.includes(c));
}

/**
 * Travel to the next star. Only possible at 100 %. Returns the new state (the old one is left untouched).
 * `card` is taken if a star-chart point is free after this star.
 */
export function prestige(s: GameState, card?: CardId, seed?: number): GameState | null {
  if (!s.done || !s.wrap) return null;
  const meta: MetaState = cloneJson(s.meta);
  if (s.starN === 0) meta.endlessDone++;
  else {
    meta.starsDone = Math.max(meta.starsDone, s.starN);
    meta.seeds += s.wrap.seeds;
    meta.seedsByStar[s.starN - 1] = s.wrap.seeds;
  }
  if (card && !meta.cards.includes(card) && cardPointsFree(meta) > 0) meta.cards.push(card);
  const nextStar = s.starN === 0 || s.starN >= 7 ? 0 : s.starN + 1;
  const ns = newGame({ seed: seed ?? (Math.imul(s.seed | 0, 1103515245) + 12345) >>> 1, star: nextStar, meta, flareMode: s.flare.mode });
  ns.autoOn = [...s.autoOn];
  ns.autoQueue = s.autoQueue;
  pushEvent(ns.events, { type: "prestige", star: nextStar });
  return ns;
}
