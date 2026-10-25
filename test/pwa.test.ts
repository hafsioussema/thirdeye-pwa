import { runInNewContext } from 'node:vm';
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
  it("reopens saved plans through the cached shell without caching business APIs", async () => {
    const listeners: Record<string, (event: { request: Request; respondWith: (response: Promise<Response>) => void }) => void> = {};
    const shell = new Response('offline viewer');
    runInNewContext(readFileSync(pub('sw.js'), 'utf8'), {
      self: { location: { origin: 'https://example.test' }, addEventListener: (name: string, callback: typeof listeners[string]) => { listeners[name] = callback; } },
      URL, Response,
      fetch: () => Promise.reject(new Error('offline')),
      caches: { match: async (path: string) => path === '/offline/plans' ? shell : undefined },
    });
    const navigate = async (path: string) => {
      let response: Promise<Response> | undefined;
      listeners.fetch({ request: { url: `https://example.test${path}`, method: 'GET', mode: 'navigate' } as Request, respondWith: result => { response = result; } });
      return response;
    };
    const redirect = await navigate('/app/espaces/atelier');
    expect(redirect?.headers.get('location')).toBe('https://example.test/offline/plans');
    expect(await (await navigate('/offline/plans'))?.text()).toBe('offline viewer');
    expect(await navigate('/api/stores/mine/layout')).toBeUndefined();
  });

});
