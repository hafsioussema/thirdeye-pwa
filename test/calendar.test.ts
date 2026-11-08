import { expect, it } from 'vitest';
import { monthDays, overlaps, validCalendarRange } from '../src/lib/spaces/calendar';
it('uses UTC month boundaries and leap days', () => { expect(monthDays('2028-02').filter(Boolean)).toHaveLength(29); expect(monthDays('2026-11')[0]).toBeNull(); expect(monthDays('2026-11').at(-1)).toBe('2026-11-30'); });
it('detects inclusive occupancy across months', () => { expect(overlaps('2026-11-30', '2026-12-02', '2026-12-01', '2026-12-05')).toBe(true); expect(overlaps('2026-12-06', '2026-12-09', '2026-12-01', '2026-12-05')).toBe(false); });
it('rejects past and reversed proposed ranges', () => { expect(validCalendarRange('2026-11-01', '2026-11-06', '2026-11-04')).toBe(false); expect(validCalendarRange('2026-11-06', '2026-11-05', '2026-11-04')).toBe(false); expect(validCalendarRange('2026-11-04', '2026-12-01', '2026-11-04')).toBe(true); });
