// Layout per device (plan 3.1 to 3.5). Pure functions, no DOM: the UI places every block with the
// rectangles from planLayout(); layoutFor() is the frozen contract view of the same numbers.
import type { Insets, Layout, LayoutFlags, LayoutFor, LayoutMode, ScreenRect, ViewportInput } from "./contract.ts";

export const HUD_PHONE = 44;
export const HUD_WIDE = 48;
export const GOAL_PHONE = 40;
export const GOAL_LAND = 36;
export const GOAL_WIDE = 44;
export const OFFER_H = 48;
export const DIAL_H = 48;
export const DOCK_PHONE = 72;
export const DOCK_LAND = 118; // 2 x 56 + 6
export const DOCK_TABLET = 76;
export const DOCK_WIDE = 152; // 2 x 72 + 8
export const PULT_TABLET = 300;
export const RADIO_H = 34;
export const SCALE_PHONE = 28;
export const SCALE_WIDE = 40;
export const MORE_W = 56;

export interface Plan extends Layout {
  /** safe-area offsets actually used */
  pad: Insets;
  hud: ScreenRect;
  offer: ScreenRect | null;
  goal: ScreenRect;
  dial: ScreenRect | null;
  dock: ScreenRect;
  /** buy buttons in the dock (plus a "More" button on phones) */
  dockSlots: number;
  dockCols: number;
  more: boolean;
  /** permanent tabs + list (tablet pult, wide column) */
  list: ScreenRect | null;
  /** free area in the phone-landscape panel (shows the last radio lines) */
  spare: ScreenRect | null;
  /** the "More" sheet when open (phone: from the bottom over the lower scene; phone-land: inside the panel) */
  sheet: ScreenRect | null;
  /** side panel / pult background (phone-land, wide) */
  side: ScreenRect | null;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r = (x: number, y: number, w: number, h: number): ScreenRect => ({ x, y, w: Math.max(0, w), h: Math.max(0, h) });

/** mode rules (plan 3.4): w = usable width after the left/right safe areas, h = layout height */
export function modeFor(v: ViewportInput): LayoutMode {
  const w = v.w - v.sal - v.sar;
  const h = v.h;
  if (h >= w) return w < 600 ? "phone" : "tablet";
  return h < 500 ? "phone-land" : "wide";
}

/** sheet height on phones: min(content, H - sat - 44 - round(0.45 (H - sat))) (plan 3.1) */
export function phoneSheetH(h: number, sat: number): number {
  return h - sat - HUD_PHONE - Math.round(0.45 * (h - sat));
}

export function wideColumn(usableW: number): number {
  return usableW < 900 ? 320 : usableW < 1400 ? 380 : 400;
}

export function planLayout(v: ViewportInput, f: LayoutFlags): Plan {
  const mode = modeFor(v);
  const { w: W, h: H, sat, sar, sal } = v;
  const sab = Math.max(0, v.sab);
  const U = W - sal - sar; // usable width
  const x0 = sal;
  const offerH = f.offer ? OFFER_H : 0;
  const dialH = f.dial ? DIAL_H : 0;

  if (mode === "phone") {
    const bottom = Math.max(6, sab);
    const hud = r(x0, sat, U, HUD_PHONE);
    const sceneY = sat + HUD_PHONE;
    const sceneH = H - sat - HUD_PHONE - GOAL_PHONE - DOCK_PHONE - bottom - offerH - dialH;
    const scene = r(x0, sceneY, U, sceneH);
    let y = sceneY + sceneH;
    const offer = f.offer ? r(x0, y, U, OFFER_H) : null;
    y += offerH;
    const goal = r(x0, y, U, GOAL_PHONE);
    y += GOAL_PHONE;
    const dial = f.dial ? r(x0, y, U, DIAL_H) : null;
    y += dialH;
    const dock = r(x0, y, U, DOCK_PHONE);
    const sheetH = phoneSheetH(H, sat);
    const sheet = f.sheetOpen ? r(x0, H - sheetH, U, sheetH) : null;
    const covered = sheet ? Math.max(0, scene.y + scene.h - sheet.y) : 0;
    return {
      mode,
      w: U,
      h: H - sat - sab,
      scene,
      sceneInsets: { top: RADIO_H, right: SCALE_PHONE, bottom: covered, left: 0 },
      scaleW: SCALE_PHONE,
      sheetH,
      pad: { top: sat, right: sar, bottom, left: sal },
      hud,
      offer,
      goal,
      dial,
      dock,
      dockSlots: 3,
      dockCols: 4,
      more: true,
      list: null,
      spare: null,
      sheet,
      side: null,
    };
  }

  if (mode === "phone-land") {
    const P = clamp(Math.round(0.4 * U), 300, 360);
    const sceneW = U - P;
    const scene = r(x0, sat, sceneW, H - sat);
    const px = x0 + sceneW;
    const hud = r(px, sat, P, HUD_PHONE);
    let y = sat + HUD_PHONE;
    const goal = r(px, y, P, GOAL_LAND);
    y += GOAL_LAND;
    const offer = f.offer ? r(px, y, P, OFFER_H) : null;
    y += offerH;
    const dock = r(px, H - sab - DOCK_LAND, P, DOCK_LAND);
    const dial = f.dial ? r(px, dock.y - DIAL_H, P, DIAL_H) : null;
    const spareH = (dial ? dial.y : dock.y) - y;
    const spare = spareH >= 40 ? r(px, y, P, spareH) : null;
    const sheet = f.sheetOpen ? r(px, sat + HUD_PHONE, P, H - sat - HUD_PHONE - sab) : null;
    return {
      mode,
      w: U,
      h: H - sat - sab,
      scene,
      sceneInsets: { top: RADIO_H, right: SCALE_PHONE, bottom: 0, left: 0 },
      scaleW: SCALE_PHONE,
      sheetH: null,
      pad: { top: sat, right: sar, bottom: sab, left: sal },
      hud,
      offer,
      goal,
      dial,
      dock,
      dockSlots: 3,
      dockCols: 2,
      more: true,
      list: null,
      spare,
      sheet,
      side: r(px, sat, P, H - sat),
    };
  }

  if (mode === "tablet") {
    const hud = r(x0, sat, U, HUD_WIDE);
    const pultY = H - sab - PULT_TABLET;
    const sceneY = sat + HUD_WIDE;
    const sceneH = pultY - GOAL_WIDE - offerH - dialH - sceneY;
    const scene = r(x0, sceneY, U, sceneH);
    let y = sceneY + sceneH;
    const offer = f.offer ? r(x0, y, U, OFFER_H) : null;
    y += offerH;
    const goal = r(x0, y, U, GOAL_WIDE);
    y += GOAL_WIDE;
    const dial = f.dial ? r(x0, y, U, DIAL_H) : null;
    const dock = r(x0, pultY, U, DOCK_TABLET);
    const list = r(x0, pultY + DOCK_TABLET, U, PULT_TABLET - DOCK_TABLET);
    return {
      mode,
      w: U,
      h: H - sat - sab,
      scene,
      sceneInsets: { top: RADIO_H, right: SCALE_WIDE, bottom: 0, left: 0 },
      scaleW: SCALE_WIDE,
      sheetH: null,
      pad: { top: sat, right: sar, bottom: sab, left: sal },
      hud,
      offer,
      goal,
      dial,
      dock,
      dockSlots: 4,
      dockCols: 4,
      more: false,
      list,
      spare: null,
      sheet: null,
      side: null,
    };
  }

  // wide
  const C = wideColumn(U);
  const sceneW = U - C;
  const scene = r(x0, sat, sceneW, H - sat);
  const cx = x0 + sceneW;
  const hud = r(cx, sat, C, HUD_WIDE);
  let y = sat + HUD_WIDE;
  const goal = r(cx, y, C, GOAL_WIDE);
  y += GOAL_WIDE;
  const offer = f.offer ? r(cx, y, C, OFFER_H) : null;
  y += offerH;
  const dial = f.dial ? r(cx, y, C, DIAL_H) : null;
  y += dialH;
  const dock = r(cx, y, C, DOCK_WIDE);
  y += DOCK_WIDE;
  const list = r(cx, y, C, H - sab - y);
  return {
    mode,
    w: U,
    h: H - sat - sab,
    scene,
    sceneInsets: { top: RADIO_H, right: SCALE_WIDE, bottom: 0, left: 0 },
    scaleW: SCALE_WIDE,
    sheetH: null,
    pad: { top: sat, right: sar, bottom: sab, left: sal },
    hud,
    offer,
    goal,
    dial,
    dock,
    dockSlots: 4,
    dockCols: 2,
    more: false,
    list,
    spare: null,
    sheet: null,
    side: r(cx, sat, C, H - sat),
  };
}

/** the frozen contract function (src/ui/contract.ts) */
export const layoutFor: LayoutFor = (v, flags) => {
  const p = planLayout(v, flags);
  return { mode: p.mode, w: p.w, h: p.h, scene: p.scene, sceneInsets: p.sceneInsets, scaleW: p.scaleW, sheetH: p.sheetH };
};

/** dock button width on phones: (B - 16 - 56 - 3 x 6) / 3 (plan 3.1) */
export function phoneDockButtonW(usableW: number): number {
  return Math.floor((usableW - 16 - MORE_W - 3 * 6) / 3);
}
