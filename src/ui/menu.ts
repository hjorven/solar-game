// Menu with settings, save export/import, reset (03 §5.6), welcome-back summary (§5.4), iOS move dialog.
import { exportText, importText, goal, type GameState, type OfflineJob } from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText } from "./dom.ts";
import { openModal, type Modal } from "./app.ts";
import { area, dur, energy, mass } from "./format.ts";
import { runtime, setSkipIntro, skipIntro } from "./runtime.ts";
import type { Phase } from "../render/types.ts";

function seg<T extends string>(opts: [T, string][], cur: T, onPick: (v: T) => void, label: string): HTMLElement {
  const el = h("div", { class: "seg", role: "group", "aria-label": label });
  const btns = opts.map(([v, l]) => {
    const b = h("button", { type: "button", "aria-pressed": String(v === cur) }, l);
    b.addEventListener("click", () => {
      btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      onPick(v);
    });
    el.append(b);
    return b;
  });
  return el;
}

function row(label: string, control: HTMLElement, id?: string): HTMLElement {
  if (id) control.id = id;
  return h("div", { class: "set-row" }, h("label", id ? { for: id } : null, label), control);
}

/** earlier boards of this star (zoom back to the satellite, station, ...); shown from phase 2 on */
function boardList(ctx: Ctx, close: () => void): HTMLElement | "" {
  const max = Math.min(5, ctx.s.phase);
  if (max < 2) return "";
  const list = h("div", { class: "btn-row boards", role: "group", "aria-label": t("a11y.boards") });
  for (let p = 1; p <= max; p++) {
    const b = h("button", { type: "button", class: "btn", "aria-pressed": String(ctx.scene.board() === p) }, `${p} · ${t("phase." + p)}`);
    b.addEventListener("click", () => {
      ctx.scene.showBoard(p as Phase);
      close();
    });
    list.append(b);
  }
  return h("div", null, h("h3", null, t("a11y.boards")), list);
}

