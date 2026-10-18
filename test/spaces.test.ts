import { describe, expect, it } from 'vitest';
import { ALLOWED_ACTIVITIES } from '@/models/PromotionSpace';
import { BOOKING_STATUSES } from '@/models/Booking';

describe('Spaces and Bookings business domain rules', () => {
  it('defines all required commercial promotional activities', () => {
    expect(ALLOWED_ACTIVITIES).toContain('DEGUSTATION');
    expect(ALLOWED_ACTIVITIES).toContain('VENTE_DIRECTE');
    expect(ALLOWED_ACTIVITIES).toContain('ANIMATION');
    expect(ALLOWED_ACTIVITIES).toContain('LANCEMENT_PRODUIT');
    expect(ALLOWED_ACTIVITIES).toContain('STREET_MARKETING');
  });

  it('defines all required negotiation and booking statuses', () => {
    expect(BOOKING_STATUSES).toContain('PENDING');
    expect(BOOKING_STATUSES).toContain('ACCEPTED');
    expect(BOOKING_STATUSES).toContain('REFUSED');
    expect(BOOKING_STATUSES).toContain('COUNTER_OFFER');
    expect(BOOKING_STATUSES).toContain('CANCELLED');
  });

  it('computes booking duration in days inclusive correctly', () => {
    const startsAt = new Date(Date.UTC(2026, 9, 20));
    const endsAt = new Date(Date.UTC(2026, 9, 22)); // 20, 21, 22 = 3 days
    const days = Math.round((endsAt.getTime() - startsAt.getTime()) / 86400000) + 1;
    expect(days).toBe(3);

    const dailyRate = 150;
    const totalPrice = days * dailyRate;
    expect(totalPrice).toBe(450);
  });
});
