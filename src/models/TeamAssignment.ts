import mongoose, { Model, Schema, Types } from 'mongoose';

/**
 * A Sales Promoter working in a Project Manager's team for a period of whole days.
 * Days are stored as UTC midnight; `endsAt` is the last working day (inclusive).
 * The status is computed from the dates (`statusOf` in src/lib/teams/days.ts), only the manual outcomes are stored.
 */
export interface TeamAssignmentDoc {
  _id: Types.ObjectId;
  projectManagerId: Types.ObjectId;
  promoterId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  /** Store shown on the Team map; assignments with the same store and pin are grouped. */
  storeName?: string;
  /** The stand's pin on the real map, dropped by the PM until stands exist in the backend. */
  location?: { lat: number; lng: number } | null;
  /** The store building's real outline ([lng, lat] ring from OpenStreetMap), drawn in 3D on the Team map. */
  footprint?: [number, number][] | null;
  /** Where in the store (aisle, entrance...). Free text until stands exist in the backend. */
  place?: string;
  /**
   * Where the stand is on the 3D store plan, set by the PM: x from the left wall to the right one as you walk in, y from
   * the shop front to the back, both 0 to 1. Without it, the plan places the stand from its name.
   */
  floorSpot?: { x: number; y: number } | null;
  /**
   * Week days worked ("monday"...), as in the job offer's schedule: the other days between the two dates are days off
   * (no check-in, no alert, no hours, no stand to cover). Without it, every day. The first and last days are work days.
   */
  workDays?: string[] | null;
  /** Working hours each day, store time ("09:00" to "17:00"). Without it, DEFAULT_SHIFT (src/lib/teams/attendance.ts). */
  shift?: { from: string; to: string } | null;
  /** Daily goals set by the PM for this mission (units sold, shoppers spoken to); compared with the day reports. */
  goals?: { sales?: number | null; contacts?: number | null } | null;
  /**
   * What the mission is for: the PM's job offer it comes from (its pay prices the hours), that offer's campaign, and
   * the campaign's booked stand (a CampaignSpace accepted by the hypermarket). All optional: a PM can staff a stand
   * without an offer. Read by the campaign module through src/lib/teams/public.ts, never directly.
   */
  offerId?: Types.ObjectId | null;
  campaignId?: Types.ObjectId | null;
  campaignSpaceId?: Types.ObjectId | null;
  /** Set when the PM ends an active assignment early (endsAt is moved to that day). */
  endedAt?: Date | null;
  /** Set when the PM cancels an assignment before it starts. Cancelled rows never block other assignments. */
  cancelledAt?: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TeamAssignmentDoc>(
  {
    projectManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    promoterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    storeName: { type: String, trim: true, maxlength: 80 },
    location: { type: { _id: false, lat: { type: Number, min: -90, max: 90 }, lng: { type: Number, min: -180, max: 180 } }, default: undefined },
    footprint: { type: [[Number]], default: undefined },
    place: { type: String, trim: true, maxlength: 120 },
    floorSpot: { type: { _id: false, x: { type: Number, min: 0, max: 1 }, y: { type: Number, min: 0, max: 1 } }, default: undefined },
    workDays: { type: [{ type: String, enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] }], default: undefined },
    shift: { type: { _id: false, from: { type: String, match: /^\d{2}:\d{2}$/ }, to: { type: String, match: /^\d{2}:\d{2}$/ } }, default: undefined },
    goals: { type: { _id: false, sales: { type: Number, min: 0, max: 10000 }, contacts: { type: Number, min: 0, max: 10000 } }, default: undefined },
    offerId: { type: Schema.Types.ObjectId, ref: 'JobOffer' },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign' },
    campaignSpaceId: { type: Schema.Types.ObjectId, ref: 'CampaignSpace' },
    endedAt: { type: Date },
    cancelledAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ projectManagerId: 1, startsAt: -1 }); // a PM's team
schema.index({ campaignId: 1, startsAt: 1 }, { partialFilterExpression: { campaignId: { $exists: true } } }); // a campaign's promoters
schema.index({ promoterId: 1, startsAt: 1 }); // conflict checks

// Re-register on every evaluation: with `next dev` hot reload, reusing a cached model would keep the old schema and
// silently drop new fields. In production this module is evaluated once, so it changes nothing there.
if (mongoose.models.TeamAssignment) mongoose.deleteModel('TeamAssignment');
export const TeamAssignment: Model<TeamAssignmentDoc> = mongoose.model<TeamAssignmentDoc>('TeamAssignment', schema);
