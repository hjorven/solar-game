// Contract between the game (core + ui) and the 3D scene.
// The scene only READS a SceneView every frame and receives SceneEvents.
// It never changes game state. Input it detects (tap, flare click) goes back via callbacks.

export type Phase = 1 | 2 | 3 | 4 | 5;

/** Areas of the scene host covered by DOM (radio line, scale, sheet), in CSS px. Only defined here; src/ui imports it. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type SceneMode = "webgl" | "fallback";

/** why the scene left WebGL. shader and nogl are permanent until reload; the others may switch back (plan 5.1) */
export type FallbackReason = "nogl" | "shader" | "timeout" | "blank" | "lost" | "forced";

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** what the scene knows about itself, for the menu entry "Tech info" and ?debug=layout (plan 5.1, finding T15) */
export interface SceneTechInfo {
  mode: SceneMode;
  reason: FallbackReason | null;
  webgl: 2 | 0;
  renderer: string | null;
  /** shortened shader info log of the first failed program */
  shaderLog: string | null;
  /** RGB read back by the probe (null before the first probe) */
  probe: [number, number, number] | null;
  dpr: number;
  tablePx: number;
}

/** Visual star type. 1 Sun, 2 red dwarf, 3 orange dwarf (belt, no planet), 4 binary,
 *  5 white star, 6 blue giant, 7 red giant. Endless mode reuses these looks. */
export type StarLook = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface Palette {
  bg: string; // e.g. "#191409" (hex), ground / space
  fg: string; // ink
  accent: string; // star colour
}

export interface SwarmView {
  /** rings fully closed, 0..12 */
  closed: number;
  /** fill of the ring currently growing, 0..1 (log scale already applied) */
  fill: number;
  /** tilt per ring in radians (x/z axis), 12 entries, stable per run */
  tilts: number[];
  /** coverage of the sphere 0..1 (only visible in ring 12 / final act) */
  coverage: number;
}

export interface SceneView {
  phase: Phase;
  /** highest unlocked phase (zooming back to earlier boards is allowed) */
  maxPhase: Phase;
  star: StarLook;
  palette: Palette;
  paper: boolean; // light "paper" mode
  reducedMotion: boolean;
  quality: "low" | "medium" | "high";

  // Counts of things that are drawn one by one (clamp yourself for drawing)
  cells: number; // Solar Cell
  wings: number; // Panel Wing
  smallsats: number; // Smallsat
  modules: number; // Station Module
  mirrors: number; // Mirror Sail
  rovers: number; // Regolith Rover
  drivers: number; // Mass Driver
  plants: number; // Lunar Plant
  tugs: number; // Ore Tug
  miners: number; // Mining Swarm
  foundries: number; // bought Sail Foundries (phase 4, drawn individually up to 40)
  factories: number; // all factories incl. replicated (phase 5, density on Mercury)
  calibration: number; // Calibration Stations

  /** mass flow t/s (drives mass-driver packet rate, cap 3 packets/s) */
  massRate: number;
  /** sail area m² (phase 4: number of first light points ~ log) */
  sailArea: number;

  swarm: SwarmView;
  /** binary star: second swarm around the companion, else null */
  companion: SwarmView | null;

  /** 0..1 share of the material source used (Mercury scars, belt thinning, gas giants) */
  sourceUsed: number;
  /** final act running (ring 12) */
  finalAct: boolean;
  /** star fully wrapped (100 %) */
  done: boolean;

  /** solar flare visible: seconds left to catch it (0 = none) */
  flareLeft: number;
  /** flare caught: seconds of boost left (0 = none) */
  boostLeft: number;

  // ---- added in step 0 (plan section 8). Optional until the lead wires them in step 2. ----
  // Source: StoryOutput.scene (src/story/types.ts, StorySceneHints), merged by main.ts.
  /** phase 1: panel unfolded (false before the first tap) */
  panelOpen?: boolean;
  /** lights on Earth's night side 0..1 */
  earthLights?: number;
  /** power beam to Earth (from 5 W); solid instead of dashed during a flare boost */
  beam?: boolean;
  /** dashed outline of the next project */
  ghost?: "station" | "moon" | "belt" | "mercury" | null;
  /** fill of the outline 0..1 */
  ghostFill?: number;
  /** corner brackets around a target in the scene */
  highlight?: "panel" | "flare" | "ghost" | null;
  /** credits after star 7: seconds since start, camera flies back to Earth with all lights; null = no credits */
  creditsT?: number | null;
}

export type SceneEvent =
  | { type: "tap" } // panel flash (phase 1/2)
  | { type: "purchase"; building: string } // object lights up (own purchases only)
  | { type: "milestone"; building: string }
  | { type: "factoryMilestone"; n: number }
  | { type: "ringClosed"; ring: number; companion?: boolean }
  | { type: "phaseChanged"; phase: Phase } // play the 4 s zoom-out + Bayer dissolve
  | { type: "flareSpawned" }
  | { type: "flareCaught" }
  | { type: "finalActBegan" }
  | { type: "starWrapped" }
  /** cut to Earth for ms (phase change, ring light run, plan 2.5). Scene returns to the board afterwards */
  | { type: "showEarth"; ms: number };

export interface SceneCallbacks {
  /** pointer moved < 6 px between down and up on the scene */
  onTap(): void;
  /** the flare arc in the scene was clicked */
  onFlareClick(): void;
  /** any user input on the scene (for idle camera return and "input in last 60 s") */
  onInput(): void;
  /** the scene switched to the fallback (2D still image). Also reported through onModeChange */
  onFallback?(reason: FallbackReason): void;
  /** the scene switched its drawing path, in both directions (e.g. back to webgl after a provisional timeout) */
  onModeChange?(mode: SceneMode, reason: FallbackReason | null): void;
}

export interface SceneHandle {
  /** call every animation frame with the latest view */
  frame(view: SceneView, nowMs: number): void;
  event(e: SceneEvent): void;
  /** zoom buttons in the UI */
  zoomBy(factor: number): void;
  /** jump to an earlier board (1..maxPhase) */
  showBoard(phase: Phase): void;
  /** current board shown (may differ from phase when the player zoomed back) */
  board(): Phase;
  /** text description of the scene for aria-label */
  describe(view: SceneView): string;
  /** idle mode: render every n-th frame (n computed by the scene) */
  setIdle(idle: boolean): void;
  dispose(): void;
  /** false if WebGL 2 unavailable: UI shows still engraving instead. Kept as mode === "webgl" */
  readonly ok: boolean;

  // ---- added in step 0 (plan section 8). Optional until Team C implements them; the lead makes them required in step 2. ----
  /** areas covered by DOM. Fixed per layout mode; keepFit keeps the zoom of the field without the sheet and only shifts the image */
  setSafeArea?(insets: Insets, opts?: { keepFit?: boolean }): void;
  /** screen rectangle of the main object of the current board in CSS px, relative to the scene host */
  focusRect?(): ScreenRect | null;
  /** screen rectangle of the flare hit area (radius 32 CSS px), null if no flare */
  flareRect?(): ScreenRect | null;
  /** current drawing path */
  readonly mode?: SceneMode;
  techInfo?(): SceneTechInfo;
}

export type CreateScene = (host: HTMLElement, cb: SceneCallbacks) => SceneHandle;
