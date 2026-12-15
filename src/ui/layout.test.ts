import { describe, expect, it } from "vitest";
import { layoutFor, planLayout, phoneDockButtonW } from "./layout.ts";
import { keyboardOpen, viewportFrom, type ViewportEnv } from "./measure.ts";
import type { LayoutFlags, ViewportInput } from "./contract.ts";

const vp = (w: number, h: number, sat = 0, sab = 0, sal = 0, sar = 0): ViewportInput => ({ w, h, sat, sab, sal, sar });
const F = (o: Partial<LayoutFlags> = {}): LayoutFlags => ({ offer: false, dial: false, sheetOpen: false, ...o });

/** plan 3.1: scene = H - sat - 44 - 40 - 72 - max(6, sab) (- 48 offer) (- 48 dial) */
const phoneFormula = (v: ViewportInput, offer = false, dial = false) => v.h - v.sat - 44 - 40 - 72 - Math.max(6, v.sab) - (offer ? 48 : 0) - (dial ? 48 : 0);

describe("layoutFor, portrait phones (plan 3.1)", () => {
  const phones: [string, ViewportInput, number, number, number][] = [
    // name, input, scene phase 1, with offer, phase 5 + offer (table in 3.1)
    ["iPhone SE/8 Safari", vp(375, 553), 391, 343, 295],
    ["iPhone 12 Safari", vp(390, 664), 502, 454, 406],
    ["iPhone 12 Home Screen", vp(390, 844, 47, 34), 607, 559, 511],
    ["Android small", vp(360, 640), 478, 430, 382],
    ["Android large", vp(412, 780), 618, 570, 522],
  ];
  for (const [name, v, p1, off, p5] of phones) {
    it(name, () => {
      const L = layoutFor(v, F());
      expect(L.mode).toBe("phone");
      expect(L.scene.h).toBe(phoneFormula(v));
      expect(L.scene.h).toBe(p1);
      expect(L.scene.y).toBe(v.sat + 44);
      expect(L.scene.w).toBe(v.w);
      expect(layoutFor(v, F({ offer: true })).scene.h).toBe(off);
      expect(layoutFor(v, F({ offer: true, dial: true })).scene.h).toBe(p5);
      expect(L.sceneInsets).toMatchObject({ top: 34, right: 28 });
      expect(L.scaleW).toBe(28);
    });
  }
  it("blocks stack without gaps down to the bottom safe area", () => {
    const v = vp(390, 844, 47, 34);
    const p = planLayout(v, F({ offer: true, dial: true }));
    expect(p.offer!.y).toBe(p.scene.y + p.scene.h);
    expect(p.goal.y).toBe(p.offer!.y + 48);
    expect(p.dial!.y).toBe(p.goal.y + 40);
    expect(p.dock.y).toBe(p.dial!.y + 48);
    expect(p.dock.y + p.dock.h + Math.max(6, v.sab)).toBe(v.h);
  });
  it("sheet leaves 45 % of the height below the safe area as scene (plan 3.1)", () => {
    const a = planLayout(vp(375, 553), F({ sheetOpen: true }));
    expect(a.sheet!.h).toBe(260);
    expect(a.sheet!.y - a.scene.y).toBe(249);
    const b = planLayout(vp(390, 844, 47, 34), F({ sheetOpen: true }));
    expect(b.sheet!.h).toBe(394);
    expect(b.sheet!.y - b.scene.y).toBe(359);
    // the scene rectangle itself does not change when the sheet opens (keepFit)
    expect(b.scene).toEqual(planLayout(vp(390, 844, 47, 34), F()).scene);
  });
  it("dock button widths (plan 3.1)", () => {
    expect([360, 375, 390, 412].map(phoneDockButtonW)).toEqual([90, 95, 100, 107]);
  });
});

