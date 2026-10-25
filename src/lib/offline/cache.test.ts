import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { offlineCache } from "./cache";

describe("offlineCache", () => {
  const store: Record<string, string> = {};

  beforeEach(() => {
    for (const key of Object.keys(store)) {
      delete store[key];
    }

    const mockStorage = {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => {
        store[key] = value;
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        for (const key of Object.keys(store)) {
          delete store[key];
        }
      },
      key: (i: number) => Object.keys(store)[i] ?? null,
      length: 0,
    };

    (globalThis as unknown as { window: unknown }).window = {
      localStorage: mockStorage,
    };
  });

  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it("saves and retrieves data through cache fallback", async () => {
    const sampleData = [{ id: "offer-1", title: "Mission Animateur Tunis" }];
    await offlineCache.set("test_key", sampleData);

    const retrieved = await offlineCache.get<typeof sampleData>("test_key");
    expect(retrieved).toEqual(sampleData);
  });

  it("returns null for non-existent key", async () => {
    const val = await offlineCache.get("unknown_key");
    expect(val).toBeNull();
  });

  it("removes data properly", async () => {
    await offlineCache.set("temp_key", "temporary_value");
    await offlineCache.remove("temp_key");
    const val = await offlineCache.get("temp_key");
    expect(val).toBeNull();
  });

  it("handles empty or missing storage safely on server", async () => {
    delete (globalThis as unknown as { window?: unknown }).window;
    const val = await offlineCache.get("any_key");
    expect(val).toBeNull();
  });
});
