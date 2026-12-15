// Story director (plan 03 sections 1 and 2): pure, no DOM, no three.
// Reads GameState and the drained GameEvents once per frame and works out the radio line, unlocks,
// goal row, power scale and scene hints. Never changes the game state.
import {
  BUILDING,
  PROJECTS,
  UPGRADE,
  buildingCost,
  count,
  power,
  projectCost,
  upgradeAvailable,
  upgradeCost,
  type BuildingId,
  type GameState,
  type ProjectId,
} from "../core/index.ts";
import type { GameEvent } from "../core/events.ts";
import type {
  ActiveLine,
  CreateStory,
  Lang,
  LogEntry,
  LogLine,
  OrderState,
  PendingLine,
  StoryDirector,
  StoryFlag,
  StoryLine,
  StoryOutput,
  StorySceneHints,
  StorySheet,
  StoryState,
  Trigger,
  UiUnlock,
  Voice,
} from "./types.ts";
import { BACK, CORE_HINTS_SHOWN, CREDITS, LINES, PER_RUN, WRAP_AFTER, lineById } from "./lines.ts";
import { LineQueue, type QueueItem } from "./queue.ts";
import { LogBook, LOG_MAX, validLogEntry } from "./log.ts";
import { ScaleBuilder, HUMANITY_W } from "./marks.ts";
import { computeGoal } from "./goal.ts";
import { growUnlocks } from "./unlocks.ts";
import { stepOrders } from "./orders.ts";
import { awayText, currentVoice, tagFor, voiceOnStar, worldYear, type TagCtx } from "./tags.ts";
import { i18n, shortName } from "./text.ts";

export const ALL_FLAGS: StoryFlag[] = [
  "opened",
  "panelUnfolded",
  "firstBuy",
  "beam",
  "stationGhost",
  "moonGhost",
  "beltGhost",
  "mercuryGhost",
  "firstFlareSeen",
  "dialExplained",
  "ordersOpen",
  "finalAct",
  "starWrapped",
  "launchSheetSeen",
  "chartSeen",
];

/** waiting instructions dropped once the player already did what they ask */
const OBSOLETE_WHEN: Record<string, StoryFlag> = { "p1.buy": "firstBuy" };
/** taps after which the player evidently knows that tapping gives energy */
const TAPS_KNOWN = 3;

/** delay of open.1 after the first frame (plan 1.3) */
const OPEN_DELAY_MS = 800;
/** pending lines whose time passed while the game was closed come this long after loading (plan 1.2 rule 8) */
const RELOAD_DELAY_MS = 3000;
/** credits: one line every 4 s, 8 s after s7.out */
const CREDIT_MS = 4000;
const CREDITS_AFTER_S = 8;
const CREDITS_MARK = "credits";
const LOG_NOTICE_MS = 3000;
/** return line from this absence on (plan 1.2 rule 9) */
export const BACK_MIN_S = 300;

const GHOSTS: Record<number, { flag: StoryFlag; ghost: "station" | "moon" | "belt" | "mercury" }> = {
  1: { flag: "stationGhost", ghost: "station" },
  2: { flag: "moonGhost", ghost: "moon" },
  3: { flag: "beltGhost", ghost: "belt" },
  4: { flag: "mercuryGhost", ghost: "mercury" },
};

interface Pend {
  line: string;
  /** game time due (s) */
  dueRunT: number;
  /** real time due (ms), used before the clock runs and for reloads */
  dueMs: number | null;
  /** loaded from a save or carried over a star change: re-timed at the next run start */
  retime: boolean;
  /** came from a save or from the previous star (checked again before it is shown) */
  carried?: boolean;
}

/** what a shown line needs to be rendered again in any language */
interface ShownMeta {
  id: string;
  voice: Voice;
  ctx: TagCtx;
  /** back line: placeholders */
  back?: { time: string; n: number; thing: string | null };
}

// ---------- validation of the saved state ----------

