// About 40 achievements. Checked once per second of game time. Stored in meta (kept across stars).
import { POWER_MARKS } from "./balance.ts";
import { pushEvent } from "./events.ts";
import { has, type GameState } from "./state.ts";

type Check = (s: GameState) => boolean;

const maxClosed = (s: GameState) => Math.max(...s.swarms.map((w) => w.closed));

export const ACHIEVEMENTS: { id: string; check: Check }[] = [
  { id: "firstPurchase", check: (s) => s.run.purchases >= 1 },
  ...POWER_MARKS.map((m) => ({ id: "power_" + m.id, check: (s: GameState) => s.marks.includes(m.id) })),
  { id: "noTapPhase1", check: (s) => s.phase >= 2 && s.run.tapsP1 === 0 && !s.meta.cards.includes("quickStart") },
  { id: "taps1000", check: (s) => s.meta.totals.taps >= 1000 },
  { id: "flares5", check: (s) => s.meta.totals.flares >= 5 },
  { id: "flares25", check: (s) => s.meta.totals.flares >= 25 },
  { id: "phase2", check: (s) => s.phase >= 2 },
  { id: "phase3", check: (s) => s.phase >= 3 },
  { id: "phase4", check: (s) => s.phase >= 4 },
  { id: "phase5", check: (s) => s.phase >= 5 },
  { id: "cells100", check: (s) => s.gen.cell >= 100 },
  { id: "modules50", check: (s) => s.gen.module >= 50 },
  { id: "drivers25", check: (s) => s.mass.driver >= 25 },
  { id: "foundries10", check: (s) => s.nF >= 10 },
  { id: "factories1k", check: (s) => s.F >= 1e3 },
  { id: "factories1M", check: (s) => s.F >= 1e6 },
  { id: "calib50", check: (s) => s.kal >= 50 },
  { id: "ring1", check: (s) => maxClosed(s) >= 1 },
  { id: "ring6", check: (s) => maxClosed(s) >= 6 },
  { id: "ring11", check: (s) => maxClosed(s) >= 11 },
  { id: "finalAct", check: (s) => s.finalAct },
  { id: "graphene", check: (s) => has(s, "graphene") },
  { id: "betterCells2", check: (s) => has(s, "cells2") },
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: "star" + n, check: (s: GameState) => s.meta.starsDone >= n || (s.done && s.starN === n) })),
  { id: "lightMercury", check: (s) => s.done && s.starN === 1 && s.mined / s.star.src < 0.25 },
  {
    id: "fastRings",
    check: (s) => s.phase >= 5 && s.swarms[0].closed >= 11 && s.swarms[0].ringTimes[10] - (s.phaseTimes[4] ?? 0) < 3600,
  },
  { id: "speedBonus3", check: (s) => !!s.wrap && s.wrap.speedBonus >= 3 },
  { id: "speedBonus5", check: (s) => !!s.wrap && s.wrap.speedBonus >= 5 },
  { id: "binaryCompanion", check: (s) => s.swarms.length > 1 && s.swarms[1].closed >= 11 },
  { id: "endless1", check: (s) => s.meta.endlessDone >= 1 || (s.done && s.starN === 0) },
  { id: "endless5", check: (s) => s.meta.endlessDone >= 5 },
  { id: "allCards", check: (s) => s.meta.cards.length >= 8 },
];

export function checkAchievements(s: GameState): void {
  const got = s.meta.achievements;
  for (const a of ACHIEVEMENTS) {
    if (got.includes(a.id)) continue;
    if (a.check(s)) {
      got.push(a.id);
      pushEvent(s.events, { type: "achievement", id: a.id });
    }
  }
}
