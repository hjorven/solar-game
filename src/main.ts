// Start, loop, wiring of core, scene, UI, audio and storage.
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/components.css";
import {
  catchFlare,
  deserialize,
  drainEvents,
  newGame,
  noteInput,
  prestige,
  sceneView,
  serialize,
  startOffline,
  Stepper,
  tap,
  exportText,
  type CardId,
  type GameState,
} from "./core/index.ts";
import { createScene } from "./render/scene.ts";
import type { SceneHandle, SceneView } from "./render/types.ts";
import { detectLang, setLang, t, setPseudo } from "./i18n/i18n.ts";
import { AudioEngine } from "./audio/engine.ts";
import { loadSettings, saveSettings, loadLocal, saveLocal } from "./platform/settings.ts";
import { readSave, writeSave, clearSave, requestPersist } from "./platform/storage.ts";
import { acquireTabLock } from "./platform/tabLock.ts";
import { applyTokens, colourFor, scenePalette, tokens } from "./styles/tokens.ts";
import { setScientific } from "./ui/format.ts";
import type { Ctx, TabName } from "./ui/ctx.ts";
import { createUI, openModal } from "./ui/app.ts";
import { openMenu, openMigrate, openOtherTab, openWelcome } from "./ui/menu.ts";
import { h } from "./ui/dom.ts";

const q = new URLSearchParams(location.search);
const DEBUG = q.has("debug");
if (q.has("pseudo")) setPseudo(true);

// ---------- environment ----------
const docEl = document.documentElement;
const touch = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
docEl.classList.toggle("touch", touch);
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const settings = loadSettings();
const local = loadLocal();
if (!local.firstSeen) {
  local.firstSeen = Date.now();
  saveLocal(local);
}
setLang(detectLang(settings.lang));

// ---------- load save ----------
let savedAt = 0;
function loadState(): GameState | null {
  const { main, bak } = readSave();
  for (const txt of [main, bak]) {
    if (!txt) continue;
    try {
      const r = deserialize(txt);
      savedAt = r.savedAt;
      return r.state;
    } catch {
      /* try backup */
    }
  }
  return null;
}
let loaded = loadState();
const hadSave = !!loaded;

// ---------- context ----------
const root = document.getElementById("app") as HTMLElement;
root.textContent = "";
const audio = new AudioEngine();
const stubScene: SceneHandle = {
  ok: true,
  frame() {},
  event() {},
  zoomBy() {},
  showBoard() {},
  board: () => 1,
  describe: () => "",
  setIdle() {},
  dispose() {},
};
let resetting = false;
const ctx: Ctx = {
  s: loaded ?? newGame(),
  settings,
  audio,
  scene: stubScene,
  layout: "pc",
  touch,
  qty: 1,
  tab: "build",
  active: false,
  setTab(tab: TabName) {
    ctx.tab = tab;
    ui.layout();
    if (tab === "stars") ui.stars.refresh();
  },
  toast() {},
  saveNow,
  applySettings,
  openMenu: () => menu(),
  openStars,
  flyFrom() {},
  rerender: () => ui.update(),
};

const ui = createUI(ctx, root, {
  openMenu: () => menu(),
  onTravel: (card) => travel(card as CardId | undefined),
});

// ---------- scene ----------
ctx.scene = createScene(ui.sceneHost, {
  onTap() {
    if (!ctx.active) return;
    audio.unlock();
    if (ctx.s.phase <= 2) tap(ctx.s);
  },
  onFlareClick() {
    if (ctx.active) catchFlare(ctx.s);
  },
  onInput() {
    markInput();
  },
});

// ---------- settings ----------
let palette = scenePalette(tokens(colourFor(ctx.s.star.look, ctx.s.starN === 0 ? ctx.s.seed : null), settings.paper));
function applySettings(): void {
  setLang(settings.lang ?? detectLang(null));
  const sysReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  docEl.classList.toggle("reduced", settings.reduced ?? sysReduced);
  docEl.classList.toggle("paper", settings.paper);
  setScientific(settings.sci);
  const tk = tokens(colourFor(ctx.s.star.look, ctx.s.starN === 0 ? ctx.s.seed : null), settings.paper);
  applyTokens(docEl, tk);
  palette = scenePalette(tk);
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", tk.bg);
  audio.setVolumes(settings.fx, settings.music, settings.muted);
  saveSettings(settings);
  document.title = t("game.title") + (t("game.subtitle") ? " · " + t("game.subtitle") : "");
  document.querySelector('meta[name="description"]')?.setAttribute("content", t("game.description"));
  ui.relabel();
}

