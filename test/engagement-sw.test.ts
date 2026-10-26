import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

// Integration: runs the REAL public/sw.js in a simulated service-worker scope and fires its events. This is the check that
// would have caught the install failure (a call to a function that did not exist), which silently disabled offline mode
// for the whole app: if `install` rejects, the worker never activates.
type Listener = (event: Record<string, unknown>) => void;
const ORIGIN = 'http://localhost:3000';
const PAGES = ['/offline', '/offline/plans', '/offline/logistique', '/offline/campagnes', '/offline/engagement', '/livraison/offline', '/reception/offline'];

function boot(opts: { offline?: boolean; missing?: string[] } = {}) {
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
  return { listeners, stores, fire };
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
});
