// Solar flares: every 4-6 min, catchable for 12 s, ×7 power for 15 s (star 2: twice as often, ×10).
import { FLARE_BOOST_S, FLARE_MAX, FLARE_MIN, FLARE_MULT, FLARE_VISIBLE } from "./balance.ts";
import { pushEvent } from "./events.ts";
import { rngRange } from "./rng.ts";
import { hint } from "./economy.ts";
import type { GameState } from "./state.ts";

function flareMult(s: GameState): number {
  return s.star.rules.includes("flares") ? 10 : FLARE_MULT;
}

function period(s: GameState): number {
  const often = s.star.rules.includes("flares") ? 0.5 : 1;
  if (s.flare.mode === "fixed") return 300 * often;
  return rngRange(s.rng, FLARE_MIN, FLARE_MAX) * often;
}

/** current power multiplier from a caught flare */
export function boostMult(s: GameState): number {
  return s.t < s.flare.boostUntil ? s.flare.mult : 1;
}

export function flareVisible(s: GameState): boolean {
  return s.t < s.flare.visibleUntil;
}

/** card "Flare Catcher": caught automatically with half the effect */
function autoCatch(s: GameState): void {
  const f = s.flare;
  f.visibleUntil = 0;
  f.mult = 1 + (flareMult(s) - 1) / 2;
  f.boostUntil = s.t + FLARE_BOOST_S;
  s.run.flares++;
  s.meta.totals.flares++;
  pushEvent(s.events, { type: "flareCaught", auto: true });
}

export function stepFlares(s: GameState, offline: boolean): void {
  const f = s.flare;
  const catcher = s.meta.cards.includes("flareCatcher");
  if (f.visibleUntil > 0 && (s.t >= f.visibleUntil || offline)) {
    // not caught by hand within 12 s (or the player left): the card catches it at half strength
    if (catcher) autoCatch(s);
    else {
      f.visibleUntil = 0;
      pushEvent(s.events, { type: "flareMissed" });
    }
  }
  if (s.t < f.next || s.done) return;
  f.next = s.t + period(s);
  if (offline) {
    if (catcher) autoCatch(s); // offline only with the card
    return;
  }
  f.visibleUntil = s.t + FLARE_VISIBLE;
  pushEvent(s.events, { type: "flareSpawned" });
  hint(s, "flare");
}

export function catchFlare(s: GameState): boolean {
  if (!flareVisible(s)) return false;
  s.flare.visibleUntil = 0;
  s.flare.mult = flareMult(s);
  s.flare.boostUntil = s.t + FLARE_BOOST_S;
  s.run.flares++;
  s.meta.totals.flares++;
  pushEvent(s.events, { type: "flareCaught", auto: false });
  return true;
}

/** seconds left to catch / of boost */
export function flareLeft(s: GameState): number {
  return Math.max(0, s.flare.visibleUntil - s.t);
}
export function boostLeft(s: GameState): number {
  return Math.max(0, s.flare.boostUntil - s.t);
}
