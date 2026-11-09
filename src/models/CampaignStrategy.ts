import mongoose, { Model, Schema, Types } from 'mongoose';
import { GOVERNORATE_IDS, type GovernorateId } from '@/lib/campaigns/governorates';
import { STAND_SOURCES, type StandSource } from '@/lib/campaigns/strategy-schema';
import { CAMPAIGN_OBJECTIVES, CAMPAIGN_TYPES, PRODUCT_CATEGORIES, type CampaignObjective, type CampaignProducts, type CampaignType } from '@/lib/campaigns/types';

/**
 * A marketing strategy the AI wrote for a brand (Campaigns, "Planifier avec l'IA"): what the brand asked, the strategy,
 * the dated campaigns it proposed (already checked and costed by the app, see keepPlans) and what it was built from.
 * Kept so the brand can come back to it and adopt more of its campaigns later. Adopting a plan creates a draft campaign
 * and stores its id on the plan: each plan becomes at most one campaign (`adoptingAt` claims it while it is created).
 */
export interface StrategyPlan {
  title: string;
  type: CampaignType;
  governorate: GovernorateId;
  startsAt: Date;
  endsAt: Date;
  budget: number;
  promoters: number;
  promotersCost: number;
  standsCost: number;
  standSource: StandSource;
  event?: { id: string; label: string; approximate: boolean } | null;
  rationale: string;
  expected: string;
  campaignId?: Types.ObjectId | null;
  adoptingAt?: Date | null;
}

export interface CampaignStrategyDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  input: {
    budget: number;
    governorates: GovernorateId[];
    startsAt: Date;
    endsAt: Date;
    objective?: CampaignObjective | null;
    objectiveLabel?: string | null;
    products: CampaignProducts;
    notes?: string | null;
  };
  strategy: { summary: string; audience: string; positioning: string; keyMessages: string[]; whyZone: string; tips: string[] };
  plans: StrategyPlan[];
  sources: { stands: number; pastCampaigns: number; promoters: number; equipment: number; events: number; web: { title: string; url: string }[]; webAsked: boolean };
  aiModel: string;
  createdAt: Date;
  updatedAt: Date;
}

const planSchema = new Schema<StrategyPlan>(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: CAMPAIGN_TYPES, required: true },
    governorate: { type: String, enum: GOVERNORATE_IDS, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    budget: { type: Number, required: true, min: 0 },
    promoters: { type: Number, required: true, min: 0 },
    promotersCost: { type: Number, required: true, min: 0 },
    standsCost: { type: Number, required: true, min: 0 },
    standSource: { type: String, enum: STAND_SOURCES, required: true },
    event: { type: new Schema({ id: String, label: String, approximate: Boolean }, { _id: false }), default: null },
    rationale: { type: String, default: '', maxlength: 400 },
    expected: { type: String, default: '', maxlength: 300 },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
    adoptingAt: { type: Date, default: null },
  },
  { _id: false },
);

const schema = new Schema<CampaignStrategyDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    input: {
      budget: { type: Number, required: true, min: 0 },
      governorates: { type: [{ type: String, enum: GOVERNORATE_IDS }], required: true },
      startsAt: { type: Date, required: true },
      endsAt: { type: Date, required: true },
      objective: { type: String, enum: CAMPAIGN_OBJECTIVES, default: null },
      objectiveLabel: { type: String, trim: true, maxlength: 60, default: null },
      products: {
        categories: { type: [{ type: String, enum: PRODUCT_CATEGORIES }], default: [] },
        names: { type: [String], default: [] },
      },
      notes: { type: String, trim: true, maxlength: 300, default: null },
    },
    strategy: {
      summary: { type: String, default: '' },
      audience: { type: String, default: '' },
      positioning: { type: String, default: '' },
      keyMessages: { type: [String], default: [] },
      whyZone: { type: String, default: '' },
      tips: { type: [String], default: [] },
    },
    plans: { type: [planSchema], default: [] },
    sources: {
      stands: { type: Number, default: 0 },
      pastCampaigns: { type: Number, default: 0 },
      promoters: { type: Number, default: 0 },
      equipment: { type: Number, default: 0 },
      events: { type: Number, default: 0 },
      web: { type: [new Schema({ title: String, url: String }, { _id: false })], default: [] },
      webAsked: { type: Boolean, default: false },
    },
    aiModel: { type: String, required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, createdAt: -1 }); // the brand's strategies, newest first

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignStrategy) mongoose.deleteModel('CampaignStrategy');
export const CampaignStrategy: Model<CampaignStrategyDoc> = mongoose.model<CampaignStrategyDoc>('CampaignStrategy', schema);
