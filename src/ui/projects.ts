// Projects and upgrades (03 §5.2): open items with effect in one sentence, queued project on top, done list folded.
import {
  PROJECTS,
  UPGRADES_EARLY,
  UPGRADES_P5,
  UPGRADE,
  buy,
  currentProject,
  projectCost,
  queue,
  upgradeCost,
  type ProjectId,
} from "../core/index.ts";
import { t } from "../i18n/i18n.ts";
import { vibrate } from "../audio/engine.ts";
import type { Ctx } from "./ctx.ts";
import { h, setText, toggle, clear, setAttr } from "./dom.ts";
import { energy, mass } from "./format.ts";
import { waitFor, waitText } from "./buildList.ts";

interface Item {
  id: string;
  kind: "project" | "upgrade";
  costE: number;
  costM: number;
  blockedBy?: string;
}

function openItems(ctx: Ctx): Item[] {
  const s = ctx.s;
  const out: Item[] = [];
  // in the Final Act nothing bought changes the outcome any more (UI review 22)
  if (s.finalAct || s.done) return out;
  const p = currentProject(s);
  if (p) {
    const def = PROJECTS.find((x) => x.id === p)!;
    const c = projectCost(p);
    out.push({ id: p, kind: "project", costE: c.E, costM: c.M, blockedBy: def.requires && !s.owned.includes(def.requires) ? def.requires : undefined });
  }
  for (const u of UPGRADES_EARLY) if (u.phase <= s.phase && !s.owned.includes(u.id)) out.push({ id: u.id, kind: "upgrade", costE: upgradeCost(s, u), costM: u.costM });
  if (s.phase >= 5) {
    let n = 0;
    for (const u of UPGRADES_P5) {
      if (s.owned.includes(u.id)) continue;
      out.push({ id: u.id, kind: "upgrade", costE: upgradeCost(s, u), costM: 0 });
      if (++n >= 3) break;
    }
  }
  // queued first, then by cost
  return out.sort((a, b) => (a.id === s.queued ? -1 : b.id === s.queued ? 1 : 0) || a.costE - b.costE);
}

