// Radio line (plan 1.2, 4.2): teleprinter strip at the top of the scene, 34 px, two lines of 16 px.
// Speaker tag in capitals, text typed at 25 ms per character. A tap opens the log. Without a story line it
// shows short system notes (milestones, hints) and otherwise keeps the last line in muted ink.
import { t } from "../i18n/i18n.ts";
import type { ActiveLine, StoryOutput } from "../story/types.ts";
import { h, setText, toggle } from "./dom.ts";

export const CHAR_MS = 25;

interface Shown {
  key: string;
  tag: string;
  text: string;
  at: number;
  until: number;
  kind: "line" | "sys" | "title" | "notice";
}

export function createRadio(onOpenLog: () => void) {
  const tagEl = h("span", { class: "rt" });
  const txtEl = h("span", { class: "rx" });
  const caret = h("i", { class: "rc", "aria-hidden": "true" });
  const body = h("div", { class: "rb" }, tagEl, " ", txtEl, caret);
  const live = h("div", { class: "sr", "aria-live": "polite" });
  const el = h("div", { class: "radio", title: t("ui.radioAria") }, body, live);
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpenLog();
  });
  // keep the scene from seeing taps on the strip
  el.addEventListener("pointerdown", (e) => e.stopPropagation());

  let cur: Shown | null = null;
  let last: Shown | null = null;
  const sysQueue: Shown[] = [];
  let storyLine: ActiveLine | null = null;
  let titleUntil = 0;
  let idleText = "";
  /** the standby note waits a moment, so a fresh game opens with Kiruna, not with a system note */
  const standbyAt = performance.now() + 5000;

  const reduced = () => document.documentElement.classList.contains("reduced");

  function show(s: Shown) {
    cur = s;
    if (s.kind === "line" || s.kind === "sys") last = s;
    setText(live, `${s.tag} ${s.text}`);
  }

  return {
    el,
    /** story output once per frame */
    story(out: StoryOutput | null, now: number) {
      const line = out?.line ?? null;
      if (line && (!storyLine || storyLine.id !== line.id || storyLine.text !== line.text)) {
        storyLine = line;
        if (now >= titleUntil) show({ key: line.id, tag: line.tag, text: line.text, at: line.shownAt, until: line.shownAt + line.ttl, kind: "line" });
      }
      if (!line) storyLine = null;
      const n = out?.logNotice;
      if (n && now - n.since < 3000 && (!cur || cur.kind !== "notice") && now >= titleUntil && !line)
        show({ key: "notice" + n.id, tag: "", text: t("ui.newEntry"), at: now - 99999, until: n.since + 3000, kind: "notice" });
    },
    /** short system note (used while no story line is visible) */
    sys(text: string, now = performance.now()) {
      sysQueue.push({ key: "sys" + text, tag: t("voice.sys"), text, at: now, until: now + 3500 + 30 * text.length, kind: "sys" });
      if (sysQueue.length > 3) sysQueue.shift();
    },
    /** phase title in the stencil face for 3 s (instead of a plaque over the scene) */
    title(text: string, now = performance.now()) {
      titleUntil = now + 3000;
      show({ key: "title" + text, tag: "", text, at: now - 99999, until: titleUntil, kind: "title" });
    },
    /** muted note while nothing else is shown (e.g. the 2D fallback) */
    setIdle(text: string) {
      idleText = text;
    },
    frame(now: number) {
      // what to show now
      if (cur && now > cur.until && cur.kind !== "line") cur = null;
      if (cur && cur.kind === "line" && storyLine && cur.key !== storyLine.id) cur = null;
      if (!cur || (cur.kind === "line" && now > cur.until)) {
        if (storyLine && now <= storyLine.shownAt + storyLine.ttl && now >= titleUntil) {
          if (!cur || cur.key !== storyLine.id) show({ key: storyLine.id, tag: storyLine.tag, text: storyLine.text, at: storyLine.shownAt, until: storyLine.shownAt + storyLine.ttl, kind: "line" });
        } else if (sysQueue.length && now >= titleUntil) {
          const s = sysQueue.shift()!;
          s.at = now;
          s.until = now + 3500 + 30 * s.text.length;
          show(s);
        }
      }
      const s = cur && (cur.kind !== "line" || now <= cur.until) ? cur : null;
      const muted = !s;
      const shown = s ?? last;
      toggle(el, "muted", muted);
      toggle(el, "title", !!s && s.kind === "title");
      toggle(el, "notice", !!s && s.kind === "notice");
      if (!shown) {
        // never an empty strip (e.g. after loading a save): standby note in muted ink
        const text = idleText || (now >= standbyAt ? t("ui.radioStandby") : "");
        setText(tagEl, text ? t("voice.sys") : "");
        setText(txtEl, text);
        caret.hidden = true;
        return;
      }
      if (muted && idleText) {
        setText(tagEl, t("voice.sys"));
        setText(txtEl, idleText);
        caret.hidden = true;
        return;
      }
      const typed = reduced() || muted ? shown.text.length : Math.max(0, Math.floor((now - shown.at) / CHAR_MS));
      setText(tagEl, shown.tag);
      setText(txtEl, shown.text.slice(0, typed));
      caret.hidden = typed >= shown.text.length;
    },
  };
}

export type Radio = ReturnType<typeof createRadio>;
