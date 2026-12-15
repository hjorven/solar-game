// Render test page: shows the scene with switches; everything is also controllable by URL
// (?phase=5&star=1&closed=6&fill=0.4&coverage=0&ui=0&t=12 ...) for tools/render-shot.mjs.
// Plan fields: open=0|1, lights=0..1, beam=1, ghost=station|moon|belt|mercury, ghostFill=0..1,
// hl=panel|flare|ghost, credits=<s>, inset=t,r,b,l (CSS px), keepfit=<sheet px> (sheet over the
// bottom, keepFit), sw/sh (host size), gl=0, glfail=shader. The first tap unfolds the panel.
import { createScene, renderDebug } from "./scene.ts";
import type { FallbackReason, Insets, Phase, SceneEvent, SceneMode, SceneView, StarLook, SwarmView } from "./types.ts";

const HUES: Record<number, { h: number; accent: string }> = {
  1: { h: 44, accent: "#f2b200" },
  2: { h: 348, accent: "#d6143c" },
  3: { h: 28, accent: "#ff7a00" },
  4: { h: 166, accent: "#10b08b" },
  5: { h: 238, accent: "#2424ff" },
  6: { h: 262, accent: "#7a2cff" },
  7: { h: 331, accent: "#ff2e93" },
};

function hsl(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hx = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return "#" + hx(f(0)) + hx(f(8)) + hx(f(4));
}

function palette(star: number, paper: boolean) {
  const { h, accent } = HUES[star] ?? HUES[1];
  return paper ? { bg: hsl(h, 45, 94), fg: hsl(h, 50, 11), accent } : { bg: hsl(h, 34, 8), fg: hsl(h, 45, 90), accent };
}

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const bool = (k: string, d = false) => (q.has(k) ? q.get(k) !== "0" : d);

function tilts(seed: number): number[] {
  let s = seed;
  return Array.from({ length: 12 }, () => {
    s = (s * 16807) % 2147483647;
    return 0.12 + ((s % 1000) / 1000) * 0.55;
  });
}

const state = {
  phase: num("phase", 5) as Phase,
  maxPhase: num("max", 5) as Phase,
  star: num("star", 1) as StarLook,
  closed: num("closed", 6),
  fill: num("fill", 0.4),
  coverage: num("coverage", 0),
  finalAct: bool("final"),
  done: bool("done"),
  flare: bool("flare"),
  boost: bool("boost"),
  paper: bool("paper"),
  reduced: bool("reduced"),
  quality: (q.get("quality") ?? "high") as SceneView["quality"],
  used: num("used", 0.09),
  open: bool("open", true),
  lights: q.has("lights") ? Number(q.get("lights")) : null as number | null,
  beam: bool("beam"),
  ghost: (q.get("ghost") ?? null) as SceneView["ghost"],
  ghostFill: num("ghostFill", 0.3),
  hl: (q.get("hl") ?? null) as SceneView["highlight"],
  credits: q.has("credits") ? Number(q.get("credits")) : null as number | null,
};
const counts = {
  cells: num("cells", 34),
  wings: num("wings", 2),
  smallsats: num("smallsats", 5),
  modules: num("modules", 14),
  mirrors: num("mirrors", 6),
  rovers: num("rovers", 22),
  drivers: num("drivers", 4),
  plants: num("plants", 9),
  tugs: num("tugs", 18),
  miners: num("miners", 0),
  foundries: num("foundries", 14),
  factories: num("factories", 1e6),
  calibration: num("calibration", 0),
  massRate: num("massRate", 40),
  sailArea: num("sailArea", 5e6),
};
const fixedT = q.has("t") ? Number(q.get("t")) * 1000 : null;
const anchor = q.get("anchor");
if (anchor !== null) renderDebug.anchored = anchor !== "0";

function swarm(closed: number, fill: number, cov: number, seed: number): SwarmView {
  return { closed, fill, tilts: tilts(seed), coverage: cov };
}