function strArr(x: unknown, max: number): string[] | null {
  if (!Array.isArray(x)) return null;
  return x.filter((v): v is string => typeof v === "string").slice(-max);
}

export function parseState(saved: unknown): StoryState | null {
  if (!saved || typeof saved !== "object") return null;
  const o = saved as Record<string, unknown>;
  if (o.v !== 1) return null;
  const seen = strArr(o.seen, 2000);
  const flags = strArr(o.flags, 64);
  if (!seen || !flags || !Array.isArray(o.log)) return null;
  const log = o.log.filter(validLogEntry).slice(-LOG_MAX);
  const pending: PendingLine[] = Array.isArray(o.pending)
    ? o.pending
        .filter((p): p is PendingLine => !!p && typeof p === "object" && typeof (p as PendingLine).line === "string" && Number.isFinite((p as PendingLine).dueRunT))
        .slice(0, 50)
        .map((p) => ({ line: p.line, dueRunT: p.dueRunT }))
    : [];
  const orders: OrderState[] = Array.isArray(o.orders)
    ? o.orders
        .filter((p): p is OrderState => !!p && typeof p === "object" && typeof (p as OrderState).id === "string" && Number.isFinite((p as OrderState).givenT) && typeof (p as OrderState).done === "boolean")
        .slice(0, 50)
        .map((p) => ({ id: p.id, givenT: p.givenT, done: p.done }))
    : [];
  return {
    v: 1,
    seen,
    flags: flags.filter((f): f is StoryFlag => (ALL_FLAGS as string[]).includes(f)),
    log: log.map((e) => ({ ...e })),
    skipIntro: o.skipIntro === true,
    pending,
    orders,
  };
}

// ---------- helpers on the game state ----------

function costOf(s: GameState, id: string): { E: number; M: number } | null {
  if (id in BUILDING) {
    if (BUILDING[id as BuildingId].phase > s.phase) return null;
    return buildingCost(s, id as BuildingId);
  }
  const u = UPGRADE[id];
  if (u) return upgradeAvailable(s, u) ? { E: upgradeCost(s, u), M: u.costM } : null;
  const p = PROJECTS.find((x) => x.id === id);
  if (p) return p.phase === s.phase && !s.owned.includes(p.id) ? projectCost(p.id as ProjectId) : null;
  return null;
}

/** an old save without story: anything already played (plan 2.1) */
export function isOldSave(s: GameState): boolean {
  return s.run.purchases > 0 || s.phase > 1 || s.meta.starsDone > 0 || s.meta.endlessDone > 0;
}

/** phase a star-1 line belongs to, for marking an old save's past as seen */
function lineIsPast(l: StoryLine, s: GameState, P: number): boolean {
  const id = l.id;
  if (s.meta.starsDone > 0 || s.starN !== 1) return true; // star 1 is behind us
  if (id.startsWith("open.")) return true;
  const m = /^p(\d)\./.exec(id);
  if (m) return Number(m[1]) <= s.phase;
  const tr = l.trigger;
  if (tr.kind === "power") return P >= tr.w;
  if (tr.kind === "ring") return (s.swarms[0]?.closed ?? 0) >= tr.ring;
  if (id === "ring.11b") return (s.swarms[0]?.closed ?? 0) >= 11;
  if (id.startsWith("fin.")) return s.finalAct || s.done;
  if (id === "mark.k") return P >= HUMANITY_W;
  const lg = /^log\.(\d)$/.exec(id);
  if (lg) return Number(lg[1]) < s.phase;
  return false;
}

// ---------- the director ----------

class Director implements StoryDirector {
  private seen: Set<string>;
  private flags: Set<StoryFlag>;
  private logBook: LogBook;
  private skipIntro: boolean;
  private orders: OrderState[];
  private pending: Pend[];
  private readonly fresh: boolean;

