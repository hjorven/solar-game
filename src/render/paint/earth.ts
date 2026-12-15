// Earth as a 1-bit globe, drawn per pixel into a PixBuf (plan 2.5, 4.5): night side in ground
// colour, day crescent rastered in ink (land 75 %, ocean 50 %), twilight band 25 %, 1 px contour,
// coastline dotted on the night side, 3 cloud bands (25 % at night, solid by day), city lights in
// accent in a fixed order (Kiruna first). Same code for WebGL (texture layer) and the fallback.
import { NORTH, WORLD } from "./landdata.ts";
import { A, bayer, G, I, PixBuf, type Rect } from "./pixbuf.ts";

interface Mask {
  w: number;
  h: number;
  lon0: number;
  lat1: number;
  step: number;
  bits: Uint8Array;
}

function decode(m: { w: number; h: number; lon0: number; lat1: number; step: number; data: string }): Mask {
  const raw = atob(m.data);
  const bits = new Uint8Array(m.w * m.h);
  let i = 0;
  for (let row = 0; row < m.h; row++) {
    let x = 0, v = 0;
    while (x < m.w) {
      let n = 0, s = 0, b = 0;
      do {
        b = raw.charCodeAt(i++);
        n |= (b & 0x7f) << s;
        s += 7;
      } while (b & 0x80);
      if (v) bits.fill(1, row * m.w + x, row * m.w + Math.min(m.w, x + n));
      x += n;
      v ^= 1;
    }
  }
  return { w: m.w, h: m.h, lon0: m.lon0, lat1: m.lat1, step: m.step, bits };
}

let world: Mask | null = null;
let north: Mask | null = null;

/** true if (lat, lon) in degrees is land */
export function isLand(lat: number, lon: number): boolean {
  if (!world) {
    world = decode(WORLD);
    north = decode(NORTH);
  }
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  const n = north!;
  const cx = (lon - n.lon0) / n.step, cy = (n.lat1 - lat) / n.step;
  if (cx >= 0 && cy >= 0 && cx < n.w && cy < n.h) return n.bits[Math.floor(cy) * n.w + Math.floor(cx)] === 1;
  const w = world;
  const x = Math.min(w.w - 1, Math.max(0, Math.floor((lon - w.lon0) / w.step)));
  const y = Math.min(w.h - 1, Math.max(0, Math.floor((w.lat1 - lat) / w.step)));
  return w.bits[y * w.w + x] === 1;
}

