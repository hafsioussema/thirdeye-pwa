import mongoose, { Model, Schema, Types } from 'mongoose';
import { ROLES, Role } from '@/lib/auth/roles';

export interface UserDoc {
  _id: Types.ObjectId;
  email: string; // always stored lowercase + trimmed
  name: string;
  passwordHash?: string; // select:false, only loaded with .select('+passwordHash')
  role: Role;
  isActive: boolean;
  failedLogins: number;
  lockedUntil?: Date | null;
  /** Admin-created accounts get a temporary password and must change it first. */
  mustChangePassword: boolean;
  /** PROJECT_MANAGER: unset = applicant, set = hired by an HR_MANAGER. SALES_PROMOTER: set at sign-up. */
  hiredAt?: Date | null;
  hiredBy?: Types.ObjectId | null;
  /** @deprecated ProfessionalProfile is the source of truth. Kept for lazy migration. */
  phone?: string;
  /** @deprecated ProfessionalProfile is the source of truth. Kept for lazy migration. */
  bio?: string;
  /** @deprecated ProfessionalProfile is the source of truth. Kept for lazy migration. */
  skills: string[];
  /** Linked Ethereum wallet for cryptographic agreement signing. */
  walletAddress?: string | null;
  /** When the wallet proof of possession was verified and linked. */
  walletLinkedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<UserDoc>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    isActive: { type: Boolean, default: true },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    mustChangePassword: { type: Boolean, default: false },
    hiredAt: { type: Date },
    hiredBy: { type: Schema.Types.ObjectId, ref: 'User' },
    phone: { type: String, maxlength: 30 },
    bio: { type: String, maxlength: 2000 },
    skills: { type: [String], default: [] },
    walletAddress: { type: String, lowercase: true, trim: true, default: null },
    walletLinkedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ walletAddress: 1 }, { unique: true, partialFilterExpression: { walletAddress: { $type: 'string' } } });

export const User: Model<UserDoc> = (mongoose.models.User as Model<UserDoc>) ?? mongoose.model<UserDoc>('User', schema);

/** The only user shape that ever leaves the API. Never return a raw document. */
export function toPublicUser(u: UserDoc) {
  return {
    id: String(u._id),
    email: u.email,
    name: u.name,
    role: u.role,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    // Sales promoters don't wait for HR: hired from the day they joined.
    hiredAt: u.hiredAt ?? (u.role === Role.SALES_PROMOTER ? (u.createdAt ?? null) : null),
    phone: u.phone ?? null,
    bio: u.bio ?? null,
    skills: u.skills ?? [],
    walletAddress: u.walletAddress ?? null,
    walletLinkedAt: u.walletLinkedAt ? u.walletLinkedAt.toISOString() : null,
    createdAt: u.createdAt,
  };
}