  private queue = new LineQueue();
  private inFlight = new Set<string>();
  private runSeen = new Set<string>();
  private started = false;
  private startMs = 0;
  private preOwned = new Set<string>();
  private sheets = new Set<StorySheet>();
  private backReq: { awayS: number; built: { id: string; n: number } | null } | null = null;
  private meta = new Map<string, ShownMeta>();
  private activeMeta: ShownMeta | null = null;
  private outLine: ActiveLine | null = null;
  private outKey = "";
  private logNotice: { id: string; since: number } | null = null;
  private credits: { startMs: number } | null = null;
  private creditsSkip = false;
  private unlocks: ReadonlySet<UiUnlock> = new Set<UiUnlock>(["menu"]);
  private scale = new ScaleBuilder();
  private orderMemo = { lastDoneT: -Infinity };
  private orderDone: { id: string; at: number } | null = null;
  private lastT = 0;
  private lastStar = 1;
  private candidates: StoryLine[] = [];
  private flagLines: StoryLine[] = [];
  private dirty = true;
  private readonly afterMap = new Map<string, StoryLine[]>();
  private logCache: { key: string; lines: LogLine[] } | null = null;

  constructor(st: StoryState | null) {
    this.fresh = st === null;
    this.seen = new Set(st?.seen ?? []);
    this.flags = new Set(st?.flags ?? []);
    this.logBook = new LogBook(st?.log ?? []);
    this.skipIntro = st?.skipIntro ?? false;
    this.orders = st?.orders ?? [];
    this.pending = (st?.pending ?? []).filter((p) => p.line === CREDITS_MARK || lineById(p.line) || p.line.startsWith("hint.")).map((p) => ({ line: p.line, dueRunT: p.dueRunT, dueMs: null, retime: true, carried: true }));
    for (const p of this.pending) this.inFlight.add(p.line);
    for (const l of LINES) {
      if (l.trigger.kind !== "after") continue;
      this.addAfter(l.trigger.line, l);
    }
    const w0 = lineById("wrap.0")!;
    for (const id of WRAP_AFTER) if (id !== "fin.3") this.addAfter(id, w0);
  }

  private addAfter(id: string, l: StoryLine): void {
    const a = this.afterMap.get(id);
    if (a) a.push(l);
    else this.afterMap.set(id, [l]);
  }

  // ----- public API -----

  panelTapped(_nowMs: number): void {
    this.flags.add("panelUnfolded");
  }

  noteReturn(awayS: number, built: { id: string; n: number } | null): void {
    if (!(awayS >= BACK_MIN_S)) return;
    this.backReq = { awayS, built };
  }

  uiOpened(sheet: StorySheet): void {
    this.sheets.add(sheet);
    if (sheet === "launch") this.flags.add("launchSheetSeen");
    if (sheet === "chart") this.flags.add("chartSeen");
    this.dirty = true;
  }

  skipCredits(): void {
    if (this.credits) this.creditsSkip = true;
  }

  setSkipIntro(on: boolean): void {
    this.skipIntro = on;
    if (!on) return;
    this.flags.add("panelUnfolded");
    this.flags.add("opened");
    for (const id of ["open.1", "open.2", "open.nudge", "p1.unfold", "p1.tap", "p1.buy"]) this.forget(id, true);
    this.dirty = true;
  }

  save(): StoryState {
    const pending: PendingLine[] = this.pending.map((p) => ({ line: p.line, dueRunT: p.dueMs !== null && !p.retime ? this.lastT : p.dueRunT }));
    for (const w of this.queue.waiting) if (w.id !== "back" && !PER_RUN.has(w.id)) pending.push({ line: w.id, dueRunT: this.lastT });
    return {
      v: 1,
      seen: [...this.seen],
      flags: [...this.flags],
      log: this.logBook.entries.map((e) => ({ ...e })),
      skipIntro: this.skipIntro,
      pending,
      orders: this.orders.map((o) => ({ ...o })),
    };
  }