// ---------------------------------------------------------------- lights
// [lat, lon, points]; order = order of lighting up (plan 2.5: Kiruna, northern Sweden, Scandinavia, Europe, world)
const CITIES: [number, number, number][] = [
  [67.855, 20.225, 12], // Kiruna
  [65.584, 22.154, 7], // Luleå
  [68.438, 17.428, 6], // Narvik
  [67.133, 20.66, 4], // Gällivare
  [65.825, 21.689, 3], // Boden
  [65.317, 21.48, 3], // Piteå
  [64.75, 20.95, 4], // Skellefteå
  [69.649, 18.956, 5], // Tromsø
  [63.826, 20.263, 5], // Umeå
  [66.503, 25.729, 4], // Rovaniemi
  [65.012, 25.465, 6], // Oulu
  [63.43, 10.395, 7], // Trondheim
  [62.39, 17.306, 4], // Sundsvall
  [63.179, 14.636, 3], // Östersund
  [70.663, 23.682, 3], // Hammerfest
  [59.913, 10.752, 12], // Oslo
  [59.329, 18.069, 14], // Stockholm
  [60.17, 24.938, 10], // Helsinki
  [60.392, 5.322, 7], // Bergen
  [57.709, 11.975, 8], // Göteborg
  [61.498, 23.761, 5], // Tampere
  [60.451, 22.267, 4], // Turku
  [58.97, 5.733, 4], // Stavanger
  [59.858, 17.639, 4], // Uppsala
  [55.676, 12.568, 10], // Copenhagen
  [55.605, 13.003, 5], // Malmö
  [56.157, 10.211, 4], // Aarhus
  [59.437, 24.754, 5], // Tallinn
  [56.949, 24.105, 5], // Riga
  [64.146, -21.942, 4], // Reykjavík
  [59.939, 30.316, 12], // St Petersburg
  [55.756, 37.617, 16], // Moscow
  [53.551, 9.993, 8], // Hamburg
  [52.52, 13.405, 10], // Berlin
  [54.687, 25.28, 4], // Vilnius
  [52.23, 21.012, 8], // Warsaw
  [54.352, 18.646, 4], // Gdańsk
  [51.507, -0.128, 14], // London
  [53.48, -2.242, 7], // Manchester
  [55.953, -3.188, 5], // Edinburgh
  [53.35, -6.26, 6], // Dublin
  [52.37, 4.895, 8], // Amsterdam
  [50.85, 4.352, 6], // Brussels
  [51.227, 6.773, 8], // Rhine-Ruhr
  [48.857, 2.352, 14], // Paris
  [50.11, 8.682, 6], // Frankfurt
  [48.137, 11.576, 7], // Munich
  [50.075, 14.438, 6], // Prague
  [48.208, 16.373, 6], // Vienna
  [47.498, 19.04, 6], // Budapest
  [50.45, 30.523, 9], // Kyiv
  [45.464, 9.19, 7], // Milan
  [41.903, 12.496, 7], // Rome
  [40.417, -3.704, 8], // Madrid
  [41.385, 2.173, 6], // Barcelona
  [38.722, -9.139, 5], // Lisbon
  [43.296, 5.37, 4], // Marseille
  [44.426, 26.103, 5], // Bucharest
  [41.008, 28.978, 9], // Istanbul
  [37.984, 23.728, 5], // Athens
  [30.044, 31.236, 8], // Cairo
  [40.713, -74.006, 10], // New York
  [41.878, -87.63, 6], // Chicago
  [34.052, -118.244, 6], // Los Angeles
  [35.676, 139.65, 8], // Tokyo
  [31.23, 121.474, 6], // Shanghai
  [28.614, 77.209, 6], // Delhi
  [-23.55, -46.633, 4], // São Paulo
];

let lights: { lat: number; lon: number }[] | null = null;
/** 400 light points in fixed order */
export function lightPoints(): { lat: number; lon: number }[] {
  if (lights) return lights;
  let s = 20491;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out: { lat: number; lon: number }[] = [];
  for (const [la, lo, n] of CITIES) {
    for (let k = 0; k < n && out.length < 400; k++) {
      let lat = la, lon = lo;
      for (let tries = 0; tries < 12; tries++) {
        const r = k === 0 ? 0 : 0.12 + 0.55 * Math.sqrt(rnd());
        const a = rnd() * Math.PI * 2;
        lat = la + Math.sin(a) * r * 0.55;
        lon = lo + (Math.cos(a) * r) / Math.max(0.3, Math.cos((la * Math.PI) / 180));
        if (isLand(lat, lon)) break;
      }
      out.push({ lat, lon });
    }
  }
  while (out.length < 400) {
    const [la, lo] = CITIES[out.length % CITIES.length];
    out.push({ lat: la + (rnd() - 0.5) * 2, lon: lo + (rnd() - 0.5) * 3 });
  }
  lights = out;
  return out;
}

/** number of burning lights for earthLights 0..1 (0 = one group around Kiruna) */
export function lightCount(earthLights: number): number {
  const v = Math.max(0, Math.min(1, earthLights));
  return Math.min(400, Math.round(4 + v * 396));
}

// ---------------------------------------------------------------- globe
export interface EarthOpts {
  /** geo point at the disc centre (degrees) */
  lat0: number;
  lon0: number;
  /** sun direction in view space (x right, y up, z to the viewer), normalized by the painter */
  sun: [number, number, number];
  /** 0..1 */
  lights: number;
  /** cloud drift in degrees of longitude */
  cloud: number;
  /** Kiruna brighter (beam on) */
  bright?: boolean;
  /** draw clouds and coast (off for tiny discs) */
  detail?: boolean;
  /** lit-side raster density factor (1 = plan values) */
  day?: number;
}

export interface EarthStats {
  /** board px of Kiruna (first light) if visible */
  kiruna: { x: number; y: number } | null;
}

const D2R = Math.PI / 180;

interface GeoCache {
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** 0 outside, 1 contour, 2 water, 3 land, 4 coast (land next to water) */
  kind: Uint8Array;
  lat: Float32Array;
  lon: Float32Array;
  lam: Float32Array;
}
const caches = new Map<string, GeoCache>();

