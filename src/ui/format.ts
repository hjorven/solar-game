// Numbers, units, times (03 §5.5). Always 3 significant digits + SI unit, Intl separators.
import { lang } from "../i18n/i18n.ts";

let sci = false;
export function setScientific(on: boolean): void {
  sci = on;
}

const PREFIX = ["", "k", "M", "G", "T", "P", "E", "Z", "Y", "R", "Q"];
const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const sup = (n: number) => String(n).replace(/[-0-9]/g, (c) => SUP[c]);

const nfCache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const k = lang() + min + "/" + max;
  let f = nfCache.get(k);
  if (!f) {
    f = new Intl.NumberFormat(lang() === "de" ? "de-DE" : "en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
    nfCache.set(k, f);
  }
  return f;
}

/** 3 significant digits, locale separators. 1 -> "1.00", 38.44 -> "38.4", 512 -> "512" */
export function sig3(x: number): string {
  if (!Number.isFinite(x)) return "—";
  if (x === 0) return "0";
  const a = Math.abs(x);
  const d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return nf(d, d).format(x);
}

/** integer with grouping */
export function int(x: number): string {
  return nf(0, 0).format(Math.round(x));
}

/** mantissa/exponent for scientific display */
function sciParts(x: number): { m: number; e: number } {
  let e = Math.floor(Math.log10(Math.abs(x)));
  let m = x / 10 ** e;
  if (Math.abs(Number(m.toPrecision(3))) >= 10) {
    e++;
    m /= 10;
  }
  return { m, e };
}

export function sciStr(x: number, unit = ""): string {
  if (x === 0) return "0" + (unit ? " " + unit : "");
  const { m, e } = sciParts(x);
  return `${sig3(m)} × 10${sup(e)}` + (unit ? " " + unit : "");
}

/** split value into number + prefixed unit (for the HUD, which styles them separately) */
export function siParts(x: number, unit: string): [string, string] {
  if (!Number.isFinite(x)) return ["—", unit];
  const a = Math.abs(x);
  if (sci && a >= 1000) {
    const { m, e } = sciParts(x);
    return [`${sig3(m)}×10${sup(e)}`, unit];
  }
  if (a < 1000) return [sig3(x), unit];
  let k = Math.floor(Math.log10(a) / 3);
  let v = x / 1000 ** k;
  if (Math.abs(Number(v.toPrecision(3))) >= 1000) {
    k++;
    v /= 1000;
  }
  if (k >= PREFIX.length) {
    const { m, e } = sciParts(x);
    return [`${sig3(m)} × 10${sup(e)}`, unit];
  }
  return [sig3(v), PREFIX[k] + unit];
}

export function si(x: number, unit: string): string {
  const [n, u] = siParts(x, unit);
  return n + " " + u;
}

export const energy = (j: number) => si(j, "J");
export const power = (w: number) => si(w, "W");

/** mass: t, kt, Mt, Gt, then 10-powers */
export function massParts(t: number): [string, string] {
  const a = Math.abs(t);
  if (a >= 1e12 || (sci && a >= 1000)) {
    const { m, e } = sciParts(t);
    return [`${sig3(m)} × 10${sup(e)}`, "t"];
  }
  if (a > 0 && a < 1) return [sig3(t * 1000), "kg"];
  return siParts(t, "t");
}
export const mass = (t: number) => massParts(t).join(" ");

/** area: m², from 10^6 m² in km² */
export function area(m2: number): string {
  const a = Math.abs(m2);
  if (a < 1e6) return sig3(m2) + " m²";
  const km = m2 / 1e6;
  // never more than 3 significant digits (03 §5.5)
  if (km >= 1000 || sci) return sciStr(km, "km²");
  return sig3(km) + " km²";
}

export function pct(x: number, digits = 0): string {
  return nf(digits, digits).format(x * 100) + " %";
}

/** coverage: below 0.01 % as power of ten of the sphere */
export function coverageStr(x: number): string {
  if (x <= 0) return "0";
  if (x < 1e-4) return sciStr(x);
  return pct(x, x < 0.1 ? 2 : 1);
}

/** "42 s", "3 min 12 s", "1 h 12 min", "2 d 4 h" – never more than two units */
export function dur(sec: number): string {
  if (!Number.isFinite(sec)) return "—";
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return `${sec} s`;
  const m = Math.floor(sec / 60);
  if (m < 60) {
    const s = sec % 60;
    return s ? `${m} min ${s} s` : `${m} min`;
  }
  const h = Math.floor(m / 60);
  if (h < 48) {
    const mm = m % 60;
    return mm ? `${h} h ${mm} min` : `${h} h`;
  }
  const d = Math.floor(h / 24);
  const hh = h % 24;
  return hh ? `${d} d ${hh} h` : `${d} d`;
}

/** clock-like run time "2:34:05" */
export function clock(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}