  newRun(): void {
    // waiting lines of the old run survive as pending (re-timed), per-run lines do not
    for (const w of this.queue.waiting) if (w.id !== "back" && !PER_RUN.has(w.id)) this.pending.push({ line: w.id, dueRunT: 0, dueMs: null, retime: true, carried: true });
    this.pending = this.pending.filter((p) => !PER_RUN.has(p.line) && p.line !== CREDITS_MARK);
    for (const p of this.pending) {
      p.retime = true;
      p.carried = true;
    }
    this.queue.clear();
    this.inFlight = new Set(this.pending.map((p) => p.line));
    this.flags.clear();
    this.orders = [];
    this.orderMemo.lastDoneT = -Infinity;
    this.orderDone = null;
    this.runSeen.clear();
    this.sheets.clear();
    this.skipIntro = true;
    this.started = false;
    this.credits = null;
    this.creditsSkip = false;
    this.activeMeta = null;
    this.unlocks = new Set<UiUnlock>(["menu"]);
    this.dirty = true;
  }

  logLines(lang: Lang): LogLine[] {
    const ent = this.logBook.entries;
    const key = lang + ent.length + (ent.length ? ent[ent.length - 1].id + ent[ent.length - 1].runT : "");
    if (this.logCache?.key === key) return this.logCache.lines;
    const out: LogLine[] = [];
    for (let i = ent.length - 1; i >= 0; i--) {
      const e = ent[i];
      const voice = this.voiceOf(e.id, e.star);
      const line: LogLine = { id: e.id, voice, tag: tagFor(voice, { star: e.star, year: e.year, withYear: true }, lang), star: e.star, runT: e.runT, text: this.textOf(e.id, lang) };
      if (e.year !== undefined) line.year = e.year;
      if (e.readBy !== undefined) line.readBy = e.readBy;
      out.push(line);
    }
    this.logCache = { key, lines: out };
    return out;
  }

  // ----- per frame -----

