// Text description of the scene for aria-label (English, short).
import type { Phase, SceneView } from "./types.ts";

const STAR_NAME = ["", "Sun", "Red dwarf", "Orange dwarf", "Binary star", "White star", "Blue giant", "Red giant"];
const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)} %`;
const cap = (n: number, m: number) => (n > m ? `${m}+` : `${n}`);

export function describeView(view: SceneView, board: Phase): string {
  switch (board) {
    case 1:
      if (view.panelOpen === false) return "Folded satellite above the night side of Earth, a few lights in northern Sweden, the sun at the top right";
      return `Satellite with ${cap(view.cells, 60)} solar cells, ${view.wings} panel wings and ${cap(view.smallsats, 12)} smallsats above Earth${view.beam ? ", power beam to Kiruna" : ""}`;
    case 2:
      return `Space station with ${view.modules} modules and ${view.mirrors} mirror sails in Earth orbit`;
    case 3:
      return `On the Moon: ${cap(view.rovers, 40)} rovers, ${view.drivers} mass drivers and ${view.plants} lunar plants, Earth in the sky`;
    case 4:
      return `Inner solar system with ${cap(view.foundries, 40)} sail foundries in the asteroid belt and ${view.tugs} ore tugs`;
    case 5: {
      const name = STAR_NAME[view.star] ?? "Star";
      if (view.done) return `${name} fully wrapped, a dark disc with a thin bright rim`;
      const s = view.swarm;
      const src = view.star === 3 ? "belt" : view.star === 7 ? "gas giants" : "Mercury";
      let txt = `${name} with ${Math.min(s.closed, 12)} of 12 rings closed`;
      if (view.finalAct) txt += `, shell covers ${pct(s.coverage)}`;
      if (view.companion) txt += `, companion ${Math.min(view.companion.closed, 12)} of 12`;
      txt += `, ${src} ${pct(view.sourceUsed)} mined`;
      if (view.flareLeft > 0) txt += ", solar flare visible";
      return txt;
    }
  }
}
