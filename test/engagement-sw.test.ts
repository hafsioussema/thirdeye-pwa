import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// Integration: runs the REAL public/sw.js in a simulated service-worker scope and fires its events. This is the check that
// would have caught the install failure (a call to a function that did not exist), which silently disabled offline mode
// for the whole app: if `install` rejects, the worker never activates.
type Listener = (event: Record<string, unknown>) => void;
const ORIGIN = 'http://localhost:3000';
const PAGES = ['/offline', '/offline/plans', '/offline/logistique', '/offline/campagnes', '/offline/engagement', '/livraison/offline', '/reception/offline'];

function boot(opts: { offline?: boolean; missing?: string[]; respond?: (path: string) => Promise<Response> | undefined } = {}) {
  const listeners: Record<string, Listener> = {};
  const stores = new Map<string, Map<string, Response>>();
  const key = (r: string | Request) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
  const cacheApi = {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        async add(r: string) { const res = await sandbox.fetch(r); if (!res.ok) throw new Error(`bad ${r}`); store.set(key(r), res); },
        async addAll(list: string[]) { for (const r of list) await this.add(r); },
        async match(r: string | Request) { return store.get(key(r))?.clone(); },
        async put(r: string | Request, res: Response) { store.set(key(r), res); },
        async keys() { return [...store.keys()].map((k) => new Request(ORIGIN + k)); },
        async delete(r: string | Request) { return store.delete(key(r)); },
      };
    },
    async keys() { return [...stores.keys()]; },
    async delete(name: string) { return stores.delete(name); },
    async match(r: string | Request) { for (const s of stores.values()) { const hit = s.get(key(r)); if (hit) return hit.clone(); } return undefined; },
  };
  const sandbox: Record<string, unknown> & { fetch: (r: string | Request) => Promise<Response> } = {
    // A page body names one build file, like a real Next page does.
    fetch: async (r) => {
      if (opts.offline) throw new TypeError('network down');
      const p = key(r);
      const response = opts.respond?.(p);
      if (response) return response;
      if (opts.missing?.includes(p)) return new Response('not found', { status: 404 });
      if (PAGES.includes(p)) return new Response('<html><script src="/_next/static/chunks/app.js"></script></html>', { status: 200 });
      return new Response('x', { status: 200 });
    },
    caches: cacheApi,
    self: { addEventListener: (type: string, fn: Listener) => { listeners[type] = fn; }, skipWaiting: () => Promise.resolve(), clients: { claim: () => Promise.resolve() }, location: { origin: ORIGIN } },
    URL, Response, Request, Promise, Set, Math, Date, console,
  };
  sandbox.self = Object.assign(sandbox.self as object, { fetch: sandbox.fetch });
  vm.runInNewContext(readFileSync(process.env.SW_PATH ?? 'public/sw.js', 'utf8'), sandbox);
  const fire = async (type: string, event: Record<string, unknown> = {}) => {
    let waited: Promise<unknown> = Promise.resolve();
    listeners[type]({ ...event, waitUntil: (p: Promise<unknown>) => { waited = p; } });
    await waited;
  };
  const navigate = async (path: string) => {
    let answer: Promise<Response> | undefined;
    await fire('fetch', { request: { method: 'GET', mode: 'navigate', url: ORIGIN + path }, respondWith: (r: Promise<Response>) => { answer = r; } });
    return answer!;
  };
  return { listeners, stores, fire, navigate };
}

