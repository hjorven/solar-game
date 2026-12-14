// Seeded RNG (mulberry32). State is a plain number stored in the game state.
export interface Rng {
  s: number;
}

export function rngNext(r: Rng): number {
  let t = (r.s = (r.s + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const rngFloat = rngNext;

export function rngInt(r: Rng, n: number): number {
  return Math.floor(rngNext(r) * n);
}

export function rngRange(r: Rng, a: number, b: number): number {
  return a + (b - a) * rngNext(r);
}
