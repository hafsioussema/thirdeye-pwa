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
    expect(m.start_url).toBeTruthy();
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

  it("has a service worker that never caches the API and keeps only the agent's offline pages", () => {
    const sw = readFileSync(pub("sw.js"), "utf8");
    expect(sw).toContain('startsWith("/api/")');
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).not.toMatch(/cache\.put\([^)]*navigate/);
    // Page HTML only for the read-only agent pages, and deleted at logout.
    const pages = sw.match(/OFFLINE_PAGES = \[([^\]]*)\]/)?.[1] ?? "";
    expect(pages.split(",").map((p) => p.trim().replace(/"/g, ""))).toEqual(["/app/missions/disponibles", "/app/mes-candidatures", "/app/profil"]);
    expect(sw).toContain('"clear-user-data"');
    expect(readFileSync(join(process.cwd(), "src/components/app/app-shell.tsx"), "utf8")).toContain("clearOfflineData()");
    expect(existsSync(join(process.cwd(), "src/app/offline/page.tsx"))).toBe(true);
  });

  it("caches production build files, whatever their hash looks like", () => {
    const sw = readFileSync(pub("sw.js"), "utf8");
    const isImmutable = new Function(`${sw.match(/function isImmutable[\s\S]*?\n}/)![0]}; return isImmutable;`)() as (p: string) => boolean;
    expect(isImmutable("/_next/static/chunks/0-i6gxzfvo7jm.js")).toBe(true);
    expect(isImmutable("/_next/static/chunks/04k07uiory409.css")).toBe(true);
    expect(isImmutable("/_next/static/media/figtree.0a1b2c3d.woff2")).toBe(true);
    expect(isImmutable("/_next/static/chunks/%5Bturbopack%5D_browser_dev_hmr-client_0a1b.js")).toBe(false);
    expect(isImmutable("/app/profil")).toBe(false);
  });
});
