import { expect, test } from "@playwright/test";
import { colourFor, contrast, deltaE, ENDLESS_COLOURS, tokens } from "../../src/styles/tokens.ts";

// accent text is only used on --bg (plaques on --bg2 switch it to ink, components.css .plaque)
test("text colours reach 4.5:1 for 7 stars and 3 endless colours, dark and paper", async ({}, info) => {
  test.skip(!info.project.name.endsWith("-pc"), "pure computation, once");
  const fails: string[] = [];
  const looks: [string, ReturnType<typeof colourFor>][] = [];
  for (let n = 1; n <= 7; n++) looks.push(["star " + n, colourFor(n, null)]);
  for (let i = 0; i < 3; i++) looks.push(["endless " + i, colourFor(1, i)]);
  for (const [name, c] of looks)
    for (const paper of [false, true]) {
      const tk = tokens(c, paper);
      const pairs: [string, string, string][] = [
        ["fg/bg", tk.fg, tk.bg],
        ["fg/bg2", tk.fg, tk.bg2],
        ["muted/bg", tk.muted, tk.bg],
        ["muted/bg2", tk.muted, tk.bg2],
        ["accentText/bg", tk.accentText, tk.bg],
        ["onAccent/accentFill", tk.onAccent, tk.accentFill],
      ];
      for (const [k, a, b] of pairs) {
        const r = contrast(a, b);
        if (r < 4.5) fails.push(`${name} ${paper ? "paper" : "dark"} ${k} ${r.toFixed(2)}`);
      }
    }
  expect(fails).toEqual([]);
});

// plan 2.4 / 7.3: control borders 3:1, the accent stays distinguishable from the ink (\u0394E >= 40, >= 1.3:1)
test("control borders 3:1, accent vs ink \u0394E 40 and 1.3:1, for 7 stars and 3 endless colours", async ({}, info) => {
  test.skip(!info.project.name.endsWith("-pc"), "pure computation, once");
  expect(ENDLESS_COLOURS.length).toBe(3);
  const fails: string[] = [];
  const looks: [string, ReturnType<typeof colourFor>][] = [];
  for (let n = 1; n <= 7; n++) looks.push(["star " + n, colourFor(n, null)]);
  for (let i = 0; i < 3; i++) looks.push(["endless " + i, colourFor(1, i)]);
  for (const [name, c] of looks)
    for (const paper of [false, true]) {
      const tk = tokens(c, paper);
      const tag = `${name} ${paper ? "paper" : "dark"}`;
      for (const bg of [tk.bg, tk.bg2]) {
        const r = contrast(tk.ctlLine, bg);
        if (r < 3) fails.push(`${tag} ctlLine/${bg} ${r.toFixed(2)}`);
      }
      const dE = deltaE(tk.accent, tk.fg);
      if (dE < 40) fails.push(`${tag} accent/fg \u0394E ${dE.toFixed(1)}`);
      const r = contrast(tk.accent, tk.fg);
      if (r < 1.3) fails.push(`${tag} accent/fg ${r.toFixed(2)}`);
    }
  expect(fails).toEqual([]);
});