function view(): SceneView {
  return {
    phase: state.phase,
    maxPhase: Math.max(state.maxPhase, state.phase) as Phase,
    star: state.star,
    palette: palette(state.star, state.paper),
    paper: state.paper,
    reducedMotion: state.reduced,
    quality: state.quality,
    ...counts,
    swarm: swarm(state.closed, state.fill, state.coverage, 12345),
    companion: state.star === 4 ? swarm(Math.max(0, state.closed - 2), state.fill * 0.7, 0, 999) : null,
    sourceUsed: state.used,
    finalAct: state.finalAct,
    done: state.done,
    flareLeft: state.flare ? 9 : 0,
    boostLeft: state.boost ? 10 : 0,
    panelOpen: state.open,
    ...(state.lights === null ? {} : { earthLights: state.lights }),
    beam: state.beam,
    ghost: state.ghost,
    ghostFill: state.ghostFill,
    highlight: state.hl,
    creditsT: state.credits,
  };
}

const host = document.getElementById("scene")!;
const sw = q.get("sw"), sh = q.get("sh");
if (sw) host.style.width = sw + "px";
if (sh) host.style.height = sh + "px";
const log = (s: string) => {
  const el = document.getElementById("log");
  if (el) el.textContent = s;
};
const w = window as unknown as Record<string, unknown>;
const taps: number[] = [];
const modes: [SceneMode, FallbackReason | null][] = [];
w.__taps = taps;
w.__flares = 0;
w.__modes = modes;
const handle = createScene(host, {
  onTap: () => {
    taps.push(performance.now());
    if (!state.open) state.open = true;
    log("tap");
  },
  onFlareClick: () => {
    w.__flares = (w.__flares as number) + 1;
    log("flare clicked");
  },
  onInput: () => {},
  onFallback: (r) => log("fallback: " + r),
  onModeChange: (m, r) => {
    modes.push([m, r]);
    log(`mode ${m}${r ? " (" + r + ")" : ""}`);
  },
});
const insetQ = (q.get("inset") ?? "").split(",").map(Number);
const insets: Insets = { top: insetQ[0] || 0, right: insetQ[1] || 0, bottom: insetQ[2] || 0, left: insetQ[3] || 0 };
handle.setSafeArea?.(insets);
if (q.has("keepfit")) handle.setSafeArea?.({ ...insets, bottom: Number(q.get("keepfit")) || 260 }, { keepFit: true });
w.__insets = insets;
(window as unknown as Record<string, unknown>).__scene = handle;
(window as unknown as Record<string, unknown>).__renderDebug = renderDebug;
(window as unknown as Record<string, unknown>).__setState = (patch: Record<string, unknown>) => Object.assign(state, patch);
(window as unknown as Record<string, unknown>).__event = (e: SceneEvent) => handle.event(e);
if (!handle.ok) log("3D view not supported on this device");
// covered areas (radio line, scale, sheet) as in the game: ground colour with a 1 px rule. One element
// over the whole host (several overlapping layers made Chromium screenshots drop canvas rows).
if (q.get("chrome") !== "0" && (insets.top || insets.right || insets.bottom || q.has("keepfit"))) {
  const sheet = q.has("keepfit") ? Number(q.get("keepfit")) || 260 : insets.bottom;
  const d = document.createElement("div");
  d.className = "cover";
  d.style.cssText = `position:absolute;inset:0;z-index:1;pointer-events:none;box-sizing:border-box;border-style:solid;border-width:${insets.top}px ${insets.right}px ${sheet}px ${insets.left}px`;
  const r = document.createElement("div");
  r.style.cssText = `position:absolute;inset:0;border-style:solid;border-color:var(--rule);border-width:${insets.top ? 1 : 0}px ${insets.right ? 1 : 0}px ${sheet ? 2 : 0}px 0`;
  d.appendChild(r);
  host.appendChild(d);
}