function reducedMotion(): boolean {
  return docEl.classList.contains("reduced");
}
function quality(): SceneView["quality"] {
  if (settings.quality === "low") return "low";
  if (settings.quality === "high") return "high";
  return ctx.layout === "pc" ? "high" : ctx.layout === "tab" ? "medium" : "low";
}

// ---------- saving ----------
function saveNow(): void {
  if (!ctx.active || resetting) return;
  const r = writeSave(serialize(ctx.s));
  ui.setBand("savefail", r === "ok" ? null : t("sys.saveFail"), r === "ok" ? undefined : { label: t("menu.export"), run: () => menu() });
}
setInterval(saveNow, 10_000);

// ---------- menu, stars, travel ----------
function menu(): void {
  if (document.querySelector(".modal-back")) return;
  openMenu(ctx, {
    onImport(s) {
      ctx.s = s;
      writeSave(serialize(s));
      resetting = true;
      location.reload();
    },
    onReset() {
      resetting = true;
      clearSave();
      location.reload();
    },
    openStars,
    markExported() {
      local.lastExport = Date.now();
      saveLocal(local);
      ui.setBand("export", null);
    },
  });
}

function openStars(): void {
  if (ctx.layout !== "pc") {
    ctx.setTab("stars");
    return;
  }
  const holder = h("div");
  holder.append(ui.stars.el);
  openModal(holder, { wide: true, label: t("stars.title"), onClose: () => ui.stars.el.remove() });
  ui.stars.refresh();
}

function travel(card?: CardId): void {
  const ns = prestige(ctx.s, card);
  if (!ns) return;
  ctx.s = ns;
  stepper.acc = 0;
  applySettings();
  ui.rebuildAll();
  ctx.scene.event({ type: "phaseChanged", phase: ns.phase as 1 });
  saveNow();
  // export reminder after every star (iOS deletes storage after 7 days without a visit)
  ui.setBand("export", t("sys.exportReminder"), { label: t("menu.export"), run: () => menu() });
}

// ---------- input bookkeeping ----------
let lastInputMs = performance.now();
let idle = false;
function markInput(): void {
  lastInputMs = performance.now();
  if (ctx.active) noteInput(ctx.s);
  if (idle) {
    idle = false;
    ctx.scene.setIdle(false);
  }
}
for (const ev of ["pointerdown", "keydown", "wheel"]) document.addEventListener(ev, () => markInput(), { passive: true, capture: true });
document.addEventListener("pointerdown", () => audio.unlock(), { once: false, passive: true });
document.addEventListener("keydown", (e) => {
  audio.unlock();
  ui.keyboard(e);
});
// keep the Space key from scrolling, double-tap zoom etc. is handled by CSS (touch-action)
addEventListener("resize", () => ui.layout());

// ---------- loop ----------
const stepper = new Stepper();
let speed = 1;
let lastFrame = performance.now();
let lastUi = 0;
let catchingUp = false;
let view: SceneView | null = null;

function frame(now: number): void {
  requestAnimationFrame(frame);
  let dt = now - lastFrame;
  lastFrame = now;
  if (dt < 0) dt = 0;
  const s = ctx.s;
  if (ctx.active && !catchingUp) {
    if (dt > 1500 && speed === 1) {
      // lost frames (background, sleep): recompute like an absence
      const sec = dt / 1000;
      if (sec >= 60) beginAbsence(sec);
      else startOffline(s, sec).runAll();
    } else stepper.advance(s, Math.min(dt, 250) * speed, Math.max(50, Math.ceil(speed * 3)));
    const ev = drainEvents(ctx.s);
    if (ev.length) ui.events(ev);
  }
  if (!idle && now - lastInputMs > 20_000) {
    idle = true;
    ctx.scene.setIdle(true);
  }
  view = sceneView(ctx.s, { palette, paper: settings.paper, reducedMotion: reducedMotion(), quality: quality() });
  (ui as unknown as { view: SceneView }).view = view;
  ctx.scene.frame(view, now);
  // the drone follows the brightness of the sun
  if (now - lastUi > 100) {
    lastUi = now;
    ui.update();
    const cov = ctx.s.phase >= 5 ? ctx.s.swarms.reduce((a, w) => a + w.A, 0) / ctx.s.swarms.reduce((a, w) => a + w.target, 0) : 0;
    audio.setBrightness(ctx.s.done ? 0 : ctx.s.finalAct ? 1 - cov : 1);
  }
}

