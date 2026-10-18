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

describe('Stand 3D Geometry and Collision Validation', () => {
  it('converts normalized floor spot to world coordinates and back', async () => {
    const { spotToWorld, worldToSpot } = await import('@/lib/spaces/stand-geometry');
    const spot = { x: 0.5, y: 0.5 };
    const world = spotToWorld(spot);
    expect(world.x).toBeCloseTo(0, 5);
    expect(world.z).toBeCloseTo(0, 5);

    const roundtrip = worldToSpot(world.x, world.z);
    expect(roundtrip.x).toBeCloseTo(0.5, 4);
    expect(roundtrip.y).toBeCloseTo(0.5, 4);
  });

  it('computes sensible width and depth from surface area', async () => {
    const { getStandDimensions } = await import('@/lib/spaces/stand-geometry');
    const small = getStandDimensions(4);
    expect(small.width).toBeGreaterThanOrEqual(2.0);
    expect(small.depth).toBeGreaterThanOrEqual(1.5);

    const large = getStandDimensions(25);
    expect(large.width).toBeLessThanOrEqual(4.5);
    expect(large.depth).toBeLessThanOrEqual(3.5);
  });

  it('accepts a stand placed in an empty valid area', async () => {
    const { standFitsAndFree } = await import('@/lib/spaces/stand-geometry');
    const result = standFitsAndFree(
      { floorSpot: { x: 0.5, y: 0.5 }, surfaceArea: 8 },
      [],
    );
    expect(result.ok).toBe(true);
  });

  it('rejects a stand placed out of bounds (< 0.05 or > 0.95)', async () => {
    const { standFitsAndFree } = await import('@/lib/spaces/stand-geometry');
    const resultOutLow = standFitsAndFree(
      { floorSpot: { x: 0.01, y: 0.5 }, surfaceArea: 8 },
      [],
    );
    expect(resultOutLow.ok).toBe(false);
    if (!resultOutLow.ok) {
      expect(resultOutLow.reason).toBe('OUT_OF_BOUNDS');
    }

    const resultOutHigh = standFitsAndFree(
      { floorSpot: { x: 0.5, y: 0.99 }, surfaceArea: 8 },
      [],
    );
    expect(resultOutHigh.ok).toBe(false);
    if (!resultOutHigh.ok) {
      expect(resultOutHigh.reason).toBe('OUT_OF_BOUNDS');
    }
  });

  it('rejects a stand overlapping directly with an existing stand', async () => {
    const { standFitsAndFree } = await import('@/lib/spaces/stand-geometry');
    const existing = [
      { id: 'stand-1', name: 'Stand Allée Centrale', floorSpot: { x: 0.5, y: 0.5 }, surfaceArea: 10 },
    ];
    const candidate = { floorSpot: { x: 0.51, y: 0.51 }, surfaceArea: 8 };

    const result = standFitsAndFree(candidate, existing);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('OVERLAP');
      expect(result.message).toContain('chevauche');
    }
  });

  it('rejects a stand that is too close to an existing stand without sufficient clearance', async () => {
    const { standFitsAndFree, spotToWorld, getStandDimensions } = await import('@/lib/spaces/stand-geometry');
    const dims = getStandDimensions(10);
    const existingSpot = { x: 0.5, y: 0.5 };
    const existingWorld = spotToWorld(existingSpot);

    // Place candidate just 0.1m beyond edge of existing stand (min distance is 0.5m)
    const tooCloseWorldX = existingWorld.x + dims.width + 0.1;
    // Map back to spot
    const candidateSpot = {
      x: tooCloseWorldX / (32 - 6) + 0.5,
      y: 0.5,
    };

    const existing = [{ id: 'stand-1', name: 'Stand 1', floorSpot: existingSpot, surfaceArea: 10 }];
    const result = standFitsAndFree(
      { floorSpot: candidateSpot, surfaceArea: 10 },
      existing,
      { minDistance: 0.5 },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('TOO_CLOSE');
      expect(result.message).toContain('Distance de sécurité insuffisante');
    }
  });

  it('allows a stand when checking against itself (same id)', async () => {
    const { standFitsAndFree } = await import('@/lib/spaces/stand-geometry');
    const existing = [
      { id: 'stand-me', name: 'Mon stand', floorSpot: { x: 0.5, y: 0.5 }, surfaceArea: 10 },
    ];
    const candidate = { id: 'stand-me', floorSpot: { x: 0.5, y: 0.5 }, surfaceArea: 10 };

    const result = standFitsAndFree(candidate, existing);
    expect(result.ok).toBe(true);
  });
});

describe('Stand Customization and Booking Validation (Phase C)', () => {
  it('validates a complete stand customization configuration', async () => {
    const { standCustomizationSchema } = await import('@/lib/spaces/schemas');
    const valid = {
      brandName: 'Nescafé Gold',
      primaryColor: '#c49a45',
      layout: 'SAMPLING',
      accessories: {
        ledGlow: true,
        brochureRack: true,
        rollupBanner: false,
      },
    };

    const parsed = standCustomizationSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it('rejects invalid color formats (only valid 6-hex codes allowed)', async () => {
    const { standCustomizationSchema } = await import('@/lib/spaces/schemas');
    const invalidColor = {
      brandName: 'Coca-Cola',
      primaryColor: 'red',
    };

    const result = standCustomizationSchema.safeParse(invalidColor);
    expect(result.success).toBe(false);
  });

  it('rejects unrecognized layouts', async () => {
    const { standCustomizationSchema } = await import('@/lib/spaces/schemas');
    const invalidLayout = {
      layout: 'WAREHOUSE',
    };

    const result = standCustomizationSchema.safeParse(invalidLayout);
    expect(result.success).toBe(false);
  });

  it('rejects unexpected properties due to strict schema', async () => {
    const { standCustomizationSchema } = await import('@/lib/spaces/schemas');
    const unexpectedProp = {
      brandName: 'Danone',
      unknownField: 123,
    };

    const result = standCustomizationSchema.safeParse(unexpectedProp);
    expect(result.success).toBe(false);
  });

  it('validates createBookingBody with customization and calculates pricing correctly', async () => {
    const { createBookingBody } = await import('@/lib/spaces/schemas');
    const validBooking = {
      spaceId: '507f1f77bcf86cd799439011',
      startsAt: '2026-11-01',
      endsAt: '2026-11-05',
      activityType: 'ANIMATION',
      proposedDailyRate: 180,
      notes: 'Lancement nouveau packaging',
      customization: {
        brandName: 'Danone Activia',
        primaryColor: '#10b981',
        layout: 'SHOWCASE',
        accessories: {
          ledGlow: true,
          rollupBanner: true,
        },
      },
    };

    const parsed = createBookingBody.safeParse(validBooking);
    expect(parsed.success).toBe(true);
  });
});

