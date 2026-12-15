// Public entry of the game core. Pure TypeScript, no DOM.
export * from "./balance.ts";
export * from "./state.ts";
export * from "./events.ts";
export * from "./commands.ts";
export * from "./metrics.ts";
export * from "./view.ts";
export * from "./save.ts";
export * from "./offline.ts";
export * from "./stars.ts";
export { ACHIEVEMENTS } from "./achievements.ts";
export { tick, ONLINE_DT, OFFLINE_DT, type TickOptions } from "./tick.ts";
export {
  buildingCost,
  buildingVisible,
  canBuyProject,
  count,
  currentProject,
  effEta,
  factoryRate,
  massRate,
  maxAffordable,
  payback,
  power,
  powerGen,
  powerSwarm,
  projectCost,
  upgradeAvailable,
  upgradeCost,
  costK,
  maxK,
} from "./economy.ts";
export { chooseBuy, runShop } from "./automation.ts";
export { flareVisible, flareLeft, boostLeft, boostMult } from "./flares.ts";
export { cardPoints, cardPointsFree, availableCards, speedBonus } from "./prestige.ts";
export { ringFill, coverage, totalCoverage, shares } from "./swarm.ts";

import type { GameEvent } from "./events.ts";
import type { GameState } from "./state.ts";
import { ONLINE_DT, tick } from "./tick.ts";

/**
 * Fixed-step clock: feed real elapsed ms, it runs as many 100-ms steps as fit and returns the
 * interpolation fraction (0..1) for display. Caps the backlog at maxSteps (rest -> offline catch-up).
 */
export class Stepper {
  acc = 0;
  advance(s: GameState, ms: number, maxSteps = 50): number {
    this.acc += ms / 1000;
    let n = 0;
    while (this.acc >= ONLINE_DT && n < maxSteps) {
      tick(s, ONLINE_DT);
      this.acc -= ONLINE_DT;
      n++;
    }
    if (n >= maxSteps) this.acc = Math.min(this.acc, ONLINE_DT);
    return this.acc / ONLINE_DT;
  }
}

/** take all queued events */
export function drainEvents(s: GameState): GameEvent[] {
  const e = s.events;
  s.events = [];
  return e;
}