function beginAbsence(sec: number): void {
  catchingUp = true;
  const job = startOffline(ctx.s, sec);
  openWelcome(ctx, job, sec, () => {
    job.runAll();
    drainEvents(ctx.s);
    catchingUp = false;
    lastFrame = performance.now();
    ui.rebuildAll();
    saveNow();
  });
}

// ---------- visibility, page hide ----------
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    saveNow();
    audio.suspend();
  } else {
    audio.resume();
    lastFrame = performance.now() - Math.max(0, Date.now() - hiddenAt);
  }
});
addEventListener("pagehide", () => saveNow());

// ---------- start ----------
function start(): void {
  ctx.active = true;
  requestPersist();
  // absence since the last save
  if (hadSave && savedAt > 0) {
    const away = (Date.now() - savedAt) / 1000;
    if (away >= 60) beginAbsence(away);
    else if (away > 0) startOffline(ctx.s, away).runAll();
  }
  drainEvents(ctx.s);
  lastFrame = performance.now();
  ui.rebuildAll();
  // iOS: storage is deleted after 7 days without a visit; Home Screen apps have their own storage
  // Never in the very first session (no pop-ups while learning, UI review 1): only on a later visit, from phase 2 on.
  if (isIOS && !standalone && !local.iosHintShown && hadSave) {
    setTimeout(() => {
      if (ctx.s.meta.totals.playTime < 600 || (ctx.s.phase < 2 && ctx.s.meta.starsDone === 0)) return;
      local.iosHintShown = true;
      saveLocal(local);
      ui.setBand("ios", t("sys.iosHint"), {
        label: t("sys.iosHintCopy"),
        run: async () => {
          try {
            await navigator.clipboard.writeText(await exportText(ctx.s));
            ctx.toast(t("toast.copied"));
            local.lastExport = Date.now();
            saveLocal(local);
          } catch {
            menu();
          }
        },
      });
    }, 30_000);
  }
  const fiveDays = 5 * 86400_000;
  if (hadSave && Date.now() - local.firstSeen > fiveDays && Date.now() - local.lastExport > fiveDays)
    ui.setBand("export", t("sys.exportReminder"), { label: t("menu.export"), run: () => menu() });
}

applySettings();
requestAnimationFrame(frame);

function lockAndStart(): void {
  let blockedModal: { close(): void } | null = null;
  const lock = acquireTabLock(
    () => {
      blockedModal?.close();
      if (!ctx.active) {
        // another tab may have saved meanwhile
        const fresh = loadState();
        if (fresh) ctx.s = fresh;
        start();
      }
    },
    () => {
      blockedModal = openOtherTab(() => void lock.takeOver());
    },
  );
  lock.onLost(() => {
    saveNow();
    ctx.active = false;
    blockedModal = openOtherTab(() => void lock.takeOver());
  });
}

if (!hadSave && isIOS && standalone) {
  openMigrate((s) => {
    if (s) {
      ctx.s = s;
      writeSave(serialize(s));
    }
    applySettings();
    lockAndStart();
  });
} else lockAndStart();

// ---------- debug and test hooks ----------
const w = window as unknown as Record<string, unknown>;
w.__solar = {
  get state() {
    return ctx.s;
  },
  set state(s: GameState) {
    ctx.s = s;
    applySettings();
    ui.rebuildAll();
  },
  setSpeed(x: number) {
    speed = x;
  },
  save: saveNow,
  ctx,
};
if (DEBUG) {
  void import("./debug/panel.ts").then((m) =>
    m.mountDebug({
      get: () => ctx.s,
      set: (s) => {
        ctx.s = s;
        applySettings();
        ui.rebuildAll();
        ctx.scene.event({ type: "phaseChanged", phase: s.phase as 1 });
      },
      setSpeed: (x) => (speed = x),
      speed: () => speed,
      afterJump: () => {
        drainEvents(ctx.s);
        applySettings();
        ui.rebuildAll();
        ctx.scene.event({ type: "phaseChanged", phase: Math.min(5, ctx.s.phase) as 1 });
      },
    }),
  );
}
