// Viewport measuring (plan 3.4, findings T1, T26): size from the LAYOUT viewport (#app, fixed to all four edges),
// safe areas from a probe element with padding: env(safe-area-inset-*), never visualViewport.height.
// Re-layout only on window resize and on a change of (orientation: portrait), batched into one rAF.
import type { ViewportInput } from "./contract.ts";

export interface ViewportEnv {
  /** document.documentElement.clientWidth/Height */
  clientW: number;
  clientH: number;
  /** measured size of #app (preferred when > 0) */
  appW?: number;
  appH?: number;
  /** visualViewport, only used to detect an open on-screen keyboard */
  vvW?: number;
  vvH?: number;
  safe: { top: number; right: number; bottom: number; left: number };
}

/** the layout input. visualViewport is ignored on purpose */
export function viewportFrom(env: ViewportEnv): ViewportInput {
  const w = env.appW && env.appW > 0 ? env.appW : env.clientW;
  const h = env.appH && env.appH > 0 ? env.appH : env.clientH;
  const s = env.safe;
  return { w: Math.round(w), h: Math.round(h), sat: Math.round(s.top), sar: Math.round(s.right), sab: Math.round(s.bottom), sal: Math.round(s.left) };
}

/** on-screen keyboard: the visual viewport is more than 150 px lower than the layout viewport */
export function keyboardOpen(env: ViewportEnv): boolean {
  const h = env.appH && env.appH > 0 ? env.appH : env.clientH;
  return env.vvH !== undefined && h - env.vvH > 150;
}

function editableFocused(): boolean {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
}

/** ?sa=top,right,bottom,left overrides the safe areas (tests, screenshots of notch devices in Chromium) */
function safeOverride(): ViewportEnv["safe"] | null {
  const q = new URLSearchParams(location.search).get("sa");
  if (!q) return null;
  const [top = 0, right = 0, bottom = 0, left = 0] = q.split(",").map((x) => Number(x) || 0);
  return { top, right, bottom, left };
}

export interface Measurer {
  /** latest accepted input */
  current(): ViewportInput;
  /** raw values for ?debug=layout and the tech info */
  env(): ViewportEnv;
  keyboard(): boolean;
  /** ask for a re-measure in the next animation frame (at most once per frame) */
  schedule(): void;
  dispose(): void;
}

export function createMeasurer(app: HTMLElement, onChange: (v: ViewportInput) => void): Measurer {
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;" +
    "padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);" +
    "padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px)";
  document.body.append(probe);
  const override = safeOverride();

  function read(): ViewportEnv {
    const cs = getComputedStyle(probe);
    const safe = override ?? {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0,
    };
    const rect = app.getBoundingClientRect();
    const de = document.documentElement;
    const vv = window.visualViewport;
    return { clientW: de.clientWidth, clientH: de.clientHeight, appW: rect.width, appH: rect.height, vvW: vv?.width, vvH: vv?.height, safe };
  }

  let last = viewportFrom(read());
  let lastEnv = read();
  let raf = 0;
  function run() {
    raf = 0;
    const env = read();
    lastEnv = env;
    const v = viewportFrom(env);
    // keyboard open: keep the current split (iOS keeps the layout viewport; older Android shrinks it)
    if (keyboardOpen(env) || (editableFocused() && v.w === last.w && last.h - v.h > 150)) return;
    if (v.w === last.w && v.h === last.h && v.sat === last.sat && v.sab === last.sab && v.sal === last.sal && v.sar === last.sar) return;
    last = v;
    onChange(v);
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(run);
  }
  const mq = matchMedia("(orientation: portrait)");
  const onMq = () => schedule();
  addEventListener("resize", schedule);
  if (mq.addEventListener) mq.addEventListener("change", onMq);
  else mq.addListener(onMq);
  return {
    current: () => last,
    env: () => lastEnv,
    keyboard: () => keyboardOpen(lastEnv),
    schedule,
    dispose() {
      removeEventListener("resize", schedule);
      if (mq.removeEventListener) mq.removeEventListener("change", onMq);
      probe.remove();
      cancelAnimationFrame(raf);
    },
  };
}
