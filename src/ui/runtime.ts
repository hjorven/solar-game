// Small shared state between createUI and the menu (which main.ts opens directly): the UI hooks and
// the "skip introduction" switch, kept by the UI until the story layer reports its own value.
import type { UiHooks } from "./contract.ts";

const KEY = "solar.ui.skipIntro";

export const runtime: {
  hooks: Partial<UiHooks>;
  openTechInfo: (() => void) | null;
} = { hooks: {}, openTechInfo: null };

export function skipIntro(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setSkipIntro(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* private mode */
  }
  runtime.hooks.onSkipIntro?.(on);
}
