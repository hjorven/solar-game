// Builds the SceneView (src/render/types.ts) from the game state. Palette is a placeholder, the UI sets it.
import type { Phase, SceneView, SwarmView } from "../render/types.ts";
import { boostLeft, flareLeft } from "./flares.ts";
import { sourceUsed } from "./metrics.ts";
import type { GameState, SwarmState } from "./state.ts";
import { coverage, ringFill } from "./swarm.ts";

function swarmView(w: SwarmState): SwarmView {
  return {
    closed: w.closed,
    fill: ringFill(w),
    tilts: w.tilts.length ? w.tilts : new Array(12).fill(0),
    coverage: w.closed >= 11 ? coverage(w) : 0,
  };
}

export function sceneView(s: GameState, opts: Partial<Pick<SceneView, "palette" | "paper" | "reducedMotion" | "quality">> = {}): SceneView {
  const ph = Math.max(1, Math.min(5, s.phase)) as Phase;
  return {
    phase: ph,
    maxPhase: ph,
    star: s.star.look,
    palette: opts.palette ?? { bg: "#000000", fg: "#ffffff", accent: "#f2b200" },
    paper: opts.paper ?? false,
    reducedMotion: opts.reducedMotion ?? false,
    quality: opts.quality ?? "high",
    cells: s.gen.cell,
    wings: s.gen.wing,
    smallsats: s.gen.smallsat,
    modules: s.gen.module,
    mirrors: s.gen.mirror,
    rovers: s.mass.rover,
    drivers: s.mass.driver,
    plants: s.gen.plant,
    tugs: s.mass.tug,
    miners: s.mass.miner,
    foundries: s.nF,
    factories: s.F,
    calibration: s.kal,
    massRate: s.m.massRate,
    sailArea: s.swarms.reduce((a, w) => a + w.A, 0),
    swarm: swarmView(s.swarms[0]),
    companion: s.swarms.length > 1 ? swarmView(s.swarms[1]) : null,
    sourceUsed: sourceUsed(s),
    finalAct: s.finalAct,
    done: s.done,
    flareLeft: flareLeft(s),
    boostLeft: boostLeft(s),
    // story hints: neutral defaults, main.ts overwrites them with StoryOutput.scene every frame
    panelOpen: true,
    earthLights: s.m.P > 1 ? Math.max(0, Math.min(1, Math.log10(s.m.P) / Math.log10(1.9e13))) : 0,
    beam: s.m.P >= 5,
    ghost: null,
    ghostFill: 0,
    highlight: null,
    creditsT: null,
  };
}
