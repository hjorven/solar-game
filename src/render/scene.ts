// The 3D scene ("Dither-Orrery"). Reads a SceneView every frame, never changes game state.
// Pipeline (design 7.2): boards render a colour index into a small render target in board pixels
// (p = max(1, round(2·DPR)) device pixels each), the output pass maps index -> palette colour and
// scales up with NEAREST (texelFetch), with a Bayer dissolve between two boards.
// One handle for the whole session (plan 5.1): only `mode` switches between "webgl" and the 2D
// fallback picture (shader error, no WebGL 2, lost context, timeout, blank probe, ?gl=0).
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  WebGLRenderTarget,
  type ShaderMaterial,
} from "three";
import type { CreateScene, FallbackReason, Insets, Phase, SceneCallbacks, SceneEvent, SceneHandle, SceneMode, SceneTechInfo, SceneView, ScreenRect } from "./types.ts";
import { makeGlobals, outputMaterial, type Globals } from "./shaders/materials.ts";
import { CameraRig, IDLE_AFTER, placeCamera, type FieldInsets } from "./camera.ts";
import { FPS, minQuality, POINT_FACTOR, QualityGovernor, RateMeter, type Quality } from "./quality.ts";
import { describeView } from "./describe.ts";
import { FallbackView } from "./fallback.ts";
import { Flare } from "./flare.ts";
import { Board, disposeShared, type BoardStats, type FrameCtx } from "./tafeln/common.ts";
import { disposeLayerShared } from "./tafeln/layer.ts";
import { SatelliteBoard } from "./tafeln/satellite.ts";
import { StationBoard } from "./tafeln/station.ts";
import { MoonBoard } from "./tafeln/moon.ts";
import { BeltBoard } from "./tafeln/belt.ts";
import { SunBoard } from "./tafeln/sun.ts";
import { EarthCutBoard } from "./tafeln/earthcut.ts";
import type { Field } from "./paint/boards.ts";

/** Earth measurement for tests (CSS px relative to the scene host) */
export interface EarthMeasure {
  cx: number;
  cy: number;
  r: number;
  /** visible field */
  field: ScreenRect;
  /** share of the field covered by the Earth disc (0..1) */
  fieldShare: number;
  /** share of ink pixels among the Earth pixels inside the field, from the 2D layer (0..1) */
  inkShare: number;
}

/** Debug switches and measurements (used by the render test page, not part of the contract). */
export const renderDebug = {
  /** true = Bayer raster anchored at object centres (default), false = plain screen raster */
  anchored: true,
  /** last measured CPU time of renderer.render calls in ms (EMA) */
  renderMs: 0,
  /** frames actually rendered */
  rendered: 0,
  /** current board pixel size */
  boardPx: [0, 0] as [number, number],
  /** effective quality and sail point budget */
  quality: "high" as Quality,
  maxPoints: 0,
  /** live boards (inspection only) */
  boards: null as unknown,
  /** red channel of the probe pixel in the render target (0 = ground) */
  probeIndex: -1,
  /** Earth disc of the shown board, null if none */
  measureEarth: (() => null) as () => EarthMeasure | null,
};

type Transition = {
  from: Board;
  to: Board;
  start: number;
  kind: "phase" | "switch" | "fade";
  dir: 1 | -1; // +1 = zooming out to a larger board
};

const PHASE_DUR = 4.0;
const TIMEOUT_MS = 8000;
const LOST_RETRY_MS = 3000;
const INSET_STEP_MS = 80;

function parseColor(c: string, cache: Map<string, [number, number, number]>): [number, number, number] {
  const hit = cache.get(c);
  if (hit) return hit;
  let rgb: [number, number, number] = [0, 0, 0];
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    const n = parseInt(h, 16);
    rgb = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  } else if (typeof document !== "undefined") {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    const x = cv.getContext("2d");
    if (x) {
      x.fillStyle = c;
      x.fillRect(0, 0, 1, 1);
      const d = x.getImageData(0, 0, 1, 1).data;
      rgb = [d[0] / 255, d[1] / 255, d[2] / 255];
    }
  }
  cache.set(c, rgb);
  return rgb;
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** what the engine needs from the handle around it */
interface Env {
  cb: SceneCallbacks;
  glfail: boolean;
  /** current insets (stepped) and the insets that set the scale, CSS px */
  insets(): { ins: Insets; size: Insets };
  drawn(): void;
  shaderError(log: string): void;
  probe(rgb: [number, number, number], bg: [number, number, number]): void;
  lost(): void;
  restored(): void;
}

function makeCanvas(host: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.dataset.scene = "webgl";
  const cs = canvas.style;
  cs.position = "absolute";
  cs.left = "0";
  cs.top = "0";
  cs.display = "block";
  cs.touchAction = "none";
  cs.userSelect = "none";
  (cs as unknown as Record<string, string>).webkitTouchCallout = "none";
  (cs as unknown as Record<string, string>).webkitUserSelect = "none";
  cs.imageRendering = "pixelated";
  host.appendChild(canvas);
  return canvas;
}

