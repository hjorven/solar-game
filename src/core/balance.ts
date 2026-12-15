// All game numbers in one place (01-gameplay.md Fassung 3, sim_stufe4 fassung(3) + AKT5 + ZERFALL_DECKEL).
// Units: energy J, power W, mass t, area m², time s. rho in t/m².

export const GROW = 1.15;
export const FLUX1 = 9100; // W/m² at Mercury orbit
export const AREA1 = 4.2e22; // m² sphere at Mercury orbit
export const MERCURY = 3.3e20; // t

export const REP_E = 1e8; // J per replicated factory, paid from running power
export const REP_CAP = 0.8; // replication may use at most 80 % of power
export const REP_WORK = 120; // m² of work per new factory (× 0.7^replicator level)
export const ETA_CAP = 0.5; // effective efficiency never above 50 %
export const CAL_STEP = 0.05; // +5 % swarm power per calibration station
export const RING1_MIN = 1e5; // ring 1 at least 0.1 km²
export const RING1_MIN_FILL_BASE = 1e4; // lower bound for ring-1 fill formula
export const FINAL_ACT_S = 300; // final act lasts at least 5 min
export const ACT_INPUT_WINDOW = 60; // act starts only with input in the last 60 s
export const LIFT_E = 3e7; // J per tonne lifted (star 7)
export const DECAY_PER_MIN = 0.6; // star 6
export const TAP_BASE = 0.25;
export const TAP_SHARE = 0.01;
export const TAP_MAX_PER_S = 10;
export const FLARE_VISIBLE = 12;
export const FLARE_BOOST_S = 15;
export const FLARE_MULT = 7;
export const FLARE_MIN = 240;
export const FLARE_MAX = 360;
export const OFFLINE_MAX = 8 * 3600;
export const OFFLINE_MAX_CARD = 24 * 3600;
/** dial at the start of a run (not the best value on purpose; the player sets it). Affects the
 *  "daily" profile: phase 5 starts offline with this value. */
export const DIAL_START = 0.5;
/** binary star: share of factories at the companion at the start */
export const DIAL2_START = 0.25;

export type GenId = "cell" | "wing" | "smallsat" | "module" | "mirror" | "plant";
export type MassId = "rover" | "driver" | "tug" | "miner";
export type BuildingId = GenId | MassId | "foundry" | "calib";

export interface BuildingDef {
  id: BuildingId;
  phase: number;
  costE: number;
  costM: number;
  /** W for generators, t/s for mass buildings, m²/s for foundries */
  out: number;
  kind: "gen" | "mass" | "foundry" | "calib";
  milestones: boolean;
}

export const BUILDINGS: BuildingDef[] = [
  { id: "cell", phase: 1, costE: 10, costM: 0, out: 1, kind: "gen", milestones: true },
  { id: "wing", phase: 1, costE: 120, costM: 0, out: 6, kind: "gen", milestones: true },
  { id: "smallsat", phase: 1, costE: 1500, costM: 0, out: 35, kind: "gen", milestones: true },
  { id: "module", phase: 2, costE: 2e4, costM: 0, out: 200, kind: "gen", milestones: true },
  { id: "mirror", phase: 2, costE: 3e5, costM: 0, out: 1200, kind: "gen", milestones: true },
  { id: "rover", phase: 3, costE: 1.5e5, costM: 0, out: 0.05, kind: "mass", milestones: true },
  { id: "driver", phase: 3, costE: 3e6, costM: 0, out: 0.8, kind: "mass", milestones: true },
  { id: "plant", phase: 3, costE: 5e6, costM: 300, out: 8e3, kind: "gen", milestones: true },
  { id: "tug", phase: 4, costE: 8e7, costM: 0, out: 5, kind: "mass", milestones: true },
  { id: "miner", phase: 4, costE: 2.5e9, costM: 0, out: 60, kind: "mass", milestones: true },
  { id: "foundry", phase: 4, costE: 5e7, costM: 5e3, out: 1, kind: "foundry", milestones: false },
  { id: "calib", phase: 4, costE: 1e8, costM: 2e4, out: 0.05, kind: "calib", milestones: false },
];
export const GEN_IDS: GenId[] = ["cell", "wing", "smallsat", "module", "mirror", "plant"];
export const MASS_IDS: MassId[] = ["rover", "driver", "tug", "miner"];
export const BUILDING: Record<BuildingId, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b])) as Record<BuildingId, BuildingDef>;

export type UpgradeKind = "emul" | "mmul" | "fmul" | "rho" | "auto" | "rk" | "eta";

export interface UpgradeDef {
  id: string;
  phase: number;
  costE: number;
  costM: number;
  kind: UpgradeKind;
  value: number;
  /** phase-5 upgrades: cost × star luminosity (only from "Better Cells" on, cost >= 1e15) */
  scaleL: boolean;
}

