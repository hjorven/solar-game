// The seven stars and the endless mode. Each star changes exactly one rule.
import { AREA1, FLUX1, MERCURY, REF_MIN } from "./balance.ts";
import type { Rng } from "./rng.ts";
import { rngFloat, rngInt } from "./rng.ts";

export type StarRule = "flares" | "belt" | "binary" | "white" | "decay" | "lift";

export interface StarDef {
  /** 1..7 for the campaign, 0 for endless */
  n: number;
  /** look 1..7 (scene, colour) */
  look: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /** luminosity (Sun = 1), sum of both stars for a binary */
  L: number;
  /** W/m² on a sail */
  flux: number;
  /** material source in t */
  src: number;
  /** source label key: mercury | planet | belt | superEarth | iceGiant | gasGiants */
  srcName: string;
  rules: StarRule[];
  /** binary: luminosity of the big and the small star */
  parts?: [number, number];
  /** reference time for the speed bonus, minutes (0 = no bonus, endless) */
  refMin: number;
}

export const STARS: StarDef[] = [
  { n: 1, look: 1, L: 1, flux: FLUX1, src: MERCURY, srcName: "mercury", rules: [], refMin: REF_MIN[0] },
  { n: 2, look: 2, L: 0.04, flux: FLUX1, src: 1e20, srcName: "planet", rules: ["flares"], refMin: REF_MIN[1] },
  { n: 3, look: 3, L: 0.3, flux: FLUX1, src: 3e19, srcName: "belt", rules: ["belt"], refMin: REF_MIN[2] },
  { n: 4, look: 4, L: 2.0, flux: FLUX1, src: 6e20, srcName: "planet", rules: ["binary"], parts: [1.5, 0.5], refMin: REF_MIN[3] },
  { n: 5, look: 5, L: 25, flux: FLUX1 / 4, src: 3e22, srcName: "superEarth", rules: ["white"], refMin: REF_MIN[4] },
  { n: 6, look: 6, L: 1000, flux: FLUX1, src: 3e23, srcName: "iceGiant", rules: ["decay"], refMin: REF_MIN[5] },
  { n: 7, look: 7, L: 3000, flux: FLUX1, src: 2e24, srcName: "gasGiants", rules: ["lift"], refMin: REF_MIN[6] },
];

export function starDef(n: number): StarDef {
  return STARS[Math.max(1, Math.min(7, n)) - 1];
}

/** Sphere area to wrap: same flux per m² means area grows with L (star 5: flux/4 -> 100×). */
export function starTarget(L: number, flux: number): number {
  return (L * FLUX1 * AREA1) / flux;
}

const RULE_LOOK: Record<StarRule, StarDef["look"]> = { flares: 2, belt: 3, binary: 4, white: 5, decay: 6, lift: 7 };
const ALL_RULES: StarRule[] = ["flares", "belt", "binary", "white", "decay", "lift"];

/** Endless mode: random star with two of rules 2..7. Never belt + white. Source >= 1.5× need at graphene. */
export function endlessStar(rng: Rng): StarDef {
  let a: StarRule, b: StarRule;
  do {
    a = ALL_RULES[rngInt(rng, 6)];
    b = ALL_RULES[rngInt(rng, 6)];
  } while (a === b || (a === "belt" && b === "white") || (a === "white" && b === "belt"));
  const rules = [a, b];
  // log-uniform luminosity 0.04 .. 1000
  const L = Math.exp(Math.log(0.04) + rngFloat(rng) * (Math.log(1000) - Math.log(0.04)));
  const flux = rules.includes("white") ? FLUX1 / 4 : FLUX1;
  const target = starTarget(L, flux);
  const needGraphene = target * 0.0015;
  let src = Math.max(MERCURY * L * 3, 1.5 * needGraphene);
  let srcName = "planet";
  if (rules.includes("belt")) {
    src = 1.5 * needGraphene; // thin film is not enough, graphene is mandatory (ring 8 lock)
    srcName = "belt";
  } else if (rules.includes("lift")) srcName = "gasGiants";
  return {
    n: 0,
    look: RULE_LOOK[rules[rngInt(rng, 2)]],
    L,
    flux,
    src,
    srcName,
    rules,
    parts: rules.includes("binary") ? [L * 0.75, L * 0.25] : undefined,
    refMin: 0,
  };
}
