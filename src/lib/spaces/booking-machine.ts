import { type BookingStatus } from '@/lib/spaces/constants';

export type BookingActorRole = 'HYPERMARKET' | 'COMPANY';
export type BookingAction = 'ACCEPT' | 'REFUSE' | 'COUNTER' | 'CANCEL';

export class BookingTransitionError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, message: string, code = 'INVALID_TRANSITION') {
    super(message);
    this.name = 'BookingTransitionError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface NegotiationTurn {
  role: BookingActorRole;
  proposedDailyRate?: number | null;
  proposedDates?: {
    startsAt: Date;
    endsAt: Date;
  } | null;
  message?: string;
  createdAt?: Date;
}

export interface BookingStateSnapshot {
  status: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  proposedDailyRate: number;
  totalPrice?: number;
  negotiation?: NegotiationTurn[];
}

export interface TransitionPayload {
  message?: string;
  counterDailyRate?: number;
  counterDates?: {
    startsAt: Date;
    endsAt: Date;
  };
  cancellationReason?: string;
}

export interface TransitionResult {
  nextStatus: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  proposedDailyRate: number;
  totalPrice: number;
  cancellationReason?: string;
}

export function daysInclusive(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

export function getNegotiationTurn(booking: BookingStateSnapshot): BookingActorRole {
  const history = booking.negotiation || [];
  if (history.length === 0) {
    return 'HYPERMARKET';
  }
  const last = history[history.length - 1];
  return last.role === 'HYPERMARKET' ? 'COMPANY' : 'HYPERMARKET';
}

/**
 * Pure helper: returns the list of actions a role may perform on a booking
 * in its current state. The UI calls this so its buttons always match the
 * server's validation in transitionBooking().
 */
export function getAllowedActions(
  booking: BookingStateSnapshot,
  role: BookingActorRole,
): BookingAction[] {
  const { status } = booking;

  // Terminal states
  if (status === 'REFUSED' || status === 'CANCELLED') return [];

  // ACCEPTED: only cancel (both roles, but reason required)
  if (status === 'ACCEPTED') return ['CANCEL'];

  // PENDING: HYPERMARKET decides, COMPANY can only cancel
  if (status === 'PENDING') {
    if (role === 'COMPANY') return ['CANCEL'];
    const actions: BookingAction[] = ['ACCEPT', 'REFUSE'];
    if (countCounterOffers(booking.negotiation) < MAX_COUNTER_OFFERS) {
      actions.push('COUNTER');
    }
    return actions;
  }

  // COUNTER_OFFER: only the party whose turn it is may act
  if (status === 'COUNTER_OFFER') {
    const activeRole = getNegotiationTurn(booking);
    if (role !== activeRole) return [];

    const canCounter = countCounterOffers(booking.negotiation) < MAX_COUNTER_OFFERS;

    if (role === 'HYPERMARKET') {
      const actions: BookingAction[] = ['ACCEPT', 'REFUSE'];
      if (canCounter) actions.push('COUNTER');
      return actions;
    }
    // COMPANY
    const actions: BookingAction[] = ['ACCEPT'];
    if (canCounter) actions.push('COUNTER');
    actions.push('CANCEL');
    return actions;
  }

  return [];
}

export function countCounterOffers(history?: NegotiationTurn[]): number {
  if (!history || history.length === 0) return 0;
  // A counter offer is any negotiation round after the initial creation that proposes terms
  // or any message whose role is responding to the other party's proposal
  return history.filter(
    // proposedDates comes back as {} from Mongoose when empty: only complete dates count.
    (h, idx) => idx > 0 && (h.proposedDailyRate != null || (h.proposedDates?.startsAt != null && h.proposedDates?.endsAt != null)),
  ).length;
}

export const MAX_COUNTER_OFFERS = 6;

/** Price and dates are compared independently; a counter must change at least one of them. */
export function assertCounterChanges(current: Pick<BookingStateSnapshot, 'proposedDailyRate' | 'startsAt' | 'endsAt'>, rate: number, startsAt: Date, endsAt: Date) {
  const rateChanged = rate !== current.proposedDailyRate;
  const datesChanged = startsAt.getTime() !== current.startsAt.getTime() || endsAt.getTime() !== current.endsAt.getTime();
  if (!rateChanged && !datesChanged) throw new BookingTransitionError(400, 'La contre-proposition doit modifier le tarif ou les dates.', 'COUNTER_UNCHANGED');
}

/**
 * Pure state machine transition function.
 * Validates role permissions, turn-taking, and calculates final prices.
 */
export function transitionBooking(
  booking: BookingStateSnapshot,
  action: BookingAction,
  actorRole: BookingActorRole,
  payload?: TransitionPayload,
): TransitionResult {
  // 1. Terminal states
  if (booking.status === 'REFUSED' || booking.status === 'CANCELLED') {
    throw new BookingTransitionError(
      400,
      `Cette réservation est terminée (${booking.status}) et ne peut plus être modifiée.`,
      'TERMINAL_STATE',
    );
  }

  // 2. ACCEPTED state -> Only cancellation is allowed
  if (booking.status === 'ACCEPTED') {
    if (action !== 'CANCEL') {
      throw new BookingTransitionError(
        400,
        'Impossible de modifier une réservation déjà confirmée (seule l\'annulation est autorisée).',
        'ALREADY_ACCEPTED',
      );
    }
    const reason = payload?.cancellationReason?.trim() || payload?.message?.trim();
    if (!reason) {
      throw new BookingTransitionError(
        400,
        'Un motif d\'annulation est obligatoire pour annuler une réservation confirmée.',
        'CANCELLATION_REASON_REQUIRED',
      );
    }
    return {
      nextStatus: 'CANCELLED',
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      proposedDailyRate: booking.proposedDailyRate,
      totalPrice: booking.totalPrice ?? daysInclusive(booking.startsAt, booking.endsAt) * booking.proposedDailyRate,
      cancellationReason: reason,
    };
  }

  // 3. PENDING state
  if (booking.status === 'PENDING') {
    if (actorRole === 'COMPANY') {
      if (action !== 'CANCEL') {
        throw new BookingTransitionError(
          403,
          'En attente de réponse du magasin : vous pouvez uniquement annuler votre demande.',
          'FORBIDDEN_ACTION',
        );
      }
      return {
        nextStatus: 'CANCELLED',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        proposedDailyRate: booking.proposedDailyRate,
        totalPrice: booking.totalPrice ?? daysInclusive(booking.startsAt, booking.endsAt) * booking.proposedDailyRate,
        cancellationReason: payload?.cancellationReason || payload?.message || 'Annulé par la marque',
      };
    }

    // actorRole === 'HYPERMARKET'
    if (action === 'CANCEL') {
      throw new BookingTransitionError(
        400,
        'Le magasin doit refuser la demande plutôt que l\'annuler.',
        'FORBIDDEN_ACTION',
      );
    }

    if (action === 'ACCEPT') {
      const days = daysInclusive(booking.startsAt, booking.endsAt);
      return {
        nextStatus: 'ACCEPTED',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        proposedDailyRate: booking.proposedDailyRate,
        totalPrice: days * booking.proposedDailyRate,
      };
    }

    if (action === 'REFUSE') {
      return {
        nextStatus: 'REFUSED',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        proposedDailyRate: booking.proposedDailyRate,
        totalPrice: booking.totalPrice ?? daysInclusive(booking.startsAt, booking.endsAt) * booking.proposedDailyRate,
      };
    }

    if (action === 'COUNTER') {
      const counterCount = countCounterOffers(booking.negotiation);
      if (counterCount >= MAX_COUNTER_OFFERS) {
        throw new BookingTransitionError(
          400,
          `Nombre maximal de contre-propositions atteint (${MAX_COUNTER_OFFERS} max).`,
          'MAX_COUNTERS_REACHED',
        );
      }

      const nextStartsAt = payload?.counterDates?.startsAt ?? booking.startsAt;
      const nextEndsAt = payload?.counterDates?.endsAt ?? booking.endsAt;
      if (nextStartsAt > nextEndsAt) {
        throw new BookingTransitionError(
          400,
          'La date de début doit être antérieure à la date de fin.',
          'INVALID_DATES',
        );
      }
      const nextRate = payload?.counterDailyRate ?? booking.proposedDailyRate;
      assertCounterChanges(booking, nextRate, nextStartsAt, nextEndsAt);
      const days = daysInclusive(nextStartsAt, nextEndsAt);
      return {
        nextStatus: 'COUNTER_OFFER',
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        proposedDailyRate: nextRate,
        totalPrice: days * nextRate,
      };
    }
  }

  // 4. COUNTER_OFFER state
  if (booking.status === 'COUNTER_OFFER') {
    const activeRole = getNegotiationTurn(booking);
    if (actorRole !== activeRole) {
      throw new BookingTransitionError(
        409,
        'Ce n\'est pas votre tour de répondre à cette contre-proposition.',
        'NOT_YOUR_TURN',
      );
    }

    if (action === 'ACCEPT') {
      const days = daysInclusive(booking.startsAt, booking.endsAt);
      return {
        nextStatus: 'ACCEPTED',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        proposedDailyRate: booking.proposedDailyRate,
        totalPrice: days * booking.proposedDailyRate,
      };
    }

    if (action === 'REFUSE') {
      if (actorRole === 'COMPANY') {
        throw new BookingTransitionError(
          400,
          'La marque doit utiliser l\'action Annuler plutôt que Refuser.',
          'FORBIDDEN_ACTION',
        );
      }
      return {
        nextStatus: 'REFUSED',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        proposedDailyRate: booking.proposedDailyRate,
        totalPrice: booking.totalPrice ?? daysInclusive(booking.startsAt, booking.endsAt) * booking.proposedDailyRate,
      };
    }

    if (action === 'CANCEL') {
      if (actorRole === 'HYPERMARKET') {
        throw new BookingTransitionError(
          400,
          'Le magasin doit utiliser l\'action Refuser plutôt qu\'Annuler.',
          'FORBIDDEN_ACTION',
        );
      }
      return {
        nextStatus: 'CANCELLED',
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        proposedDailyRate: booking.proposedDailyRate,
        totalPrice: booking.totalPrice ?? daysInclusive(booking.startsAt, booking.endsAt) * booking.proposedDailyRate,
        cancellationReason: payload?.cancellationReason || payload?.message || 'Annulé par la marque',
      };
    }

    if (action === 'COUNTER') {
      const counterCount = countCounterOffers(booking.negotiation);
      if (counterCount >= MAX_COUNTER_OFFERS) {
        throw new BookingTransitionError(
          400,
          `Nombre maximal de contre-propositions atteint (${MAX_COUNTER_OFFERS} max).`,
          'MAX_COUNTERS_REACHED',
        );
      }

      const nextStartsAt = payload?.counterDates?.startsAt ?? booking.startsAt;
      const nextEndsAt = payload?.counterDates?.endsAt ?? booking.endsAt;
      if (nextStartsAt > nextEndsAt) {
        throw new BookingTransitionError(
          400,
          'La date de début doit être antérieure à la date de fin.',
          'INVALID_DATES',
        );
      }
      const nextRate = payload?.counterDailyRate ?? booking.proposedDailyRate;
      assertCounterChanges(booking, nextRate, nextStartsAt, nextEndsAt);
      const days = daysInclusive(nextStartsAt, nextEndsAt);
      return {
        nextStatus: 'COUNTER_OFFER',
        startsAt: nextStartsAt,
        endsAt: nextEndsAt,
        proposedDailyRate: nextRate,
        totalPrice: days * nextRate,
      };
    }
  }

  throw new BookingTransitionError(
    400,
    `Action ${action} non reconnue pour le statut ${booking.status}.`,
    'UNKNOWN_ACTION',
  );
}
