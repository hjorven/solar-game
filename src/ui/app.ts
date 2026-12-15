// The game UI: HUD, scene overlays, panels, tabs, layouts, modals, keyboard, event feedback.
import {
  catchFlare,
  tap,
  coverage,
  currentProject,
  flareLeft,
  boostLeft,
  goal,
  noteInput,
  power,
  ringFill,
  POWER_MARKS,
  totalCoverage,
  UPGRADE,
  UPGRADES_EARLY,
  buildingCost,
  upgradeCost,
  type GameEvent,
} from "../core/index.ts";
import { t, lang, type Lang } from "../i18n/i18n.ts";
import { vibrate } from "../audio/engine.ts";
import type { Phase } from "../render/types.ts";
import type { Ctx, LayoutName, TabName } from "./ctx.ts";
import { h, setText, setAttr, toggle, clear } from "./dom.ts";
import { siParts, massParts, energy, mass, coverageStr, dur, pct, power as fmtW, sig3, int } from "./format.ts";
import { createBuildList } from "./buildList.ts";
import { createProjects } from "./projects.ts";
import { createDial } from "./dial.ts";
import { createStars, sampleHistory } from "./stars.ts";
import { hideInfo } from "./infoCard.ts";
import { waitText } from "./buildList.ts";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const SCALE = ["1 m", "10,000 km", "100,000 km", "1 AU", "0.1 AU"];
const SCALE_DE = ["1 m", "10.000 km", "100.000 km", "1 AE", "0,1 AE"];

export interface Modal {
  close(): void;
  el: HTMLElement;
}

