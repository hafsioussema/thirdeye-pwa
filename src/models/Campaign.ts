import mongoose, { Model, Schema, Types } from 'mongoose';
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_TYPES,
  type CampaignNeeds,
  type CampaignProducts,
  type CampaignType,
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  PRODUCT_CATEGORIES,
  PROMOTER_LEVELS,
} from '@/lib/campaigns/types';
import { CHAIN_KEYS, type ChainKey } from '@/lib/campaigns/chains';

/**
 * A brand's (COMPANY) marketing campaign in hypermarkets.
 * Days are stored as UTC midnight; `endsAt` is the last day (inclusive). The budget is in Tunisian dinars (TND, up to
 * 3 decimals). The status is computed from the dates and the two markers below (`statusOf` in src/lib/campaigns/status.ts).
 */
export interface CampaignDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  client: string;
  /** One of CAMPAIGN_OBJECTIVES; older campaigns may hold free text, read back as null. */
  objective?: string;
  type: CampaignType;
  /** The brand's own objective (copied from its list), when it didn't pick a standard one. */
  objectiveLabel?: string | null;
  /** The brand's own mission name (copied from its list); `type` is then the closest standard type. */
  missionLabel?: string | null;
  /** What it promotes: product categories, and product names when given. Absent on older campaigns. */
  products?: CampaignProducts | null;
  /** The testnet its stand contracts are signed on, chosen at creation. Absent on older campaigns (Sepolia). */
  chain?: ChainKey;
  /** Promoters and logistics asked for at creation (logistics priced when chosen). Absent on older campaigns. */
  needs?: CampaignNeeds;
  /** Planned budget in TND. */
  budget: number;
  /** Optional split of the budget per category (TND); the total never exceeds `budget`. */
  allocations?: { category: ExpenseCategory; amount: number }[];
  /** ROI: what one unit sold brings the brand, TND (its margin, or its price to follow revenue). null = not given. */
  unitValue?: number | null;
  startsAt: Date;
  endsAt: Date;
  /** Set when the brand launches the campaign; null while it is a draft. */
  launchedAt?: Date | null;
  /** Set when the brand archives the campaign. Archived campaigns are read-only. */
  archivedAt?: Date | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<CampaignDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    client: { type: String, required: true, trim: true, maxlength: 80 },
    objective: { type: String, enum: CAMPAIGN_OBJECTIVES },
    objectiveLabel: { type: String, trim: true, maxlength: 60, default: null },
    missionLabel: { type: String, trim: true, maxlength: 60, default: null },
    products: {
      type: new Schema(
        { categories: { type: [{ type: String, enum: PRODUCT_CATEGORIES }], default: [] }, names: { type: [{ type: String, trim: true, maxlength: 80 }], default: [] } },
        { _id: false },
      ),
      default: null,
    },
    type: { type: String, enum: CAMPAIGN_TYPES, required: true },
    chain: { type: String, enum: CHAIN_KEYS },
    needs: {
      type: new Schema(
        {
          promoters: {
            count: { type: Number, required: true, min: 0 },
            level: { type: String, enum: [...PROMOTER_LEVELS, null], default: null },
          },
          logistics: {
            type: [{ _id: false, itemId: { type: String, required: true }, label: { type: String, required: true }, unitPrice: { type: Number, required: true, min: 0 }, quantity: { type: Number, required: true, min: 1 } }],
            default: [],
          },
        },
        { _id: false },
      ),
      default: undefined,
    },
    budget: { type: Number, required: true, min: 0 },
    allocations: {
      type: [{ _id: false, category: { type: String, enum: EXPENSE_CATEGORIES, required: true }, amount: { type: Number, required: true, min: 0 } }],
      default: undefined,
    },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    launchedAt: { type: Date },
    archivedAt: { type: Date },
    unitValue: { type: Number, min: 0, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, startsAt: -1 }); // a brand's campaigns, newest first

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.Campaign) mongoose.deleteModel('Campaign');
export const Campaign: Model<CampaignDoc> = mongoose.model<CampaignDoc>('Campaign', schema);
