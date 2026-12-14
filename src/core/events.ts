// Event queue. The core pushes, UI / audio / scene drain. The core never calls them directly.
import type { Phase } from "../render/types.ts";

export type GameEvent =
  // scene events (same shape as SceneEvent in src/render/types.ts)
  | { type: "tap"; gain: number }
  | { type: "purchase"; building: string; qty: number; auto: boolean }
  | { type: "milestone"; building: string; n: number }
  | { type: "factoryMilestone"; n: number }
  | { type: "ringClosed"; ring: number; companion?: boolean }
  | { type: "phaseChanged"; phase: Phase }
  | { type: "flareSpawned" }
  | { type: "flareCaught"; auto: boolean }
  | { type: "flareMissed" }
  | { type: "finalActBegan" }
  | { type: "starWrapped"; seeds: number; speedBonus: number }
  // UI events
  | { type: "upgrade"; id: string; auto: boolean }
  | { type: "project"; id: string; auto: boolean }
  | { type: "powerMark"; id: string; w: number }
  | { type: "achievement"; id: string }
  | { type: "hint"; id: HintId }
  | { type: "throttled"; on: boolean }
  | { type: "prestige"; star: number };

export type HintId =
  | "tap"
  | "drag"
  | "flare"
  | "queued"
  | "mass"
  | "factory"
  | "dial"
  | "throttled"
  | "ring1"
  | "ring11"
  | "prestige";

export function pushEvent(q: GameEvent[], e: GameEvent): void {
  q.push(e);
  if (q.length > 500) q.splice(0, q.length - 500); // nobody drains (tests, offline): keep bounded
}
