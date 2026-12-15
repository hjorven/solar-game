import { expect, test } from "@playwright/test";
import { colourFor, contrast, tokens } from "../../src/styles/tokens.ts";

// accent text is only used on --bg (plaques on --bg2 switch it to ink, components.css .plaque)
test("text colours reach 4.5:1 for 7 stars and 5 endless colours, dark and paper", async ({}, info) => {
  test.skip(info.project.name !== "pc", "pure computation, once");
  const fails: string[] = [];
  const looks: [string, ReturnType<typeof colourFor>][] = [];
  for (let n = 1; n <= 7; n++) looks.push(["star " + n, colourFor(n, null)]);
  for (let i = 0; i < 5; i++) looks.push(["endless " + i, colourFor(1, i)]);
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