function readParams(): { gl0: boolean; glfail: boolean } {
  try {
    const q = new URLSearchParams(location.search);
    return { gl0: q.get("gl") === "0", glfail: q.get("glfail") === "shader" };
  } catch {
    return { gl0: false, glfail: false };
  }
}

// ==================================================================== handle (mode switching)
export const createScene: CreateScene = (host: HTMLElement, cb: SceneCallbacks): SceneHandle => {
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const params = readParams();
  let mode: SceneMode = "webgl";
  let reason: FallbackReason | null = null;
  let locked = false; // permanent fallback until reload
  let disposed = false;
  let shaderLog: string | null = null;
  let probeRgb: [number, number, number] | null = null;
  let lastView: SceneView | null = null;
  let everDrawn = false;
  let visibleMs = 0;
  let lastCall = -1;
  let lost = false;
  const losses: number[] = [];
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let blankRetryAt = 0;

  // insets: target, previous, step animation (keepFit: 3 steps of 80 ms)
  let insTo: Insets = { ...ZERO }, insFrom: Insets = { ...ZERO }, sizeIns: Insets = { ...ZERO };
  let insStart = -1;
  let lastKeep = false;
  function curInsets(): Insets {
    if (insStart < 0) return insTo;
    const step = Math.floor((performance.now() - insStart) / INSET_STEP_MS) + 1;
    if (step >= 3) {
      insStart = -1;
      return insTo;
    }
    const k = step / 3;
    return {
      top: Math.round(insFrom.top + (insTo.top - insFrom.top) * k),
      right: Math.round(insFrom.right + (insTo.right - insFrom.right) * k),
      bottom: Math.round(insFrom.bottom + (insTo.bottom - insFrom.bottom) * k),
      left: Math.round(insFrom.left + (insTo.left - insFrom.left) * k),
    };
  }

  const fb = new FallbackView(host, cb);
  let canvas = makeCanvas(host);

  function notify(m: SceneMode, r: FallbackReason | null): void {
    // never call back synchronously from createScene (the caller has no handle yet)
    queueMicrotask(() => {
      if (disposed) return;
      if (m === "fallback" && r) cb.onFallback?.(r);
      cb.onModeChange?.(m, r);
    });
  }
  function toFallback(r: FallbackReason, permanent: boolean): void {
    if (locked && mode === "fallback") return;
    if (permanent) locked = true;
    if (mode === "fallback" && reason === r) return;
    mode = "fallback";
    reason = r;
    fb.show(true);
    canvas.style.visibility = "hidden";
    notify(mode, reason);
  }
  function toWebgl(): void {
    if (locked || mode === "webgl" || lost || !engine) return;
    mode = "webgl";
    reason = null;
    fb.show(false);
    canvas.style.visibility = "visible";
    notify(mode, null);
  }

  const env: Env = {
    cb,
    glfail: params.glfail,
    insets: () => ({ ins: curInsets(), size: lastKeep ? sizeIns : curInsets() }),
    drawn() {
      everDrawn = true;
      if (mode === "fallback" && (reason === "timeout" || reason === "lost")) toWebgl();
    },
    shaderError(log: string) {
      shaderLog = shaderLog ?? log.slice(0, 600);
      toFallback("shader", true);
    },
    probe(rgb, bg) {
      probeRgb = rgb;
      const black = bg[0] + bg[1] + bg[2] === 0;
      if (rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0 && !black) toFallback("blank", false);
      else if (mode === "fallback" && reason === "blank") toWebgl();
      // other differences (fingerprint protection) are ignored: provisional at most (plan 5.3)
    },
    lost() {
      lost = true;
      const now = performance.now();
      losses.push(now);
      while (losses.length && now - losses[0] > 60000) losses.shift();
      toFallback("lost", losses.length >= 2);
      armLostTimer();
    },
    restored() {
      lost = false;
      if (lostTimer) clearTimeout(lostTimer);
      lostTimer = null;
    },
  };

  let engine: Engine | null = params.gl0 ? null : createEngine(host, canvas, env);
  if (params.gl0) toFallback("forced", true);
  else if (!engine) toFallback("nogl", true);

  function armLostTimer(): void {
    if (!lost || lostTimer || document.hidden || locked) return;
    lostTimer = setTimeout(() => {
      lostTimer = null;
      if (!lost || document.hidden || disposed || locked) return;
      // no webglcontextrestored after 3 s visible: free the old context, try a new canvas
      try {
        engine?.release();
      } catch {
        /* ignore */
      }
      engine = null;
      canvas.remove();
      canvas = makeCanvas(host);
      canvas.style.visibility = "hidden";
      engine = createEngine(host, canvas, env);
      if (engine) {
        lost = false;
        if (lastView) engine.restoreState(lastView);
      }
    }, LOST_RETRY_MS);
  }
  const onVis = () => {
    if (document.hidden) {
      if (lostTimer) clearTimeout(lostTimer);
      lostTimer = null;
    } else armLostTimer();
  };
  document.addEventListener("visibilitychange", onVis);

  function earthMeasure(): EarthMeasure | null {
    const ins = curInsets();
    const r = host.getBoundingClientRect();
    const field: ScreenRect = { x: ins.left, y: ins.top, w: r.width - ins.left - ins.right, h: r.height - ins.top - ins.bottom };
    if (mode === "fallback") {
      const e = fb.earth();
      if (!e) return null;
      return { ...e, field, fieldShare: discShare(e, field), inkShare: fb.inkShare() };
    }
    return engine?.measureEarth(field) ?? null;
  }
  renderDebug.measureEarth = earthMeasure;

  const handle: SceneHandle = {
    get ok() {
      return mode === "webgl";
    },
    get mode() {
      return mode;
    },
    frame(view: SceneView, nowMs: number): void {
      if (disposed) return;
      lastView = view;
      const hidden = typeof document !== "undefined" && document.hidden;
      if (lastCall >= 0 && !hidden) visibleMs += Math.min(250, Math.max(0, nowMs - lastCall));
      lastCall = nowMs;
      if (engine && !lost && !locked) {
        let drew = false;
        try {
          drew = engine.frame(view, nowMs);
        } catch (e) {
          drew = false;
          if (!shaderLog) shaderLog = String((e as Error)?.message ?? e).slice(0, 300);
        }
        if (drew) env.drawn();
        if (mode === "fallback" && reason === "blank" && nowMs > blankRetryAt) {
          blankRetryAt = nowMs + 2000;
          engine.reprobe();
        }
      }
      if (!everDrawn && visibleMs > TIMEOUT_MS && mode === "webgl") toFallback("timeout", false);
      if (mode === "fallback") {
        fb.phase = (engine?.board() ?? view.phase) as Phase;
        if (view.creditsT != null) fb.phase = 5;
        fb.frame(view, curInsets(), nowMs, lastKeep ? sizeIns : undefined);
      }
    },
    event(e: SceneEvent): void {
      engine?.event(e);
    },
    zoomBy(factor: number): void {
      engine?.zoomBy(factor);
    },
    showBoard(phase: Phase): void {
      engine?.showBoard(phase);
    },
    board(): Phase {
      return engine?.board() ?? ((lastView?.phase ?? 1) as Phase);
    },
    describe(view: SceneView): string {
      return describeView(view, (engine?.board() ?? view.phase) as Phase);
    },
    setIdle(v: boolean): void {
      engine?.setIdle(v);
    },
    setSafeArea(insets: Insets, opts?: { keepFit?: boolean }): void {
      const keep = !!opts?.keepFit;
      const reduced = lastView?.reducedMotion ?? false;
      const animate = (keep || lastKeep) && !reduced;
      insFrom = curInsets();
      insTo = { top: insets.top, right: insets.right, bottom: insets.bottom, left: insets.left };
      insStart = animate ? performance.now() : -1;
      if (!keep) sizeIns = { ...insTo };
      lastKeep = keep;
    },
    focusRect(): ScreenRect | null {
      if (mode === "fallback") return fb.focusRect();
      return engine?.focusRect() ?? null;
    },
    flareRect(): ScreenRect | null {
      if (mode === "fallback") return fb.flareRect();
      return engine?.flareRect() ?? null;
    },
    techInfo(): SceneTechInfo {
      return {
        mode,
        reason,
        webgl: engine ? 2 : 0,
        renderer: engine?.rendererName() ?? null,
        shaderLog,
        probe: probeRgb,
        dpr: window.devicePixelRatio || 1,
        tablePx: engine?.tablePx() ?? 2,
      };
    },
    dispose(): void {
      disposed = true;
      document.removeEventListener("visibilitychange", onVis);
      if (lostTimer) clearTimeout(lostTimer);
      engine?.dispose();
      engine = null;
      canvas.remove();
      fb.dispose();
      renderDebug.measureEarth = () => null;
    },
  };
  return handle;
};

