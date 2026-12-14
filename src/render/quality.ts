// Quality levels (design 6.3) and the render-time based down-regulation.
export type Quality = "low" | "medium" | "high";

const ORDER: Quality[] = ["low", "medium", "high"];

/** share of board pixels that may become sail points */
export const POINT_FACTOR: Record<Quality, number> = { high: 0.15, medium: 0.1, low: 0.08 };
/** target frames per second */
export const FPS: Record<Quality, number> = { high: 60, medium: 60, low: 30 };

export function minQuality(a: Quality, b: Quality): Quality {
  return ORDER[Math.min(ORDER.indexOf(a), ORDER.indexOf(b))];
}

/**
 * Measures CPU render time per frame (performance.now() around renderer.render, not the frame
 * interval, so iOS low-power 30 Hz does not count as slow). If the average stays above 12 ms for
 * 3 s, the cap drops one level. Never goes up automatically.
 */
export class QualityGovernor {
  cap: Quality = "high";
  avgMs = 0;
  private slowSince = -1;
  sample(ms: number, nowS: number): void {
    this.avgMs = this.avgMs === 0 ? ms : this.avgMs * 0.9 + ms * 0.1;
    if (this.avgMs > 12) {
      if (this.slowSince < 0) this.slowSince = nowS;
      else if (nowS - this.slowSince > 3 && this.cap !== "low") {
        this.cap = ORDER[ORDER.indexOf(this.cap) - 1];
        this.slowSince = -1;
        this.avgMs = 0;
      }
    } else this.slowSince = -1;
  }
}

/** Estimates the rAF rate from frame() call intervals (median-ish EMA). */
export class RateMeter {
  hz = 60;
  private last = -1;
  tick(nowMs: number): void {
    if (this.last >= 0) {
      const dt = nowMs - this.last;
      if (dt > 4 && dt < 100) this.hz = this.hz * 0.95 + (1000 / dt) * 0.05;
    }
    this.last = nowMs;
  }
  /** render every n-th frame to reach about `fps` */
  every(fps: number): number {
    return Math.max(1, Math.round(this.hz / fps));
  }
}
