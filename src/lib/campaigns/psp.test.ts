import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { isReusable, mockPayment } from './online-payment';
import { fromMillimes, parseKonnectPayment, toMillimes } from './psp';
import { recordPaymentBody } from './schemas';

describe('Konnect amounts', () => {
  it('are integer millimes', () => {
    expect(toMillimes(1190.001)).toBe(1190001);
    expect(toMillimes(0.1 + 0.2)).toBe(300); // no floating point leftovers
    expect(fromMillimes(1190001)).toBe(1190.001);
  });
});

describe("reading Konnect's payment status", () => {
  it('is paid only once "completed"', () => {
    expect(parseKonnectPayment({ payment: { id: 'ref1', status: 'completed', amount: 1190001, orderId: 'o1' } })).toEqual({ ref: 'ref1', completed: true, amount: 1190.001, orderId: 'o1' });
    expect(parseKonnectPayment({ payment: { id: 'ref1', status: 'pending', amount: 1190001 } })?.completed).toBe(false);
  });

  it('gives null for an answer it does not understand (treated as not paid)', () => {
    expect(parseKonnectPayment(null)).toBeNull();
    expect(parseKonnectPayment({})).toBeNull();
    expect(parseKonnectPayment({ payment: { status: 'completed', amount: 10 } })).toBeNull(); // no reference
    expect(parseKonnectPayment({ payment: { id: 'r', status: 'completed', amount: 'abc' } })).toBeNull();
  });
});

describe('reusing an open checkout', () => {
  const now = Date.parse('2026-11-07T10:00:00Z');
  const open = { status: 'open' as const, amount: 1190, expiresAt: new Date(now + 20 * 60_000) };

  it('gives the same link while it asks for the same amount and has time left', () => {
    expect(isReusable(open, 1190, now)).toBe(true);
  });
  it('starts a new one when the amount changed, it is about to expire, or it is over', () => {
    expect(isReusable(open, 500, now)).toBe(false);
    expect(isReusable({ ...open, expiresAt: new Date(now + 60_000) }, 1190, now)).toBe(false);
    expect(isReusable({ ...open, status: 'paid' }, 1190, now)).toBe(false);
  });
});

describe('declared payments', () => {
  it('can never be declared as "online": only the PSP records those', () => {
    const base = { amount: 100, paidOn: '2026-11-07' };
    expect(recordPaymentBody.safeParse({ ...base, method: 'virement' }).success).toBe(true);
    expect(recordPaymentBody.safeParse({ ...base, method: 'en_ligne' }).success).toBe(false);
  });
});

describe('test mode (PSP_MODE=mock)', () => {
  const checkout = { _id: new Types.ObjectId(), paymentRef: 'mock_1', amount: 1190, mockResult: null as 'completed' | 'failed' | null };

  it('is paid only once the simulated page answered "paid"', () => {
    expect(mockPayment(checkout, true).completed).toBe(false);
    expect(mockPayment({ ...checkout, mockResult: 'failed' }, true).completed).toBe(false);
    expect(mockPayment({ ...checkout, mockResult: 'completed' }, true)).toEqual({ ref: 'mock_1', completed: true, amount: 1190, orderId: String(checkout._id) });
  });

  it('can never be cashed in once test mode is off (production)', () => {
    expect(mockPayment({ ...checkout, mockResult: 'completed' }, false).completed).toBe(false);
  });
});