describe('service worker', () => {
  it('installs: it must not throw while precaching (otherwise nothing works offline)', async () => {
    const sw = boot();
    await expect(sw.fire('install')).resolves.not.toThrow();
    const shell = [...sw.stores.entries()].find(([name]) => name.startsWith('thirdeye-shell-'))![1];
    for (const p of ['/offline', '/offline/plans', '/offline/engagement']) expect(shell.has(p), `${p} should be kept`).toBe(true);
    const statics = [...sw.stores.entries()].find(([name]) => name.startsWith('thirdeye-static-'))![1];
    expect(statics.has('/_next/static/chunks/app.js')).toBe(true); // the page's build files are kept too
    await expect(sw.fire('activate')).resolves.not.toThrow();
  });

  it('survives an optional page that the server cannot give at install', async () => {
    // /offline/engagement answers 404: the install still completes (only /offline and /offline/plans are required)
    const sw = boot({ missing: ['/offline/engagement', '/offline/campagnes'] });
    await expect(sw.fire('install')).resolves.not.toThrow();
    const shell = [...sw.stores.entries()].find(([name]) => name.startsWith('thirdeye-shell-'))![1];
    expect(shell.has('/offline/engagement')).toBe(false);
    expect(shell.has('/offline/plans')).toBe(true);
  });

  it('with no network, an Engagement client page opens the offline page (and says which page it replaces)', async () => {
    const online = boot();
    await online.fire('install');
    // same worker instance, now offline: only the cache answers
    const offline = boot({ offline: true });
    for (const [name, store] of online.stores) offline.stores.set(name, store);
    const id = 'a'.repeat(24);
    const navigate = async (path: string) => {
      let answer: Promise<Response> | null = null;
      offline.listeners.fetch({ request: { method: 'GET', mode: 'navigate', url: ORIGIN + path }, respondWith: (p: Promise<Response>) => { answer = p; } });
      return answer!;
    };
    const capture = await navigate(`/app/engagement/seances/${id}/saisie`);
    expect(capture.status).toBe(302);
    expect(capture.headers.get('location')).toBe(`${ORIGIN}/offline/engagement?from=${encodeURIComponent(`/app/engagement/seances/${id}/saisie`)}`);
    expect((await navigate('/app/engagement')).headers.get('location')).toContain('/offline/engagement?from=');
    expect((await navigate('/offline/engagement')).status).toBe(200); // the offline page itself is served from the cache
    expect((await navigate('/app/unknown-page')).status).toBe(200); // anything else: the plain offline screen
  });

  it('never caches API calls', async () => {
    const sw = boot();
    let handled = false;
    sw.listeners.fetch({ request: { method: 'GET', mode: 'cors', url: ORIGIN + '/api/engagement/analytics' }, respondWith: () => { handled = true; } });
    expect(handled).toBe(false);
  });

  it('saves a permitted page with its assets, serves it offline and deletes it on logout', async () => {
    const opts = { offline: false, respond: (p: string) => p === '/app/profil' ? Promise.resolve(new Response('<html>Profile<script src="/_next/static/profile.js"></script></html>')) : undefined };
    const sw = boot(opts);
    await sw.fire('install');
    await sw.fire('message', { data: { type: 'save-offline-pages' } });
    const pages =[...sw.stores.entries()].find(([name]) => name.startsWith('thirdeye-pages-'))![1];
    expect(pages.has('/app/profil')).toBe(true);
    opts.offline = true;
    expect(await (await sw.navigate('/app/profil')).text()).toContain('Profile');
    await sw.fire('message', { data: { type: 'clear-user-data' } });
    expect(await (await sw.navigate('/app/profil')).text()).not.toContain('Profile');
  });

  it('a response arriving after logout cannot repopulate the private page cache', async () => {
    let finish!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => { finish = resolve; });
    const sw = boot({ respond: (p) => p === '/app/profil' ? response : undefined });
    await sw.fire('install');
    const saving = sw.fire('message', { data: { type: 'save-offline-pages' } });
    await sw.fire('message', { data: { type: 'clear-user-data' } });
    finish(new Response('private profile'));
    await saving;
    expect([...sw.stores].some(([name, store]) => name.startsWith('thirdeye-pages-') && store.has('/app/profil'))).toBe(false);
  });

  it('a simple visit never saves a private page (a Project Manager opens the same addresses as a promoter)', async () => {
    const sw = boot();
    await sw.fire('install');
    await sw.navigate('/app/missions');
    expect([...sw.stores].some(([name, store]) => name.startsWith('thirdeye-pages-') && store.has('/app/missions'))).toBe(false);
  });

  it('preserves driver and reception link tokens when falling back offline', async () => {
    const opts = { offline: false };
    const sw = boot(opts);
    await sw.fire('install');
    opts.offline = true;
    const token = `${'a'.repeat(24)}.${'b'.repeat(32)}`;
    for (const base of ['/livraison', '/reception']) {
      expect((await sw.navigate(`${base}/${token}`)).headers.get('location')).toBe(`${ORIGIN}${base}/offline?t=${token}`);
      expect((await sw.navigate(`${base}/offline?t=${token}`)).status).toBe(200);
    }
    expect((await sw.navigate('/app?source=pwa')).status).toBe(200);
  });

  it('falls back on server failures and leaves other applications caches untouched', async () => {
    const sw = boot({ respond: (p) => p === '/app/engagement' ? Promise.resolve(new Response('unavailable', { status: 503 })) : undefined });
    await sw.fire('install');
    sw.stores.set('another-application', new Map());
    await sw.fire('activate');
    expect(sw.stores.has('another-application')).toBe(true);
    expect((await sw.navigate('/app/engagement')).headers.get('location')).toContain('/offline/engagement');
  });
});
