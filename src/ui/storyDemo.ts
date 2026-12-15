// ?storydemo=1: fixed StoryOutput examples per phase, so the UI can be built and photographed before the
// story layer is wired (plan 7.1, team-b.md). ?demo=<scenario> also jumps the game to that state:
// fresh (default), p1 (20 s after unfolding), flare, p2, sheet, p3, p4, p5, wrap, log.
import { count, flareVisible, power, type GameEvent, type GameState } from "../core/index.ts";
import { lang, t } from "../i18n/i18n.ts";
import type { ActiveLine, GoalView, LogLine, StoryOutput, UiUnlock, Voice } from "../story/types.ts";
import { deriveGoal, deriveScale, deriveUnlocks } from "./storyFallback.ts";

export type DemoScenario = "fresh" | "p1" | "flare" | "p2" | "sheet" | "p3" | "p4" | "p5" | "wrap" | "log";

interface DemoLine {
  id: string;
  voice: Voice;
  year?: number;
  en: string;
  de: string;
}

const L: Record<string, DemoLine> = {
  "open.1": { id: "open.1", voice: "ground", en: "SAIL-1, this is Kiruna Ground. You're awake.", de: "SAIL-1, hier Bodenstation Kiruna. Du bist wach." },
  "open.2": { id: "open.2", voice: "ground", en: "The grid down here is failing. Unfold your panel.", de: "Das Netz hier unten bricht zusammen. Klapp dein Paneel aus." },
  "p1.unfold": { id: "p1.unfold", voice: "ground", en: "Panel open. One watt. Enough for a nightlight.", de: "Paneel offen. Ein Watt. Reicht für ein Nachtlicht." },
  "p1.first": { id: "p1.first", voice: "ground", en: "Two cells. Keep building. Every watt reaches us.", de: "Zwei Zellen. Bau weiter. Jedes Watt kommt bei uns an." },
  "p1.flare": { id: "p1.flare", voice: "ines", en: "Solar flare! Tap it before it fades.", de: "Sonnenfackel! Tipp sie an, bevor sie verglüht." },
  "p2.in": { id: "p2.in", voice: "ines", en: "Station online. From here on we build big.", de: "Station in Betrieb. Ab jetzt bauen wir groß." },
  "p2.log": { id: "p2.log", voice: "ines", en: "I log every word. Tap any message to read it all.", de: "Ich schreibe alles mit. Tipp eine Nachricht an, dann liest du alles." },
  "p3.orders": { id: "p3.orders", voice: "ines", year: 2053, en: "Small jobs from me between projects. See the order line.", de: "Zwischen den Projekten kleine Aufträge von mir. Sieh unten nach." },
  "p4.home": { id: "p4.home", voice: "ines", year: 2061, en: "Back in Kiruna. The Moon is no place to grow old.", de: "Wieder in Kiruna. Der Mond ist kein Ort zum Altwerden." },
  "p5.dial": { id: "p5.dial", voice: "ines", year: 2068, en: "The dial splits output: copy factories or launch sails.", de: "Der Regler teilt: Fabriken kopieren oder Segel starten." },
  "wrap.0": { id: "wrap.0", voice: "mika", year: 2104, en: "Ines planned for this. There are other suns.", de: "Ines hat das geplant. Es gibt andere Sonnen." },
};

const LOG: (DemoLine & { star: number; runT: number; readBy?: Voice })[] = [
  { id: "p3.in", voice: "ines", year: 2053, star: 1, runT: 1210, en: "Ines here, Shackleton Crater. I can see Kiruna's lights.", de: "Hier Ines, Shackleton-Krater. Ich sehe die Lichter von Kiruna." },
  { id: "log.2", voice: "log", year: 2050, star: 1, runT: 820, en: "My neighbour's kid asked if the satellite is lonely.", de: "Das Nachbarskind fragt, ob der Satellit einsam ist." },
  { id: "p2.in", voice: "ines", year: 2050, star: 1, runT: 176, en: "Station online. From here on we build big.", de: "Station in Betrieb. Ab jetzt bauen wir groß." },
  { id: "log.1", voice: "log", year: 2049, star: 1, runT: 160, en: "Power cut at home again. Slept at the station. – I.", de: "Zu Hause wieder Stromausfall. Auf der Station geschlafen. – I." },
  { id: "mark.lamp", voice: "ines", year: 2049, star: 1, runT: 36, en: "10 watts: a reading lamp. I'm Ines, by the way.", de: "10 Watt: eine Leselampe. Ich bin übrigens Ines." },
  { id: "p1.unfold", voice: "ground", year: 2049, star: 1, runT: 0, en: "Panel open. One watt. Enough for a nightlight.", de: "Paneel offen. Ein Watt. Reicht für ein Nachtlicht." },
  { id: "open.1", voice: "ground", year: 2049, star: 1, runT: 0, en: "SAIL-1, this is Kiruna Ground. You're awake.", de: "SAIL-1, hier Bodenstation Kiruna. Du bist wach." },
];

