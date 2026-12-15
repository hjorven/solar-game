// Save format: JSON { version, savedAt, seed, sum, state }. Pure conversion, no browser storage here.
import type { GameState } from "./state.ts";

export const SAVE_VERSION = 1;

export interface SaveFile {
  version: number;
  savedAt: number;
  seed: number;
  sum: string;
  state: Omit<GameState, "events">;
}

/** FNV-1a 32-bit hash as hex */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function serialize(s: GameState, now = Date.now()): string {
  const { events: _e, ...rest } = s;
  void _e;
  const stateJson = JSON.stringify(rest);
  return `{"version":${SAVE_VERSION},"savedAt":${now},"seed":${s.seed},"sum":"${checksum(stateJson)}","state":${stateJson}}`;
}

export type Migration = (st: Record<string, unknown>) => Record<string, unknown>;

/** migrations from version v to v+1 */
export const MIGRATIONS: Record<number, Migration> = {};

export class SaveError extends Error {}

/** Run migrations from file.version up to `target` (default: current version). */
export function migrate(
  file: { version: number; state: Record<string, unknown> },
  target = SAVE_VERSION,
  table: Record<number, Migration> = MIGRATIONS,
): Record<string, unknown> {
  let st = file.state;
  for (let v = file.version; v < target; v++) {
    const f = table[v];
    if (!f) throw new SaveError("no migration from v" + v);
    try {
      st = f(st);
    } catch (e) {
      throw new SaveError("migration v" + v + " failed: " + String(e));
    }
  }
  return st;
}

const NONNEG = ["t", "E", "M", "F", "nF", "kal", "mined", "rho", "eta", "rk", "auto", "dial", "dial2", "emul", "mmul", "fmul"];

/** Structural check after loading: required fields present, every number finite, resources >= 0.
 *  Tiny negative rounding residue (> -1) is clamped to 0. Throws SaveError otherwise. */
export function validateState(st: Record<string, unknown>): void {
  const bad = (why: string): never => {
    throw new SaveError("invalid save: " + why);
  };
  const walk = (v: unknown, path: string): void => {
    if (typeof v === "number") {
      if (!Number.isFinite(v)) bad(path + " is not finite");
    } else if (v === null) {
      // null only where JSON turned NaN/Infinity into null inside numbers -> not allowed for known numeric keys
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, path + "[" + i + "]"));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v as object)) walk(x, path + "." + k);
  };
  walk(st, "state");
  for (const k of NONNEG) {
    const v = st[k];
    if (typeof v !== "number") bad(k + " missing");
    if ((v as number) < 0) {
      if ((v as number) > -1) st[k] = 0;
      else bad(k + " negative");
    }
  }
  for (const k of ["gen", "mass", "star", "meta", "flare", "run", "m", "rng"]) if (!st[k] || typeof st[k] !== "object") bad(k + " missing");
  if (typeof st.phase !== "number" || st.phase < 1 || st.phase > 5 || !Number.isInteger(st.phase)) bad("phase");
  if (!Array.isArray(st.swarms) || st.swarms.length < 1) bad("swarms");
  for (const w of st.swarms as Record<string, unknown>[]) {
    if (!w || typeof w.A !== "number" || typeof w.target !== "number" || !(w.target > 0)) bad("swarm");
    if ((w.A as number) < 0) bad("swarm area negative");
    if (!Array.isArray(w.rings) || !Array.isArray(w.tilts) || !Array.isArray(w.ringTimes)) bad("swarm rings");
  }
  for (const k of ["owned", "marks", "hints", "phaseTimes"]) if (!Array.isArray(st[k])) bad(k + " missing");
  for (const grp of ["gen", "mass"]) {
    for (const [k, v] of Object.entries(st[grp] as object)) if (typeof v !== "number" || v < 0) bad(grp + "." + k);
  }
  const meta = st.meta as Record<string, unknown>;
  if (typeof meta.seeds !== "number" || meta.seeds < 0 || !Array.isArray(meta.cards) || !Array.isArray(meta.achievements))
    bad("meta");
}

/** Parse a save. Throws SaveError on broken JSON or wrong checksum. Returns state and savedAt. */
export function deserialize(text: string): { state: GameState; savedAt: number } {
  let file: SaveFile;
  try {
    file = JSON.parse(text);
  } catch {
    throw new SaveError("broken JSON");
  }
  if (!file || typeof file !== "object" || !file.state || typeof file.version !== "number") throw new SaveError("not a save");
  if (file.version > SAVE_VERSION) throw new SaveError("save from a newer version");
  if (checksum(JSON.stringify(file.state)) !== file.sum) throw new SaveError("checksum mismatch");
  const raw = migrate(file as unknown as { version: number; state: Record<string, unknown> });
  validateState(raw);
  const st = raw as unknown as GameState;
  st.events = [];
  return { state: st, savedAt: file.savedAt };
}

// ---------- export as text (base64 of gzip JSON, fallback plain) ----------

function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(data: Uint8Array, stream: TransformStream<Uint8Array, Uint8Array>): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** "SS1:" + base64(gzip(json)), or "SS0:" + base64(json) without CompressionStream */
export async function exportText(s: GameState): Promise<string> {
  const json = new TextEncoder().encode(serialize(s));
  if (typeof CompressionStream !== "undefined") {
    try {
      return "SS1:" + toB64(await pipe(json, new CompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>));
    } catch {
      /* fall through */
    }
  }
  return "SS0:" + toB64(json);
}

export async function importText(text: string): Promise<{ state: GameState; savedAt: number }> {
  const t = text.trim();
  if (t.startsWith("{")) return deserialize(t);
  const tag = t.slice(0, 4);
  let bytes: Uint8Array;
  try {
    bytes = fromB64(t.slice(4).replace(/\s+/g, ""));
  } catch {
    throw new SaveError("not base64");
  }
  if (tag === "SS1:") {
    if (typeof DecompressionStream === "undefined") throw new SaveError("gzip not supported here");
    try {
      bytes = await pipe(bytes, new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);
    } catch {
      throw new SaveError("broken gzip");
    }
  } else if (tag !== "SS0:") throw new SaveError("unknown format");
  let json: string;
  try {
    json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new SaveError("broken text");
  }
  return deserialize(json);
}
