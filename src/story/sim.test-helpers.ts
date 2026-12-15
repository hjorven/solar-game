// Test helpers (imported by *.test.ts only)
import { drainEvents, newGame, runShop, tick, type GameState } from "../core/index.ts";
import { catchFlare, tap } from "../core/commands.ts";
import { flareVisible } from "../core/flares.ts";
import type { StoryDirector, StoryOutput } from "./types.ts";

export interface SimResult {
  shown: string[];
  s: GameState;
  last: StoryOutput;
  clockBefore: boolean[];
}

/** plan 2.2 / acceptance A 2.1: real core, 0.1 s steps, player shop, 3 taps/s, flare caught after t > 121, nowMs = t*1000 + 4000 */
export function firstMinutes(story: StoryDirector, untilT: number, s: GameState = newGame({ seed: 1, flareMode: "fixed" })): SimResult {
  const shown: string[] = [];
  let lastId = "";
  const clockBefore: boolean[] = [];
  let last!: StoryOutput;
  const see = (o: StoryOutput) => {
    last = o;
    if (o.line && o.line.id !== lastId) {
      lastId = o.line.id;
      shown.push(o.line.id);
    }
  };
  // 4 s before the unfold, clock stopped
  for (let ms = 0; ms < 4000; ms += 100) {
    const o = story.update(s, drainEvents(s), ms, "en");
    clockBefore.push(o.clockRunning);
    see(o);
  }
  story.panelTapped(4000);
  let tapAcc = 0;
  while (s.t < untilT) {
    tick(s, 0.1);
    see(story.update(s, drainEvents(s), s.t * 1000 + 4000, "en"));
    runShop(s, "player");
    tapAcc += 0.3;
    while (tapAcc >= 1) {
      tap(s);
      tapAcc -= 1;
    }
    if (s.t > 121 && flareVisible(s)) catchFlare(s);
  }
  return { shown, s, last, clockBefore };
}