describe("layoutFor, phone landscape with notch (plan 3.2)", () => {
  it("844 x 390, sal = sar = 47: panel 300, scene 450", () => {
    const L = layoutFor(vp(844, 390, 0, 21, 47, 47), F());
    expect(L.mode).toBe("phone-land");
    expect(L.w).toBe(750);
    expect(L.scene).toEqual({ x: 47, y: 0, w: 450, h: 390 });
    const p = planLayout(vp(844, 390, 0, 21, 47, 47), F({ offer: true, dial: true }));
    expect(p.side!.w).toBe(300);
    expect(p.side!.x).toBe(497);
    expect(p.dock.y + p.dock.h).toBe(390 - 21);
    expect(p.offer!.y + 48).toBeLessThanOrEqual(p.dial!.y);
  });
  it("844 x 340 Safari: same split, scene 450 x 340", () => {
    const L = layoutFor(vp(844, 340, 0, 21, 47, 47), F());
    expect(L.mode).toBe("phone-land");
    expect(L.scene).toEqual({ x: 47, y: 0, w: 450, h: 340 });
    const p = planLayout(vp(844, 340, 0, 21, 47, 47), F({ offer: true, sheetOpen: true }));
    expect(p.sheet!.h - 48).toBe(227); // list below the tabs (plan 3.2)
  });
  it("without notch the panel takes 40 %", () => {
    const L = layoutFor(vp(844, 390), F());
    expect(L.scene.w).toBe(844 - 338);
  });
});

describe("layoutFor, tablet and PC (plan 3.3)", () => {
  const cases: [string, ViewportInput, LayoutFlags, string, number, number][] = [
    ["iPad portrait", vp(820, 1180), F(), "tablet", 820, 788],
    ["iPad portrait + offer", vp(820, 1180), F({ offer: true }), "tablet", 820, 740],
    ["iPad portrait Safari", vp(820, 1106), F(), "tablet", 820, 714],
    ["iPad portrait Safari + offer", vp(820, 1106), F({ offer: true }), "tablet", 820, 666],
    ["iPad landscape", vp(1180, 820), F(), "wide", 800, 820],
    ["iPad landscape Safari", vp(1180, 746), F(), "wide", 800, 746],
    ["laptop", vp(1280, 720), F(), "wide", 900, 720],
    ["laptop real", vp(1280, 600), F(), "wide", 900, 600],
    ["1440 x 900", vp(1440, 900), F(), "wide", 1040, 900],
    ["1920 x 1080", vp(1920, 1080), F(), "wide", 1520, 1080],
  ];
  for (const [name, v, f, mode, w, h] of cases)
    it(name, () => {
      const L = layoutFor(v, f);
      expect(L.mode).toBe(mode);
      expect(L.scene.w).toBe(w);
      expect(L.scene.h).toBe(h);
      expect(L.scaleW).toBe(40);
      expect(L.sheetH).toBeNull();
    });
  it("narrow wide window uses the 320 column", () => {
    expect(layoutFor(vp(880, 600), F()).scene.w).toBe(560);
  });
});

describe("measuring (plan 3.4)", () => {
  const env = (vvH: number): ViewportEnv => ({ clientW: 390, clientH: 664, appW: 390, appH: 664, vvW: 390, vvH, safe: { top: 0, right: 0, bottom: 0, left: 0 } });
  it("keyboard open: same input, same layout, mode stays phone", () => {
    const a = viewportFrom(env(664));
    const b = viewportFrom(env(330));
    expect(b).toEqual(a);
    expect(layoutFor(b, F())).toEqual(layoutFor(a, F()));
    expect(layoutFor(b, F()).mode).toBe("phone");
    expect(keyboardOpen(env(330))).toBe(true);
    expect(keyboardOpen(env(600))).toBe(false);
  });
  it("prefers the measured #app size over clientWidth/Height", () => {
    const v = viewportFrom({ clientW: 400, clientH: 700, appW: 390, appH: 664, safe: { top: 47, right: 0, bottom: 34, left: 0 } });
    expect(v).toEqual({ w: 390, h: 664, sat: 47, sar: 0, sab: 34, sal: 0 });
  });
});
