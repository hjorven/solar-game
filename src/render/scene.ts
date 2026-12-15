// The 3D scene ("Dither-Orrery"). Reads a SceneView every frame, never changes game state.
// Pipeline (design 7.2): boards render a colour index into a small render target in board pixels
// (p = max(1, round(2·DPR)) device pixels each), the output pass maps index -> palette colour and
// scales up with NEAREST (texelFetch), with a Bayer dissolve between two boards.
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
} from "three";
import type { CreateScene, Phase, SceneCallbacks, SceneEvent, SceneHandle, SceneView } from "./types.ts";
import { makeGlobals, outputMaterial, type Globals } from "./shaders/materials.ts";
import { CameraRig, IDLE_AFTER, placeCamera } from "./camera.ts";
import { FPS, minQuality, POINT_FACTOR, QualityGovernor, RateMeter, type Quality } from "./quality.ts";
import { describeView } from "./describe.ts";
import { drawFallback } from "./fallback.ts";
import { Flare } from "./flare.ts";
import { Board, disposeShared, type FrameCtx } from "./tafeln/common.ts";
import { SatelliteBoard } from "./tafeln/satellite.ts";
import { StationBoard } from "./tafeln/station.ts";
import { MoonBoard } from "./tafeln/moon.ts";
import { BeltBoard } from "./tafeln/belt.ts";
import { SunBoard } from "./tafeln/sun.ts";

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
};

type Transition = {
  from: Board;
  to: Board;
  start: number;
  kind: "phase" | "switch" | "fade";
  dir: 1 | -1; // +1 = zooming out to a larger board
};

const PHASE_DUR = 4.0;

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