export function demoScenario(): DemoScenario | null {
  const q = new URLSearchParams(location.search);
  if (!q.has("storydemo")) return null;
  const d = q.get("demo") as DemoScenario | null;
  return d && ["fresh", "p1", "flare", "p2", "sheet", "p3", "p4", "p5", "wrap", "log"].includes(d) ? d : "fresh";
}

function tagFor(v: Voice, year?: number): string {
  const base = t("voice." + v);
  return year ? `${base} · ${year}` : base;
}

export function createDemo(scn: DemoScenario) {
  const t0 = performance.now();
  let unfolded = scn !== "fresh";
  let unfoldAt = 0;
  let lineKey = "";
  let line: ActiveLine | null = null;

  function active(id: string, now: number): ActiveLine {
    if (line && lineKey === id + lang()) return line;
    const d = L[id];
    const text = lang() === "de" ? d.de : d.en;
    lineKey = id + lang();
    line = { id, voice: d.voice, tag: tagFor(d.voice, d.year), text, shownAt: now, ttl: 6000 + 40 * text.length, minMs: 2500 + 30 * text.length };
    return line;
  }

  function lineId(now: number, s: GameState): string | null {
    const dt = now - t0;
    switch (scn) {
      case "fresh":
        if (unfolded) return now - unfoldAt < 9000 ? "p1.unfold" : s.run.purchases > 0 ? "p1.first" : "p1.unfold";
        return dt < 800 ? null : dt < 4600 ? "open.1" : "open.2";
      case "p1":
        return "p1.first";
      case "flare":
        return "p1.flare";
      case "p2":
        return "p2.in";
      case "sheet":
      case "log":
        return "p2.log";
      case "p3":
        return "p3.orders";
      case "p4":
        return "p4.home";
      case "p5":
        return "p5.dial";
      case "wrap":
        return "wrap.0";
    }
  }

  function unlocks(s: GameState): Set<UiUnlock> {
    if (!unfolded) return new Set<UiUnlock>(["menu"]);
    const u = deriveUnlocks(s);
    if (scn === "fresh" && s.run.purchases === 0) u.delete("hud.power");
    if (scn === "fresh" || scn === "p1") u.delete("offer");
    if (s.phase < 4 && s.meta.starsDone === 0) u.delete("hud.earth");
    return u;
  }

  function goalFor(s: GameState): GoalView {
    if (!unfolded) return { kind: "action", title: t("goal.unfold"), progress: 0, eta: null, target: { kind: "panel" } };
    if (scn === "p3" && !s.done) {
      const n = count(s, "rover");
      const want = Math.max(10, Math.ceil((n + 1) / 10) * 10);
      return { kind: "order", title: lang() === "de" ? `${want} Rover` : `${want} rovers`, progress: n / want, eta: null, timeLeft: undefined, target: { kind: "dock", id: "rover" } };
    }
    return deriveGoal(s);
  }

  return {
    scenario: scn,
    /** jump the game state to the scenario (uses the debug fast-forward, loaded only here) */
    async prepare(s: GameState): Promise<void> {
      const cond: Record<DemoScenario, ((x: GameState) => boolean) | null> = {
        fresh: null,
        p1: (x) => x.t >= 20,
        flare: (x) => x.t >= 118.5 || flareVisible(x),
        p2: (x) => x.phase >= 2,
        sheet: (x) => x.phase >= 2,
        log: (x) => x.phase >= 2,
        p3: (x) => x.phase >= 3,
        p4: (x) => x.phase >= 4,
        p5: (x) => x.swarms[0].closed >= 3,
        wrap: (x) => x.done,
      };
      const c = cond[scn];
      if (!c) return;
      const m = await import("../debug/panel.ts");
      m.fastForward(s, c, 400 * 3600);
    },
    onEvents(ev: readonly GameEvent[]) {
      if (!unfolded && ev.some((e) => e.type === "tap")) {
        unfolded = true;
        unfoldAt = performance.now();
      }
    },
    unfold() {
      if (!unfolded) {
        unfolded = true;
        unfoldAt = performance.now();
      }
    },
    output(s: GameState, now: number): StoryOutput {
      const id = lineId(now, s);
      const P = power(s) * s.m.mult;
      return {
        line: id ? active(id, now) : null,
        logNotice: null,
        unlocks: unlocks(s),
        goal: goalFor(s),
        scale: deriveScale(P),
        scene: { panelOpen: unfolded, earthLights: Math.min(1, Math.log10(Math.max(1, P)) / 13.28), beam: P >= 5, ghost: null, ghostFill: 0, highlight: unfolded ? null : "panel", creditsT: null },
        credits: null,
        clockRunning: unfolded,
      };
    },
    logLines(): LogLine[] {
      return LOG.map((d) => ({ id: d.id, voice: d.voice, tag: tagFor(d.voice), star: d.star, runT: d.runT, year: d.year, readBy: d.readBy, text: lang() === "de" ? d.de : d.en }));
    },
  };
}

export type Demo = ReturnType<typeof createDemo>;
