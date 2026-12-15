// Story, onboarding and goal layer (Team A). Types only, logic lives in src/story/*.ts.
// Reads GameState and GameEvents, never changes game numbers. UI (Team B) and scene (Team C)
// consume StoryOutput. Plan: spielideen/sonnensegel/ueberarbeitung/03-plan.md (Fassung 2), sections 1, 2 and 8.
// Frozen in step 0. Changes only through the lead.

import type { GameState } from "../core/state.ts";
import type { GameEvent } from "../core/events.ts";

export type Lang = "en" | "de";

/** who speaks.
 *  ground  = Kiruna Ground before Ines gives her name
 *  ines    = mission lead (Kiruna, Moon in phase 3, back in Kiruna from phase 4)
 *  mika    = successor on the radio from ring 6, delayed messages on stars 2 to 4
 *  archive = "KIRUNA ARCHIVE", delayed messages on stars 5 to 7 (Mika is old by then)
 *  sys     = short technical note in muted ink
 *  log     = entry only for the log book (never shown live, a "NEW ENTRY" notice appears instead) */
export type Voice = "ground" | "ines" | "mika" | "archive" | "sys" | "log";

/** flags the director sets once (saved in StoryState.flags; cleared on newRun unless noted in the plan) */
export type StoryFlag =
  | "opened" // first radio line shown
  | "panelUnfolded" // first tap on the folded panel: game clock starts
  | "firstBuy"
  | "beam" // power beam to Earth visible (>= 5 W)
  | "stationGhost" // dashed outline of the station visible
  | "moonGhost"
  | "beltGhost"
  | "mercuryGhost"
  | "firstFlareSeen"
  | "dialExplained"
  | "ordersOpen" // Ines' small orders appear in the goal row (from phase 3)
  | "finalAct"
  | "starWrapped"
  | "launchSheetSeen" // star change sheet opened once
  | "chartSeen"; // star chart opened once

/** sheets and panels the story reacts to (reported by the UI through StoryDirector.uiOpened) */
export type StorySheet = "more" | "log" | "launch" | "chart";

export type Trigger =
  | { kind: "start" } // fresh game, before anything else
  | { kind: "after"; line: string; ms: number } // ms after another line was shown (game time once the clock runs, see 1.2)
  | { kind: "idle"; flagMissing: StoryFlag; ms: number } // nudge if a flag is still missing after ms
  | { kind: "flag"; flag: StoryFlag }
  | { kind: "power"; w: number } // total power reached w (watts)
  | { kind: "count"; building: string; n: number } // owns n of a building id (core ids)
  | { kind: "owned"; id: string } // upgrade or project id owned
  | { kind: "affordable"; id: string; share: number } // energy >= share * cost of building/upgrade/project id
  | { kind: "visible"; id: string } // upgrade or project shown in the offer strip or a list for the first time
  | { kind: "phase"; phase: 1 | 2 | 3 | 4 | 5 } // phase entered
  | { kind: "event"; type: GameEvent["type"]; auto?: boolean } // first time this core event happens in a run
  | { kind: "ring"; ring: number } // ring n closed
  | { kind: "starStart"; star: number } // run on star n began (0 = endless)
  | { kind: "starEnd"; star: number }
  | { kind: "away"; minS: number } // the player came back after at least minS seconds (StoryDirector.noteReturn)
  | { kind: "sheet"; sheet: StorySheet } // a sheet was opened for the first time
  | { kind: "order"; id: string; state: "given" | "done" }; // one of Ines' orders (plan 2.6)

export interface StoryLine {
  id: string;
  voice: Voice;
  /** text without the speaker tag. Tag + text must wrap into 2 lines of 43 characters (test, plan 1.2) */
  en: string;
  de: string;
  trigger: Trigger;
  /** only on this star number (0 = endless). Phase lines (p1..p5, mark.*) are star 1 only, plan 1.2 rule 4 */
  star?: number;
  /** set this flag when the line is shown */
  sets?: StoryFlag;
  /** 3 = goal / system explanation, 2 = story, 1 = mark (default 2). Higher first, plan 1.2 rule 3 */
  prio?: 1 | 2 | 3;
  /** world year shown in the log and, from phase 3 on, behind the speaker tag ("INES · 2061") */
  year?: number;
  /** spoken by someone else in the log (fin.2 is Ines' entry read by Mika) */
  readBy?: Voice;
}

export interface LogEntry {
  id: string; // StoryLine id
  star: number; // 1..7, 0 endless
  runT: number; // GameState.t when shown (s)
  year?: number;
  readBy?: Voice;
}

/** a line that is due but waits (after-trigger or full queue). Saved so a reload between fin.1 and fin.2 keeps fin.2 */
export interface PendingLine {
  line: string;
  /** GameState.t (s) when it becomes due; restarted relative to the load time if it lies in the past */
  dueRunT: number;
}

export interface OrderState {
  id: string;
  /** GameState.t when given */
  givenT: number;
  done: boolean;
}

/** saved in GameState.meta.story (kept across stars). The director validates v and shapes and starts fresh if invalid */
export interface StoryState {
  v: 1;
  seen: string[]; // line ids already shown (per campaign)
  flags: StoryFlag[]; // per run
  log: LogEntry[]; // max 400 entries, oldest dropped
  skipIntro: boolean; // set for old saves, after the first star, or by the player in the menu
  pending?: PendingLine[];
  orders?: OrderState[];
}