export const createScene: CreateScene = (host: HTMLElement, cb: SceneCallbacks): SceneHandle => {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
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
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  host.appendChild(canvas);

  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: "default" });
  if (!gl) return fallbackHandle(host, canvas, cb);

  // ---------------------------------------------------------------- core objects
  let renderer = new WebGLRenderer({ canvas, context: gl, antialias: false });
  renderer.setPixelRatio(1);
  const g: Globals = makeGlobals();
  const outMat = outputMaterial();
  const outGeo = new BufferGeometry();
  outGeo.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const outScene = new Scene();
  const outMesh = new Mesh(outGeo, outMat);
  outMesh.frustumCulled = false;
  outScene.add(outMesh);
  const outCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const flare = new Flare(g);
  const colorCache = new Map<string, [number, number, number]>();

  let rtA: WebGLRenderTarget | null = null;
  let rtB: WebGLRenderTarget | null = null;
  let W = 1, H = 1, P = 2, DPR = 1, cssScale = 1;
  let lost = false;
  let disposed = false;

  const boards = new Map<Phase, Board>();
  renderDebug.boards = boards;
  const cams = new Map<Phase, PerspectiveCamera>();
  let maxPoints = 3000;
  let budgetDim = 0;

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
      b = makeBoard(ph);
      boards.set(ph, b);
      const cam = new PerspectiveCamera(b.fov, 1, 0.1, 3000);
      cams.set(ph, cam);
    }
    return b;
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
    if (lastView) drawFrame(lastView, true);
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
  // first size synchronously (RO fires async)
  {
    const r = host.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    applySize(Math.floor(r.width * dpr), Math.floor(r.height * dpr));
  }
  // DPR changes (browser zoom, moving to another screen): Safari has no device-pixel-content-box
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
    // arrive at the near edge of the zoom range when scrolling between boards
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
    if (pointers.size === 1) {
      moved = 0;
    }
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
    if (trans && trans.kind === "phase") {
      finishTransition();
      return;
    }
    const r = canvas.getBoundingClientRect();
    const bx = (e.clientX - r.left) / cssScale;
    const by = H - (e.clientY - r.top) / cssScale;
    if (flare.arc && flare.distance(bx, by) * cssScale < 26) {
      cb.onFlareClick();
      return;
    }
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
  }
  function onRestored(): void {
    // rebuild everything that lives on the GPU; the game core keeps running on its own
    lost = false;
    for (const b of boards.values()) b.dispose();
    boards.clear();
    cams.clear();
    disposeShared();
    trans = null;
    makeTargets();
    if (current) getBoard(current as Phase);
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
  };

  function renderBoard(b: Board, target: WebGLRenderTarget, yaw: number, pitch: number, zoom: number, withFlare: boolean): void {
    const cam = cams.get(b.phase)!;
    cam.fov = b.fov;
    placeCamera(cam, b.target, b.fit, yaw, pitch, zoom, W / H);
    ctx.camera = cam;
    b.update(ctx);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(b.scene, cam);
    if (withFlare) {
      const v = ctx.view;
      const on = flare.update(v.flareLeft > 0, b.sunDisc(), W, H, ctx.t, v.star === 2, ctx.reduced);
      if (on) {
        renderer.autoClear = false;
        renderer.render(flare.scene, flare.camera);
        renderer.autoClear = true;
      }
    }
  }

  function drawFrame(view: SceneView, force = false): void {
    if (lost || disposed || !rtA || !rtB) return;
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

    const idleFor = performance.now() / 1000 - lastInput;
    rig.step(force ? 0 : dt, idleFor, reduced);
    // after 20 s idle the standard view is the current phase board
    if (idleFor > IDLE_AFTER && !trans && current !== view.phase && current !== 0) startTransition(view.phase, "switch");

    let breath = 1;
    if (!reduced && t - breathStart < 0.8) breath = 1 + 0.02 * Math.sin((Math.PI * (t - breathStart)) / 0.8);

    const t0 = performance.now();
    const ou = outMat.uniforms;
    ou.uFlashAll.value = 0;
    if (trans) {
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
      const fromCam = getBoard(tr.from.phase);
      const showFrom = mix < 1;
      if (showFrom) renderBoard(fromCam, rtA, rig.yaw, rig.pitch, zFrom * breath, false);
      renderBoard(tr.to, showFrom ? rtB : rtA, tr.to.yaw, tr.to.pitch, zTo, true);
      ou.tA.value = rtA.texture;
      ou.tB.value = rtB.texture;
      ou.uMode.value = showFrom ? (tr.kind === "fade" ? 2 : 1) : 0;
      ou.uT.value = mix;
      if (e >= (tr.kind === "phase" ? 3.0 : dur)) finishTransition();
    } else if (current) {
      const b = getBoard(current as Phase);
      renderBoard(b, rtA, rig.yaw, rig.pitch, rig.zoom * breath, true);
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
  }

  // ---------------------------------------------------------------- handle
  const handle: SceneHandle = {
    ok: true,
    frame(view: SceneView, nowMs: number): void {
      if (disposed) return;
      rate.tick(nowMs);
      nowS = nowMs / 1000;
      const first = lastView === null;
      const qBefore = lastView?.quality;
      lastView = view;
      if (first) lastInput = performance.now() / 1000;
      if (qBefore !== view.quality) updatePointBudget();

      // board follows the game phase
      if (pendingPhase) {
        startTransition(pendingPhase, "phase");
        pendingPhase = 0;
      } else if (current === 0) {
        startTransition(view.phase, "switch");
      } else if (view.phase !== lastViewPhase && lastViewPhase !== 0 && (current === lastViewPhase || current > view.maxPhase)) {
        startTransition(view.phase, view.phase > lastViewPhase ? "phase" : "switch");
      } else if (current > view.maxPhase && !trans) {
        startTransition(view.phase, "switch");
      }
      lastViewPhase = view.phase;

      if (typeof document !== "undefined" && document.hidden) return;
      frameNo++;
      const q = effQuality();
      const busy = !!trans || view.flareLeft > 0 || view.finalAct;
      let every = 1;
      if (q === "low") every = rate.every(FPS.low);
      if (idle && !busy) every = Math.max(every, rate.every(30));
      if (frameNo % every !== 0 && !flashAllPending) return;
      drawFrame(view);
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
    describe(view: SceneView): string {
      return describeView(view, (current || view.phase) as Phase);
    },
    setIdle(v: boolean): void {
      idle = v;
    },
    dispose(): void {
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
      for (const b of boards.values()) b.dispose();
      boards.clear();
      disposeShared();
      flare.dispose();
      outGeo.dispose();
      outMat.dispose();
      rtA?.dispose();
      rtB?.dispose();
      renderer.dispose();
      canvas.remove();
      renderer = null as unknown as WebGLRenderer;
    },
  };
  return handle;
};

/** No WebGL 2: quiet still image (2D canvas), ok = false so the UI can show a hint. */
function fallbackHandle(host: HTMLElement, glCanvas: HTMLCanvasElement, cb: SceneCallbacks): SceneHandle {
  glCanvas.remove();
  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  host.appendChild(canvas);
  let lastKey = "";
  const onDown = () => cb.onInput();
  canvas.addEventListener("pointerdown", onDown);
  let phase: Phase = 1;
  return {
    ok: false,
    frame(view: SceneView): void {
      phase = view.phase;
      const r = host.getBoundingClientRect();
      const key = `${Math.round(r.width)}x${Math.round(r.height)}|${view.palette.bg}|${view.palette.fg}|${view.palette.accent}`;
      if (key === lastKey) return;
      lastKey = key;
      drawFallback(canvas, r.width, r.height, view.palette);
    },
    event(): void {},
    zoomBy(): void {},
    showBoard(p: Phase): void {
      phase = p;
    },
    board(): Phase {
      return phase;
    },
    describe(view: SceneView): string {
      return describeView(view, view.phase);
    },
    setIdle(): void {},
    dispose(): void {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.remove();
    },
  };
}
