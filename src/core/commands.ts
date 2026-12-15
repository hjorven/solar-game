// Player commands. The UI changes state only through these.
import { BUILDING, PROJECTS, UPGRADE, TAP_BASE, TAP_MAX_PER_S, TAP_SHARE, type BuildingId, type ProjectId } from "./balance.ts";
import { buyBuilding, buyProject, buyUpgrade, maxAffordable, powerGen, powerSwarm } from "./economy.ts";
import { pushEvent } from "./events.ts";
import { catchFlare as catchFlareCore } from "./flares.ts";
import { prestige as prestigeCore } from "./prestige.ts";
import type { CardId, GameState } from "./state.ts";

export type Qty = number | "max";

/** Buy a building (qty or "max"), an upgrade or a project by id. Returns how many were bought. */
export function buy(s: GameState, id: string, qty: Qty = 1): number {
  noteInput(s);
  if (id in BUILDING) {
    const b = id as BuildingId;
    const k = qty === "max" ? maxAffordable(s, b) : Number.isFinite(qty) ? Math.floor(qty) : 0;
    return k >= 1 ? buyBuilding(s, b, k, false) : 0;
  }
  if (UPGRADE[id]) return buyUpgrade(s, id, false) ? 1 : 0;
  if (PROJECTS.some((p) => p.id === id)) return buyProject(s, id as ProjectId, false) ? 1 : 0;
  return 0;
}

/** Replication dial 0..0.95 in 5 % steps. Locked in the final act. */
export function setDial(s: GameState, v: number): boolean {
  noteInput(s);
  if (s.finalAct || s.done || !Number.isFinite(v)) return false;
  const nv = Math.max(0, Math.min(0.95, Math.round(v * 20) / 20));
  if (nv !== s.dial) {
    s.dial = nv;
    s.dialChangedAt = s.t;
  }
  return true;
}

/** Binary star: share of factories at the companion 0..1 in 5 % steps. */
export function setCompanionDial(s: GameState, v: number): boolean {
  noteInput(s);
  if (s.finalAct || s.done || s.swarms.length < 2 || !Number.isFinite(v)) return false;
  s.dial2 = Math.max(0, Math.min(1, Math.round(v * 20) / 20));
  s.dialChangedAt = s.t;
  return true;
}

/** Queue a project (bought automatically when affordable) or clear the queue. */
export function queue(s: GameState, id: ProjectId | null): void {
  noteInput(s);
  s.queued = id;
}

export function catchFlare(s: GameState): boolean {
  noteInput(s);
  return catchFlareCore(s);
}

/** Tap (phases 1 and 2 only, max 10 per second). Returns energy gained. */
export function tap(s: GameState): number {
  noteInput(s);
  if (s.phase > 2 || s.done) return 0;
  const sec = Math.floor(s.t);
  if (sec !== s.tapSecond) {
    s.tapSecond = sec;
    s.tapCount = 0;
  }
  if (s.tapCount >= TAP_MAX_PER_S) return 0;
  s.tapCount++;
  const gain = TAP_BASE + TAP_SHARE * (powerGen(s) + powerSwarm(s));
  s.E += gain;
  s.run.taps++;
  if (s.phase === 1) s.run.tapsP1++;
  s.meta.totals.taps++;
  pushEvent(s.events, { type: "tap", gain });
  return gain;
}

/** Travel to the next star (only at 100 %). Returns the new state or null. */
export function prestige(s: GameState, card?: CardId): GameState | null {
  return prestigeCore(s, card);
}

/** Change a ring's tilt (purely visual). */
export function arrangeRing(s: GameState, ring: number, tilt: number, swarm = 0): void {
  const w = s.swarms[swarm];
  if (!w || !Number.isInteger(ring) || ring < 0 || ring >= w.tilts.length || !Number.isFinite(tilt)) return;
  w.tilts[ring] = Math.max(-1.2, Math.min(1.2, tilt));
}

/** Any player input (the final act needs input in the last 60 s). */
export function noteInput(s: GameState): void {
  s.lastInput = s.t;
}

/** Switch an automation level (1..4) on or off. */
export function setAutomation(s: GameState, level: number, on: boolean): void {
  if (level >= 1 && level <= 4) s.autoOn[level - 1] = on;
}
