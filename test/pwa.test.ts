import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

const pub = (p: string) => join(process.cwd(), "public", p);

describe("PWA", () => {
  const m = manifest();

  it("has an installable manifest", () => {
    expect(m.name).toBeTruthy();
    expect(m.short_name).toBeTruthy();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toMatch(/^\/app/); // opens signed in, not on the public landing page
    expect(m.scope).toBe("/");
    const icons = m.icons ?? [];
    expect(icons.some((i) => i.sizes === "192x192" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
  });

  it("ships every icon the manifest points to", () => {
    for (const i of m.icons ?? []) expect(existsSync(pub(i.src)), i.src).toBe(true);
    expect(existsSync(pub("icons/apple-touch-icon.png"))).toBe(true);
  });

  it("has a service worker that never touches the API or page HTML", () => {
    const sw = readFileSync(pub("sw.js"), "utf8");
    expect(sw).toContain('startsWith("/api/")');
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).not.toMatch(/cache\.put\([^)]*navigate/);
    expect(existsSync(join(process.cwd(), "src/app/offline/page.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src/app/offline/logistique/page.tsx"))).toBe(true);
    expect(sw).toContain('const OFFLINE_LOGISTICS = "/offline/logistique"');
    expect(sw).toContain('const LINK_PAGES = ["/livraison", "/reception"]');
  });
});
