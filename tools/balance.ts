// Balance tool: test player against the real core.
// Usage: node --experimental-strip-types tools/balance.ts [star1|stars|profiles|all]
import { play, type RunOptions, type RunResult } from "./player.ts";

const m = (x: number | null | undefined) => (x == null ? "-" : (x / 60).toFixed(1));
const GRID = Array.from({ length: 14 }, (_, i) => Math.round((0.3 + 0.05 * i) * 100) / 100);

export function bestFixed(o: RunOptions, grid = GRID): { dial: number; r: RunResult } {
  let best: { dial: number; r: RunResult } | null = null;
  for (const d of grid) {
    const r = play({ ...o, policy: "fix", dial: d });
    if (r.done && (!best || r.t < best.r.t)) best = { dial: d, r };
  }
  return best!;
}

function star1(): void {
  const r = play({ star: 1, dial: 0.65 });
  console.log("Stern 1 aktiv, Regler fest 65 %");
  console.log("  Ende", m(r.t), "min, Phasen", r.phases.map(m).join(" / "));
  console.log("  Ringe", r.rings.map(m).join(" "));
  console.log("  Merkur", (100 * r.mined).toFixed(1), "%, Akt", m(r.actLen), "min, Käufe", r.purchases);
  console.log("  Kaufpausen >= 3 min:", r.pauses.map((p) => `${m(p.at)}+${m(p.len)}`).join(", ") || "keine", "| längste", m(r.maxPause));
}

function stars(): void {
  console.log("Stern | Samen | bester fester Regler | Akt | Faustregel | Abw. | Quelle");
  let seeds = 0;
  for (let st = 1; st <= 7; st++) {
    const b = bestFixed({ star: st, seeds });
    const sp = play({ star: st, seeds, policy: "speed" });
    const dev = ((sp.t / b.r.t - 1) * 100).toFixed(0);
    console.log(
      `${st} | ${seeds} | ${(b.dial * 100).toFixed(0)} % -> ${m(b.r.t)} min | ${m(b.r.actLen)} | ${m(sp.t)} min (${sp.done ? "fertig" : "NICHT fertig"}) | ${dev} % | ${(100 * b.r.mined).toFixed(0)} %`,
    );
    seeds += 12;
  }
}

function profiles(): void {
  const c = play({ star: 1, profile: "casual", dial: 0.7 });
  console.log("Stern 1 gelegentlich, fest 70 %:", m(c.t), "min, Phasen", c.phases.map(m).join(" / "));
  const c95 = play({ star: 1, profile: "casual", dial: 0.95 });
  console.log("Stern 1 gelegentlich, fest 95 %:", m(c95.t), "min");
  const d = play({ star: 1, profile: "daily", dial: 0.7, tmax: 72 * 3600 });
  console.log("Stern 1 Alltag (alle 3 h), fest 70 %:", (d.t / 3600).toFixed(1), "h");
  const b8 = bestFixed({ star: 1, seeds: 70 });
  console.log("Bonus x8, bester Regler", b8.dial, ":", m(b8.r.t), "min");
  const r95 = play({ star: 1, dial: 0.95 });
  const r30 = play({ star: 1, dial: 0.3 });
  const r65 = play({ star: 1, dial: 0.65 });
  console.log("Regler 30/65/95 %:", m(r30.t), m(r65.t), m(r95.t));
}

const arg: string = (globalThis as { process?: { argv: string[] } }).process?.argv[2] ?? "all";
if (arg === "star1" || arg === "all") star1();
if (arg === "stars" || arg === "all") stars();
if (arg === "profiles" || arg === "all") profiles();
