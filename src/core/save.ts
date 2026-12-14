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

/** migrations from version v to v+1 */
const MIGRATIONS: Record<number, (st: Record<string, unknown>) => Record<string, unknown>> = {};

export function migrate(file: { version: number; state: Record<string, unknown> }): Record<string, unknown> {
  let st = file.state;
  for (let v = file.version; v < SAVE_VERSION; v++) {
    const f = MIGRATIONS[v];
    if (!f) throw new Error("no migration from v" + v);
    st = f(st);
  }
  return st;
}

export class SaveError extends Error {}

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
  const st = migrate(file as unknown as { version: number; state: Record<string, unknown> }) as unknown as GameState;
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
    bytes = await pipe(bytes, new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);
  } else if (tag !== "SS0:") throw new SaveError("unknown format");
  return deserialize(new TextDecoder().decode(bytes));
}