let frames = 0;
let tOffset = 0;
function loop(now: number) {
  const v = view();
  document.body.style.background = v.palette.bg;
  document.body.style.color = v.palette.fg;
  for (const el of host.querySelectorAll<HTMLElement>(".cover")) el.style.borderColor = v.palette.bg;
  host.style.setProperty("--rule", v.palette.fg);
  handle.frame(v, fixedT !== null ? fixedT + tOffset : now);
  if (fixedT !== null && q.has("advance")) tOffset += 1000 / 60;
  frames++;
  if (frames === 8) (window as unknown as Record<string, unknown>).__ready = true;
  host.setAttribute("aria-label", handle.describe(v));
  const st = document.getElementById("stats");
  if (st && frames % 20 === 0)
    st.textContent = `board ${handle.board()} · ${renderDebug.boardPx.join("×")} px · ${renderDebug.renderMs.toFixed(2)} ms · ${renderDebug.quality} · ${renderDebug.maxPoints} pts · ${handle.describe(v)}`;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---------------------------------------------------------------- controls
if (q.get("ui") === "0") {
  for (const id of ["stats", "log"]) document.getElementById(id)?.remove();
} else {
  const ui = document.getElementById("ui")!;
  ui.hidden = false;
  const sel = (label: string, key: keyof typeof state, opts: (string | number)[]) => {
    const l = document.createElement("label");
    l.textContent = label + " ";
    const s = document.createElement("select");
    for (const o of opts) s.add(new Option(String(o), String(o)));
    s.value = String(state[key]);
    s.onchange = () => {
      const v = s.value;
      (state as Record<string, unknown>)[key] = isNaN(Number(v)) ? v : Number(v);
    };
    l.append(s);
    ui.append(l);
  };
  const range = (label: string, key: keyof typeof state, min: number, max: number, step: number) => {
    const l = document.createElement("label");
    l.textContent = label + " ";
    const r = document.createElement("input");
    r.type = "range";
    r.min = String(min);
    r.max = String(max);
    r.step = String(step);
    r.value = String(state[key]);
    r.oninput = () => ((state as Record<string, unknown>)[key] = Number(r.value));
    l.append(r);
    ui.append(l);
  };
  const check = (label: string, key: keyof typeof state) => {
    const l = document.createElement("label");
    const c = document.createElement("input");
    c.type = "checkbox";
    c.checked = !!state[key];
    c.onchange = () => ((state as Record<string, unknown>)[key] = c.checked);
    l.append(c, " " + label);
    ui.append(l);
  };
  const btn = (label: string, fn: () => void) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = fn;
    ui.append(b);
  };
  sel("phase", "phase", [1, 2, 3, 4, 5]);
  sel("star", "star", [1, 2, 3, 4, 5, 6, 7]);
  sel("quality", "quality", ["high", "medium", "low"]);
  range("closed", "closed", 0, 12, 1);
  range("fill", "fill", 0, 1, 0.01);
  range("coverage", "coverage", 0, 1, 0.01);
  range("used", "used", 0, 1, 0.01);
  check("final act", "finalAct");
  check("done", "done");
  check("flare", "flare");
  check("boost", "boost");
  check("paper", "paper");
  check("reduced", "reduced");
  const ac = document.createElement("label");
  const acb = document.createElement("input");
  acb.type = "checkbox";
  acb.checked = renderDebug.anchored;
  acb.onchange = () => (renderDebug.anchored = acb.checked);
  ac.append(acb, " anchored raster");
  ui.append(ac);
  btn("next phase", () => {
    const p = Math.min(5, state.phase + 1) as Phase;
    state.phase = p;
    state.maxPhase = Math.max(state.maxPhase, p) as Phase;
    handle.event({ type: "phaseChanged", phase: p });
  });
  btn("ring closed", () => handle.event({ type: "ringClosed", ring: Math.max(1, state.closed) }));
  btn("tap", () => handle.event({ type: "tap" }));
  btn("buy cell", () => handle.event({ type: "purchase", building: "solarCell" }));
  btn("buy module", () => handle.event({ type: "purchase", building: "stationModule" }));
  btn("factory milestone", () => handle.event({ type: "factoryMilestone", n: 1000 }));
  btn("flare caught", () => handle.event({ type: "flareCaught" }));
  btn("+ zoom", () => handle.zoomBy(1.25));
  btn("- zoom", () => handle.zoomBy(0.8));
  for (const k of [1, 2, 3, 4, 5] as Phase[]) btn("board " + k, () => handle.showBoard(k));
}
