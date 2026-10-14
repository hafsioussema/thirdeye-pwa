import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Visible copy rule (docs/design/01-direction.md): no em or en dashes as punctuation. Use a colon, a comma or a hyphen.
describe("French copy", () => {
  it("contains no em or en dashes", () => {
    const raw = readFileSync("messages/fr.json", "utf8");
    expect(raw.match(/[—–]/g)).toBeNull();
  });

  it("keeps every translation non-empty", () => {
    const walk = (o: unknown, path = ""): string[] =>
      typeof o === "string" ? (o.trim() ? [] : [path]) : Array.isArray(o) ? o.flatMap((v, i) => walk(v, `${path}[${i}]`)) : Object.entries(o as object).flatMap(([k, v]) => walk(v, `${path}.${k}`));
    expect(walk(JSON.parse(readFileSync("messages/fr.json", "utf8")))).toEqual([]);
  });
});
