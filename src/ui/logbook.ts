// Log book (plan 4.2): a form sheet with columns star, year/T+, voice, entry; ruled lines, newest on top.
// Ines' entries are indented by two characters and signed "– I.", no italics.
import { t } from "../i18n/i18n.ts";
import type { LogLine } from "../story/types.ts";
import { h, clear } from "./dom.ts";
import { clock } from "./format.ts";

export function createLogbook() {
  const title = h("h2", { class: "stencil" });
  const cols = h("div", { class: "lg-cols", "aria-hidden": "true" });
  const list = h("ol", { class: "lg" });
  const empty = h("p", { class: "small" });
  const el = h("section", { class: "panel logbook", id: "p-log" }, h("div", { class: "panel-head" }, title), cols, list, empty);
  let key = "";

  return {
    el,
    render(lines: LogLine[]) {
      title.textContent = t("log.title");
      el.setAttribute("aria-label", t("log.title"));
      cols.textContent = [t("log.star"), t("log.year"), t("log.voice"), t("log.entry")].map((x) => x.toUpperCase()).join("  ·  ");
      const k = lines.length + "|" + (lines[0]?.id ?? "") + "|" + (lines[0]?.text ?? "");
      if (k === key) return;
      key = k;
      clear(list);
      empty.textContent = t("log.empty");
      empty.hidden = lines.length > 0;
      for (const l of lines) {
        const ines = l.voice === "ines" || l.voice === "log";
        const when = l.year ? String(l.year) : "T+" + clock(l.runT);
        const voice = l.tag || t("voice." + l.voice);
        const by = l.readBy ? " / " + t("voice." + l.readBy) : "";
        let text = l.text;
        if (ines && !/– ?I(nes)?\.?$/.test(text.trim())) text += " – I.";
        list.append(
          h(
            "li",
            { class: ines ? "ines" : l.voice === "sys" ? "sys" : "" },
            h("div", { class: "lm" }, h("span", null, l.star ? "★" + l.star : "∞"), h("span", null, when), h("span", null, voice + by)),
            h("div", { class: "lx" }, text),
          ),
        );
      }
    },
  };
}
