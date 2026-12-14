// Contract between the game (core + ui) and the 3D scene.
// The scene only READS a SceneView every frame and receives SceneEvents.
// It never changes game state. Input it detects (tap, flare click) goes back via callbacks.

export type Phase = 1 | 2 | 3 | 4 | 5;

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
  | { type: "starWrapped" };

export interface SceneCallbacks {
  /** pointer moved < 6 px between down and up on the scene */
  onTap(): void;
  /** the flare arc in the scene was clicked */
  onFlareClick(): void;
  /** any user input on the scene (for idle camera return and "input in last 60 s") */
  onInput(): void;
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
  /** false if WebGL 2 unavailable: UI shows still engraving instead */
  readonly ok: boolean;
}

export type CreateScene = (host: HTMLElement, cb: SceneCallbacks) => SceneHandle;
