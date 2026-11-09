import mongoose, { Model, Schema, Types } from 'mongoose';
import { CareerLevelKey } from '@/lib/career/levels';
import { Role } from '@/lib/auth/roles';

export const OFFER_TARGET_ROLES = [Role.PROJECT_MANAGER, Role.SALES_PROMOTER] as const;
export type OfferTargetRole = (typeof OFFER_TARGET_ROLES)[number];

export const OfferPayUnit = {
  HOUR: 'HOUR',
  DAY: 'DAY',
  MISSION: 'MISSION',
} as const;
export type OfferPayUnit = (typeof OfferPayUnit)[keyof typeof OfferPayUnit];
export const OFFER_PAY_UNITS = Object.values(OfferPayUnit) as [OfferPayUnit, ...OfferPayUnit[]];

export const OfferStatus = {
  DRAFT: 'DRAFT',
  OPEN: 'OPEN',
  FILLED: 'FILLED',
  CLOSED: 'CLOSED',
} as const;
export type OfferStatus = (typeof OfferStatus)[keyof typeof OfferStatus];
export const OFFER_STATUSES = Object.values(OfferStatus) as [OfferStatus, ...OfferStatus[]];

export type OfferLocation = {
  type: 'Point';
  coordinates: [number, number];
};

export type OfferSchedule = {
  days: string[];
  from: string;
  to: string;
};

/**
 * The store the promoters of an offer work in, as on the Team map (name and pin): the missions made when they are
 * accepted take it. Separate from `location`, which matching uses as a distance filter.
 */
export type OfferStore = {
  name: string;
  location: { lat: number; lng: number };
};

export interface JobOfferDoc {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  targetRole: OfferTargetRole;
  title: string;
  description: string;
  headcount: number;
  city: string;
  location?: OfferLocation;
  startDate: Date;
  endDate: Date;
  schedule: OfferSchedule;
  payCents: number;
  payUnit: OfferPayUnit;
  requiredSkills: Types.ObjectId[];
  minLevel: CareerLevelKey;
  campaignId?: Types.ObjectId | null;
  /** Offers for promoters only. */
  store?: OfferStore | null;
  status: OfferStatus;
  filledCount: number;
  publishedAt?: Date | null;
  closedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema<OfferLocation>(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

const scheduleSchema = new Schema<OfferSchedule>(
  {
    days: { type: [String], required: true, validate: { validator: (value: string[]) => value.length > 0 && value.length <= 7, message: 'Schedule days are required' } },
    from: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    to: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
  },
  { _id: false },
);

const storeSchema = new Schema<OfferStore>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    location: {
      lat: { type: Number, required: true, min: -90, max: 90 },
      lng: { type: Number, required: true, min: -180, max: 180 },
    },
  },
  { _id: false },
);

const schema = new Schema<JobOfferDoc>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    targetRole: { type: String, enum: OFFER_TARGET_ROLES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    headcount: { type: Number, required: true, min: 1, max: 200 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    location: { type: locationSchema, default: undefined },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    schedule: { type: scheduleSchema, required: true },
    payCents: { type: Number, required: true, min: 0, validate: { validator: Number.isInteger, message: 'payCents must be an integer' } },
    payUnit: { type: String, enum: OFFER_PAY_UNITS, required: true },
    requiredSkills: { type: [{ type: Schema.Types.ObjectId, ref: 'Skill' }], default: [], validate: { validator: (value: Types.ObjectId[]) => value.length <= 30, message: 'Maximum 30 required skills' } },
    minLevel: { type: String, enum: Object.values(CareerLevelKey), default: CareerLevelKey.BEGINNER },
    campaignId: { type: Schema.Types.ObjectId, default: null },
    store: { type: storeSchema, default: undefined },
    status: { type: String, enum: OFFER_STATUSES, default: OfferStatus.DRAFT },
    filledCount: { type: Number, default: 0, min: 0 },
    publishedAt: { type: Date },
    closedAt: { type: Date },
  },
  { timestamps: true },
);

schema.pre('validate', function validateDates() {
  if (this.endDate < this.startDate) this.invalidate('endDate', 'endDate must be on or after startDate');
});

schema.index({ ownerId: 1, status: 1 });
schema.index({ status: 1, targetRole: 1, city: 1 });
schema.index({ location: '2dsphere' });

export const JobOffer: Model<JobOfferDoc> = (mongoose.models.JobOffer as Model<JobOfferDoc>) ?? mongoose.model<JobOfferDoc>('JobOffer', schema);
