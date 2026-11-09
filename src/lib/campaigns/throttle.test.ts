import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ranWithin, resetThrottle, throttled } from './throttle';

describe('catch-up throttle', () => {
  beforeEach(() => resetThrottle());

  it('runs once per period, later callers share the run', async () => {
    const fn = vi.fn(async () => {});
    await Promise.all([throttled('k', 1000, fn, 0), throttled('k', 1000, fn, 10), throttled('k', 1000, fn, 999)]);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(ranWithin('k', 1000, 500)).toBe(true);
  });

  it('runs again once the period is over', async () => {
    const fn = vi.fn(async () => {});
    await throttled('k', 1000, fn, 0);
    await throttled('k', 1000, fn, 1000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('keeps keys apart (one brand never skips another)', async () => {
    const fn = vi.fn(async () => {});
    await throttled('a', 1000, fn, 0);
    await throttled('b', 1000, fn, 0);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('retries at once after a failure', async () => {
    const failing = vi.fn(async () => {
      throw new Error('down');
    });
    await expect(throttled('k', 1000, failing, 0)).rejects.toThrow('down');
    const ok = vi.fn(async () => {});
    await throttled('k', 1000, ok, 1);
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
