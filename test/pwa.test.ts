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

  it("has a service worker that never caches the API and keeps only the agent's offline pages", () => {
    const sw = readFileSync(pub("sw.js"), "utf8");
    expect(sw).toContain('startsWith("/api/")');
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).not.toMatch(/cache\.put\([^)]*navigate/);
    // Page HTML only for the read-only agent pages, and deleted at logout.
    const pages = sw.match(/OFFLINE_PAGES = \[([^\]]*)\]/)?.[1] ?? "";
    expect(pages.split(",").map((p) => p.trim().replace(/"/g, ""))).toEqual(["/app/missions/disponibles", "/app/mes-candidatures", "/app/profil", "/app/missions", "/app/rapports"]);
    expect(sw).toContain('"clear-user-data"');
    // Logout (the one signOut, used by every logout button) removes the saved pages.
    expect(readFileSync(join(process.cwd(), "src/components/app/sign-out.ts"), "utf8")).toContain("clearOfflineData()");
    expect(readFileSync(join(process.cwd(), "src/components/app/app-shell.tsx"), "utf8")).toContain("signOut()");
    expect(existsSync(join(process.cwd(), "src/app/offline/page.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src/app/offline/logistique/page.tsx"))).toBe(true);
    expect(sw).toContain('const OFFLINE_LOGISTICS = "/offline/logistique"');
    expect(sw).toContain('const LINK_PAGES = ["/livraison", "/reception", "/comptage"]');
    expect(existsSync(join(process.cwd(), "src/app/comptage/offline/page.tsx"))).toBe(true);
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

  it('offline, sends each kind of page to its copy: saved agent pages, driver and reception links, the rest to the offline screen', async () => {
    const listeners: Record<string, (event: { request: Request; respondWith: (response: Promise<Response>) => void }) => void> = {};
    const copies: Record<string, string> = { '/offline': 'offline screen', '/reception/offline': 'reception copy', '/livraison/offline': 'driver copy', '/comptage/offline': 'count copy', '/app/profil': 'saved profile' };
    runInNewContext(readFileSync(pub('sw.js'), 'utf8'), {
      self: { location: { origin: 'https://example.test' }, addEventListener: (name: string, callback: typeof listeners[string]) => { listeners[name] = callback; } },
      URL, Response,
      fetch: () => Promise.reject(new Error('offline')),
      caches: { match: async (path: string) => (copies[path] ? new Response(copies[path]) : undefined) },
    });
    const open = (path: string) => new Promise<Response>((resolve) => {
      listeners.fetch({ request: { url: `https://example.test${path}`, method: 'GET', mode: 'navigate' } as Request, respondWith: (r) => { void r.then(resolve); } });
    });
    expect((await open('/reception/abc.def')).headers.get('location')).toBe('https://example.test/reception/offline?t=abc.def');
    expect((await open('/livraison/abc.def')).headers.get('location')).toBe('https://example.test/livraison/offline?t=abc.def');
    expect((await open('/comptage/abc.def')).headers.get('location')).toBe('https://example.test/comptage/offline?t=abc.def');
    expect(await (await open('/reception/offline')).text()).toBe('reception copy');
    expect(await (await open('/app/profil')).text()).toBe('saved profile');
    expect(await (await open('/app/reservations')).text()).toBe('offline screen');
  });

  // The worker runs under the policy served with sw.js: a host missing here is a map that never loads.
  it('lets the worker reach every host it fetches', () => {
    const origin = readFileSync(pub('sw.js'), 'utf8').match(/TILE_ORIGIN = "([^"]+)"/)?.[1];
    expect(origin).toBeTruthy();
    expect(readFileSync(join(process.cwd(), 'next.config.ts'), 'utf8')).toMatch(new RegExp(`connect-src[^"]*${origin}`));
  });

  // A service worker whose install throws is thrown away by the browser: nothing offline works, and no test page shows it.
  it('installs: the offline pages and the files they name are kept', async () => {
    const stores = new Map<string, Map<string, string>>();
    const fake = (name: string) => {
      const store = stores.get(name) ?? new Map<string, string>();
      stores.set(name, store);
      const html = (path: string) => `<script src="/_next/static/chunks${path.replaceAll('/', '-')}.js"></script>`;
      return {
        add: async (path: string) => { store.set(path, html(path)); },
        addAll: async (paths: string[]) => { for (const path of paths) store.set(path, html(path)); },
        match: async (path: string) => new Response(store.get(path)),
      };
    };
    const listeners: Record<string, (event: { waitUntil: (p: Promise<unknown>) => void }) => void> = {};
    let done: Promise<unknown> = Promise.resolve();
    runInNewContext(readFileSync(pub('sw.js'), 'utf8'), {
      self: { location: { origin: 'https://example.test' }, addEventListener: (name: string, callback: typeof listeners[string]) => { listeners[name] = callback; }, skipWaiting: async () => {} },
      URL, Response, fetch: () => Promise.reject(new Error('offline')),
      caches: { open: async (name: string) => fake(name) },
    });
    listeners.install({ waitUntil: (p) => { done = p; } });
    await done;
    const [shell, assets] = [...stores.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, store]) => store);
    expect([...shell.keys()]).toEqual(expect.arrayContaining(['/offline', '/offline/plans', '/offline/logistique', '/offline/campagnes', '/livraison/offline', '/reception/offline', '/comptage/offline']));
    expect([...assets.keys()].some((path) => path.includes('-offline-logistique'))).toBe(true);
  });

});
