// Shared by the server and client components: no server-only imports here.

export const SURVEY_STATUSES = ['draft', 'published', 'archived'] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];

export const INCENTIVE_STATUSES = ['draft', 'active', 'suspended', 'archived'] as const;
export type IncentiveStatus = (typeof INCENTIVE_STATUSES)[number];

export const SESSION_STATUSES = ['draft', 'scheduled', 'live', 'paused', 'closed', 'archived'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const COUPON_STATUSES = ['issued', 'redeemed'] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];

/** What happened to the coupon of one submission. `pending` only exists between the insert and the issuance. */
export const COUPON_OUTCOMES = ['pending', 'issued', 'none_no_offer', 'none_exhausted', 'none_unavailable', 'none_assisted'] as const;
export type CouponOutcome = (typeof COUPON_OUTCOMES)[number];

/** `operate` = open/pause/close the session, show its QR, see counters. `redeem` = validate coupons of the session. */
export const ACCESS_PERMISSIONS = ['operate', 'redeem'] as const;
export type AccessPermission = (typeof ACCESS_PERMISSIONS)[number];

export const QUESTION_TYPES = ['rating', 'single', 'multiple', 'text'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Ratings are always 1 to RATING_MAX, so every rating question of every survey is comparable. */
export const RATING_MAX = 5;

/** An experiment compares exactly two variants. A is always the session's own survey and offer; B is the alternative. */
export const VARIANT_KEYS = ['A', 'B'] as const;
export type VariantKey = (typeof VARIANT_KEYS)[number];

export const RESPONSE_SOURCES = ['public', 'assisted'] as const;
export type ResponseSource = (typeof RESPONSE_SOURCES)[number];

export const LIMITS = {
  /** Assisted (offline) entries per sync request. */
  assistedBatch: 50,
  questions: 20,
  options: 10,
  prompt: 200,
  optionLabel: 80,
  textMax: 1000,
  textDefault: 500,
  title: 120,
  description: 600,
  /** Free text in a response never goes above this, whatever the question says. */
  answerBytes: 12_000,
  offerMaxQuantity: 100_000,
  sessionTarget: 100_000,
  /** A session lasts at most this many days. */
  sessionDays: 62,
  /** Grants per session. */
  grants: 20,
} as const;

export const SURVEY_LOCALES = ['fr', 'en', 'ar'] as const;
export type SurveyLocale = (typeof SURVEY_LOCALES)[number];
