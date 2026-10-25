import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The campaigns offline page (src/app/offline/campagnes) replaces any campaign page when there is no network.
describe("campaigns offline", () => {
  const sw = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");

  function serviceWorker(cached: Record<string, string>) {
    const listeners: Record<string, (event: { request: Request; respondWith: (r: Promise<Response>) => void }) => void> = {};
    runInNewContext(sw, {
      self: { location: { origin: "https://example.test" }, addEventListener: (name: string, cb: (typeof listeners)[string]) => { listeners[name] = cb; } },
      URL,
      Response,
      fetch: () => Promise.reject(new Error("offline")),
      caches: { match: async (path: string) => (path in cached ? new Response(cached[path]) : undefined) },
    });
    return async (path: string) => {
      let response: Promise<Response> | undefined;
      listeners.fetch({ request: { url: `https://example.test${path}`, method: "GET", mode: "navigate" } as Request, respondWith: (r) => { response = r; } });
      return response;
    };
  }

  it("is precached and its page exists", () => {
    expect(sw).toContain('const OFFLINE_CAMPAIGNS = "/offline/campagnes"');
    expect(existsSync(join(process.cwd(), "src/app/offline/campagnes/page.tsx"))).toBe(true);
  });

  it("sends campaign, contract and payment pages to the offline campaigns page, and serves it from the cache", async () => {
    const navigate = serviceWorker({ "/offline/campagnes": "campaigns offline", "/offline": "plain offline" });
    for (const path of ["/app/campagnes", "/app/campagnes/6650f0c2a1b2c3d4e5f60718?tab=expenses", "/app/contrats", "/app/paiements"]) {
      expect((await navigate(path))?.headers.get("location")).toBe("https://example.test/offline/campagnes");
    }
    expect(await (await navigate("/offline/campagnes"))?.text()).toBe("campaigns offline");
    expect(await (await navigate("/app/campagnes-autre"))?.text()).toBe("plain offline"); // not a campaign page
    expect(await navigate("/api/campaigns")).toBeUndefined(); // the API is never cached
  });
});
