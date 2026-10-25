export const ALLOWED_ACTIVITIES = [
  'DEGUSTATION',
  'VENTE_DIRECTE',
  'ANIMATION',
  'LANCEMENT_PRODUIT',
  'STREET_MARKETING',
] as const;

export type AllowedActivity = (typeof ALLOWED_ACTIVITIES)[number];

export const BOOKING_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'REFUSED',
  'COUNTER_OFFER',
  'CANCELLED',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];
