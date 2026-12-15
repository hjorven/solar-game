// Debug panel (only with ?debug=1, loaded by dynamic import, not in the start bundle):
// time warp, jump to phase / ring 11 / final act / wrapped, pick a star, give resources.
import { catchFlare, flareVisible, newGame, noteInput, runShop, setCompanionDial, setDial, tap, tick, type GameState } from "../core/index.ts";
import { speedDial } from "../../tools/player.ts";
import { cloneJson } from "../core/prestige.ts";

export interface DebugApi {
  get(): GameState;
  set(s: GameState): void;
  setSpeed(x: number): void;
  speed(): number;
  afterJump(): void;
}

/** play with the test player's strategy in 1-s steps until cond or limit */
export function fastForward(s: GameState, cond: (s: GameState) => boolean, limitS = 48 * 3600): void {
  const t0 = s.t;
  while (!cond(s) && s.t - t0 < limitS && !s.done) {
    noteInput(s);
    if (s.phase <= 2) for (let i = 0; i < 3; i++) tap(s);
    tick(s, 1);
    if (flareVisible(s)) catchFlare(s);
    if (s.rep && !s.finalAct) {
      setDial(s, speedDial(s));
      if (s.swarms.length > 1) setCompanionDial(s, 0.25);
    }
    runShop(s, "player");
    if (s.events.length > 200) s.events.length = 0;
  }
  s.events.length = 0;
}

export function mountDebug(api: DebugApi): void {
  const box = document.createElement("div");
  box.id = "debug";
  box.style.cssText = "position:fixed;z-index:60;left:8px;bottom:8px;max-width:340px;padding:8px;background:#000c;color:#fff;font:11px monospace;display:flex;flex-wrap:wrap;gap:4px;border:1px solid #fff4";
  const btn = (label: string, fn: () => void) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.style.cssText = "font:11px monospace;padding:4px 6px;min-height:28px;background:#222;color:#fff;border:1px solid #555";
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      fn();
      api.afterJump();
    });
    box.append(b);
    return b;
  };
  const info = document.createElement("span");
  info.style.cssText = "width:100%;opacity:.8";
  box.append(info);
  setInterval(() => (info.textContent = `t ${Math.round(api.get().t)} s · speed ×${api.speed()} · fps ${fps}`), 500);
  let fps = 0;
  let frames = 0;
  let last = performance.now();
  const loop = () => {
    frames++;
    const now = performance.now();
    if (now - last > 1000) {
      fps = frames;
      frames = 0;
      last = now;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  for (const x of [1, 10, 100, 1000]) btn("×" + x, () => api.setSpeed(x));
  for (const p of [2, 3, 4, 5]) btn("→P" + p, () => fastForward(api.get(), (s) => s.phase >= p));
  btn("→Ring 6", () => fastForward(api.get(), (s) => s.swarms[0].closed >= 6));
  btn("→Ring 11", () => fastForward(api.get(), (s) => s.swarms.every((w) => w.closed >= 11)));
  btn("→Final", () => fastForward(api.get(), (s) => s.finalAct));
  btn("→Done", () => fastForward(api.get(), (s) => s.done));
  btn("E×1000", () => {
    const s = api.get();
    s.E = Math.max(1e3, s.E * 1000);
    s.M = Math.max(1e3, s.M * 1000);
  });
  btn("Flare", () => {
    const s = api.get();
    s.flare.next = s.t;
  });
  for (let n = 1; n <= 7; n++)
    btn("★" + n, () => {
      const old = api.get();
      const meta = cloneJson(old.meta);
      meta.starsDone = Math.max(meta.starsDone, n - 1);
      meta.seeds = Math.max(meta.seeds, 12 * (n - 1));
      api.set(newGame({ star: n, meta }));
    });
  btn("hide", () => (box.style.display = "none"));
  document.body.append(box);
  /** one decision of the test player without advancing time (for time-warp play tests with the story running) */
  const playerStep = () => {
    const s = api.get();
    noteInput(s);
    if (flareVisible(s)) catchFlare(s);
    if (s.rep && !s.finalAct) {
      setDial(s, speedDial(s));
      if (s.swarms.length > 1) setCompanionDial(s, 0.25);
    }
    runShop(s, "player");
  };
  (window as unknown as { __debug: unknown }).__debug = { fastForward, api, playerStep };
}
