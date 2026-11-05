import { describe, expect, it } from 'vitest';
import { corners, layoutWarnings, overlaps } from '@/lib/layouts/geometry';
import { emptyLayout, makeObject, type LayoutObject } from '@/lib/layouts/schema';
import { transitionBooking, BookingTransitionError, type BookingStateSnapshot } from '@/lib/spaces/booking-machine';

const day = (d: number) => new Date(Date.UTC(2031, 2, d));
const pending: BookingStateSnapshot = { status: 'PENDING', startsAt: day(10), endsAt: day(12), proposedDailyRate: 100, totalPrice: 300, negotiation: [{ role: 'COMPANY', proposedDailyRate: 100 }] };
const code = (fn: () => unknown) => { try { fn(); return null; } catch (e) { return e instanceof BookingTransitionError ? e.code : 'other'; } };

describe('Counter-offer changes are compared independently', () => {
  it('accepts rate-only, date-only and combined counters with inclusive totals', () => {
    const rate = transitionBooking(pending, 'COUNTER', 'HYPERMARKET', { counterDailyRate: 120, counterDates: { startsAt: day(10), endsAt: day(12) } });
    expect([rate.proposedDailyRate, rate.totalPrice]).toEqual([120, 360]);
    const dates = transitionBooking(pending, 'COUNTER', 'HYPERMARKET', { counterDailyRate: 100, counterDates: { startsAt: day(11), endsAt: day(15) } });
    expect([dates.startsAt, dates.endsAt, dates.totalPrice]).toEqual([day(11), day(15), 500]);
    const both = transitionBooking(pending, 'COUNTER', 'HYPERMARKET', { counterDailyRate: 90, counterDates: { startsAt: day(20), endsAt: day(20) } });
    expect(both.totalPrice).toBe(90);
  });
  it('rejects a counter that changes neither price nor dates', () => {
    expect(code(() => transitionBooking(pending, 'COUNTER', 'HYPERMARKET', { counterDailyRate: 100, counterDates: { startsAt: day(10), endsAt: day(12) } }))).toBe('COUNTER_UNCHANGED');
    expect(code(() => transitionBooking(pending, 'COUNTER', 'HYPERMARKET', {}))).toBe('COUNTER_UNCHANGED');
    const companyTurn: BookingStateSnapshot = { ...pending, status: 'COUNTER_OFFER', proposedDailyRate: 120, negotiation: [...pending.negotiation!, { role: 'HYPERMARKET', proposedDailyRate: 120 }] };
    expect(code(() => transitionBooking(companyTurn, 'COUNTER', 'COMPANY', { counterDailyRate: 120 }))).toBe('COUNTER_UNCHANGED');
    expect(transitionBooking(companyTurn, 'COUNTER', 'COMPANY', { counterDailyRate: 110 }).totalPrice).toBe(330);
  });
  it('alternates turns through six counters and then forbids a seventh', () => {
    let booking: BookingStateSnapshot = pending;
    for (let i = 0; i < 6; i++) {
      const role = i % 2 === 0 ? 'HYPERMARKET' : 'COMPANY';
      expect(code(() => transitionBooking(booking, 'COUNTER', role === 'HYPERMARKET' ? 'COMPANY' : 'HYPERMARKET', { counterDailyRate: 200 + i }))).not.toBeNull();
      const next = transitionBooking(booking, 'COUNTER', role, { counterDailyRate: 200 + i });
      booking = { ...booking, ...next, status: next.nextStatus, negotiation: [...booking.negotiation!, { role, proposedDailyRate: 200 + i }] };
    }
    expect(code(() => transitionBooking(booking, 'COUNTER', 'HYPERMARKET', { counterDailyRate: 300 }))).toBe('MAX_COUNTERS_REACHED');
    expect(transitionBooking(booking, 'ACCEPT', 'HYPERMARKET').totalPrice).toBe(3 * 205);
  });
});

describe('Dense layout geometry', () => {
  const reference = (a: LayoutObject, b: LayoutObject, clearance = 0) => {
    const ca = corners({ ...a, width: a.width + clearance * 2, depth: a.depth + clearance * 2 }), cb = corners(b);
    for (const angle of [a.rotation, a.rotation + Math.PI / 2, b.rotation, b.rotation + Math.PI / 2]) {
      const axis = { x: Math.cos(angle), z: -Math.sin(angle) };
      const pa = ca.map(p => p.x * axis.x + p.z * axis.z), pb = cb.map(p => p.x * axis.x + p.z * axis.z);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
    return true;
  };
  it('keeps the exact overlap result with the bounding pre-check', () => {
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i++) {
      const o = (id: string) => ({ ...makeObject('stand', id, id), x: rand() * 12 - 6, z: rand() * 12 - 6, width: 0.2 + rand() * 6, depth: 0.2 + rand() * 6, rotation: rand() * 6 });
      const a = o('a'), b = o('b'), c = rand() < 0.5 ? 0 : 0.5;
      expect(overlaps(a, b, c)).toBe(reference(a, b, c));
    }
  });
  it('validates a 1000-object layout fast enough for interactive editing', () => {
    const objects = Array.from({ length: 1000 }, (_, i) => makeObject(i % 3 === 0 ? 'stand' : 'shelf', `o${i}`, `O${i}`, (i % 40) * 2.4 - 48, Math.floor(i / 40) * 1.6 - 20));
    const layout = { ...emptyLayout(), width: 120, depth: 50, calibrated: true, objects };
    layoutWarnings(layout);
    const start = performance.now(); const warnings = layoutWarnings(layout); const elapsed = performance.now() - start;
    expect(warnings.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(80);
  });
});