  update(s: GameState, events: readonly GameEvent[], nowMs: number, lang: Lang): StoryOutput {
    if (!this.started || s.starN !== this.lastStar) this.startRun(s, nowMs);
    this.lastT = s.t;
    if (s.t > 0 && !this.flags.has("panelUnfolded")) this.flags.add("panelUnfolded");
    const unfolded = this.flags.has("panelUnfolded") || this.skipIntro;
    if (!this.flags.has("firstBuy") && (s.run.purchases > 0 || s.gen.cell > 1)) this.flags.add("firstBuy");
    if (this.dirty) this.rebuild(s);

    // events: core hints shown as sys lines
    for (const e of events) {
      if (e.type === "hint" && (CORE_HINTS_SHOWN as readonly string[]).includes(e.id)) {
        const id = `hint.${e.id}`;
        if (!this.seen.has(id) && !this.inFlight.has(id)) this.enqueue(id, 3, nowMs);
      }
    }

    // triggers
    for (const l of this.candidates) {
      if (this.inFlight.has(l.id) || this.seen.has(l.id) || this.runSeen.has(l.id)) continue;
      if (this.holds(l, s, events, nowMs, unfolded)) this.fire(l, s, nowMs);
    }
    // flags of lines already seen (old saves, later stars): outlines, beam, ...
    for (const l of this.flagLines) {
      if (this.flags.has(l.sets!)) continue;
      if (this.seen.has(l.id) && this.holds(l, s, events, nowMs, unfolded)) this.flags.add(l.sets!);
    }
    // idle nudges and instructions that became pointless while waiting (integration: "Build a second cell"
    // must not come after the cell was bought, "Unfold your panel" not after unfolding)
    for (const w of this.queue.waiting) {
      const l = lineById(w.id);
      const done = OBSOLETE_WHEN[w.id];
      if ((l?.trigger.kind === "idle" && this.flags.has(l.trigger.flagMissing)) || (done && this.flags.has(done)) || (w.id === "p1.tap" && s.run.taps >= TAPS_KNOWN)) {
        this.forget(w.id, true);
        break;
      }
    }

    // pending (after-triggers, reloads)
    if (this.pending.length) {
      for (let i = 0; i < this.pending.length; i++) {
        const p = this.pending[i];
        const due = p.dueMs !== null ? nowMs >= p.dueMs : unfolded && s.t >= p.dueRunT;
        if (!due) continue;
        this.pending.splice(i--, 1);
        this.inFlight.delete(p.line);
        if (p.line === CREDITS_MARK) {
          this.credits = { startMs: nowMs };
          continue;
        }
        const l = lineById(p.line);
        if (l) {
          if (this.seen.has(l.id) || this.runSeen.has(l.id)) continue;
          // carried over from another star (integration play test: "Ring three" and the dial line came in
          // phase 1 to 3 of star 2): star-1 lines go to the log; system lines wait until they fit again
          if (p.carried && l.star !== undefined && l.star !== s.starN) this.toLog(l.id, s, nowMs, false);
          else if (p.carried && l.trigger.kind !== "after" && l.trigger.kind !== "away" && !this.holds(l, s, events, nowMs, unfolded)) continue;
          else this.fire(l, s, nowMs, true);
        } else if (p.line.startsWith("hint.") && !this.seen.has(p.line)) this.enqueue(p.line, 3, nowMs);
      }
    }

    // orders (star 1)
    const finished = stepOrders(s, this.orders, events, this.flags.has("ordersOpen"), this.orderMemo);
    if (finished) {
      this.orderDone = { id: finished, at: nowMs };
      const ok = lineById(`${finished}.ok`);
      if (ok && !this.seen.has(ok.id) && !this.inFlight.has(ok.id)) this.fire(ok, s, nowMs);
    }

    // return after absence
    if (this.backReq) {
      const r = this.backReq;
      this.backReq = null;
      this.queue.remove("back");
      const voice = currentVoice(s.starN, this.seen, s.swarms[0]?.closed ?? 0);
      const built = r.built && r.built.n > 0 ? r.built : null;
      this.meta.set("back", { id: "back", voice, ctx: this.ctxNow(s, undefined), back: { time: awayText(r.awayS), n: built?.n ?? 0, thing: built?.id ?? null } });
      this.queue.push("back", 3, nowMs);
    }

    // credits after star 7
    let credits: StoryOutput["credits"] = null;
    let creditsT: number | null = null;
    if (this.credits) {
      const idx = Math.floor((nowMs - this.credits.startMs) / CREDIT_MS);
      if (idx >= CREDITS.length || this.creditsSkip) this.endCredits(s, nowMs);
      else {
        credits = { active: true, index: idx };
        creditsT = (nowMs - this.credits.startMs) / 1000;
      }
    }

    // queue
    if (!credits) {
      const dropped: QueueItem[] = [];
      const shown = this.queue.step(nowMs, (id) => this.textFor(id, lang).length, dropped);
      for (const d of dropped) this.toLog(d.id, s, nowMs, false);
      if (shown) this.onShown(shown.id, s, nowMs);
    }

    if (this.logNotice && nowMs - this.logNotice.since > LOG_NOTICE_MS) this.logNotice = null;

    // output
    this.unlocks = growUnlocks(this.unlocks, s, { unfolded, skipIntro: this.skipIntro, flags: this.flags, seen: this.seen });
    const P = s.m.P;
    const ghostDef = GHOSTS[s.phase];
    const ghostOn = !!ghostDef && this.flags.has(ghostDef.flag) && !s.owned.includes(ghostDef.ghost);
    const active = this.activeOrder();
    const goal = computeGoal(s, { unfolded, skipIntro: this.skipIntro, flags: this.flags, order: active, orderDone: this.orderDone, ghost: ghostOn, nowMs, lang });
    const t = goal.target;
    const scene: StorySceneHints = {
      panelOpen: unfolded,
      earthLights: P > 1 ? Math.max(0, Math.min(1, Math.log10(P) / Math.log10(HUMANITY_W))) : 0,
      beam: this.flags.has("beam") || P >= 5,
      ghost: ghostOn ? ghostDef.ghost : null,
      ghostFill: ghostOn ? Math.max(0, Math.min(1, s.E / projectCost(ghostDef.ghost).E)) : 0,
      highlight: t && (t.kind === "panel" || t.kind === "flare" || t.kind === "ghost") ? t.kind : null,
      creditsT,
    };
    return {
      line: credits ? this.creditLine(credits.index, nowMs, lang) : this.renderActive(nowMs, lang),
      logNotice: this.logNotice,
      unlocks: this.unlocks,
      goal,
      scale: this.scale.view(P, lang, this.unlocks.has("kardashev")),
      scene,
      credits,
      clockRunning: unfolded,
    };
  }