/** per-pixel geometry of one globe placement (lat/lon, land, light); cached, the paint is then cheap */
function geometry(bw: number, cx: number, cy: number, R: number, o: EarthOpts, x0: number, x1: number, y0: number, y1: number): GeoCache {
  const key = [bw, cx, cy, R, o.lat0, o.lon0, o.sun.join(":"), x0, x1, y0, y1].join(",");
  const hit = caches.get(key);
  if (hit) return hit;
  const sl = Math.hypot(o.sun[0], o.sun[1], o.sun[2]) || 1;
  const Lx = o.sun[0] / sl, Ly = o.sun[1] / sl, Lz = o.sun[2] / sl;
  const sp = Math.sin(o.lat0 * D2R), cp = Math.cos(o.lat0 * D2R);
  const sL = Math.sin(o.lon0 * D2R), cL = Math.cos(o.lon0 * D2R);
  const w = x1 - x0, h = y1 - y0;
  const n = w * h;
  const g: GeoCache = { x0, y0, w, h, kind: new Uint8Array(n), lat: new Float32Array(n), lon: new Float32Array(n), lam: new Float32Array(n) };
  const R2 = R * R, Ri2 = (R - 1) * (R - 1);
  for (let y = y0; y < y1; y++) {
    const py = -(y + 0.5 - cy) / R;
    for (let x = x0; x < x1; x++) {
      const k = (y - y0) * w + (x - x0);
      const dxp = x + 0.5 - cx, dyp = y + 0.5 - cy;
      const d2 = dxp * dxp + dyp * dyp;
      if (d2 > R2) continue;
      if (d2 > Ri2) {
        g.kind[k] = 1;
        continue;
      }
      const px = dxp / R;
      const nz = Math.sqrt(Math.max(0, 1 - px * px - py * py));
      const gy = py * cp + nz * sp;
      const z1 = -py * sp + nz * cp;
      const gx = px * cL + z1 * sL;
      const gz = -px * sL + z1 * cL;
      const lat = Math.asin(Math.max(-1, Math.min(1, gy))) / D2R;
      const lon = Math.atan2(gx, gz) / D2R;
      g.lat[k] = lat;
      g.lon[k] = lon;
      g.lam[k] = px * Lx + py * Ly + nz * Lz;
      g.kind[k] = isLand(lat, lon) ? 3 : 2;
    }
  }
  // coast: land pixel with a water pixel left, right or above
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (g.kind[k] !== 3) continue;
      if ((x > 0 && g.kind[k - 1] === 2) || (x < w - 1 && g.kind[k + 1] === 2) || (y > 0 && g.kind[k - w] === 2)) g.kind[k] = 4;
    }
  if (caches.size > 6) caches.delete(caches.keys().next().value as string);
  caches.set(key, g);
  return g;
}

// cloud table in 0.5 degree cells (lat -90..90, lon -180..180)
let cloudTab: Uint8Array | null = null;
function cloudAt(lat: number, lon: number): boolean {
  if (!cloudTab) {
    cloudTab = new Uint8Array(720 * 360);
    for (let j = 0; j < 360; j++)
      for (let i = 0; i < 720; i++) cloudTab[j * 720 + i] = clouds(90 - (j + 0.5) / 2, -180 + (i + 0.5) / 2) ? 1 : 0;
  }
  lon = ((((lon + 180) % 360) + 360) % 360);
  const i = Math.min(719, Math.floor(lon * 2)), j = Math.min(359, Math.max(0, Math.floor((90 - lat) * 2)));
  return cloudTab[j * 720 + i] === 1;
}

/**
 * Draw the globe with centre (cx, cy) and radius R (board px, y down) clipped to `clip`.
 * Pixels outside the disc are left untouched.
 */
