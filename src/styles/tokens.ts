// Colour tokens (plan 4.1 and 4.4). One warm black ground for every star; the star only tints the accent.
// Values are used by CSS (custom properties), the scene palette and the contrast test.
import type { Palette } from "../render/types.ts";

export interface StarColour {
  /** accent used as a fill and in the scene (sun, Earth lights, flare) */
  accent: string;
  /** accent as text on the dark ground (>= 4.5:1) */
  accentTextDark: string;
  /** accent as text on paper (>= 4.5:1) */
  accentTextPaper: string;
}

export const STAR_COLOURS: Record<number, StarColour> = {
  1: { accent: "#f2b200", accentTextDark: "#f2b200", accentTextPaper: "#7a5a00" },
  2: { accent: "#d6143c", accentTextDark: "#ff4d6a", accentTextPaper: "#cf133a" },
  3: { accent: "#ff7a00", accentTextDark: "#ff7a00", accentTextPaper: "#9a4a00" },
  4: { accent: "#10b08b", accentTextDark: "#10b08b", accentTextPaper: "#0a7158" },
  5: { accent: "#00a8dc", accentTextDark: "#00a8dc", accentTextPaper: "#006f94" },
  6: { accent: "#2f9bff", accentTextDark: "#2f9bff", accentTextPaper: "#0a62b8" },
  7: { accent: "#ff2e93", accentTextDark: "#ff2e93", accentTextPaper: "#cf0064" },
};

/** endless mode: vermilion, lime, green (no purple, no navy) */
export const ENDLESS_COLOURS: StarColour[] = [
  { accent: "#ee3a17", accentTextDark: "#ee3a17", accentTextPaper: "#c02a0c" },
  { accent: "#9bd400", accentTextDark: "#9bd400", accentTextPaper: "#4d6900" },
  { accent: "#1fb043", accentTextDark: "#1fb043", accentTextPaper: "#12702a" },
];

/** neutral colours, the same for all stars (plan 4.1 rule 4) */
export const DARK = { bg: "#14120e", bg2: "#1d1a14", fg: "#efe8d6", muted: "#a39c8a", line: "#3a3428", ctlLine: "#7d7258" } as const;
export const PAPER = { bg: "#efe9da", bg2: "#e6dfcd", fg: "#17140e", muted: "#5c5547", line: "#c4baa2", ctlLine: "#7f745c" } as const;

export interface Tokens {
  bg: string;
  bg2: string;
  fg: string;
  muted: string;
  line: string;
  /** borders of controls (buttons, inputs): >= 3:1 against --bg (WCAG 1.4.11) */
  ctlLine: string;
  accent: string;
  accentText: string;
  onAccent: string;
  /** fill for the rare accent surfaces (goal reached); paper uses the darker text tone */
  accentFill: string;
}

export function tokens(c: StarColour, paper: boolean): Tokens {
  const n = paper ? PAPER : DARK;
  const accentText = paper ? c.accentTextPaper : c.accentTextDark;
  const accentFill = paper ? c.accentTextPaper : c.accent;
  // text on the accent fill: whichever of ground and ink reads better
  const onAccent = [n.bg, n.fg, "#ffffff"].reduce((a, b) => (contrast(b, accentFill) > contrast(a, accentFill) ? b : a));
  return { ...n, accent: c.accent, accentText, onAccent, accentFill };
}

export function colourFor(look: number, endlessIndex: number | null): StarColour {
  const k = ENDLESS_COLOURS.length;
  if (endlessIndex !== null) return ENDLESS_COLOURS[((endlessIndex % k) + k) % k];
  return STAR_COLOURS[look] ?? STAR_COLOURS[1];
}

/** 1-bit raster tiles as SVG data URLs in a given colour. 2x2 = 50 %, 4x4 with 4 dots = 25 % (Bayer). */
export function rasterUrl(colour: string, share: 50 | 25): string {
  const c = encodeURIComponent(colour);
  const svg =
    share === 50
      ? `<svg xmlns='http://www.w3.org/2000/svg' width='2' height='2' shape-rendering='crispEdges'><rect width='1' height='1' fill='${c}'/><rect x='1' y='1' width='1' height='1' fill='${c}'/></svg>`
      : `<svg xmlns='http://www.w3.org/2000/svg' width='4' height='4' shape-rendering='crispEdges'><rect width='1' height='1' fill='${c}'/><rect x='2' y='2' width='1' height='1' fill='${c}'/></svg>`;
  return `url("data:image/svg+xml,${svg}")`;
}

export function applyTokens(el: HTMLElement, tk: Tokens): void {
  const st = el.style;
  st.setProperty("--bg", tk.bg);
  st.setProperty("--bg2", tk.bg2);
  st.setProperty("--fg", tk.fg);
  st.setProperty("--muted", tk.muted);
  st.setProperty("--line", tk.line);
  st.setProperty("--ctl-line", tk.ctlLine);
  st.setProperty("--accent", tk.accent);
  st.setProperty("--accent-text", tk.accentText);
  st.setProperty("--on-accent", tk.onAccent);
  st.setProperty("--accent-fill", tk.accentFill);
  st.setProperty("--r50", rasterUrl(tk.fg, 50));
  st.setProperty("--r25", rasterUrl(tk.fg, 25));
  st.setProperty("--r50-muted", rasterUrl(tk.ctlLine, 50));
  st.setProperty("--r50-acc", rasterUrl(tk.accent, 50));
  // one raster dot = a whole number of device pixels (plan 4.1 rule 5)
  const dpr = typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1;
  st.setProperty("--rpx", Math.max(1, Math.round(dpr)) / dpr + "px");
}

export function scenePalette(tk: Tokens): Palette {
  return { bg: tk.bg, fg: tk.fg, accent: tk.accent };
}

// ---------- colour maths (also used by tests) ----------
function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}
function lin(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function lum(hex: string): number {
  const v = rgb(hex).map(lin);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
/** WCAG contrast ratio */
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** CIELAB (D65) */
export function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(lin);
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
/** colour distance ΔE (CIE76) */
export function deltaE(a: string, b: string): number {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