function discShare(e: { cx: number; cy: number; r: number }, f: ScreenRect): number {
  // numeric area of the disc inside the field (2 px grid)
  let n = 0, all = 0;
  for (let y = f.y + 1; y < f.y + f.h; y += 2)
    for (let x = f.x + 1; x < f.x + f.w; x += 2) {
      all++;
      if ((x - e.cx) ** 2 + (y - e.cy) ** 2 <= e.r * e.r) n++;
    }
  return all ? n / all : 0;
}

// ==================================================================== WebGL engine
type Engine = NonNullable<ReturnType<typeof createEngine>>;

function createEngine(host: HTMLElement, canvas: HTMLCanvasElement, env: Env) {
  const cb = env.cb;
  const cs = canvas.style;
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: "default" });
  if (!gl) {
    canvas.style.display = "none";
    return null;
  }

  // ---------------------------------------------------------------- core objects
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, context: gl, antialias: false });
  } catch {
    canvas.style.display = "none";
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (g2: WebGLRenderingContext, program: WebGLProgram, vs: WebGLShader, fs: WebGLShader) => {
    const log = [g2.getProgramInfoLog(program), g2.getShaderInfoLog(vs), g2.getShaderInfoLog(fs)].filter((x) => x && x.trim()).join(" | ");
    shaderBad = shaderBad ?? (log || "link failed");
  };
  let shaderBad: string | null = null;
  const g: Globals = makeGlobals();
  const outMat = outputMaterial();
  breakIfTesting(outMat);
  const outGeo = new BufferGeometry();
  outGeo.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const outScene = new Scene();
  const outMesh = new Mesh(outGeo, outMat);
  outMesh.frustumCulled = false;
  outScene.add(outMesh);
  const outCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const flare = new Flare(g);
  const colorCache = new Map<string, [number, number, number]>();

  function breakIfTesting(m: ShaderMaterial): void {
    // ?glfail=shader: a compile error in every board and in the output pass (plan 5.1 point 5)
    if (env.glfail) m.fragmentShader += "\n#error glfail\n";
  }

  let rtA: WebGLRenderTarget | null = null;
  let rtB: WebGLRenderTarget | null = null;
  let W = 1, H = 1, P = 2, DPR = 1, cssScale = 1;
  let lost = false;
  let disposed = false;
  let probeDone = false;
  let reprobe = false;
  const checked = new Set<unknown>();

  const boards = new Map<Phase, Board>();
  renderDebug.boards = boards;
  const cams = new Map<Board, PerspectiveCamera>();
  let maxPoints = 3000;
  let budgetDim = 0;
  let earthCut: EarthCutBoard | null = null;
  let earthCutUntil = -1;

  function prepare(b: Board): Board {
    if (env.glfail) b.scene.traverse((o) => {
      const m = (o as Mesh).material as ShaderMaterial | undefined;
      if (m && "fragmentShader" in m) breakIfTesting(m);
    });
    cams.set(b, new PerspectiveCamera(b.fov, 1, 0.1, 3000));
    return b;
  }
  function makeBoard(ph: Phase): Board {
    switch (ph) {
      case 1: return new SatelliteBoard(g);
      case 2: return new StationBoard(g);
      case 3: return new MoonBoard(g);
      case 4: return new BeltBoard(g);
      case 5: return new SunBoard(g, maxPoints, Math.min(W, H));
    }
  }
  function getBoard(ph: Phase): Board {
    let b = boards.get(ph);
    if (!b) {
      b = prepare(makeBoard(ph));
      boards.set(ph, b);
    }
    return b;
  }
  function getEarthCut(): EarthCutBoard {
    if (!earthCut) earthCut = prepare(new EarthCutBoard(g)) as EarthCutBoard;
    return earthCut;
  }

  // ---------------------------------------------------------------- state
  const rig = new CameraRig();
  let current: Phase | 0 = 0;
  let trans: Transition | null = null;
  let pendingPhase: Phase | 0 = 0;
  let lastViewPhase: Phase | 0 = 0;
  let lastView: SceneView | null = null;
  let lastInput = -1e9; // seconds
  let nowS = 0;
  let lastFrameS = -1;
  let breathStart = -10;
  let flashAllPending = false;
  let idle = false;
  let frameNo = 0;
  let overscroll = 0;
  let overscrollAt = 0;
  const gov = new QualityGovernor();
  const rate = new RateMeter();
  const stats: BoardStats = { earth: null };
  let shownBoard: Board | null = null;

  // ---------------------------------------------------------------- sizing
  function applySize(devW: number, devH: number): void {
    DPR = window.devicePixelRatio || 1;
    P = Math.max(1, Math.round(2 * DPR));
    const cw = Math.max(P, Math.floor(devW / P) * P);
    const ch = Math.max(P, Math.floor(devH / P) * P);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    cs.width = cw / DPR + "px";
    cs.height = ch / DPR + "px";
    cssScale = P / DPR;
    renderer.setSize(cw, ch, false);
    W = cw / P;
    H = ch / P;
    g.uRes.value.set(W, H);
    outMat.uniforms.uP.value = P;
    makeTargets();
    flare.resize(W, H);
    updatePointBudget();
    renderDebug.boardPx = [W, H];
    if (lastView && !document.hidden) drawFrame(lastView, true);
  }

  function makeTargets(): void {
    rtA?.dispose();
    rtB?.dispose();
    const opt = { minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, depthBuffer: true };
    rtA = new WebGLRenderTarget(W, H, opt);
    rtB = new WebGLRenderTarget(W, H, opt);
  }

  function effQuality(): Quality {
    return minQuality((lastView?.quality ?? "high") as Quality, gov.cap);
  }

  function updatePointBudget(): void {
    const q = effQuality();
    const want = Math.max(400, Math.round(POINT_FACTOR[q] * W * H));
    renderDebug.quality = q;
    const md = Math.min(W, H);
    if (Math.abs(want - maxPoints) / maxPoints > 0.15 || Math.abs(md - budgetDim) / Math.max(1, budgetDim) > 0.1) {
      maxPoints = want;
      budgetDim = md;
      for (const b of boards.values()) b.resize(maxPoints, md);
    }
    renderDebug.maxPoints = maxPoints;
  }

  let ro: ResizeObserver | null = null;
  let roDevice = true;
  function observe(): void {
    ro?.disconnect();
    ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        const d = e.devicePixelContentBoxSize?.[0];
        const dpr = window.devicePixelRatio || 1;
        const fw = Math.floor(e.contentRect.width * dpr), fh = Math.floor(e.contentRect.height * dpr);
        // trust the exact device size only if it agrees with CSS size × DPR (emulated DPR in some
        // browsers/devtools reports CSS pixels here)
        if (d && Math.abs(d.inlineSize - fw) <= Math.ceil(dpr) + 1 && Math.abs(d.blockSize - fh) <= Math.ceil(dpr) + 1) applySize(d.inlineSize, d.blockSize);
        else applySize(fw, fh);
      }
    });
    try {
      ro.observe(host, { box: roDevice ? "device-pixel-content-box" : "content-box" });
    } catch {
      roDevice = false;
      ro.observe(host);
    }
  }
  observe();
  {
    const r = host.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    applySize(Math.floor(r.width * dpr), Math.floor(r.height * dpr));
  }
  let mq: MediaQueryList | null = null;
  function watchDpr(): void {
    mq?.removeEventListener("change", onDpr);
    mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener("change", onDpr);
  }
  function onDpr(): void {
    const r = host.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    applySize(Math.floor(r.width * dpr), Math.floor(r.height * dpr));
    watchDpr();
  }
  watchDpr();

  // ---------------------------------------------------------------- field (insets in board px)
  const ctxIns: FieldInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const ctxSize: FieldInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const field: Field = { x: 0, y: 0, w: 1, h: 1, sw: 1, sh: 1 };
  function updateField(): void {
    const { ins, size } = env.insets();
    const k = 1 / cssScale;
    const clampIns = (src: Insets, dst: FieldInsets) => {
      dst.top = Math.min(H * 0.8, Math.max(0, src.top * k));
      dst.bottom = Math.min(H * 0.8 - dst.top, Math.max(0, src.bottom * k));
      dst.left = Math.min(W * 0.8, Math.max(0, src.left * k));
      dst.right = Math.min(W * 0.8 - dst.left, Math.max(0, src.right * k));
    };
    clampIns(ins, ctxIns);
    clampIns(size, ctxSize);
    field.x = ctxIns.left;
    field.y = ctxIns.top;
    field.w = W - ctxIns.left - ctxIns.right;
    field.h = H - ctxIns.top - ctxIns.bottom;
    field.sw = W - ctxSize.left - ctxSize.right;
    field.sh = H - ctxSize.top - ctxSize.bottom;
  }

  // ---------------------------------------------------------------- boards & transitions
  function resetRigFor(b: Board, zoom = 1): void {
    rig.reset(b.yaw, b.pitch, zoom);
  }

  function startTransition(to: Phase, kind: Transition["kind"]): void {
    if (current === 0) {
      current = to;
      resetRigFor(getBoard(to));
      return;
    }
    if (to === current && !trans) return;
    const from = getBoard(trans ? trans.to.phase : (current as Phase));
    const toB = getBoard(to);
    const dir: 1 | -1 = to > from.phase ? 1 : -1;
    const reduced = lastView?.reducedMotion ?? false;
    trans = { from, to: toB, start: nowS, kind: reduced ? "fade" : kind, dir };
    current = to;
  }

  function finishTransition(): void {
    if (!trans) return;
    const to = trans.to;
    const kind = trans.kind;
    const dir = trans.dir;
    trans = null;
    resetRigFor(to, kind === "switch" ? (dir > 0 ? 1.45 : 0.7) : 1);
    if (kind === "switch") rig.zoomTarget = 1;
  }

  function transDuration(t: Transition): number {
    return t.kind === "phase" ? PHASE_DUR : t.kind === "fade" ? 0.6 : 0.8;
  }

  // ---------------------------------------------------------------- input
  const pointers = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  let moved = 0;
  let pinchDist = 0;
  let lastMoveT = 0;

  function input(): void {
    lastInput = performance.now() / 1000;
    cb.onInput();
  }

  function onDown(e: PointerEvent): void {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) pinchDist = pinchSpan();
    rig.dragging = true;
    rig.vYaw = rig.vPitch = 0;
    lastMoveT = performance.now();
    input();
  }
  function pinchSpan(): number {
    const ps = [...pointers.values()];
    return ps.length < 2 ? 0 : Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
  }
  function onMove(e: PointerEvent): void {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    moved = Math.max(moved, Math.hypot(p.x - p.sx, p.y - p.sy));
    const now = performance.now();
    if (pointers.size === 1) {
      if (moved >= 6) rig.drag(dx, dy, (now - lastMoveT) / 1000);
    } else if (pointers.size === 2) {
      const d = pinchSpan();
      if (pinchDist > 0 && d > 0) zoomStep(d / pinchDist);
      pinchDist = d;
    }
    lastMoveT = now;
    input();
  }
  function onUp(e: PointerEvent): void {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      rig.dragging = false;
      if (performance.now() - lastMoveT > 80) rig.vYaw = rig.vPitch = 0;
      if (moved < 6 && e.type === "pointerup") tap(e);
    } else if (pointers.size === 1) pinchDist = 0;
    input();
  }
  function tap(e: PointerEvent): void {
    if (trans && trans.kind === "phase") finishTransition();
    const r = canvas.getBoundingClientRect();
    const bx = (e.clientX - r.left) / cssScale;
    const by = H - (e.clientY - r.top) / cssScale;
    if (flare.arc && flare.distance(bx, by) * cssScale < 32) {
      cb.onFlareClick();
      return;
    }
    // every tap on the scene (the first one unfolds the panel)
    cb.onTap();
  }
  function zoomStep(f: number): void {
    const edge = rig.zoomBy(f);
    const t = performance.now() / 1000;
    if (t - overscrollAt > 0.5) overscroll = 0;
    overscrollAt = t;
    if (edge === 0 || trans) return;
    overscroll += Math.abs(Math.log(f));
    if (overscroll < 0.25) return;
    overscroll = 0;
    const maxP = (lastView?.maxPhase ?? 1) as number;
    const cur = current as number;
    if (edge === 1 && cur > 1) startTransition((cur - 1) as Phase, "switch");
    else if (edge === -1 && cur < maxP) startTransition((cur + 1) as Phase, "switch");
  }
  function onWheel(e: WheelEvent): void {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomStep(Math.exp(-dy * 0.0012));
    input();
  }
  function onLost(e: Event): void {
    e.preventDefault();
    lost = true;
    env.lost();
  }
  function rebuildGpu(): void {
    for (const b of boards.values()) b.dispose();
    boards.clear();
    cams.clear();
    earthCut?.dispose();
    earthCut = null;
    disposeShared();
    disposeLayerShared();
    trans = null;
    checked.clear();
    makeTargets();
    if (current) getBoard(current as Phase);
  }
  function onRestored(): void {
    // rebuild everything that lives on the GPU on the same canvas; the game core keeps running
    lost = false;
    rebuildGpu();
    probeDone = false;
    env.restored();
  }
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // ---------------------------------------------------------------- rendering
  const ctx: FrameCtx = {
    view: null as unknown as SceneView,
    t: 0,
    dt: 0,
    camera: null as unknown as PerspectiveCamera,
    res: g.uRes.value,
    g,
    reduced: false,
    maxPoints: 0,
    field,
    ins: ctxIns,
    sizeIns: ctxSize,
    frameNo: 0,
    stats,
  };

  function renderBoard(b: Board, target: WebGLRenderTarget, yaw: number, pitch: number, zoom: number, withFlare: boolean): void {
    const cam = cams.get(b)!;
    cam.fov = b.fov;
    ctx.camera = cam;
    b.layout(ctx);
    placeCamera(cam, b.target, b.fit, yaw, pitch, zoom, W, H, ctxIns, b.ax, b.ay, ctxSize);
    b.update(ctx);
    if (withFlare) {
      const v = ctx.view;
      const on = flare.update(v.flareLeft > 0, b.sunDisc(), W, H, ctx.t, v.star === 2, ctx.reduced, { x: field.x + field.w, y: H - field.y, m: Math.min(field.w, field.h) });
      const sat = b as Partial<SatelliteBoard>;
      if ("flareRect" in sat) {
        const fb = flare.bounds();
        sat.flareRect = on && fb ? { x: fb.x0, y: H - fb.y1, w: fb.x1 - fb.x0, h: fb.y1 - fb.y0 } : null;
      }
      b.paint(ctx);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, true, false);
      renderer.render(b.scene, cam);
      if (on) {
        renderer.autoClear = false;
        renderer.render(flare.scene, flare.camera);
        renderer.autoClear = true;
      }
      return;
    }
    b.paint(ctx);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(b.scene, cam);
  }

  function checkPrograms(): void {
    const progs = renderer.info.programs as unknown as { program: WebGLProgram }[] | null;
    if (progs) {
      for (const p of progs) {
        if (checked.has(p)) continue;
        checked.add(p);
        if (!gl!.getProgramParameter(p.program, gl!.LINK_STATUS)) {
          shaderBad = shaderBad ?? (gl!.getProgramInfoLog(p.program) || "LINK_STATUS false");
        }
      }
    }
    if (shaderBad) env.shaderError(shaderBad);
  }

  function doProbe(view: SceneView): void {
    // known pixel: bottom-left board pixel is ground in every board's 2D layer
    const px = new Uint8Array(4);
    try {
      renderer.readRenderTargetPixels(rtA!, 0, 0, 1, 1, px);
      const out = new Uint8Array(4);
      renderer.setRenderTarget(null);
      gl!.readPixels(0, 0, 1, 1, gl!.RGBA, gl!.UNSIGNED_BYTE, out);
      const bg = parseColor(view.palette.bg, colorCache).map((c) => Math.round(c * 255)) as [number, number, number];
      // the render target pixel holds index 0 (ground) by construction; the screen pixel is compared with bg
      renderDebug.probeIndex = px[0];
      env.probe([out[0], out[1], out[2]], bg);
    } catch {
      /* readPixels refused: leave the probe empty */
    }
  }

  function drawFrame(view: SceneView, force = false): boolean {
    if (lost || disposed || !rtA || !rtB || renderer.getContext().isContextLost()) return false;
    const t = nowS;
    const dt = lastFrameS < 0 ? 1 / 60 : Math.min(0.1, Math.max(0, t - lastFrameS));
    lastFrameS = t;
    const reduced = view.reducedMotion;
    g.uTime.value = t;
    g.uAnchor.value = renderDebug.anchored ? 1 : 0;
    g.uBoost.value = view.boostLeft > 0 ? 1 : 0;
    ctx.view = view;
    ctx.t = t;
    ctx.dt = dt;
    ctx.reduced = reduced;
    ctx.maxPoints = maxPoints;
    ctx.frameNo = frameNo;
    updateField();

    const idleFor = performance.now() / 1000 - lastInput;
    rig.step(force ? 0 : dt, idleFor, reduced);
    if (idleFor > IDLE_AFTER && !trans && current !== view.phase && current !== 0 && view.creditsT == null) startTransition(view.phase, "switch");

    let breath = 1;
    if (!reduced && t - breathStart < 0.8) breath = 1 + 0.02 * Math.sin((Math.PI * (t - breathStart)) / 0.8);

    const t0 = performance.now();
    const ou = outMat.uniforms;
    ou.uFlashAll.value = 0;
    if (earthCutUntil > t) {
      const b = getEarthCut();
      renderBoard(b, rtA, 0, 0, 1, false);
      shownBoard = b;
      ou.tA.value = rtA.texture;
      ou.uMode.value = 0;
    } else if (trans) {
      const tr = trans;
      const e = t - tr.start;
      const dur = transDuration(tr);
      let zFrom = rig.zoom, zTo = 1, mix = 0;
      if (tr.kind === "phase") {
        zFrom = rig.zoom * Math.exp(-Math.log(8) * ease(e / 2.5));
        mix = ease((e - 1.5) / 1.5);
        zTo = Math.exp(Math.log(2.5) * (1 - ease((e - 1.5) / 1.5)));
      } else if (tr.kind === "switch") {
        const k = ease(e / dur);
        const s = tr.dir > 0 ? 1 / 3 : 3;
        zFrom = rig.zoom * Math.pow(s, k);
        zTo = (tr.dir > 0 ? 1.45 : 0.7) * Math.pow(1 / s, 1 - k);
        mix = k;
      } else {
        mix = Math.min(1, e / dur);
      }
      const showFrom = mix < 1;
      if (showFrom) renderBoard(tr.from, rtA, rig.yaw, rig.pitch, zFrom * breath, false);
      renderBoard(tr.to, showFrom ? rtB : rtA, tr.to.yaw, tr.to.pitch, zTo, true);
      shownBoard = tr.to;
      ou.tA.value = rtA.texture;
      ou.tB.value = rtB.texture;
      ou.uMode.value = showFrom ? (tr.kind === "fade" ? 2 : 1) : 0;
      ou.uT.value = mix;
      if (e >= (tr.kind === "phase" ? 3.0 : dur)) finishTransition();
    } else if (current) {
      const b = getBoard(current as Phase);
      renderBoard(b, rtA, rig.yaw, rig.pitch, rig.zoom * breath, true);
      shownBoard = b;
      ou.tA.value = rtA.texture;
      ou.uMode.value = 0;
    }
    if (flashAllPending) {
      ou.uFlashAll.value = reduced ? 0 : 1;
      flashAllPending = false;
    }
    const pal = view.palette;
    ou.uBg.value.fromArray(parseColor(pal.bg, colorCache));
    ou.uFg.value.fromArray(parseColor(pal.fg, colorCache));
    ou.uAc.value.fromArray(parseColor(pal.accent, colorCache));
    renderer.setRenderTarget(null);
    renderer.render(outScene, outCam);
    const ms = performance.now() - t0;
    gov.sample(ms, t);
    renderDebug.renderMs = gov.avgMs;
    renderDebug.rendered++;
    // shader check after the first real frame of every board and the output pass (plan 5.1 point 1)
    checkPrograms();
    if (shaderBad) return false;
    if (!probeDone || reprobe) {
      probeDone = true;
      reprobe = false;
      doProbe(view);
    }
    return true;
  }

  function toCss(r: { x: number; y: number; w: number; h: number }): ScreenRect {
    return { x: r.x * cssScale, y: r.y * cssScale, w: r.w * cssScale, h: r.h * cssScale };
  }

  return {
    frame(view: SceneView, nowMs: number): boolean {
      if (disposed) return false;
      rate.tick(nowMs);
      nowS = nowMs / 1000;
      const first = lastView === null;
      const qBefore = lastView?.quality;
      lastView = view;
      if (first) lastInput = performance.now() / 1000;
      if (qBefore !== view.quality) updatePointBudget();

      // board follows the game phase; credits always on the star board
      if (pendingPhase) {
        startTransition(pendingPhase, "phase");
        pendingPhase = 0;
      } else if (current === 0) {
        startTransition(view.creditsT != null ? 5 : view.phase, "switch");
      } else if (view.creditsT != null && current !== 5 && !trans) {
        startTransition(5, "fade");
      } else if (view.phase !== lastViewPhase && lastViewPhase !== 0 && (current === lastViewPhase || current > view.maxPhase)) {
        startTransition(view.phase, view.phase > lastViewPhase ? "phase" : "switch");
      } else if (current > view.maxPhase && !trans && view.creditsT == null) {
        startTransition(view.phase, "switch");
      }
      lastViewPhase = view.phase;

      if (typeof document !== "undefined" && document.hidden) return false;
      frameNo++;
      const q = effQuality();
      const busy = !!trans || view.flareLeft > 0 || view.finalAct || !!view.beam || earthCutUntil > nowS || view.creditsT != null;
      let every = 1;
      if (q === "low") every = rate.every(FPS.low);
      if (idle && !busy) every = Math.max(every, rate.every(30));
      if (frameNo % every !== 0 && !flashAllPending && probeDone) return true;
      return drawFrame(view);
    },
    event(e: SceneEvent): void {
      const t = nowS;
      switch (e.type) {
        case "phaseChanged":
          pendingPhase = e.phase;
          break;
        case "tap":
          for (const b of boards.values()) b.flash("tap", t, 0.08);
          break;
        case "purchase":
        case "milestone":
          for (const b of boards.values()) b.flash(e.building, t, e.type === "milestone" ? 0.5 : 0.35);
          break;
        case "ringClosed":
          if (!(lastView?.reducedMotion ?? false)) breathStart = t;
          break;
        case "flareCaught":
          flashAllPending = true;
          break;
        case "showEarth":
          earthCutUntil = t + Math.max(0, e.ms) / 1000;
          break;
      }
      for (const b of boards.values()) b.event(e, t);
    },
    zoomBy(factor: number): void {
      zoomStep(factor);
      input();
    },
    showBoard(phase: Phase): void {
      const maxP = lastView?.maxPhase ?? phase;
      const p = Math.max(1, Math.min(maxP, phase)) as Phase;
      if (p !== current) startTransition(p, "switch");
    },
    board(): Phase {
      return (current || lastView?.phase || 1) as Phase;
    },
    setIdle(v: boolean): void {
      idle = v;
    },
    reprobe(): void {
      reprobe = true;
    },
    restoreState(view: SceneView): void {
      lastView = view;
    },
    focusRect(): ScreenRect | null {
      const b = shownBoard;
      if (!b || !lastView) return null;
      const cam = cams.get(b);
      if (!cam) return null;
      ctx.camera = cam;
      const r = b.focusPx(ctx);
      return r ? toCss(r) : null;
    },
    flareRect(): ScreenRect | null {
      const fb = flare.bounds();
      if (!fb || !(lastView && lastView.flareLeft > 0)) return null;
      const r = toCss({ x: fb.x0, y: H - fb.y1, w: fb.x1 - fb.x0, h: fb.y1 - fb.y0 });
      return { x: r.x - 32, y: r.y - 32, w: r.w + 64, h: r.h + 64 };
    },
    measureEarth(f: ScreenRect): EarthMeasure | null {
      const b = shownBoard;
      const e = stats.earth;
      if (!b || !e) return null;
      const c = b.bg.buf.count(e.cx, e.cy, e.r, { x: field.x, y: field.y, w: field.w, h: field.h });
      const cf = b.fg.buf.count(e.cx, e.cy, e.r, { x: field.x, y: field.y, w: field.w, h: field.h });
      const ec = { cx: e.cx * cssScale, cy: e.cy * cssScale, r: e.r * cssScale };
      return { ...ec, field: f, fieldShare: discShare(ec, f), inkShare: c.all ? (c.ink + cf.ink) / c.all : 0 };
    },
    rendererName(): string | null {
      try {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      } catch {
        return null;
      }
    },
    tablePx(): number {
      return P;
    },
    /** free the context (no restore came) */
    release(): void {
      try {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        /* ignore */
      }
      this.dispose();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      ro?.disconnect();
      mq?.removeEventListener("change", onDpr);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      try {
        for (const b of boards.values()) b.dispose();
        boards.clear();
        earthCut?.dispose();
        disposeShared();
        disposeLayerShared();
        flare.dispose();
        outGeo.dispose();
        outMat.dispose();
        rtA?.dispose();
        rtB?.dispose();
        renderer.dispose();
      } catch {
        /* lost context */
      }
    },
  };
}