export function openMenu(ctx: Ctx, actions: { onImport: (s: GameState) => void; onReset: () => void; openStars: () => void; markExported: () => void }): Modal {
  const st = ctx.settings;
  const apply = () => ctx.applySettings();
  const vol = (v: number, set: (x: number) => void, label: string) => {
    const r = h("input", { type: "range", class: "range", min: 0, max: 100, step: 5, value: Math.round(v * 100), "aria-label": label }) as HTMLInputElement;
    r.addEventListener("input", () => {
      set(Number(r.value) / 100);
      ctx.audio.unlock();
      apply();
    });
    return r;
  };
  const boards = () => boardList(ctx, () => m.close());
  const sysReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reducedNow = st.reduced ?? sysReduced;
  const content = h(
    "div",
    null,
    h("h2", null, t("menu.title")),
    boards(),
    h("h3", null, t("menu.settings")),
    row(t("menu.language"), seg([["en", "English"], ["de", "Deutsch"]], (st.lang ?? (document.documentElement.lang as "en" | "de")) || "en", (v) => ((st.lang = v), apply()), t("menu.language"))),
    row(t("hud.sound"), seg([["on", t("menu.on")], ["off", t("menu.off")]], st.muted ? "off" : "on", (v) => ((st.muted = v === "off"), ctx.audio.unlock(), apply()), t("hud.sound")), "set-sound"),
    row(t("menu.effects"), vol(st.fx, (x) => (st.fx = x), t("menu.effects")), "set-fx"),
    row(t("menu.music"), vol(st.music, (x) => (st.music = x), t("menu.music")), "set-music"),
    "vibrate" in navigator ? row(t("menu.vibration"), seg([["on", t("menu.on")], ["off", t("menu.off")]], st.vibration ? "on" : "off", (v) => ((st.vibration = v === "on"), apply()), t("menu.vibration"))) : "",
    row(t("menu.reduced"), seg([["on", t("menu.on")], ["off", t("menu.off")]], reducedNow ? "on" : "off", (v) => ((st.reduced = v === "on"), apply()), t("menu.reduced"))),
    row(t("menu.quality"), seg([["auto", t("menu.quality.auto")], ["low", t("menu.quality.low")], ["high", t("menu.quality.high")]], st.quality, (v) => ((st.quality = v), apply()), t("menu.quality"))),
    row(t("menu.mode"), seg([["dark", t("menu.mode.dark")], ["paper", t("menu.mode.paper")]], st.paper ? "paper" : "dark", (v) => ((st.paper = v === "paper"), apply()), t("menu.mode"))),
    row(t("menu.numbers"), seg([["si", t("menu.numbers.si")], ["sci", t("menu.numbers.sci")]], st.sci ? "sci" : "si", (v) => ((st.sci = v === "sci"), apply()), t("menu.numbers"))),
  );
  content.append(row(t("menu.skipIntro"), seg([["on", t("menu.on")], ["off", t("menu.off")]], skipIntro() ? "on" : "off", (v) => setSkipIntro(v === "on"), t("menu.skipIntro"))));
  const starsBtn = h("button", { type: "button", class: "btn" }, t("menu.stats"));
  starsBtn.addEventListener("click", () => {
    m.close();
    actions.openStars();
  });
  const techBtn = h("button", { type: "button", class: "btn" }, t("menu.techInfo"));
  techBtn.addEventListener("click", () => {
    m.close();
    runtime.openTechInfo?.();
  });
  content.append(h("div", { class: "btn-row" }, starsBtn, techBtn));
  if (!ctx.touch) content.append(h("p", { class: "small" }, t("menu.keys")));

  // export
  const exp = h("textarea", { readonly: true, "aria-label": t("menu.export"), rows: 3 }) as HTMLTextAreaElement;
  const copy = h("button", { type: "button", class: "btn primary" }, t("menu.copy"));
  const dl = h("button", { type: "button", class: "btn" }, t("menu.download"));
  void exportText(ctx.s).then((txt) => (exp.value = txt));
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(exp.value);
    } catch {
      exp.select();
      document.execCommand?.("copy");
    }
    actions.markExported();
    ctx.toast(t("toast.copied"));
  });
  dl.addEventListener("click", () => {
    const blob = new Blob([exp.value], { type: "text/plain" });
    const a = h("a", { href: URL.createObjectURL(blob), download: `solar-sails-${new Date().toISOString().slice(0, 10)}.txt` });
    document.body.append(a);
    a.click();
    a.remove();
    actions.markExported();
  });
  // import
  const imp = h("textarea", { placeholder: t("menu.importPaste"), "aria-label": t("menu.import"), rows: 3 }) as HTMLTextAreaElement;
  const file = h("input", { type: "file", accept: ".txt,text/plain", hidden: true }) as HTMLInputElement;
  const fileBtn = h("button", { type: "button", class: "btn" }, t("menu.importFile"));
  const load = h("button", { type: "button", class: "btn" }, t("menu.importDo"));
  const impMsg = h("p", { class: "small", role: "status" });
  fileBtn.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    if (f) imp.value = (await f.text()).trim();
  });
  const where = (x: GameState) => (x.phase >= 5 ? t("save.whereRing", { n: x.starN || "∞", r: Math.min(12, x.swarms[0].closed + 1) }) : t("save.where", { n: x.starN || "∞", p: x.phase }));
  const confirmBox = h("div", { class: "band" });
  confirmBox.hidden = true;
  load.addEventListener("click", async () => {
    let r: Awaited<ReturnType<typeof importText>>;
    try {
      r = await importText(imp.value.trim());
    } catch {
      setText(impMsg, t("menu.importBad"));
      return;
    }
    const done = () => {
      actions.onImport(r.state);
      m.close();
      ctx.toast(t("menu.importOk"));
    };
    // a running game with progress: ask first and compare both states (UI review 14)
    const cur = ctx.s;
    if (cur.meta.starsDone === 0 && cur.phase === 1 && cur.run.purchases < 5) return done();
    confirmBox.replaceChildren();
    const yes = h("button", { type: "button", class: "btn primary" }, t("menu.importYes"));
    const no = h("button", { type: "button", class: "btn" }, t("menu.importNo"));
    yes.addEventListener("click", done);
    no.addEventListener("click", () => (confirmBox.hidden = true));
    confirmBox.append(h("p", null, t("menu.importConfirm", { cur: where(cur), imp: where(r.state) })), h("div", { class: "btn-row" }, yes, no));
    confirmBox.hidden = false;
    yes.focus();
  });
  // reset with two confirmations + typing RESET
  const reset = h("button", { type: "button", class: "btn" }, t("menu.reset"));
  const resetBox = h("div");
  resetBox.hidden = true;
  const word = h("input", { type: "text", "aria-label": t("menu.reset2"), autocomplete: "off", autocapitalize: "characters", spellcheck: "false" }) as HTMLInputElement;
  const doReset = h("button", { type: "button", class: "btn", disabled: true }, t("menu.resetDo"));
  const cancel = h("button", { type: "button", class: "btn" }, t("menu.cancel"));
  resetBox.append(h("p", null, t("menu.reset1")), h("p", { class: "small" }, t("menu.reset2")), word, h("div", { class: "btn-row" }, doReset, cancel));
  reset.addEventListener("click", () => {
    resetBox.hidden = false;
    reset.hidden = true;
    word.focus();
  });
  cancel.addEventListener("click", () => {
    resetBox.hidden = true;
    reset.hidden = false;
    word.value = "";
  });
  word.addEventListener("input", () => (doReset.disabled = word.value.trim() !== "RESET"));
  doReset.addEventListener("click", () => {
    if (word.value.trim() !== "RESET") return;
    m.close();
    actions.onReset();
  });

  content.append(
    h("h3", null, t("menu.save")),
    h("p", { class: "small" }, t("menu.export")),
    exp,
    h("div", { class: "btn-row" }, copy, dl),
    h("p", { class: "small", style: "margin-top:16px" }, t("menu.import")),
    imp,
    file,
    h("div", { class: "btn-row" }, fileBtn, load),
    impMsg,
    confirmBox,
    h("div", { class: "btn-row", style: "margin-top:20px" }, reset),
    resetBox,
    h("p", { class: "small", style: "margin-top:20px" }, t("menu.about")),
  );
  const m = openModal(content, { label: t("menu.title") });
  return m;
}

