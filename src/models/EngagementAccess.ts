import mongoose, { Model, Schema, Types } from 'mongoose';
import { ACCESS_PERMISSIONS, type AccessPermission } from '@/lib/engagement/constants';

/**
 * An explicit, per-session grant: this user may operate and/or redeem coupons for this session of this brand.
 * Role alone never gives access. Revoking keeps the row (`revokedAt`) so history stays explainable.
 */
export interface EngagementAccessDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  permissions: AccessPermission[];
  grantedBy: Types.ObjectId;
  revokedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<EngagementAccessDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'EngagementSession', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    permissions: { type: [{ type: String, enum: ACCESS_PERMISSIONS }], required: true },
    grantedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ sessionId: 1, userId: 1 }, { unique: true });
schema.index({ userId: 1, revokedAt: 1 }); // "my sessions"

if (mongoose.models.EngagementAccess) mongoose.deleteModel('EngagementAccess');
export const EngagementAccess: Model<EngagementAccessDoc> = mongoose.model<EngagementAccessDoc>('EngagementAccess', schema);