// Phases 1-4 (order as in sim UPG)
export const UPGRADES_EARLY: UpgradeDef[] = [
  { id: "arCoating", phase: 1, costE: 2e3, costM: 0, kind: "emul", value: 2, scaleL: false },
  { id: "multiJunction", phase: 2, costE: 1.5e5, costM: 0, kind: "emul", value: 2, scaleL: false },
  { id: "drone", phase: 2, costE: 1e6, costM: 0, kind: "auto", value: 1, scaleL: false },
  { id: "diamondDrill", phase: 3, costE: 3e7, costM: 0, kind: "mmul", value: 2, scaleL: false },
  { id: "superconductor", phase: 3, costE: 2e8, costM: 0, kind: "emul", value: 2, scaleL: false },
  { id: "stationControl", phase: 3, costE: 5e7, costM: 0, kind: "auto", value: 2, scaleL: false },
  { id: "fab2", phase: 4, costE: 5e9, costM: 0, kind: "fmul", value: 3, scaleL: false },
  { id: "fusionDrive", phase: 4, costE: 2e10, costM: 0, kind: "mmul", value: 3, scaleL: false },
  { id: "thinFilm", phase: 4, costE: 3e10, costM: 0, kind: "rho", value: 0.004, scaleL: false },
  { id: "logisticsAI", phase: 4, costE: 1e10, costM: 0, kind: "auto", value: 3, scaleL: false },
];

// Phase 5, bought in this order by automation and the test player
export const UPGRADES_P5: UpgradeDef[] = [
  { id: "fab3", phase: 5, costE: 2e11, costM: 0, kind: "fmul", value: 3, scaleL: false },
  { id: "rep2", phase: 5, costE: 8e11, costM: 0, kind: "rk", value: 1, scaleL: false },
  { id: "swarmControl", phase: 5, costE: 1e12, costM: 0, kind: "auto", value: 4, scaleL: false },
  { id: "cells1", phase: 5, costE: 1e15, costM: 0, kind: "eta", value: 0.35, scaleL: true },
  { id: "rep3", phase: 5, costE: 1e16, costM: 0, kind: "rk", value: 1, scaleL: true },
  { id: "rep4", phase: 5, costE: 1e19, costM: 0, kind: "rk", value: 1, scaleL: true },
  { id: "graphene", phase: 5, costE: 1e19, costM: 0, kind: "rho", value: 0.0015, scaleL: true },
  { id: "fab4", phase: 5, costE: 1e21, costM: 0, kind: "fmul", value: 3, scaleL: true },
  { id: "rep5", phase: 5, costE: 1e22, costM: 0, kind: "rk", value: 1, scaleL: true },
  { id: "cells2", phase: 5, costE: 1e23, costM: 0, kind: "eta", value: 0.5, scaleL: true },
];
export const UPGRADES = [...UPGRADES_EARLY, ...UPGRADES_P5];
export const UPGRADE: Record<string, UpgradeDef> = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export interface ProjectDef {
  id: "station" | "moon" | "belt" | "mercury";
  phase: number; // bought in this phase, opens phase+1
  costE: number;
  costM: number;
  requires?: string;
}
export const PROJECTS: ProjectDef[] = [
  { id: "station", phase: 1, costE: 1.5e5, costM: 0 },
  { id: "moon", phase: 2, costE: 6e7, costM: 0 },
  { id: "belt", phase: 3, costE: 8e8, costM: 5e4 },
  { id: "mercury", phase: 4, costE: 6e10, costM: 3e5, requires: "thinFilm" },
];
export type ProjectId = ProjectDef["id"];

export const RHO_START = 0.01;
export const ETA_START = 0.25;

/** Named power marks (W) */
export const POWER_MARKS: { id: string; w: number }[] = [
  { id: "household", w: 500 },
  { id: "village", w: 1e6 },
  { id: "powerPlant", w: 1e9 },
  { id: "humanity", w: 2e13 },
  { id: "earthSunlight", w: 1.74e17 },
  { id: "halfSun", w: 1.91e26 },
];

export const FACTORY_MILESTONES = [100, 1e3, 1e4, 1e5, 1e6];

/** Reference times (min, incl. absence) for the speed bonus, per star 1..7 */
export const REF_MIN = [202, 105, 97, 77, 98, 96, 80]; // Kernkorrektur: active ≈ +2, casual 0 (bau/kernkorrektur.md)
export const SEEDS_BASE = 10;
export const SEEDS_SPEED_MAX = 5;
export const SEED_BONUS = 0.1;

/** Milestone multiplier: ×2 at 10, 25, 50, 100, then every 50 */
export function milestoneMult(n: number): number {
  let b = 0;
  if (n >= 10) b++;
  if (n >= 25) b++;
  if (n >= 50) b++;
  if (n >= 100) b++;
  if (n >= 150) b += Math.floor((n - 100) / 50);
  return 2 ** b;
}

/** true if n is a milestone count (10, 25, 50, 100, 150, ...) */
export function isMilestone(n: number): boolean {
  return n === 10 || n === 25 || n === 50 || (n >= 100 && n % 50 === 0);
}