export function createProjects(ctx: Ctx) {
  const title = h("h2", null, t("proj.title"));
  const count = h("span", { class: "caps" });
  const rowsEl = h("div", { class: "rows" });
  const doneList = h("ul");
  const doneSum = h("summary");
  const done = h("details", { class: "done" }, doneSum, doneList);
  const empty = h("p", { class: "small" }, t("proj.none"));
  const el = h("section", { class: "panel", id: "p-projects", "aria-label": t("proj.title") }, h("div", { class: "panel-head" }, title, count), rowsEl, empty, done);
  let key: string | null = null;
  let refs: { it: Item; row: HTMLElement; btn: HTMLButtonElement; q: HTMLElement; c: HTMLElement; c2: HTMLElement; tag: HTMLElement; qb?: HTMLButtonElement; sub: HTMLElement; why: HTMLElement }[] = [];
  let doneKey = "";

  function name(id: string) {
    return UPGRADE[id] ? t("u." + id) : t("p." + id);
  }
  function desc(id: string) {
    return UPGRADE[id] ? t("u." + id + ".d") : t("p." + id + ".d");
  }

  function rebuild(items: Item[]) {
    clear(rowsEl);
    refs = [];
    for (const it of items) {
      const tag = h("span", { class: "tag" }, t("goal.queued"));
      const sub = h("div", { class: "sub" }, desc(it.id));
      const q = h("span", { class: "q" });
      const c = h("span", { class: "c" });
      const c2 = h("span", { class: "c" });
      const btn = h("button", { type: "button", class: "buy" }, q, c, c2);
      const actions = h("div", { class: "actions" }, btn);
      let qb: HTMLButtonElement | undefined;
      if (it.kind === "project") {
        qb = h("button", { type: "button", class: "q-btn" });
        qb.addEventListener("click", () => {
          queue(ctx.s, ctx.s.queued === it.id ? null : (it.id as ProjectId));
          update();
          ctx.rerender();
        });
        actions.append(qb);
      }
      btn.addEventListener("click", () => {
        if (!ctx.active) return;
        if (buy(ctx.s, it.id) > 0) {
          ctx.audio.pluck();
          vibrate(8, ctx.settings.vibration);
          ctx.flyFrom(btn);
          ctx.rerender();
        }
      });
      const why = h("div", { class: "blocked" });
      const row = h("div", { class: "row proj-row", "data-id": it.id }, h("div", { class: "info" }, h("div", { class: "name" }, name(it.id), tag), sub, why), actions);
      rowsEl.append(row);
      refs.push({ it, row, btn, q, c, c2, tag, qb, sub, why });
    }
  }

  function update() {
    const s = ctx.s;
    const items = openItems(ctx);
    const k = items.map((i) => i.id).join();
    if (k !== key) {
      key = k;
      rebuild(items);
    }
    setText(count, t("proj.open", { n: items.length }));
    empty.hidden = items.length > 0;
    for (const r of refs) {
      const it = r.it;
      const costE = it.kind === "upgrade" ? upgradeCost(s, UPGRADE[it.id]) : it.costE;
      const blocked = !!it.blockedBy && !s.owned.includes(it.blockedBy);
      const ok = !blocked && s.E >= costE && s.M >= it.costM;
      toggle(r.btn, "off", !ok);
      r.btn.disabled = blocked;
      // the reason a project is locked sits under its name, not inside the narrow button (UI review 6)
      const whyTxt = blocked ? t("goal.needs", { x: t("u." + it.blockedBy) }) : "";
      setText(r.why, whyTxt);
      r.why.hidden = !blocked;
      const wait = waitText(waitFor(s, costE, it.costM));
      setText(r.q, blocked ? "—" : ok ? t("proj.buy") : wait);
      setText(r.c, energy(costE));
      setText(r.c2, it.costM > 0 ? mass(it.costM) : "");
      r.c2.hidden = it.costM <= 0;
      const costTxt = energy(costE) + (it.costM > 0 ? ", " + mass(it.costM) : "");
      setAttr(r.btn, "aria-label", blocked ? t("proj.ariaBlocked", { name: name(it.id), why: whyTxt }) : ok ? t("proj.ariaBuy", { name: name(it.id), cost: costTxt }) : t("proj.ariaWait", { name: name(it.id), t: wait, cost: costTxt }));
      setAttr(r.btn, "aria-disabled", String(!ok));
      r.tag.hidden = s.queued !== it.id;
      if (r.qb) {
        setAttr(r.qb, "aria-pressed", String(s.queued === it.id));
        setText(r.qb, s.queued === it.id ? t("proj.unqueue") : t("proj.queue"));
      }
    }
    const owned = s.owned.filter((id) => UPGRADE[id] || PROJECTS.some((p) => p.id === id));
    const dk = owned.join();
    if (dk !== doneKey) {
      doneKey = dk;
      clear(doneList);
      for (const id of owned) doneList.append(h("li", null, name(id)));
      done.hidden = owned.length === 0;
    }
    setText(doneSum, `${t("proj.done")} · ${owned.length}`);
  }

  return {
    el,
    update,
    /** any open project or upgrade affordable right now (marker on the Projects tab) */
    affordable(): boolean {
      const s = ctx.s;
      return openItems(ctx).some((it) => {
        if (it.blockedBy && !s.owned.includes(it.blockedBy)) return false;
        const cE = it.kind === "upgrade" ? upgradeCost(s, UPGRADE[it.id]) : it.costE;
        return s.E >= cE && s.M >= it.costM;
      });
    },
    relabel() {
      setText(title, t("proj.title"));
      key = null;
      doneKey = "";
      setText(empty, t("proj.none"));
      update();
    },
    /** keyboard P: buy the current project, else queue it */
    buyOrQueue() {
      const s = ctx.s;
      const p = currentProject(s);
      if (!p) return;
      if (buy(s, p) > 0) {
        ctx.audio.pluck();
        ctx.rerender();
      } else {
        queue(s, p);
        ctx.rerender();
      }
    },
    focusRow(id: string) {
      const r = refs.find((x) => x.it.id === id);
      r?.row.scrollIntoView({ block: "nearest" });
      r?.btn.focus({ preventScroll: true });
    },
  };
}
