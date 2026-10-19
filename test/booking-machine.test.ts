import { describe, expect, it } from 'vitest';
import {
  transitionBooking,
  getNegotiationTurn,
  countCounterOffers,
  getAllowedActions,
  BookingTransitionError,
  daysInclusive,
  MAX_COUNTER_OFFERS,
  type BookingStateSnapshot,
} from '@/lib/spaces/booking-machine';

describe('Booking pure state machine (booking-machine.ts)', () => {
  const baseBooking: BookingStateSnapshot = {
    status: 'PENDING',
    startsAt: new Date(Date.UTC(2026, 10, 1)),
    endsAt: new Date(Date.UTC(2026, 10, 3)), // 3 days
    proposedDailyRate: 150,
    totalPrice: 450,
    negotiation: [
      {
        role: 'COMPANY',
        message: 'Demande initiale',
        proposedDailyRate: 150,
        proposedDates: {
          startsAt: new Date(Date.UTC(2026, 10, 1)),
          endsAt: new Date(Date.UTC(2026, 10, 3)),
        },
      },
    ],
  };

  describe('PENDING state', () => {
    it('allows HYPERMARKET to ACCEPT and recomputes price accurately', () => {
      const result = transitionBooking(baseBooking, 'ACCEPT', 'HYPERMARKET');
      expect(result.nextStatus).toBe('ACCEPTED');
      expect(result.startsAt).toEqual(baseBooking.startsAt);
      expect(result.endsAt).toEqual(baseBooking.endsAt);
      expect(result.proposedDailyRate).toBe(150);
      expect(result.totalPrice).toBe(450);
    });

    it('allows HYPERMARKET to REFUSE', () => {
      const result = transitionBooking(baseBooking, 'REFUSE', 'HYPERMARKET');
      expect(result.nextStatus).toBe('REFUSED');
    });

    it('allows HYPERMARKET to COUNTER with new price and dates', () => {
      const newStarts = new Date(Date.UTC(2026, 10, 5));
      const newEnds = new Date(Date.UTC(2026, 10, 8)); // 4 days
      const result = transitionBooking(baseBooking, 'COUNTER', 'HYPERMARKET', {
        counterDailyRate: 200,
        counterDates: { startsAt: newStarts, endsAt: newEnds },
      });

      expect(result.nextStatus).toBe('COUNTER_OFFER');
      expect(result.startsAt).toEqual(newStarts);
      expect(result.endsAt).toEqual(newEnds);
      expect(result.proposedDailyRate).toBe(200);
      expect(result.totalPrice).toBe(4 * 200); // 800
    });

    it('allows COMPANY to CANCEL their own pending request', () => {
      const result = transitionBooking(baseBooking, 'CANCEL', 'COMPANY', {
        message: 'Changement de programme marketing',
      });
      expect(result.nextStatus).toBe('CANCELLED');
      expect(result.cancellationReason).toBe('Changement de programme marketing');
    });

    it('forbids COMPANY from accepting or countering their own pending booking', () => {
      expect(() => transitionBooking(baseBooking, 'ACCEPT', 'COMPANY')).toThrow(BookingTransitionError);
      expect(() => transitionBooking(baseBooking, 'COUNTER', 'COMPANY')).toThrow(BookingTransitionError);
      expect(() => transitionBooking(baseBooking, 'REFUSE', 'COMPANY')).toThrow(BookingTransitionError);
    });

    it('forbids HYPERMARKET from using CANCEL on pending (must use REFUSE)', () => {
      expect(() => transitionBooking(baseBooking, 'CANCEL', 'HYPERMARKET')).toThrow(BookingTransitionError);
    });

    it('rejects inverted dates where startsAt > endsAt on COUNTER', () => {
      expect(() =>
        transitionBooking(baseBooking, 'COUNTER', 'HYPERMARKET', {
          counterDates: {
            startsAt: new Date(Date.UTC(2026, 10, 10)),
            endsAt: new Date(Date.UTC(2026, 10, 5)),
          },
        }),
      ).toThrow(BookingTransitionError);
    });
  });

  describe('COUNTER_OFFER state & turn-taking', () => {
    const counterFromMall: BookingStateSnapshot = {
      status: 'COUNTER_OFFER',
      startsAt: new Date(Date.UTC(2026, 10, 1)),
      endsAt: new Date(Date.UTC(2026, 10, 3)),
      proposedDailyRate: 180,
      totalPrice: 540,
      negotiation: [
        { role: 'COMPANY', message: 'Initial' },
        {
          role: 'HYPERMARKET',
          message: 'Nous proposons 180 TND/jour',
          proposedDailyRate: 180,
        },
      ],
    };

    it('detects that it is COMPANY\'s turn after HYPERMARKET counter', () => {
      expect(getNegotiationTurn(counterFromMall)).toBe('COMPANY');
    });

    it('rejects HYPERMARKET acting when it is COMPANY\'s turn (409 NOT_YOUR_TURN)', () => {
      expect(() => transitionBooking(counterFromMall, 'ACCEPT', 'HYPERMARKET')).toThrow(
        BookingTransitionError,
      );
      try {
        transitionBooking(counterFromMall, 'COUNTER', 'HYPERMARKET');
      } catch (err) {
        expect((err as BookingTransitionError).statusCode).toBe(409);
        expect((err as BookingTransitionError).code).toBe('NOT_YOUR_TURN');
      }
    });

    it('allows COMPANY to ACCEPT the mall\'s counter offer', () => {
      const result = transitionBooking(counterFromMall, 'ACCEPT', 'COMPANY');
      expect(result.nextStatus).toBe('ACCEPTED');
      expect(result.totalPrice).toBe(540);
    });

    it('allows COMPANY to CANCEL instead of accepting the counter', () => {
      const result = transitionBooking(counterFromMall, 'CANCEL', 'COMPANY', {
        cancellationReason: 'Tarif trop élevé',
      });
      expect(result.nextStatus).toBe('CANCELLED');
      expect(result.cancellationReason).toBe('Tarif trop élevé');
    });

    it('allows COMPANY to COUNTER back', () => {
      const result = transitionBooking(counterFromMall, 'COUNTER', 'COMPANY', {
        counterDailyRate: 165,
      });
      expect(result.nextStatus).toBe('COUNTER_OFFER');
      expect(result.proposedDailyRate).toBe(165);
      expect(result.totalPrice).toBe(3 * 165);
    });

    it('allows HYPERMARKET to respond after COMPANY counters back', () => {
      const counterFromCompany: BookingStateSnapshot = {
        ...counterFromMall,
        negotiation: [
          ...counterFromMall.negotiation!,
          {
            role: 'COMPANY',
            message: 'Que dites-vous de 165 TND/j ?',
            proposedDailyRate: 165,
          },
        ],
      };

      expect(getNegotiationTurn(counterFromCompany)).toBe('HYPERMARKET');
      const result = transitionBooking(counterFromCompany, 'ACCEPT', 'HYPERMARKET');
      expect(result.nextStatus).toBe('ACCEPTED');

      const refuseResult = transitionBooking(counterFromCompany, 'REFUSE', 'HYPERMARKET');
      expect(refuseResult.nextStatus).toBe('REFUSED');
    });

    it('enforces maximum 6 counter offers', () => {
      const maxedBooking: BookingStateSnapshot = {
        status: 'COUNTER_OFFER',
        startsAt: new Date(Date.UTC(2026, 10, 1)),
        endsAt: new Date(Date.UTC(2026, 10, 3)),
        proposedDailyRate: 200,
        negotiation: [
          { role: 'COMPANY', message: '0' },
          { role: 'HYPERMARKET', message: '1', proposedDailyRate: 180 },
          { role: 'COMPANY', message: '2', proposedDailyRate: 170 },
          { role: 'HYPERMARKET', message: '3', proposedDailyRate: 185 },
          { role: 'COMPANY', message: '4', proposedDailyRate: 175 },
          { role: 'HYPERMARKET', message: '5', proposedDailyRate: 190 },
          { role: 'COMPANY', message: '6', proposedDailyRate: 180 },
        ],
      };

      expect(countCounterOffers(maxedBooking.negotiation)).toBe(6);
      expect(getNegotiationTurn(maxedBooking)).toBe('HYPERMARKET');

      // HYPERMARKET may still ACCEPT or REFUSE
      expect(transitionBooking(maxedBooking, 'ACCEPT', 'HYPERMARKET').nextStatus).toBe('ACCEPTED');
      expect(transitionBooking(maxedBooking, 'REFUSE', 'HYPERMARKET').nextStatus).toBe('REFUSED');

      // But a 7th COUNTER must be rejected
      expect(() =>
        transitionBooking(maxedBooking, 'COUNTER', 'HYPERMARKET', { counterDailyRate: 195 }),
      ).toThrow(BookingTransitionError);
    });
  });

  describe('ACCEPTED state & cancellation', () => {
    const acceptedBooking: BookingStateSnapshot = {
      status: 'ACCEPTED',
      startsAt: new Date(Date.UTC(2026, 10, 1)),
      endsAt: new Date(Date.UTC(2026, 10, 3)),
      proposedDailyRate: 150,
      totalPrice: 450,
      negotiation: [],
    };

    it('forbids ACCEPT, REFUSE, or COUNTER on already accepted bookings', () => {
      expect(() => transitionBooking(acceptedBooking, 'ACCEPT', 'HYPERMARKET')).toThrow(
        BookingTransitionError,
      );
      expect(() => transitionBooking(acceptedBooking, 'REFUSE', 'HYPERMARKET')).toThrow(
        BookingTransitionError,
      );
      expect(() => transitionBooking(acceptedBooking, 'COUNTER', 'COMPANY')).toThrow(
        BookingTransitionError,
      );
    });

    it('requires a non-empty cancellationReason to cancel an accepted booking', () => {
      expect(() => transitionBooking(acceptedBooking, 'CANCEL', 'COMPANY')).toThrow(
        BookingTransitionError,
      );
      expect(() =>
        transitionBooking(acceptedBooking, 'CANCEL', 'COMPANY', { cancellationReason: '   ' }),
      ).toThrow(BookingTransitionError);
    });

    it('allows COMPANY to cancel accepted booking with valid reason', () => {
      const result = transitionBooking(acceptedBooking, 'CANCEL', 'COMPANY', {
        cancellationReason: 'Rupture de stock fournisseur',
      });
      expect(result.nextStatus).toBe('CANCELLED');
      expect(result.cancellationReason).toBe('Rupture de stock fournisseur');
    });

    it('allows HYPERMARKET to cancel accepted booking with valid reason', () => {
      const result = transitionBooking(acceptedBooking, 'CANCEL', 'HYPERMARKET', {
        cancellationReason: 'Travaux imprévus dans la galerie',
      });
      expect(result.nextStatus).toBe('CANCELLED');
      expect(result.cancellationReason).toBe('Travaux imprévus dans la galerie');
    });
  });

  describe('Terminal states (REFUSED / CANCELLED)', () => {
    it('refuses all actions once REFUSED', () => {
      const refused: BookingStateSnapshot = { ...baseBooking, status: 'REFUSED' };
      expect(() => transitionBooking(refused, 'ACCEPT', 'COMPANY')).toThrow(BookingTransitionError);
      expect(() => transitionBooking(refused, 'COUNTER', 'HYPERMARKET')).toThrow(BookingTransitionError);
      expect(() => transitionBooking(refused, 'CANCEL', 'COMPANY')).toThrow(BookingTransitionError);
    });

    it('refuses all actions once CANCELLED', () => {
      const cancelled: BookingStateSnapshot = { ...baseBooking, status: 'CANCELLED' };
      expect(() => transitionBooking(cancelled, 'ACCEPT', 'HYPERMARKET')).toThrow(BookingTransitionError);
      expect(() => transitionBooking(cancelled, 'COUNTER', 'COMPANY')).toThrow(BookingTransitionError);
      expect(() => transitionBooking(cancelled, 'REFUSE', 'HYPERMARKET')).toThrow(BookingTransitionError);
    });
  });

  describe('Days inclusive helper', () => {
    it('calculates same-day booking as 1 day', () => {
      const d = new Date(Date.UTC(2026, 10, 1));
      expect(daysInclusive(d, d)).toBe(1);
    });

    it('calculates 3-day booking correctly', () => {
      const d1 = new Date(Date.UTC(2026, 10, 1));
      const d2 = new Date(Date.UTC(2026, 10, 3));
      expect(daysInclusive(d1, d2)).toBe(3);
    });
  });

  describe('getAllowedActions (state × role matrix)', () => {
    const pending: BookingStateSnapshot = {
      status: 'PENDING',
      startsAt: new Date(Date.UTC(2026, 10, 1)),
      endsAt: new Date(Date.UTC(2026, 10, 3)),
      proposedDailyRate: 150,
      totalPrice: 450,
      negotiation: [{ role: 'COMPANY', message: 'Initial' }],
    };

    const counterFromMall: BookingStateSnapshot = {
      status: 'COUNTER_OFFER',
      startsAt: new Date(Date.UTC(2026, 10, 1)),
      endsAt: new Date(Date.UTC(2026, 10, 3)),
      proposedDailyRate: 180,
      totalPrice: 540,
      negotiation: [
        { role: 'COMPANY', message: 'Initial' },
        { role: 'HYPERMARKET', message: 'Counter', proposedDailyRate: 180 },
      ],
    };

    const counterFromCompany: BookingStateSnapshot = {
      ...counterFromMall,
      negotiation: [
        ...counterFromMall.negotiation!,
        { role: 'COMPANY', message: 'Re-counter', proposedDailyRate: 165 },
      ],
    };

    const accepted: BookingStateSnapshot = { ...pending, status: 'ACCEPTED' };
    const refused: BookingStateSnapshot = { ...pending, status: 'REFUSED' };
    const cancelled: BookingStateSnapshot = { ...pending, status: 'CANCELLED' };

    it('PENDING × HYPERMARKET → ACCEPT, REFUSE, COUNTER', () => {
      const actions = getAllowedActions(pending, 'HYPERMARKET');
      expect(actions).toContain('ACCEPT');
      expect(actions).toContain('REFUSE');
      expect(actions).toContain('COUNTER');
      expect(actions).not.toContain('CANCEL');
    });

    it('PENDING × COMPANY → only CANCEL', () => {
      expect(getAllowedActions(pending, 'COMPANY')).toEqual(['CANCEL']);
    });

    it('COUNTER_OFFER × active role (COMPANY after mall counter) → ACCEPT, COUNTER, CANCEL', () => {
      const actions = getAllowedActions(counterFromMall, 'COMPANY');
      expect(actions).toContain('ACCEPT');
      expect(actions).toContain('COUNTER');
      expect(actions).toContain('CANCEL');
      expect(actions).not.toContain('REFUSE');
    });

    it('COUNTER_OFFER × inactive role (HYPERMARKET when COMPANY\'s turn) → empty', () => {
      expect(getAllowedActions(counterFromMall, 'HYPERMARKET')).toEqual([]);
    });

    it('COUNTER_OFFER × active role (HYPERMARKET after company counter) → ACCEPT, REFUSE, COUNTER', () => {
      const actions = getAllowedActions(counterFromCompany, 'HYPERMARKET');
      expect(actions).toContain('ACCEPT');
      expect(actions).toContain('REFUSE');
      expect(actions).toContain('COUNTER');
      expect(actions).not.toContain('CANCEL');
    });

    it('COUNTER_OFFER × inactive role (COMPANY when HYPERMARKET\'s turn) → empty', () => {
      expect(getAllowedActions(counterFromCompany, 'COMPANY')).toEqual([]);
    });

    it('ACCEPTED × any role → only CANCEL', () => {
      expect(getAllowedActions(accepted, 'HYPERMARKET')).toEqual(['CANCEL']);
      expect(getAllowedActions(accepted, 'COMPANY')).toEqual(['CANCEL']);
    });

    it('REFUSED × any role → empty', () => {
      expect(getAllowedActions(refused, 'HYPERMARKET')).toEqual([]);
      expect(getAllowedActions(refused, 'COMPANY')).toEqual([]);
    });

    it('CANCELLED × any role → empty', () => {
      expect(getAllowedActions(cancelled, 'HYPERMARKET')).toEqual([]);
      expect(getAllowedActions(cancelled, 'COMPANY')).toEqual([]);
    });

    it('maxed counters (6) remove COUNTER from allowed actions', () => {
      const maxedBooking: BookingStateSnapshot = {
        status: 'COUNTER_OFFER',
        startsAt: new Date(Date.UTC(2026, 10, 1)),
        endsAt: new Date(Date.UTC(2026, 10, 3)),
        proposedDailyRate: 200,
        negotiation: [
          { role: 'COMPANY', message: '0' },
          { role: 'HYPERMARKET', message: '1', proposedDailyRate: 180 },
          { role: 'COMPANY', message: '2', proposedDailyRate: 170 },
          { role: 'HYPERMARKET', message: '3', proposedDailyRate: 185 },
          { role: 'COMPANY', message: '4', proposedDailyRate: 175 },
          { role: 'HYPERMARKET', message: '5', proposedDailyRate: 190 },
          { role: 'COMPANY', message: '6', proposedDailyRate: 180 },
        ],
      };

      expect(countCounterOffers(maxedBooking.negotiation)).toBe(MAX_COUNTER_OFFERS);
      const actions = getAllowedActions(maxedBooking, 'HYPERMARKET');
      expect(actions).toContain('ACCEPT');
      expect(actions).toContain('REFUSE');
      expect(actions).not.toContain('COUNTER');
    });
  });
});
