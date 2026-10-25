import mongoose, { Model, Schema, Types } from 'mongoose';
import { CareerLevelKey } from '@/lib/career/levels';

export const CAREER_LEVELS = Object.values(CareerLevelKey) as [CareerLevelKey, ...CareerLevelKey[]];

export type ProfileLocation = {
  type: 'Point';
  coordinates: [number, number];
};

export type ProfileExperience = {
  title: string;
  organization: string;
  startDate: Date;
  endDate?: Date | null;
  description?: string;
};

export type ProfileAvailability = {
  days: string[];
  from: string;
  to: string;
};

export type ProfileStats = {
  missions: number;
  hours: number;
  brands: string[];
  campaigns: string[];
  ratingAvg: number;
  ratingCount: number;
  reliability: number;
};

export interface ProfessionalProfileDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  headline?: string;
  bio?: string;
  phone?: string;
  city?: string;
  location?: ProfileLocation;
  skills: Types.ObjectId[];
  experiences: ProfileExperience[];
  availability?: ProfileAvailability;
  careerLevel: CareerLevelKey;
  stats: ProfileStats;
  /** SHA-256 of the bearer value used by /api/cv/:token. */
  shareToken?: string | null;
  shareEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const experienceSchema = new Schema<ProfileExperience>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    organization: { type: String, required: true, trim: true, maxlength: 120 },
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    description: { type: String, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const locationSchema = new Schema<ProfileLocation>(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

const schema = new Schema<ProfessionalProfileDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    headline: { type: String, trim: true, maxlength: 160 },
    bio: { type: String, trim: true, maxlength: 2000 },
    phone: { type: String, trim: true, maxlength: 30 },
    city: { type: String, trim: true, maxlength: 100 },
    location: { type: locationSchema, default: undefined },
    skills: { type: [{ type: Schema.Types.ObjectId, ref: 'Skill' }], default: [], validate: { validator: (value: Types.ObjectId[]) => value.length <= 30, message: 'Maximum 30 skills' } },
    experiences: { type: [experienceSchema], default: [], validate: { validator: (value: ProfileExperience[]) => value.length <= 20, message: 'Maximum 20 experiences' } },
    availability: {
      days: { type: [String], default: [] },
      from: { type: String },
      to: { type: String },
    },
    careerLevel: { type: String, enum: CAREER_LEVELS, default: CareerLevelKey.BEGINNER },
    stats: {
      missions: { type: Number, default: 0 },
      hours: { type: Number, default: 0 },
      brands: { type: [String], default: [] },
      campaigns: { type: [String], default: [] },
      ratingAvg: { type: Number, default: 0 },
      ratingCount: { type: Number, default: 0 },
      reliability: { type: Number, default: 0 },
    },
    shareToken: { type: String, default: null },
    shareEnabled: { type: Boolean, default: false },
  },
  { timestamps: true },
);

schema.index({ userId: 1 }, { unique: true });
schema.index({ location: '2dsphere' });
schema.index({ skills: 1, city: 1, careerLevel: 1, _id: 1 });

export const ProfessionalProfile: Model<ProfessionalProfileDoc> =
  (mongoose.models.ProfessionalProfile as Model<ProfessionalProfileDoc>) ?? mongoose.model<ProfessionalProfileDoc>('ProfessionalProfile', schema);
