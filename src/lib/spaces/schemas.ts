import { z } from 'zod';
import { ALLOWED_ACTIVITIES, BOOKING_STATUSES } from './constants';
import { floorPlanSchema } from './floor-plan';

export const idParams = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid id'),
});

// --- Store ---
export const updateStoreBody = z.strictObject({
  name: z.string().min(2).max(120),
  chain: z.string().min(2).max(80),
  type: z.enum(['HYPERMARKET', 'SUPERMARKET', 'MALL']),
  address: z.strictObject({
    street: z.string().min(3).max(200),
    city: z.string().min(2).max(100),
    postalCode: z.string().min(2).max(20),
    country: z.string().default('Tunisie'),
  }),
  location: z.strictObject({
    lng: z.number().min(-180).max(180),
    lat: z.number().min(-90).max(90),
  }),
  openingHours: z.string().min(3).max(150),
  photos: z.array(z.string().url()).default([]),
  contactEmail: z.string().email().max(120),
  contactPhone: z.string().min(4).max(30),
});

export const storeResponse = z.object({
  id: z.string(),
  name: z.string(),
  chain: z.string(),
  type: z.enum(['HYPERMARKET', 'SUPERMARKET', 'MALL']),
  ownerId: z.string(),
  address: z.object({
    street: z.string(),
    city: z.string(),
    postalCode: z.string(),
    country: z.string(),
  }),
  location: z.object({
    lng: z.number(),
    lat: z.number(),
  }),
  openingHours: z.string(),
  photos: z.array(z.string()),
  contactEmail: z.string(),
  contactPhone: z.string(),
  isActive: z.boolean(),
  floorPlan: z.any().nullable().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

// --- SpaceZone ---
export const createZoneBody = z.strictObject({
  name: z.string().min(2).max(100),
  description: z.string().max(300).optional(),
  color: z.string().max(30).optional(),
  order: z.number().int().default(0),
});

export const zoneResponse = z.object({
  id: z.string(),
  storeId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  color: z.string().nullable(),
  order: z.number(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

// --- PromotionSpace ---
export const createSpaceBody = z.strictObject({
  zoneId: z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid zoneId'),
  name: z.string().min(2).max(120),
  surfaceArea: z.number().min(0.5).max(500),
  agentCapacity: z.number().int().min(1).max(50).default(2),
  allowedActivities: z.array(z.enum(ALLOWED_ACTIVITIES)).min(1),
  equipmentProvided: z.array(z.string().max(80)).default([]),
  photos: z.array(z.string()).default([]),
  locationDetails: z.string().max(250).optional(),
  floorSpot: z
    .strictObject({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
    })
    .optional(),
  dimensions: z
    .strictObject({
      widthM: z.number().min(0.5),
      depthM: z.number().min(0.5),
      rotationDeg: z.number().optional(),
    })
    .optional(),
});

export const updateSpaceBody = z.strictObject({
  zoneId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  name: z.string().min(2).max(120).optional(),
  surfaceArea: z.number().min(0.5).max(500).optional(),
  agentCapacity: z.number().int().min(1).max(50).optional(),
  allowedActivities: z.array(z.enum(ALLOWED_ACTIVITIES)).min(1).optional(),
  equipmentProvided: z.array(z.string().max(80)).optional(),
  photos: z.array(z.string()).optional(),
  locationDetails: z.string().max(250).optional(),
  floorSpot: z
    .strictObject({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
    })
    .optional(),
  dimensions: z
    .strictObject({
      widthM: z.number().min(0.5),
      depthM: z.number().min(0.5),
      rotationDeg: z.number().optional(),
    })
    .optional(),
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']).optional(),
});

export const spaceResponse = z.object({
  id: z.string(),
  storeId: z.string(),
  zoneId: z.string(),
  name: z.string(),
  surfaceArea: z.number(),
  agentCapacity: z.number(),
  allowedActivities: z.array(z.enum(ALLOWED_ACTIVITIES)),
  equipmentProvided: z.array(z.string()),
  photos: z.array(z.string()),
  locationDetails: z.string().nullable(),
  floorSpot: z.object({ x: z.number(), y: z.number() }).nullable(),
  dimensions: z.object({
    widthM: z.number(),
    depthM: z.number(),
    rotationDeg: z.number().optional(),
  }),
  status: z.enum(['ACTIVE', 'MAINTENANCE', 'INACTIVE']),
  createdAt: z.date(),
  updatedAt: z.date(),
});

// --- SpaceOffer ---
export const createOfferBody = z.strictObject({
  spaceId: z.string().regex(/^[0-9a-f]{24}$/i),
  title: z.string().min(2).max(120),
  description: z.string().max(1000).optional(),
  pricePerDay: z.number().min(1),
  pricePerWeek: z.number().min(1).optional(),
  pricePerCampaign: z.number().min(1).optional(),
  minDurationDays: z.number().int().min(1).default(1),
  maxDurationDays: z.number().int().min(1).optional(),
  restrictions: z.array(z.string().max(100)).default([]),
  isPublished: z.boolean().default(true),
}).refine(v => v.maxDurationDays == null || v.maxDurationDays >= v.minDurationDays, { message: 'La durée maximale doit être supérieure à la durée minimale', path: ['maxDurationDays'] });

export const updateOfferBody = z.strictObject({
  title: z.string().min(2).max(120).optional(), description: z.string().max(1000).optional(),
  pricePerDay: z.number().min(1).optional(), pricePerWeek: z.number().min(1).nullable().optional(),
  pricePerCampaign: z.number().min(1).nullable().optional(), minDurationDays: z.number().int().min(1).optional(),
  maxDurationDays: z.number().int().min(1).nullable().optional(), restrictions: z.array(z.string().max(100)).optional(),
  isPublished: z.boolean().optional(), archive: z.literal(true).optional(),
});

export const offerResponse = z.object({
  id: z.string(),
  spaceId: z.string(),
  storeId: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  pricePerDay: z.number(),
  pricePerWeek: z.number().nullable(),
  pricePerCampaign: z.number().nullable(),
  minDurationDays: z.number(),
  maxDurationDays: z.number().nullable(),
  restrictions: z.array(z.string()),
  isPublished: z.boolean(),
  archivedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

// --- Booking ---
export const standCustomizationSchema = z.strictObject({
  brandName: z.string().min(1).max(60).optional(),
  primaryColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  layout: z.enum(['SAMPLING', 'RECEPTION', 'SHOWCASE']).optional(),
  accessories: z
    .strictObject({
      ledGlow: z.boolean().optional(),
      brochureRack: z.boolean().optional(),
      rollupBanner: z.boolean().optional(),
    })
    .optional(),
});

export const createBookingBody = z.strictObject({
  offerId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  spaceId: z.string().regex(/^[0-9a-f]{24}$/i),
  startsAt: z.iso.date(),
  endsAt: z.iso.date(),
  activityType: z.enum(ALLOWED_ACTIVITIES),
  proposedDailyRate: z.number().min(1),
  notes: z.string().max(500).optional(),
  customization: standCustomizationSchema.optional(),
});

export const respondBookingBody = z.strictObject({
  action: z.enum(['ACCEPT', 'REFUSE', 'COUNTER', 'CANCEL']),
  message: z.string().min(1).max(1000),
  counterDailyRate: z.number().min(1).optional(),
  counterDates: z
    .strictObject({
      startsAt: z.iso.date(),
      endsAt: z.iso.date(),
    })
    .optional(),
  cancellationReason: z.string().min(1).max(300).optional(),
});

export const counterBookingBody = z.strictObject({
  action: z.enum(['ACCEPT', 'COUNTER', 'CANCEL']),
  message: z.string().min(1).max(1000),
  counterDailyRate: z.number().min(1).optional(),
  counterDates: z
    .strictObject({
      startsAt: z.iso.date(),
      endsAt: z.iso.date(),
    })
    .optional(),
  cancellationReason: z.string().min(1).max(300).optional(),
});

export const bookingResponse = z.object({
  storeName: z.string().nullable().optional(), spaceName: z.string().nullable().optional(), companyName: z.string().nullable().optional(),
  id: z.string(),
  spaceId: z.string(),
  storeId: z.string(),
  companyId: z.string(),
  campaignId: z.string().nullable(),
  startsAt: z.date(),
  endsAt: z.date(),
  proposedDailyRate: z.number(),
  totalPrice: z.number(),
  activityType: z.enum(ALLOWED_ACTIVITIES),
  status: z.enum(BOOKING_STATUSES),
  notes: z.string().nullable(),
  customization: standCustomizationSchema.nullable().optional(),
  negotiation: z.array(
    z.object({
      senderId: z.string(),
      role: z.enum(['HYPERMARKET', 'COMPANY']),
      message: z.string(),
      proposedDailyRate: z.number().nullable(),
      proposedDates: z.object({ startsAt: z.date(), endsAt: z.date() }).nullable(),
      createdAt: z.date(),
    }),
  ),
  cancellationReason: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const storePublicPlanResponse = z.object({
  storeId: z.string(),
  name: z.string(),
  chain: z.string(),
  type: z.string(),
  floorPlan: floorPlanSchema.nullable(),
  spaces: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      surfaceArea: z.number(),
      dimensions: z.object({
        width: z.number(),
        depth: z.number(),
      }),
      floorSpot: z
        .object({
          x: z.number(),
          y: z.number(),
        })
        .nullable(),
      agentCapacity: z.number(),
      allowedActivities: z.array(z.string()),
      equipmentProvided: z.array(z.string()),
    }),
  ),
});