/** "Welcome back": catch up in slices with a progress bar, then lines run in one by one (250 ms). */
export function openWelcome(ctx: Ctx, job: OfflineJob, awayS: number, onDone: () => void): void {
  const prog = h("i", { style: "width:0%" });
  const status = h("p", { class: "small", role: "status" }, t("welcome.computing"));
  const list = h("ul", { class: "welcome-lines" });
  const ok = h("button", { type: "button", class: "btn primary" }, t("welcome.ok"));
  const content = h("div", null, h("h2", null, t("welcome.title")), h("div", { class: "progress" }, prog), status, list, h("div", { class: "btn-row" }, ok));
  let all = false;
  const lines: string[] = [];
  const m = openModal(content, { label: t("welcome.title"), onClose: () => onDone() });
  ok.addEventListener("click", () => m.close());
  content.addEventListener("click", (e) => {
    if (e.target !== ok) all = true;
  });
  const step = () => {
    if (!job.finished) {
      job.step(8);
      prog.style.width = (job.done / Math.max(1, job.total)) * 100 + "%";
      requestAnimationFrame(step);
      return;
    }
    prog.style.width = "100%";
    status.hidden = true;
    const sm = job.summary();
    lines.push(t("welcome.away", { t: dur(awayS) }) + (sm.capped ? " " + t("welcome.capped", { t: dur(sm.seconds) }) : ""));
    lines.push(t("welcome.energy", { v: energy(Math.max(0, sm.dE)) }));
    if (sm.dM > 0) lines.push(t("welcome.mass", { v: mass(sm.dM) }));
    if (sm.dArea > 0) lines.push(t("welcome.sails", { v: area(sm.dArea) }));
    const bought = [...sm.projects.map((p) => t("p." + p)), ...sm.upgrades.map((u) => t("u." + u))];
    if (bought.length) lines.push(t("welcome.projects", { list: bought.slice(0, 6).join(", ") + (bought.length > 6 ? " …" : "") }));
    if (sm.purchases > 0) lines.push(t("welcome.buildings", { n: sm.purchases }));
    if (sm.rings > 0) lines.push(t("welcome.rings", { n: sm.rings }));
    if (sm.throttled) lines.push(t("welcome.throttled"));
    if (sm.heldAt11) lines.push(t("welcome.held"));
    const g = goal(ctx.s);
    const gtxt = g.kind === "project" ? t("p." + g.id) : g.kind === "ring" ? t("goal.ringUnknown", { n: g.ring || 12 }) : g.kind === "finalAct" ? t("ach.finalAct") : t("goal.travel");
    lines.push(t("welcome.next", { goal: gtxt }));
    let i = 0;
    const add = () => {
      if (i >= lines.length) return;
      if (all) {
        while (i < lines.length) list.append(h("li", null, lines[i++]));
        return;
      }
      list.append(h("li", null, lines[i++]));
      setTimeout(add, 250);
    };
    add();
    ok.focus();
  };
  requestAnimationFrame(step);
}

/** iOS Home Screen app without a save: offer to continue from Safari (separate storage) */
export function openMigrate(onPick: (s: GameState | null) => void): void {
  const ta = h("textarea", { placeholder: t("menu.importPaste"), "aria-label": t("menu.importPaste"), rows: 4 }) as HTMLTextAreaElement;
  const go = h("button", { type: "button", class: "btn primary" }, t("sys.migrateDo"));
  const fresh = h("button", { type: "button", class: "btn" }, t("sys.migrateNew"));
  const msg = h("p", { class: "small", role: "status" });
  const content = h("div", null, h("h2", null, t("sys.migrateTitle")), h("p", null, t("sys.migrateText")), ta, msg, h("div", { class: "btn-row" }, go, fresh));
  let picked = false;
  const m = openModal(content, { closable: false, label: t("sys.migrateTitle") });
  go.addEventListener("click", async () => {
    try {
      const r = await importText(ta.value.trim());
      picked = true;
      m.close();
      onPick(r.state);
    } catch {
      setText(msg, t("menu.importBad"));
    }
  });
  fresh.addEventListener("click", () => {
    if (picked) return;
    m.close();
    onPick(null);
  });
}

export function openOtherTab(onPlayHere: () => void): Modal {
  const b = h("button", { type: "button", class: "btn primary" }, t("sys.playHere"));
  const m = openModal(h("div", null, h("h2", null, t("sys.otherTab")), h("div", { class: "btn-row" }, b)), { closable: false, label: t("sys.otherTab") });
  b.addEventListener("click", () => {
    m.close();
    onPlayHere();
  });
  return m;
}
