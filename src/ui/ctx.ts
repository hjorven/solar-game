// Shared UI context: the current game state and the services panels need.
import type { GameState } from "../core/index.ts";
import type { AudioEngine } from "../audio/engine.ts";
import type { SceneHandle } from "../render/types.ts";
import type { Settings } from "../platform/settings.ts";

export type LayoutName = "pc" | "tab" | "phone" | "phoneq";
export type TabName = "build" | "projects" | "swarm" | "stars" | "log";
export type QtyChoice = 1 | 10 | 100 | "max";

export interface Ctx {
  s: GameState;
  settings: Settings;
  audio: AudioEngine;
  scene: SceneHandle;
  layout: LayoutName;
  touch: boolean;
  qty: QtyChoice;
  tab: TabName;
  /** true when this tab owns the game (tab lock) */
  active: boolean;
  setTab(t: TabName): void;
  toast(text: string, dot?: boolean): void;
  saveNow(): void;
  applySettings(): void;
  openMenu(): void;
  openStars(): void;
  /** buy feedback: fly a pixel from the element into the scene */
  flyFrom(el: Element): void;
  rerender(): void;
}
