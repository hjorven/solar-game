// UI elements appear step by step (plan 2.3). Unlocks only grow within a run.
import { PROJECTS, UPGRADES, upgradeCost, type GameState } from "../core/index.ts";
import type { StoryFlag, UiUnlock } from "./types.ts";
import { HUMANITY_W } from "./marks.ts";

export interface UnlockCtx {
  unfolded: boolean;
  skipIntro: boolean;
  flags: ReadonlySet<StoryFlag>;
  seen: ReadonlySet<string>;
}

/** cheapest open offer (upgrade or project of this phase), for the offer strip (50 % rule) */
function cheapestOffer(s: GameState): number {
  let c = Infinity;
  for (const u of UPGRADES) if (u.phase <= s.phase && !s.owned.includes(u.id)) c = Math.min(c, upgradeCost(s, u));
  for (const p of PROJECTS) if (p.phase === s.phase && !s.owned.includes(p.id)) c = Math.min(c, p.costE);
  return c;
}

/** which unlocks hold now (not counting earlier ones) */
export function unlockNow(u: UiUnlock, s: GameState, c: UnlockCtx): boolean {
  const open = c.unfolded || c.skipIntro;
  switch (u) {
    case "menu":
      return true;
    case "hud.energy":
    case "scale":
    case "goal":
    case "dock":
      return open;
    case "hud.power":
      return open && (c.skipIntro || c.flags.has("firstBuy") || s.run.purchases > 0 || s.gen.cell > 1 || s.phase > 1);
    case "offer":
      return open && (s.phase > 1 || c.skipIntro || s.E >= 0.5 * cheapestOffer(s));
    case "more":
    case "amount":
    case "tab.projects":
      return s.phase >= 2;
    case "tab.log":
      return c.seen.has("p2.log") || (c.skipIntro && s.phase >= 2);
    case "auto":
      return s.auto > 0 || s.owned.includes("drone");
    case "hud.mass":
      return s.phase >= 3;
    case "hud.earth":
      return s.phase >= 4 || s.starN !== 1;
    case "tab.swarm":
    case "dial":
      return s.phase >= 5;
    case "kardashev":
      return s.m.P >= HUMANITY_W || c.seen.has("mark.humanity");
    case "tab.stars":
      return c.seen.has("wrap.sys") || c.flags.has("launchSheetSeen") || s.meta.starsDone + s.meta.endlessDone > 0;
  }
}

export const ALL_UNLOCKS: UiUnlock[] = [
  "menu",
  "hud.energy",
  "hud.power",
  "hud.mass",
  "hud.earth",
  "scale",
  "goal",
  "dock",
  "offer",
  "more",
  "amount",
  "auto",
  "dial",
  "tab.projects",
  "tab.swarm",
  "tab.stars",
  "tab.log",
  "kardashev",
];

/** returns a new set when something was added (so the UI can compare by identity), else the same set */
export function growUnlocks(cur: ReadonlySet<UiUnlock>, s: GameState, c: UnlockCtx): ReadonlySet<UiUnlock> {
  let next: Set<UiUnlock> | null = null;
  for (const u of ALL_UNLOCKS) {
    if (cur.has(u)) continue;
    if (unlockNow(u, s, c)) (next ??= new Set(cur)).add(u);
  }
  return next ?? cur;
}