export function openModal(content: HTMLElement, opts: { wide?: boolean; closable?: boolean; onClose?: () => void; label?: string } = {}): Modal {
  hideInfo();
  const prevFocus = document.activeElement as HTMLElement | null;
  const box = h("div", { class: "modal" + (opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": opts.label ?? "" });
  const back = h("div", { class: "modal-back" }, box);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    document.removeEventListener("keydown", onKey, true);
    opts.onClose?.();
    prevFocus?.focus?.({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape" && opts.closable !== false) {
      e.stopPropagation();
      close();
    }
    if (e.code === "Tab") {
      // keep focus inside
      const f = [...box.querySelectorAll<HTMLElement>("button:not([disabled]), input, textarea, select, [tabindex]")].filter((x) => x.offsetParent);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };
  if (opts.closable !== false) {
    const x = h("button", { type: "button", class: "icon-btn x", "aria-label": t("menu.close") }, "×");
    x.addEventListener("click", close);
    box.append(x);
    back.addEventListener("pointerdown", (e) => {
      if (e.target === back) close();
    });
  }
  box.append(content);
  document.body.append(back);
  document.addEventListener("keydown", onKey, true);
  setTimeout(() => (box.querySelector<HTMLElement>("button.primary, input, textarea, button:not(.x)") ?? box).focus?.({ preventScroll: true }), 30);
  return { close, el: box };
}

export interface UI {
  update(): void;
  frame(now: number): void;
  events(ev: GameEvent[]): void;
  relabel(): void;
  layout(): void;
  rebuildAll(): void;
  openPrestige(): void;
  keyboard(e: KeyboardEvent): void;
  announce(text: string): void;
  sceneHost: HTMLElement;
  sceneArea: HTMLElement;
  root: HTMLElement;
  stars: ReturnType<typeof createStars>;
  setBand(id: string, text: string | null, action?: { label: string; run: () => void }): void;
}

export function createUI(ctx: Ctx, root: HTMLElement, hooks: { openMenu: () => void; onTravel: (card?: string) => void }): UI {
  // ---------- HUD ----------
  const brandT = h("span", { class: "t" });
  const brandS = h("span", { class: "s caps" });
  const brand = h("div", { class: "brand" }, brandT, brandS);
  const stats = h("div", { class: "stats" });
  const statEls: Record<string, { box: HTMLElement; k: HTMLElement; v: HTMLElement; u: HTMLElement }> = {};
  for (const id of ["energy", "power", "mass", "factories", "coverage"]) {
    const k = h("span", { class: "k" });
    const v = h("span");
    const u = h("small");
    const box = h("div", { class: "stat", "data-stat": id }, k, h("span", { class: "v" }, v, u));
    statEls[id] = { box, k, v, u };
    stats.append(box);
  }
  const mark = h("div", { class: "mark" });
  const langBtns: Record<Lang, HTMLButtonElement> = {
    en: h("button", { type: "button", lang: "en" }, "EN"),
    de: h("button", { type: "button", lang: "de" }, "DE"),
  };
  const langSeg = h("div", { class: "seg", role: "group" }, langBtns.en, langBtns.de);
  for (const l of ["en", "de"] as Lang[])
    langBtns[l].addEventListener("click", () => {
      ctx.settings.lang = l;
      ctx.applySettings();
    });
  const sndBtn = h("button", { type: "button", class: "icon-btn snd" });
  sndBtn.addEventListener("click", () => {
    ctx.settings.muted = !ctx.settings.muted;
    ctx.audio.unlock();
    ctx.applySettings();
  });
  const starsBtn = h("button", { type: "button", class: "icon-btn stars-btn" }, "✦");
  starsBtn.addEventListener("click", () => ctx.openStars());
  const menuBtn = h("button", { type: "button", class: "icon-btn accent", "aria-haspopup": "dialog" }, "≡");
  menuBtn.addEventListener("click", hooks.openMenu);
  const hud = h("header", { class: "hud" }, brand, stats, h("div", { class: "spacer" }), mark, h("div", { class: "tools" }, langSeg, sndBtn, starsBtn, menuBtn));

  // ---------- scene area ----------
  const sceneHost = h("div", { class: "scene-host", role: "img" });
  const goalTitle = h("div", { class: "title" });
  const goalDetail = h("div", { class: "detail" });
  const goalBar = h("i");
  const goalHint = h("div", { class: "hint", "aria-live": "polite" });
  const goalCap = h("div", { class: "caps" });
  const goalThen = h("div", { class: "then" });
  const goalEl = h("button", { type: "button", class: "goal" }, goalCap, goalTitle, goalDetail, goalThen, h("div", { class: "prog" }, goalBar), goalHint);
  const flareBtn = h("button", { type: "button", class: "flare-chip" });
  flareBtn.hidden = true;
  flareBtn.addEventListener("click", () => {
    if (ctx.active && catchFlare(ctx.s)) update();
  });
  const toastsEl = h("div", { class: "toasts", "aria-live": "polite" });
  const scaleLbl = h("b");
  const scaleBtn = h("button", { type: "button", class: "lbl", "aria-label": t("a11y.boards"), "aria-expanded": "false" }, scaleLbl, h("i"));
  const zOut = h("button", { type: "button", class: "zb", "aria-label": t("a11y.zoomOut") }, "−");
  const zIn = h("button", { type: "button", class: "zb", "aria-label": t("a11y.zoomIn") }, "+");
  zOut.addEventListener("click", () => ctx.scene.zoomBy(0.8));
  zIn.addEventListener("click", () => ctx.scene.zoomBy(1.25));
  const boardsEl = h("div", { class: "boards plaque" });
  boardsEl.hidden = true;
  scaleBtn.addEventListener("click", () => {
    boardsEl.hidden = !boardsEl.hidden;
    scaleBtn.setAttribute("aria-expanded", String(!boardsEl.hidden));
    if (!boardsEl.hidden) buildBoards();
  });
  const scale = h("div", { class: "scale" }, scaleBtn, zOut, zIn);
  const ringBig = h("div", { class: "big" });
  const ringFrac = h("div", { class: "frac caps" });
  const ringDots = h("div", { class: "dots", "aria-hidden": "true" });
  for (let i = 0; i < 12; i++) ringDots.append(h("i"));
  const ringbar = h("div", { class: "ringbar" }, ringBig, ringFrac, ringDots);
  const sceneNote = h("div", { class: "scene-note plaque" });
  sceneNote.hidden = true;
  const sceneArea = h("section", { class: "scene-area", "aria-label": t("a11y.scene") }, sceneHost, goalEl, flareBtn, toastsEl, scale, boardsEl, ringbar, sceneNote);

  // ---------- panels ----------
  const build = createBuildList(ctx);
  const projects = createProjects(ctx);
  const dial = createDial(ctx);
  const stars = createStars(ctx);
  const colLeft = h("div", { class: "col-left" });
  const colRight = h("div", { class: "col-right" });
  const tabBtns: Record<TabName, HTMLButtonElement> = {
    build: h("button", { type: "button", role: "tab" }),
    projects: h("button", { type: "button", role: "tab" }),
    swarm: h("button", { type: "button", role: "tab" }),
    stars: h("button", { type: "button", role: "tab" }),
  };
  const tabs = h("nav", { class: "tabs", role: "tablist" });
  for (const k of Object.keys(tabBtns) as TabName[]) {
    tabBtns[k].addEventListener("click", () => ctx.setTab(k));
    tabs.append(tabBtns[k]);
  }
  const handle = h("button", { type: "button", class: "handle handle-hit", "aria-label": t("a11y.handle") });
  const sheetBody = h("div", { class: "sheet-body" });
  const sheet = h("div", { class: "sheet" }, handle, sheetBody, tabs);
  const live = h("div", { class: "sr", "aria-live": "polite" });
  const liveAssert = h("div", { class: "sr", "aria-live": "assertive" });
  const bands = h("div", { class: "bands" });
  root.append(hud, sceneArea, colLeft, colRight, sheet, live, liveAssert, bands);

  // ---------- sheet handle (phone): drag, three snap points ----------
  // three snap points of the scene height; small phones start with a smaller scene (UI review 4)
  const SNAPS = innerHeight < 720 ? [0.2, 0.3, 0.7] : [0.25, 0.42, 0.7];
  let snap = 1;
  root.style.setProperty("--scene-h", SNAPS[snap] * 100 + "%");
  handle.addEventListener("pointerdown", (e) => {
    if (ctx.layout !== "phone") return;
    handle.setPointerCapture(e.pointerId);
    const top = sceneArea.getBoundingClientRect().top;
    const avail = root.clientHeight - top;
    const startY = e.clientY;
    let moved = false;
    const mv = (ev: PointerEvent) => {
      if (Math.abs(ev.clientY - startY) > 4) moved = true;
      const f = Math.max(0.18, Math.min(0.75, (ev.clientY - top) / avail));
      root.style.setProperty("--scene-h", f * 100 + "%");
    };
    const up = (ev: PointerEvent) => {
      handle.removeEventListener("pointermove", mv);
      const f = (ev.clientY - top) / avail;
      if (moved) {
        let best = 0;
        SNAPS.forEach((s, i) => (Math.abs(s - f) < Math.abs(SNAPS[best] - f) ? (best = i) : 0));
        snap = best;
      } else snap = (snap + 1) % SNAPS.length;
      root.style.setProperty("--scene-h", SNAPS[snap] * 100 + "%");
    };
    handle.addEventListener("pointermove", mv);
    handle.addEventListener("pointerup", up, { once: true });
  });
  handle.addEventListener("keydown", (e) => {
    if (e.code === "ArrowUp") snap = Math.max(0, snap - 1);
    else if (e.code === "ArrowDown") snap = Math.min(2, snap + 1);
    else return;
    e.preventDefault();
    root.style.setProperty("--scene-h", SNAPS[snap] * 100 + "%");
  });

  // ---------- layout ----------
  let placedKey = "";
  function visibleTabs(): TabName[] {
    const s = ctx.s;
    const v: TabName[] = ["build", "projects"];
    if (s.phase >= 5) v.push("swarm");
    if (s.meta.starsDone + s.meta.endlessDone > 0 || s.done) v.push("stars");
    return v;
  }
  function layout() {
    const w = innerWidth, hh = innerHeight;
    let L: LayoutName;
    if (w >= 1200) L = "pc";
    else if (hh < 500 && w > hh) L = "phoneq";
    else if (w >= 900 && w > hh) L = "tab";
    else L = "phone";
    ctx.layout = L;
    root.className = "game-surface lay-" + L + (root.classList.contains("dim-final") ? " dim-final" : "") + (root.classList.contains("dim-ui") ? " dim-ui" : "");
    const vt = visibleTabs();
    if (!vt.includes(ctx.tab)) ctx.tab = "build";
    const key = L + "|" + ctx.tab + "|" + vt.join() + "|" + ctx.s.phase;
    if (key === placedKey) return;
    placedKey = key;
    for (const k of Object.keys(tabBtns) as TabName[]) {
      tabBtns[k].hidden = !vt.includes(k);
      setAttr(tabBtns[k], "aria-selected", String(ctx.tab === k));
    }
    if (L === "pc") {
      colLeft.append(build.el);
      if (ctx.s.phase >= 5) {
        // phase 5: the build list is folded, so the projects move under it; the dial gets the right column
        colRight.append(dial.el);
        colLeft.append(projects.el);
      } else {
        dial.el.remove();
        colRight.append(projects.el);
      }
      if (stars.el.parentElement === sheetBody) stars.el.remove();
      clear(sheetBody);
    } else {
      const panel = { build: build.el, projects: projects.el, swarm: dial.el, stars: stars.el }[ctx.tab];
      clear(colLeft);
      clear(colRight);
      if (panel.parentElement !== sheetBody) {
        clear(sheetBody);
        sheetBody.append(panel);
        sheetBody.scrollTop = 0;
      }
    }
    starsBtn.hidden = !vt.includes("stars") || L !== "pc";
    update();
  }

  // ---------- boards list ----------
  function buildBoards() {
    clear(boardsEl);
    const sc = lang() === "de" ? SCALE_DE : SCALE;
    for (let p = 1; p <= ctx.s.phase; p++) {
      const b = h("button", { type: "button", "aria-current": String(ctx.scene.board() === p) }, `${p} · ${t("phase." + p)} · ${sc[p - 1]}`);
      b.addEventListener("click", () => {
        ctx.scene.showBoard(p as Phase);
        boardsEl.hidden = true;
        scaleBtn.setAttribute("aria-expanded", "false");
      });
      boardsEl.append(b);
    }
  }

  // ---------- goal plaque ----------
  let hintText = "";
  let hintUntil = 0;
  const s0 = () => ctx.s;
  goalEl.addEventListener("click", () => {
    const g = goal(ctx.s);
    if (g.kind === "travel") openPrestige();
    else if (g.kind === "project") {
      if (ctx.layout !== "pc") ctx.setTab(s0().phase === 1 && s0().run.purchases === 0 ? "build" : "projects");
      projects.focusRow(goalEl.dataset.target ?? g.needs ?? g.id);
    } else if (ctx.layout !== "pc") ctx.setTab("swarm");
    else dial.focus();
  });

  // Wait times for goals use the gross income (what you would have if you saved from now), smoothed,
  // so own purchases do not make the time jump (UI review 3).
  const goalWait: Record<string, number> = {};
  function grossWait(id: string, costE: number, costM: number): number {
    const s = ctx.s;
    const P = Math.max(s.m.P, 1e-9);
    const mr = s.m.massRate;
    const tE = costE <= s.E ? 0 : (costE - s.E) / P;
    const tM = costM <= s.M ? 0 : mr > 0 ? (costM - s.M) / mr : Infinity;
    const raw = Math.max(tE, tM);
    const prev = goalWait[id];
    if (!Number.isFinite(raw) || prev === undefined || !Number.isFinite(prev) || raw <= 0) return (goalWait[id] = raw);
    // exponential smoothing at 10 Hz, never further from the raw value than a factor of 1.5
    const v = prev + (raw - prev) * 0.15;
    return (goalWait[id] = Math.min(raw * 1.5, Math.max(raw / 1.5, v)));
  }
  /** shown fill of the bar: follows savings, but eases back down instead of jumping */
  let barShown = 0;
  let barKey = "";
  function setBar(key: string, p: number) {
    p = Math.max(0, Math.min(1, p));
    if (key !== barKey) {
      barKey = key;
      barShown = p;
    } else barShown = p >= barShown ? p : barShown + (p - barShown) * 0.08;
    goalBar.style.width = barShown * 100 + "%";
  }

  function updateGoal() {
    const s = ctx.s;
    const g = goal(s);
    setText(goalCap, t("goal.next"));
    let title = "", detail = "", then = "", p = 0, tag = false, key: string = g.kind;
    if (g.kind === "project") {
      if (s.phase === 1 && s.run.purchases === 0) {
        // very first goal: one Solar Cell, a few seconds away
        const c = buildingCost(s, "cell", 1);
        title = t("goal.first");
        detail = `${t("goal.of", { have: energy(Math.min(s.E, c.E)), need: energy(c.E) })} · ${t("goal.tapFirst")}`;
        then = t("goal.then", { x: t("p." + g.id) });
        p = s.E / c.E;
        key = "first";
      } else if (g.needs) {
        // a locked project: its prerequisite becomes the goal (UI review 11)
        const u = UPGRADE[g.needs];
        const cE = upgradeCost(s, u);
        title = t("goal.needsFor", { x: t("u." + g.needs), y: t("p." + g.id) });
        detail = `${t("goal.of", { have: energy(Math.min(s.E, cE)), need: energy(cE) })} · ${waitText(grossWait(g.needs, cE, 0))}`;
        p = s.E / cE;
        key = "needs" + g.needs;
      } else {
        const projWait = grossWait(g.id, g.costE, g.costM);
        // a nearer step first, if the phase project is still far away (UI review 3, research: "first goal very close")
        const sub = projWait > 120 ? UPGRADES_EARLY.filter((u) => u.phase <= s.phase && !s.owned.includes(u.id) && u.costE < g.costE).sort((a, b) => a.costE - b.costE)[0] : undefined;
        if (sub) {
          const cE = upgradeCost(s, sub);
          title = t("u." + sub.id);
          detail = `${t("goal.of", { have: energy(Math.min(s.E, cE)), need: energy(cE) })} · ${waitText(grossWait(sub.id, cE, 0))}`;
          then = t("goal.then", { x: `${t("p." + g.id)} · ${waitText(projWait)}` });
          p = s.E / cE;
          key = "sub" + sub.id;
          goalEl.dataset.target = sub.id;
        } else {
          title = t("p." + g.id);
          tag = g.queued;
          const parts: string[] = [];
          if (g.costM > 0) parts.push(t("goal.of", { have: mass(Math.min(s.M, g.costM)), need: mass(g.costM) }));
          parts.push(t("goal.of", { have: energy(Math.min(s.E, g.costE)), need: energy(g.costE) }));
          parts.push(waitText(projWait));
          detail = parts.join(" · ");
          p = Math.min(s.E / g.costE, g.costM > 0 ? s.M / g.costM : 1);
          key = "proj" + g.id;
        }
      }
      if (!key.startsWith("sub")) delete goalEl.dataset.target;
    } else if (g.kind === "ring") {
      if (g.ring === 0) title = t("goal.ringUnknown", { n: 12 });
      else if (g.settling) title = t("goal.ringSettling", { n: g.ring });
      else if (g.seconds === null) title = t("goal.ringUnknown", { n: g.ring });
      else title = t("goal.ring", { n: g.ring, t: dur(g.seconds) });
      if (g.needs) detail = `${t("goal.needs", { x: t("u." + g.needs.id) })} · ${waitText(g.needs.seconds)}`;
      else if (s.swarms.every((w) => w.closed >= 11) && !s.finalAct) detail = t("hint.ring11");
      else detail = `${t("hud.ringOf", { n: Math.min(12, s.swarms[0].closed + 1) })} · ${t("hud.coverage")} ${coverageStr(totalCoverage(s))}`;
      p = g.fill;
      key = "ring" + g.ring;
    } else if (g.kind === "finalAct") {
      title = t("goal.finalAct", { p: pct(g.coverage, 1) });
      detail = waitText(g.seconds);
      p = g.coverage;
    } else {
      title = t("goal.travel");
      detail = s.wrap ? t("prestige.gain.seeds", { n: s.wrap.seeds }) : "";
      p = 1;
    }
    if (goalTitle.dataset.k !== title + tag) {
      goalTitle.dataset.k = title + tag;
      goalTitle.textContent = title;
      if (tag) goalTitle.append(h("span", { class: "tag" }, t("goal.queued")));
    }
    setText(goalDetail, detail);
    setText(goalThen, then);
    goalThen.hidden = !then;
    setBar(key, p);
    const showHint = hintText && performance.now() < hintUntil;
    goalHint.hidden = !showHint;
    if (showHint) setText(goalHint, hintText);
    root.style.setProperty("--goal-h", goalEl.offsetHeight + "px");
  }

  // ---------- HUD values with soft count-up ----------
  const disp: Record<string, number> = {};
  function soft(id: string, v: number): number {
    const d = disp[id];
    if (d === undefined || !Number.isFinite(d) || d <= 0 || v <= 0 || Math.abs(Math.log(v / d)) > 3) return (disp[id] = v);
    return (disp[id] = d * (v / d) ** 0.6);
  }
  function stat(id: string, label: string, parts: [string, string] | null) {
    const e = statEls[id];
    e.box.hidden = parts === null;
    if (!parts) return;
    setText(e.k, label);
    setText(e.v, parts[0]);
    setText(e.u, parts[1]);
  }
  function updateHud() {
    const s = ctx.s;
    const phone = ctx.layout === "phone" || ctx.layout === "phoneq";
    const P = power(s) * s.m.mult;
    const p5 = s.phase >= 5;
    const ring = Math.min(12, s.swarms[0].closed + (s.swarms[0].closed < 12 ? 1 : 0));
    const cov = totalCoverage(s);
    const covParts: [string, string] = cov >= 1e-4 || s.finalAct ? [pct(cov, cov < 0.1 ? 2 : 1).replace(" %", ""), "%"] : [t("hud.ring", { n: ring }), t("hud.of12")];
    stat("energy", t("hud.energy"), phone && p5 ? null : siParts(soft("E", s.E), "J"));
    stat("power", t("hud.power"), siParts(soft("P", P), "W"));
    stat("mass", t("hud.mass"), !phone && s.phase >= 3 ? massParts(soft("M", s.M)) : null);
    stat("factories", t("hud.factories"), !phone && s.phase >= 4 ? (s.F < 1e4 ? [int(s.F), ""] : siParts(s.F, "")) : null);
    stat("coverage", t("hud.coverage"), p5 ? covParts : null);
    const last = POWER_MARKS.filter((m) => s.marks.includes(m.id)).pop();
    setText(mark, last ? t("hud.milestone", { mark: fmtW(last.w) + " · " + t("mark." + last.id) }) : "");
    for (const l of ["en", "de"] as Lang[]) setAttr(langBtns[l], "aria-pressed", String(lang() === l));
    setText(sndBtn, ctx.settings.muted ? "♪̸" : "♪");
    setAttr(sndBtn, "aria-label", t("hud.sound") + ": " + (ctx.settings.muted ? t("menu.off") : t("menu.on")));
    setAttr(sndBtn, "aria-pressed", String(!ctx.settings.muted));
    setAttr(menuBtn, "aria-label", t("hud.menu"));
    setAttr(starsBtn, "aria-label", t("hud.stars"));
    setAttr(langSeg, "aria-label", t("hud.lang"));
  }

  // ---------- flare chip, scale, ring bar ----------
  function updateOverlays() {
    const s = ctx.s;
    const fl = flareLeft(s);
    const bl = boostLeft(s);
    if (fl > 0) {
      flareBtn.hidden = false;
      flareBtn.disabled = false;
      toggle(flareBtn, "boost", false);
      setText(flareBtn, t("flare.chip", { how: ctx.touch ? t("flare.tap") : t("flare.click"), s: Math.ceil(fl) }));
    } else if (bl > 0) {
      flareBtn.hidden = false;
      flareBtn.disabled = true;
      toggle(flareBtn, "boost", true);
      setText(flareBtn, t("flare.boost", { m: sig3(s.flare.mult), s: Math.ceil(bl) }));
    } else flareBtn.hidden = true;
    const b = ctx.scene.board();
    setText(scaleLbl, (lang() === "de" ? SCALE_DE : SCALE)[b - 1]);
    // ring bar (phase 5)
    const w = s.swarms[0];
    ringbar.hidden = s.phase < 5 || !w.rings.length;
    if (!ringbar.hidden) {
      const cur = Math.min(12, w.closed + (w.closed < 12 ? 1 : 0));
      if (ringBig.dataset.n !== String(cur) + lang()) {
        ringBig.dataset.n = String(cur) + lang();
        clear(ringBig);
        const of = lang() === "de" ? " von " : " of ";
        ringBig.append("Ring ", h("i", null, ROMAN[cur]), of + "XII");
        ringBig.setAttribute("aria-label", t("hud.ringOf", { n: cur }));
      }
      const cov = totalCoverage(s);
      setText(ringFrac, cov < 1e-4 ? `${coverageStr(cov)} · ${lang() === "de" ? "der Kugel" : "of the sphere"}` : pct(cov, cov < 0.1 ? 2 : 1));
      const fill = ringFill(w);
      [...ringDots.children].forEach((d, i) => {
        toggle(d, "on", i < w.closed);
        toggle(d, "cur", i === w.closed);
        if (i === w.closed) (d as HTMLElement).style.setProperty("--p", fill * 100 + "%");
      });
    }
    // coverage for the scene during the final act
    void coverage;
  }

  // ---------- toasts ----------
  function toast(text: string, dot = true) {
    while (toastsEl.children.length >= 2) toastsEl.firstElementChild!.remove();
    const el = h("div", { class: "toast" }, dot ? h("span", { class: "d" }, "◆") : "", text);
    toastsEl.append(el);
    setTimeout(() => el.remove(), 3000);
  }
  ctx.toast = toast;

  // ---------- phase title plaque ----------
  let titleEl: HTMLElement | null = null;
  let dimTimer = 0;
  function phaseTitle(ph: number) {
    titleEl?.remove();
    const el = h("div", { class: "phase-title", role: "status" }, h("div", { class: "h" }, `${lang() === "de" ? "Phase" : "Phase"} `, h("i", null, ROMAN[ph]), ` · ${t("phase." + ph)}`), h("div", { class: "l" }, t("phase.line." + ph)));
    const reduced = document.documentElement.classList.contains("reduced");
    root.classList.add("dim-ui");
    clearTimeout(dimTimer);
    dimTimer = window.setTimeout(() => root.classList.remove("dim-ui"), reduced ? 600 : 4000);
    setTimeout(
      () => {
        sceneArea.append(el);
        titleEl = el;
        setTimeout(() => el.remove(), 3500);
      },
      reduced ? 300 : 3000,
    );
  }

  // ---------- floating tap text ----------
  // taps within 300 ms add up in one label, so fast tapping stays readable
  let tapSum = 0;
  let tapAt = 0;
  let tapEl: HTMLElement | null = null;
  function tapFloat(gain: number) {
    const now = performance.now();
    if (tapEl && tapEl.isConnected && now - tapAt < 300) {
      tapSum += gain;
      tapEl.textContent = "+" + energy(tapSum);
      return;
    }
    tapSum = gain;
    tapAt = now;
    tapEl = floatText("+" + energy(gain));
  }

  function floatText(text: string): HTMLElement | null {
    if (document.documentElement.classList.contains("reduced")) return null;
    const r = sceneArea.getBoundingClientRect();
    const el = h("div", { class: "fly-text", style: `position:absolute;z-index:3;left:${r.width / 2 - 30 + (Math.random() * 60 - 30)}px;top:${r.height * 0.4}px;font:13px var(--mono);color:var(--accent-text);pointer-events:none` }, text);
    sceneArea.append(el);
    el.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-40px)", opacity: 0 }], { duration: 900, easing: "ease-out" }).onfinish = () => el.remove();
    return el;
  }

  ctx.flyFrom = (el: Element) => {
    if (document.documentElement.classList.contains("reduced")) return;
    const a = el.getBoundingClientRect();
    const b = sceneArea.getBoundingClientRect();
    const px = h("div", { class: "fly" });
    document.body.append(px);
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
    const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - 80;
    px.animate(
      [
        { transform: `translate(${x0}px,${y0}px)` },
        { transform: `translate(${mx}px,${my}px)`, offset: 0.5 },
        { transform: `translate(${x1}px,${y1}px)` },
      ],
      { duration: 350, easing: "ease-in" },
    ).onfinish = () => px.remove();
  };

  // ---------- prestige ----------
  let prestigeModal: Modal | null = null;
  function openPrestige() {
    const s = ctx.s;
    if (!s.done || !s.wrap || prestigeModal) return;
    const m = s.meta;
    const nextStars = s.starN === 0 ? m.starsDone : Math.max(m.starsDone, s.starN);
    const after = { ...m, starsDone: nextStars, endlessDone: m.endlessDone + (s.starN === 0 ? 1 : 0) };
    const freePts = after.starsDone + after.endlessDone + Math.floor(after.achievements.length / 10) - after.cards.length;
    let card: string | undefined;
    const ref = s.star.refMin;
    const gainList = h("ul");
    if (s.starN === 0) gainList.append(h("li", null, t("prestige.gain.endless")));
    else {
      gainList.append(h("li", null, h("b", { class: "acc" }, t("prestige.gain.seeds", { n: s.wrap.seeds }))));
      gainList.append(h("li", null, t("prestige.gain.base")));
      gainList.append(h("li", null, s.wrap.speedBonus > 0 ? t("prestige.gain.speed", { n: s.wrap.speedBonus, p: pct((ref * 60 - s.wrap.time) / (ref * 60)) }) : t("prestige.gain.noSpeed", { t: dur(ref * 60) })));
      if (m.cards.includes("stardust")) gainList.append(h("li", null, "+2 · " + t("card.stardust")));
      gainList.append(h("li", { class: "muted" }, t("prestige.gain.bonus")));
    }
    const nextN = s.starN === 0 || s.starN >= 7 ? 0 : s.starN + 1;
    const cardsBox = h("div");
    if (freePts > 0) {
      cardsBox.append(h("h3", null, t("prestige.card")));
      const grid = h("div", { class: "cards" });
      const btns: HTMLButtonElement[] = [];
      for (const c of ["quickStart", "permSwarmControl", "flareCatcher", "longAbsence", "heirloom", "lightFoil", "ringMaster", "stardust"]) {
        if (m.cards.includes(c as never)) continue;
        const b = h("button", { type: "button", class: "card", "aria-pressed": "false" }, h("b", null, t("card." + c)), h("span", null, t("card." + c + ".d")));
        b.addEventListener("click", () => {
          card = card === c ? undefined : c;
          btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b && card === c)));
        });
        btns.push(b);
        grid.append(b);
      }
      cardsBox.append(grid);
    }
    const travel = h("button", { type: "button", class: "btn primary", disabled: true }, t("prestige.travel"));
    const later = h("button", { type: "button", class: "btn" }, t("prestige.later"));
    const content = h(
      "div",
      null,
      h("h2", null, t("prestige.title")),
      h("p", { class: "small" }, `${s.starN ? t("hud.star", { n: s.starN, name: t("star." + s.starN) }) : t("star.0")} · ${t("prestige.time", { t: dur(s.wrap.time) })} · ${t("prestige.next", { name: t("star." + nextN) })}`),
      h(
        "div",
        { class: "cols3" },
        h("div", null, h("h3", null, t("prestige.keep")), h("ul", null, h("li", null, t("prestige.keep.seeds", { n: m.seeds })), h("li", null, t("prestige.keep.chart")), h("li", null, t("prestige.keep.ach")), h("li", null, t("prestige.keep.auto")))),
        h("div", null, h("h3", null, t("prestige.lose")), h("ul", null, h("li", null, t("prestige.lose.buildings")), h("li", null, t("prestige.lose.energy")), h("li", null, t("prestige.lose.mass")))),
        h("div", null, h("h3", null, t("prestige.gain")), gainList),
      ),
      cardsBox,
      h("div", { class: "btn-row sticky" }, travel, later),
    );
    prestigeModal = openModal(content, { wide: true, label: t("prestige.title"), onClose: () => (prestigeModal = null) });
    setTimeout(() => (travel.disabled = false), 1500);
    travel.addEventListener("click", () => {
      prestigeModal?.close();
      hooks.onTravel(card);
    });
    later.addEventListener("click", () => prestigeModal?.close());
  }

  // ---------- events -> feedback ----------
  let wrapTimer = 0;
  function events(ev: GameEvent[]) {
    const s = ctx.s;
    const fx = ctx.audio;
    const vib = ctx.settings.vibration;
    for (const e of ev) {
      switch (e.type) {
        case "tap":
          ctx.scene.event({ type: "tap" });
          fx.click();
          vibrate(5, vib);
          tapFloat(e.gain);
          break;
        case "purchase":
          if (!e.auto) ctx.scene.event({ type: "purchase", building: e.building });
          break;
        case "milestone":
          ctx.scene.event({ type: "milestone", building: e.building });
          build.flash(e.building);
          fx.chord();
          vibrate(15, vib);
          toast(t("toast.milestone", { name: t("b." + e.building) }));
          break;
        case "factoryMilestone":
          ctx.scene.event({ type: "factoryMilestone", n: e.n });
          fx.twoTone();
          vibrate(10, vib);
          toast(t("toast.factories", { n: int(e.n) }));
          break;
        case "ringClosed":
          ctx.scene.event({ type: "ringClosed", ring: e.ring, companion: e.companion });
          fx.bell();
          vibrate(40, vib);
          toast(t("toast.ring", { n: e.ring }) + (e.companion ? " ·  ✦" : ""));
          break;
        case "phaseChanged":
          ctx.scene.event({ type: "phaseChanged", phase: e.phase });
          fx.chord(261.6, [0, 4, 7, 12]);
          vibrate(30, vib);
          phaseTitle(e.phase);
          placedKey = "";
          layout();
          break;
        case "flareSpawned":
          ctx.scene.event({ type: "flareSpawned" });
          fx.shimmer();
          break;
        case "flareCaught":
          ctx.scene.event({ type: "flareCaught" });
          if (!e.auto) {
            fx.chord(523, [0, 4, 7]);
            vibrate(20, vib);
          }
          break;
        case "finalActBegan":
          if (hintText === t("hint.ring11")) hintUntil = 0;
          ctx.scene.event({ type: "finalActBegan" });
          setText(liveAssert, t("a11y.finalAct"));
          root.classList.add("dim-final");
          toast(t("a11y.finalAct"));
          break;
        case "starWrapped":
          ctx.scene.event({ type: "starWrapped" });
          root.classList.remove("dim-final");
          clearTimeout(wrapTimer);
          wrapTimer = window.setTimeout(() => {
            fx.single();
            vibrate(60, vib);
            setTimeout(openPrestige, 1200);
          }, 3000);
          placedKey = "";
          break;
        case "upgrade":
          if (!e.auto) toast(t("u." + e.id));
          if (/^rep|^cells/.test(e.id) && UPGRADE[e.id]?.phase === 5) dial.blink();
          break;
        case "project":
          toast(t("p." + e.id));
          break;
        case "powerMark":
          fx.twoTone();
          toast(t("toast.mark", { mark: t("mark." + e.id), w: fmtW(e.w) }));
          break;
        case "achievement":
          toast(t("toast.achievement", { name: t("ach." + e.id) }));
          break;
        case "hint":
          hintText = t("hint." + e.id);
          hintUntil = performance.now() + 10000;
          break;
        default:
          break;
      }
    }
    void s;
  }

  // ---------- keyboard (03 §6.4, event.code) ----------
  function keyboard(e: KeyboardEvent) {
    if (document.querySelector(".modal-back")) return;
    const tgt = e.target as HTMLElement;
    const typing = tgt && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.tagName === "SELECT");
    const s = ctx.s;
    if (!ctx.active) return;
    const dm = /^Digit([1-7])$/.exec(e.code) || /^Numpad([1-7])$/.exec(e.code);
    if (dm && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      build.buyIndex(Number(dm[1]) - 1, e.shiftKey);
      return;
    }
    if (typing && e.code !== "Escape") return;
    switch (e.code) {
      case "KeyQ":
        build.cycleQty();
        break;
      case "Space":
        if (tgt && (tgt.tagName === "BUTTON" || tgt.tagName === "A")) return;
        e.preventDefault();
        if (s.phase <= 2) {
          tap(ctx.s);
        }
        break;
      case "KeyF":
        catchFlare(s);
        break;
      case "KeyP":
        projects.buyOrQueue();
        break;
      case "Equal":
      case "NumpadAdd":
      case "BracketRight": // "+" on German keyboards
        ctx.scene.zoomBy(1.25);
        break;
      case "Minus":
      case "NumpadSubtract":
      case "Slash": // "-" on German keyboards
        ctx.scene.zoomBy(0.8);
        break;
      case "Escape":
        hooks.openMenu();
        break;
      case "ArrowLeft":
      case "ArrowRight":
        if (tgt === dial.range) return;
        if (s.phase >= 5 && tgt === document.body) {
          e.preventDefault();
          dial.range.focus();
        }
        break;
      default:
        // other layouts: fall back to the produced character for zoom only
        if (e.key === "+") ctx.scene.zoomBy(1.25);
        else if (e.key === "-") ctx.scene.zoomBy(0.8);
        return;
    }
  }

  // ---------- bands (top messages) ----------
  const bandMap = new Map<string, HTMLElement>();
  function setBand(id: string, text: string | null, action?: { label: string; run: () => void }) {
    bandMap.get(id)?.remove();
    bandMap.delete(id);
    if (text === null) return;
    const el = h("div", { class: "top-band", role: "status" }, h("span", null, text));
    if (action) {
      const b = h("button", { type: "button", class: "btn primary" }, action.label);
      b.addEventListener("click", action.run);
      el.append(b);
    }
    const x = h("button", { type: "button", class: "btn", "aria-label": t("menu.close") }, "×");
    x.addEventListener("click", () => setBand(id, null));
    el.append(x);
    bands.append(el);
    bandMap.set(id, el);
  }

  // ---------- update loop (10 Hz) ----------
  let lastSummary = 0;
  let lastDescribe = 0;
  function update() {
    const s = ctx.s;
    updateHud();
    updateGoal();
    updateOverlays();
    build.update();
    projects.update();
    if (dial.el.isConnected) dial.update();
    if (stars.el.isConnected) stars.update();
    // tab markers
    const vt = visibleTabs();
    for (const k of Object.keys(tabBtns) as TabName[]) {
      if (tabBtns[k].hidden === vt.includes(k)) {
        placedKey = "";
      }
    }
    if (placedKey === "") layout();
    const pmk = tabBtns.projects.querySelector(".mk");
    const ready = ctx.layout !== "pc" && ctx.tab !== "projects" && projects.affordable();
    if (ready && !pmk) tabBtns.projects.append(h("i", { class: "mk ready", "aria-hidden": "true" }));
    if (!ready && pmk) pmk.remove();
    setAttr(tabBtns.projects, "aria-description", ready ? t("tab.ready") : "");
    const mk = tabBtns.stars.querySelector(".mk");
    if (s.done && !mk) tabBtns.stars.append(h("i", { class: "mk", "aria-hidden": "true" }));
    if (!s.done && mk) mk.remove();
    toggle(root, "dim-final", s.finalAct && !s.done);
    const now = performance.now();
    if (now - lastSummary > 10000) {
      lastSummary = now;
      const g = goalTitle.textContent ?? "";
      setText(live, t("a11y.summary", { p: fmtW(power(s)), e: energy(s.E), goal: g }));
    }
    if (now - lastDescribe > 2000) {
      lastDescribe = now;
      if (sceneViewCache) sceneHost.setAttribute("aria-label", describeScene(sceneViewCache, ctx.scene.board()));
    }
    sampleHistory(ctx);
  }
  let sceneViewCache: import("../render/types.ts").SceneView | null = null;
  function describeScene(v: import("../render/types.ts").SceneView, board: Phase): string {
    const c = (n: number, m: number) => (n > m ? `${m}+` : String(n));
    switch (board) {
      case 1:
        return t("scene.d1", { a: c(v.cells, 60), b: v.wings, c: c(v.smallsats, 12) });
      case 2:
        return t("scene.d2", { a: v.modules, b: v.mirrors });
      case 3:
        return t("scene.d3", { a: c(v.rovers, 40), b: v.drivers, c: v.plants });
      case 4:
        return t("scene.d4", { a: c(v.foundries, 40), b: v.tugs });
      default: {
        const star = ctx.s.starN ? t("star." + ctx.s.starN) : t("star.0");
        if (v.done) return t("scene.d5done", { star });
        if (v.finalAct) return t("scene.d5final", { star, p: pct(v.swarm.coverage, 1) });
        return t("scene.d5", { star, a: Math.min(12, v.swarm.closed), src: t("src." + ctx.s.star.srcName), p: pct(v.sourceUsed, 0) }) + (v.flareLeft > 0 ? t("scene.flare") : "");
      }
    }
  }

  function relabel() {
    setText(brandT, "");
    clear(brandT);
    const title = t("game.title");
    const sp = title.lastIndexOf(" ");
    brandT.append(sp > 0 ? title.slice(0, sp + 1) : "", h("i", null, sp > 0 ? title.slice(sp + 1) : title));
    const s = ctx.s;
    setText(brandS, (t("game.subtitle") ? t("game.subtitle") + " · " : "") + (s.starN ? `${t("hud.star", { n: s.starN, name: t("star." + s.starN) })}` : t("hud.starEndless", { name: t("star.0") })));
    tabBtns.build.textContent = t("tab.build");
    tabBtns.projects.textContent = t("tab.projects");
    tabBtns.swarm.textContent = t("tab.swarm");
    tabBtns.stars.textContent = t("tab.stars");
    setAttr(sceneArea, "aria-label", t("a11y.scene"));
    setAttr(zIn, "aria-label", t("a11y.zoomIn"));
    setAttr(zOut, "aria-label", t("a11y.zoomOut"));
    setAttr(scaleBtn, "aria-label", t("a11y.boards"));
    setAttr(handle, "aria-label", t("a11y.handle"));
    if (!ctx.scene.ok) {
      sceneNote.hidden = false;
      setText(sceneNote, t("sys.noWebgl"));
    }
    build.relabel();
    projects.relabel();
    dial.relabel();
    stars.relabel();
    ringBig.dataset.n = "";
    goalTitle.dataset.k = "";
    placedKey = "";
    layout();
  }

  return {
    update,
    frame(_now: number) {
      void _now;
    },
    events,
    relabel,
    layout,
    rebuildAll() {
      placedKey = "";
      relabel();
    },
    openPrestige,
    keyboard,
    announce(text: string) {
      setText(liveAssert, text);
    },
    sceneHost,
    sceneArea,
    root,
    stars,
    setBand,
    // used by main to pass the latest view for describe()
    set view(v: import("../render/types.ts").SceneView) {
      sceneViewCache = v;
    },
  } as UI & { view: import("../render/types.ts").SceneView };
}

export { noteInput, currentProject };
