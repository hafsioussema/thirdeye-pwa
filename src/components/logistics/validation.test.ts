import { describe, expect, it } from 'vitest';
import { createOrderBody, createTourBody } from '@/lib/logistics/delivery-schemas';
import { createAssetsBody } from '@/lib/logistics/schemas';
import { problemsOf } from './validation';

const problems = (schema: { safeParse: (b: unknown) => { success: boolean; error?: { issues: unknown[] } } }, body: unknown) => {
  const r = schema.safeParse(body);
  return Object.fromEntries(problemsOf((r.error?.issues ?? []) as never, body));
};
const id = 'a'.repeat(24);

describe('problemsOf', () => {
  it('says a required field is empty, whatever the rule that caught it', () => {
    expect(problems(createAssetsBody, { name: '   ', category: 'rollup', quantity: 1, placeId: '' })).toEqual({ name: { key: 'required' }, placeId: { key: 'required' } });
    expect(problems(createTourBody, { date: '', depotId: id, vehicle: '', driverName: 'Ali', orderIds: [] })).toEqual({
      date: { key: 'required' }, vehicle: { key: 'required' }, orderIds: { key: 'pickOne' },
    });
  });

  it('gives limits with their number, and a bad format apart from an empty field', () => {
    expect(problems(createAssetsBody, { name: 'x'.repeat(81), category: 'rollup', quantity: 51, placeId: 'nope' })).toEqual({
      name: { key: 'tooLong', values: { max: 80 } }, quantity: { key: 'max', values: { max: 50 } }, placeId: { key: 'format' },
    });
    expect(problems(createTourBody, { date: '2026-11-03', depotId: id, vehicle: 'V', driverName: 'A', driverPhone: '123', orderIds: [id] })).toEqual({ driverPhone: { key: 'format' } });
  });

  it('puts an end date before the start under the end date', () => {
    expect(problems(createOrderBody, { siteId: id, depotId: id, from: '2026-11-10', to: '2026-11-01', lines: [{ category: 'rollup', quantity: 1 }] })).toEqual({ to: { key: 'datesOrder' } });
  });
});