  // ----- internals -----

  private startRun(s: GameState, nowMs: number): void {
    const newStar = this.started && s.starN !== this.lastStar;
    this.started = true;
    this.lastStar = s.starN;
    this.startMs = nowMs;
    this.preOwned = new Set(s.owned);
    if (newStar) {
      // a different run without newRun() (e.g. a loaded save): keep it simple, clear run state
      this.flags.clear();
      this.orders = [];
      this.runSeen.clear();
    }
    if (this.fresh && this.seen.size === 0 && isOldSave(s)) this.applyOldSave(s);
    if (s.t > 0 || s.starN !== 1 || s.meta.starsDone > 0) this.flags.add("panelUnfolded");
    for (const p of this.pending) {
      if (!p.retime) continue;
      p.retime = false;
      if (p.dueRunT <= s.t) p.dueMs = nowMs + RELOAD_DELAY_MS;
    }
    this.dirty = true;
  }

  private applyOldSave(s: GameState): void {
    this.skipIntro = true;
    this.flags.add("panelUnfolded");
    this.flags.add("opened");
    const P = Math.max(s.m.P, power(s));
    for (const l of LINES) if (l.star === 1 && lineIsPast(l, s, P)) this.seen.add(l.id);
    if (s.starN === 1 && s.phase >= 3) this.flags.add("ordersOpen");
    if (s.phase >= 5) this.flags.add("dialExplained");
    if (s.finalAct) this.flags.add("finalAct");
  }

  private rebuild(s: GameState): void {
    this.dirty = false;
    this.candidates = LINES.filter(
      (l) =>
        (l.star === undefined || l.star === s.starN) &&
        (PER_RUN.has(l.id) ? !this.runSeen.has(l.id) : !this.seen.has(l.id)) &&
        l.trigger.kind !== "after" &&
        l.trigger.kind !== "order" &&
        l.trigger.kind !== "away" &&
        !(l.trigger.kind === "start" && this.skipIntro),
    );
    this.flagLines = LINES.filter((l) => l.sets && l.trigger.kind !== "after" && l.trigger.kind !== "idle" && l.trigger.kind !== "start" && (l.star === undefined || l.star === s.starN));
  }

  private holds(l: StoryLine, s: GameState, events: readonly GameEvent[], nowMs: number, unfolded: boolean): boolean {
    const tr: Trigger = l.trigger;
    switch (tr.kind) {
      case "start":
        return !this.skipIntro;
      case "idle":
        if (this.flags.has(tr.flagMissing)) return false;
        // "Tap the panel" only for players who have not found the tap yet (plan 2.3 "only when needed")
        if (l.id === "p1.tap" && s.run.taps >= TAPS_KNOWN) return false;
        if (tr.flagMissing === "panelUnfolded") return !unfolded && nowMs - this.startMs >= tr.ms;
        return unfolded && s.t * 1000 >= tr.ms;
      case "flag":
        return this.flags.has(tr.flag);
      case "power":
        return unfolded && s.m.P >= tr.w;
      case "count":
        return count(s, tr.building as BuildingId) >= tr.n;
      case "owned":
        return s.owned.includes(tr.id) && !this.preOwned.has(tr.id);
      case "affordable": {
        if (!unfolded) return false;
        const c = costOf(s, tr.id);
        return !!c && s.E >= tr.share * c.E && s.M >= tr.share * c.M;
      }
      case "visible": {
        const c = costOf(s, tr.id);
        return !!c && s.E >= 0.5 * c.E;
      }
      case "phase":
        return s.phase >= tr.phase;
      case "event":
        for (const e of events) if (e.type === tr.type && (tr.auto === undefined || ("auto" in e && e.auto === tr.auto))) return true;
        return false;
      case "ring":
        return (s.swarms[0]?.closed ?? 0) >= tr.ring;
      case "starStart":
        return s.starN === tr.star;
      case "starEnd":
        return s.done && s.starN === tr.star;
      case "sheet":
        return this.sheets.has(tr.sheet);
      default:
        return false;
    }
  }

