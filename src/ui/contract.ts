// Contract between the UI (Team B, src/ui/**) and the lead's wiring in src/main.ts. Types only.
// Frozen in step 0 (plan 03-plan.md Fassung 2, sections 3 and 7). Changes only through the lead.
// Insets is defined once in src/render/types.ts and re-exported here.

import type { Insets, ScreenRect } from "../render/types.ts";
import type { LogLine, StoryOutput, StorySheet } from "../story/types.ts";

export type { Insets, ScreenRect };

export type LayoutMode = "phone" | "phone-land" | "tablet" | "wide";

/** measured input for layoutFor. w/h come from the LAYOUT viewport (document.documentElement.clientWidth/Height
 *  or the size of #app), never from visualViewport (plan 3.4, finding T1). Safe-area values from a measuring element. */
export interface ViewportInput {
  w: number;
  h: number;
  sat: number;
  sar: number;
  sab: number;
  sal: number;
}

export interface LayoutFlags {
  /** offer strip has an offer */
  offer: boolean;
  /** replication dial visible (phase 5) */
  dial: boolean;
  /** "More" sheet open */
  sheetOpen: boolean;
}

export interface Layout {
  mode: LayoutMode;
  /** usable size after safe areas (CSS px) */
  w: number;
  h: number;
  /** scene rectangle relative to #app (CSS px) */
  scene: ScreenRect;
  /** fixed camera insets of this mode: radio line on top, scale on the right (plan 3.5). The live values come
   *  from DOM rects via ResizeObserver; these are the planned values for tests */
  sceneInsets: Insets;
  /** width of the power scale */
  scaleW: number;
  /** sheet height when open (phone) or null when the sheet opens inside the side panel */
  sheetH: number | null;
}

export type LayoutFor = (v: ViewportInput, flags: LayoutFlags) => Layout;

/** callbacks the UI calls; implemented by the lead in main.ts */
export interface UiHooks {
  openMenu(): void;
  onTravel(card?: string): void;
  /** hidden "Unfold panel" button (sr class) or Space key: same as a tap on the panel */
  onPanelButton(): void;
  /** a sheet or tab was opened (story explains it the first time) */
  onSheet(sheet: StorySheet): void;
  /** menu switch "Skip introduction" */
  onSkipIntro(on: boolean): void;
  /** tap during the credits */
  onCreditsTap(): void;
  /** live camera insets measured from DOM rects (radio line, scale, sheet). keepFit while the sheet is open */
  onSceneInsets(insets: Insets, keepFit: boolean): void;
}

/** what the UI adds to its existing UI interface (src/ui/app.ts) for the story layer */
export interface StoryUi {
  /** once per frame with the latest story output */
  story(out: StoryOutput): void;
  /** log book content provider (called when the log is opened or changes) */
  setLogSource(read: () => LogLine[]): void;
  /** current layout (after the last rAF batch) */
  currentLayout(): Layout;
}