/** what the UI may show. Elements appear only when unlocked (plan 2.3) */
export type UiUnlock =
  | "hud.energy"
  | "hud.power"
  | "hud.mass"
  | "hud.earth" // small Earth instrument in the header (from phase 4 and on all later stars)
  | "scale" // vertical power scale at the scene edge
  | "goal"
  | "dock" // buy instruments under the scene
  | "offer" // offer strip above the dock (upgrades, projects)
  | "more" // "More" button and sheet
  | "amount" // ×1 ×10 ×100 Max
  | "auto" // automation switches
  | "dial" // replication dial (phase 5)
  | "tab.projects"
  | "tab.swarm"
  | "tab.stars"
  | "tab.log" // tab in the sheet. Tapping the radio line opens the log from the first line on
  | "menu" // always true, listed for completeness
  | "kardashev"; // K value (from the humanity mark, 19 TW)

export interface ActiveLine {
  id: string;
  voice: Voice;
  /** speaker tag, translated and upper case: "KIRUNA", "INES · 2061", "MIKA · 11 Y AGO", "ARCHIV KIRUNA · VOR 58 J" */
  tag: string;
  text: string; // already in the current language, without the tag
  shownAt: number; // performance.now() ms
  /** ms until it fades: 6000 + 40 per character */
  ttl: number;
  /** ms after shownAt before a waiting line may replace it: 2500 + 30 per character */
  minMs: number;
}

export type GoalKind = "action" | "buy" | "mark" | "project" | "order" | "flare" | "ring" | "finalAct" | "travel";

export interface GoalView {
  kind: GoalKind;
  /** short title without numbers, e.g. "Unfold the panel", "Reading lamp", "Project: Space Station" */
  title: string;
  /** structured values, formatted by the UI (Team B) with src/ui/format.ts */
  cost?: { e?: number; m?: number };
  /** target power of a mark (W) */
  markW?: number;
  /** progress 0..1 (log scale for marks, linear for costs) */
  progress: number;
  /** seconds to reach, null = unknown, Infinity = not with current income */
  eta: number | null;
  /** flare countdown or order time left (s) */
  timeLeft?: number;
  /** what to tap to make progress, for the highlight */
  target: HighlightTarget | null;
}

export type HighlightTarget =
  | { kind: "panel" } // the folded / unfolded panel in the scene
  | { kind: "flare" }
  | { kind: "ghost" } // dashed outline of the next phase
  | { kind: "dock"; id: string } // a buy instrument (core id)
  | { kind: "offer"; id: string };

export interface ScaleMark {
  id: string; // nightlight, lamp, fridge, house, street, village, town, city, country, humanity, earthSun, halfSun, sun
  w: number;
  label: string; // translated short label
}

export interface ScaleView {
  powerW: number;
  /** marks to draw: reached ones, the next two, plus the fixed anchors humanity and sun (always) */
  marks: ScaleMark[];
  /** ids of marks that are drawn as "?" (not reached, not next, not an anchor) */
  hidden: string[];
  /** next mark not reached yet (its name goes into the goal row on phones, plan 2.4) */
  next: ScaleMark | null;
  /** Kardashev K = (log10 W - 6) / 10, null until the humanity mark is reached */
  k: number | null;
}

/** extra inputs for the scene (merged into SceneView by main.ts, plan section 8) */
export interface StorySceneHints {
  panelOpen: boolean;
  /** 0..1, lights on Earth's night side: log10(P) / log10(1.9e13) clamped */
  earthLights: number;
  beam: boolean;
  ghost: "station" | "moon" | "belt" | "mercury" | null;
  /** 0..1 share of the ghost project's price already affordable */
  ghostFill: number;
  highlight: "panel" | "flare" | "ghost" | null;
  /** credits after star 7: seconds since the credits began, null otherwise (camera flies back to Earth) */
  creditsT: number | null;
}

export interface StoryOutput {
  line: ActiveLine | null;
  /** "NEW ENTRY" notice at the radio line for 3 s after a log-only entry, null otherwise */
  logNotice: { id: string; since: number } | null;
  unlocks: ReadonlySet<UiUnlock>;
  goal: GoalView;
  scale: ScaleView;
  scene: StorySceneHints;
  /** credits running (after star 7): index of the credits line, null otherwise */
  credits: { active: boolean; index: number } | null;
  /** false until the panel is unfolded: the main loop must not tick the core (nor run offline catch-up) before that */
  clockRunning: boolean;
}

export interface LogLine {
  id: string;
  voice: Voice;
  tag: string;
  star: number;
  runT: number;
  year?: number;
  readBy?: Voice;
  text: string;
}

export interface StoryDirector {
  /** call once per frame after the core step, with the events drained this frame */
  update(s: GameState, events: readonly GameEvent[], nowMs: number, lang: Lang): StoryOutput;
  /** the player tapped the scene, the hidden "Unfold panel" button or pressed Space (first one unfolds) */
  panelTapped(nowMs: number): void;
  /** the player came back after an absence; built = the building with the largest count gained, if any */
  noteReturn(awayS: number, built: { id: string; n: number } | null): void;
  /** the UI opened a sheet (for first-time explanations) */
  uiOpened(sheet: StorySheet): void;
  /** tap during the credits: ends them */
  skipCredits(): void;
  /** menu switch "Skip introduction" */
  setSkipIntro(on: boolean): void;
  /** all log entries, newest first, translated */
  logLines(lang: Lang): LogLine[];
  /** state to save in GameState.meta.story */
  save(): StoryState;
  /** prestige: clear run flags and orders, keep seen/log/pending of the campaign */
  newRun(): void;
}

export type CreateStory = (saved: unknown) => StoryDirector;
