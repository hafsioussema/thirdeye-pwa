import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { run } from "../scripts/design/check-contrast.mjs";
import { palettes } from "../scripts/design/palettes.mjs";

describe("design tokens", () => {
  it("every colour pair of every direction passes WCAG AA (text 4.5:1, controls/focus 3:1)", () => {
    const failed = run(palettes, { quiet: true }).filter((r: { pass: boolean }) => !r.pass);
    expect(failed.map((f: { direction: string; theme: string; label: string; ratio: number }) => `${f.direction} ${f.theme} ${f.label} ${f.ratio}`)).toEqual([]);
  });

  it("src/styles/tokens.css matches the chosen palette (run `npm run tokens` after changing it)", () => {
    const css = readFileSync("src/styles/tokens.css", "utf8");
    const dir = css.match(/direction (\w) /)![1];
    const p = palettes[dir];
    expect(css).toContain(`--primary: ${p.light.primary};`);
    expect(css).toContain(`--primary: ${p.dark.primary};`);
    expect(css).toContain(`--border-strong: ${p.light.borderStrong};`);
    expect(css).toContain(`--accent: ${p.dark.accent};`);
  });
});