  /** a line's trigger holds: start lines are delayed, log lines go to the log, the rest waits in the queue */
  private fire(l: StoryLine, s: GameState, nowMs: number, delayed = false): void {
    if (l.trigger.kind === "start" && !delayed) {
      this.pending.push({ line: l.id, dueRunT: s.t, dueMs: nowMs + OPEN_DELAY_MS, retime: false });
      this.inFlight.add(l.id);
      return;
    }
    if (l.voice === "log") {
      this.toLog(l.id, s, nowMs, true);
      return;
    }
    this.enqueue(l.id, l.prio ?? 2, nowMs);
  }

  private enqueue(id: string, prio: 1 | 2 | 3, nowMs: number): void {
    this.inFlight.add(id);
    this.queue.push(id, prio, nowMs);
  }

  /** remove a line from queue and pending; optionally mark it seen */
  private forget(id: string, markSeen: boolean): void {
    this.queue.remove(id);
    this.pending = this.pending.filter((p) => p.line !== id);
    this.inFlight.delete(id);
    if (markSeen) this.seen.add(id);
    this.dirty = true;
  }

  private ctxNow(s: GameState, year: number | undefined): TagCtx {
    // never older than the current world year (a mark reached late carries the year it was reached)
    const y = s.starN === 1 ? Math.max(year ?? 0, worldYear(s)) : undefined;
    return y === undefined ? { star: s.starN, withYear: false } : { star: s.starN, year: y, withYear: s.starN === 1 && s.phase >= 3 };
  }

  private markSeen(id: string): void {
    this.inFlight.delete(id);
    if (id === "back") return;
    if (PER_RUN.has(id)) this.runSeen.add(id);
    else this.seen.add(id);
    this.dirty = true;
  }

  private addLog(id: string, s: GameState, year: number | undefined, readBy: Voice | undefined): void {
    const e: LogEntry = { id, star: s.starN, runT: Math.round(s.t * 10) / 10 };
    if (year !== undefined) e.year = year;
    if (readBy !== undefined) e.readBy = readBy;
    this.logBook.add(e);
  }

  private after(id: string, s: GameState, nowMs: number, unfolded: boolean): void {
    if (id === "s7.out") {
      this.pending.push({ line: CREDITS_MARK, dueRunT: s.t + CREDITS_AFTER_S, dueMs: null, retime: false });
      return;
    }
    const list = this.afterMap.get(id);
    if (!list) return;
    for (const l of list) {
      if (l.star !== undefined && l.star !== s.starN) continue;
      if (this.inFlight.has(l.id) || (PER_RUN.has(l.id) ? this.runSeen.has(l.id) : this.seen.has(l.id))) continue;
      const ms = (l.trigger as { ms: number }).ms;
      this.pending.push(unfolded ? { line: l.id, dueRunT: s.t + ms / 1000, dueMs: null, retime: false } : { line: l.id, dueRunT: s.t, dueMs: nowMs + ms, retime: false });
      this.inFlight.add(l.id);
    }
  }

  /** straight to the log (log voice, or a mark that waited too long) */
  private toLog(id: string, s: GameState, nowMs: number, notice: boolean): void {
    const l = lineById(id);
    this.markSeen(id);
    if (id === "back") return;
    const ctx = this.ctxNow(s, l?.year);
    this.addLog(id, s, ctx.year, l?.readBy);
    if (l?.sets) this.flags.add(l.sets);
    if (notice) this.logNotice = { id, since: nowMs };
    this.after(id, s, nowMs, this.flags.has("panelUnfolded") || this.skipIntro);
  }