export function paintEarth(buf: PixBuf, cx: number, cy: number, R: number, o: EarthOpts, clip?: Rect): EarthStats {
  const sl = Math.hypot(o.sun[0], o.sun[1], o.sun[2]) || 1;
  const Lx = o.sun[0] / sl, Ly = o.sun[1] / sl, Lz = o.sun[2] / sl;
  const sp = Math.sin(o.lat0 * D2R), cp = Math.cos(o.lat0 * D2R);
  const sL = Math.sin(o.lon0 * D2R), cL = Math.cos(o.lon0 * D2R);
  const cx0 = clip ? Math.max(0, Math.floor(clip.x)) : 0, cy0 = clip ? Math.max(0, Math.floor(clip.y)) : 0;
  const cx1 = clip ? Math.min(buf.w, Math.ceil(clip.x + clip.w)) : buf.w, cy1 = clip ? Math.min(buf.h, Math.ceil(clip.y + clip.h)) : buf.h;
  const x0 = Math.max(cx0, Math.floor(cx - R)), x1 = Math.min(cx1, Math.ceil(cx + R));
  const y0 = Math.max(cy0, Math.floor(cy - R)), y1 = Math.min(cy1, Math.ceil(cy + R));
  const detail = o.detail ?? R > 12;
  const dayK = o.day ?? 1;
  if (x1 <= x0 || y1 <= y0) return { kiruna: null };
  const g = geometry(buf.w, cx, cy, R, o, x0, x1, y0, y1);
  const data = buf.data, bw = buf.w;
  const Ri2 = (R - 1) * (R - 1);
  const cl = o.cloud;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const k = (y - y0) * g.w + (x - x0);
      const kind = g.kind[k];
      if (kind === 0) continue;
      const out = y * bw + x;
      if (kind === 1) {
        data[out] = I;
        continue;
      }
      const lam = g.lam[k];
      const land = kind >= 3;
      const cloud = detail && cloudAt(g.lat[k], g.lon[k] + cl);
      const th = bayer(x, y);
      let v = G;
      if (lam > 0.07) {
        const dens = cloud ? 1 : land ? 0.75 : 0.5;
        v = dens * dayK > th ? I : G;
      } else if (lam > -0.02) {
        v = (cloud ? 0.5 : 0.25) > th ? I : G;
      } else if (cloud && 0.25 > th) v = I;
      else if (detail && land) {
        // coast dotted (land side only), land itself a very sparse raster
        if (kind === 4 ? ((x + y) & 1) === 0 : 0.07 > th) v = I;
      }
      data[out] = v;
    }
  }
  // lights (forward projection)
  const pts = lightPoints();
  const n = lightCount(o.lights);
  let kiruna: { x: number; y: number } | null = null;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const la = p.lat * D2R, lo = p.lon * D2R;
    const gx = Math.cos(la) * Math.sin(lo), gy = Math.sin(la), gz = Math.cos(la) * Math.cos(lo);
    // n = Rx(lat0) * Ry(-lon0) * g
    const x1r = gx * cL - gz * sL;
    const z1r = gx * sL + gz * cL;
    const ny = gy * cp - z1r * sp;
    const nz = gy * sp + z1r * cp;
    if (nz < 0.08) continue;
    const lam = x1r * Lx + ny * Ly + nz * Lz;
    if (lam > 0.04) continue;
    const sx = Math.floor(cx + x1r * R), sy = Math.floor(cy - ny * R);
    if (sx < cx0 || sy < cy0 || sx >= cx1 || sy >= cy1) continue;
    const dd = (sx + 0.5 - cx) ** 2 + (sy + 0.5 - cy) ** 2;
    if (dd > Ri2) continue;
    data[sy * bw + sx] = A;
    if (i === 0) kiruna = { x: sx, y: sy };
    if (o.bright && i < 12 && R > 30) {
      buf.set(sx + 1, sy, A);
      buf.set(sx, sy + 1, A);
    }
  }
  return { kiruna };
}

function clouds(lat: number, lon: number): boolean {
  // three wavy bands
  const a = lon * D2R;
  const b1 = 58 + 3.2 * Math.sin(a * 5 + 0.7) + 1.4 * Math.sin(a * 13);
  const b2 = 47 + 2.6 * Math.sin(a * 4 + 2.1) + 1.2 * Math.sin(a * 11 + 1);
  const b3 = 74 + 2.2 * Math.sin(a * 6 + 4.0);
  const w1 = 1.3 + 0.9 * Math.sin(a * 7 + 1.3);
  const w2 = 1.1 + 0.8 * Math.sin(a * 9 + 0.2);
  const w3 = 0.9 + 0.6 * Math.sin(a * 8 + 2.5);
  return Math.abs(lat - b1) < w1 || Math.abs(lat - b2) < w2 || Math.abs(lat - b3) < w3;
}
