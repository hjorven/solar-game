// Colour tokens per star and mode (03 §3.2). Values used by CSS (custom properties) and the scene palette.
import type { Palette } from "../render/types.ts";

export interface StarColour {
  h: number;
  accent: string;
  accentTextDark: string;
  accentTextPaper: string;
  /** text on accent fill: "dark" uses --bg, "light" uses a light ink */
  onAccent: "dark" | "light";
}

export const STAR_COLOURS: Record<number, StarColour> = {
  1: { h: 44, accent: "#f2b200", accentTextDark: "#f2b200", accentTextPaper: "#8c6700", onAccent: "dark" },
  2: { h: 348, accent: "#d6143c", accentTextDark: "#ec3158", accentTextPaper: "#cf133a", onAccent: "light" },
  3: { h: 28, accent: "#ff7a00", accentTextDark: "#ff7a00", accentTextPaper: "#ab5200", onAccent: "dark" },
  4: { h: 166, accent: "#10b08b", accentTextDark: "#10b08b", accentTextPaper: "#0b7d62", onAccent: "dark" },
  5: { h: 238, accent: "#2424ff", accentTextDark: "#6969ff", accentTextPaper: "#2424ff", onAccent: "light" },
  6: { h: 262, accent: "#7a2cff", accentTextDark: "#9557ff", accentTextPaper: "#7a2cff", onAccent: "light" },
  7: { h: 331, accent: "#ff2e93", accentTextDark: "#ff2e93", accentTextPaper: "#cf0064", onAccent: "dark" },
};

/** endless mode: the other 5 portfolio colours (purple, vermilion, lime, green, turquoise); text accents verified >= 4.5:1 */
export const ENDLESS_COLOURS: StarColour[] = [
  { h: 283, accent: "#b02be3", accentTextDark: "#ba46e7", accentTextPaper: "#a71ddc", onAccent: "light" },
  { h: 10, accent: "#ee3a17", accentTextDark: "#ee3a17", accentTextPaper: "#c82d0f", onAccent: "dark" },
  { h: 78, accent: "#9bd400", accentTextDark: "#9bd400", accentTextPaper: "#587800", onAccent: "dark" },
  { h: 135, accent: "#1fb043", accentTextDark: "#1fb043", accentTextPaper: "#167c2f", onAccent: "dark" },
  { h: 195, accent: "#00a8dc", accentTextDark: "#00a8dc", accentTextPaper: "#00759a", onAccent: "dark" },
];

export function hsl(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const hx = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return "#" + hx(f(0)) + hx(f(8)) + hx(f(4));
}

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
  /** button fill for accent buttons (paper mode uses accent-text so the edge reaches 3:1) */
  accentFill: string;
}

export function tokens(c: StarColour, paper: boolean): Tokens {
  const h = c.h;
  const t = paper
    ? { bg: hsl(h, 45, 94), bg2: hsl(h, 40, 90), fg: hsl(h, 50, 11), muted: hsl(h, 25, 34), line: hsl(h, 35, 68), ctlLine: hsl(h, 30, 41) }
    : { bg: hsl(h, 34, 8), bg2: hsl(h, 30, 11), fg: hsl(h, 45, 90), muted: hsl(h, 18, 62), line: hsl(h, 22, 26), ctlLine: hsl(h, 20, 48) };
  const accentText = paper ? c.accentTextPaper : c.accentTextDark;
  const accentFill = paper ? c.accentTextPaper : c.accent;
  // text on the accent fill
  let onAccent: string;
  if (paper) onAccent = hsl(h, 45, 94);
  else onAccent = c.onAccent === "dark" ? t.bg : "#ffffff";
  return { ...t, accent: c.accent, accentText, onAccent, accentFill };
}

export function colourFor(look: number, endlessIndex: number | null): StarColour {
  if (endlessIndex !== null) return ENDLESS_COLOURS[((endlessIndex % 5) + 5) % 5];
  return STAR_COLOURS[look] ?? STAR_COLOURS[1];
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
}

export function scenePalette(tk: Tokens): Palette {
  return { bg: tk.bg, fg: tk.fg, accent: tk.accent };
}

// WCAG contrast (also used by tests)
function lum(hex: string): number {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