  private onShown(id: string, s: GameState, nowMs: number): void {
    const l = lineById(id);
    this.markSeen(id);
    if (id === "back") {
      this.activeMeta = this.meta.get("back") ?? null;
      return;
    }
    const ctx = this.ctxNow(s, l?.year);
    const voice = l ? voiceOnStar(l.voice, s.starN) : "sys";
    this.activeMeta = { id, voice, ctx };
    this.addLog(id, s, ctx.year, l?.readBy);
    if (l?.sets) this.flags.add(l.sets);
    this.after(id, s, nowMs, this.flags.has("panelUnfolded") || this.skipIntro);
  }

  private endCredits(s: GameState, nowMs: number): void {
    this.credits = null;
    this.creditsSkip = false;
    for (const c of CREDITS) {
      if (this.seen.has(c.id)) continue;
      this.seen.add(c.id);
      this.addLog(c.id, s, undefined, undefined);
    }
    const w0 = lineById("wrap.0")!;
    if (!this.runSeen.has(w0.id) && !this.inFlight.has(w0.id)) this.fire(w0, s, nowMs);
  }

  private activeOrder(): string | null {
    for (const o of this.orders) if (!o.done) return o.id;
    return null;
  }

  private voiceOf(id: string, star: number): Voice {
    const l = lineById(id);
    if (l) return voiceOnStar(l.voice, star);
    if (id.startsWith("end.")) return "mika";
    return "sys";
  }

  /** text of a line id in a language (for the log; back without placeholders is never logged) */
  private textOf(id: string, lang: Lang): string {
    const l = lineById(id);
    if (l) return l[lang];
    if (id.startsWith("hint.")) return i18n(id, lang) ?? id;
    const c = CREDITS.find((x) => x.id === id);
    if (c) return c[lang];
    return id;
  }

  /** text of a line about to be shown (back with placeholders) */
  private textFor(id: string, lang: Lang): string {
    if (id === "back") {
      const b = this.meta.get("back")?.back;
      return b ? backText(b, lang) : "";
    }
    return this.textOf(id, lang);
  }

  private renderActive(nowMs: number, lang: Lang): ActiveLine | null {
    const a = this.queue.active;
    if (!a || !this.activeMeta || nowMs >= a.shownAt + a.ttl) return null;
    const key = a.item.seq + lang;
    if (key !== this.outKey || !this.outLine) {
      const m = this.activeMeta;
      const text = m.back ? backText(m.back, lang) : this.textOf(m.id, lang);
      this.outLine = { id: m.id, voice: m.voice, tag: tagFor(m.voice, m.ctx, lang), text, shownAt: a.shownAt, ttl: a.ttl, minMs: a.minMs };
      this.outKey = key;
    }
    return this.outLine;
  }

  private creditLine(i: number, nowMs: number, lang: Lang): ActiveLine {
    const c = CREDITS[i];
    const key = c.id + lang;
    if (key !== this.outKey || !this.outLine) {
      const start = this.credits ? this.credits.startMs + i * CREDIT_MS : nowMs;
      this.outLine = { id: c.id, voice: "sys", tag: "", text: c[lang], shownAt: start, ttl: CREDIT_MS, minMs: CREDIT_MS };
      this.outKey = key;
    }
    return this.outLine;
  }
}

/** "Dark for 4 h. Built: 38 × Rover." */
export function backText(b: { time: string; n: number; thing: string | null }, lang: Lang): string {
  const first = (lang === "de" ? BACK.de : BACK.en).replace("{time}", b.time);
  if (!b.thing || b.n <= 0) return first;
  const second = (lang === "de" ? BACK.de2 : BACK.en2).replace("{n}", String(b.n)).replace("{thing}", shortName(b.thing, lang));
  return `${first} ${second}`;
}

export const createStory: CreateStory = (saved: unknown) => new Director(parseState(saved));
