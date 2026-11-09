import mongoose, { Model, Schema, Types } from 'mongoose';
import { CAMPAIGN_TYPES, type CampaignType } from '@/lib/campaigns/types';

export const PRESET_KINDS = ['objective', 'mission'] as const;
export type PresetKind = (typeof PRESET_KINDS)[number];

/**
 * An objective or a mission a brand added to its own lists, offered again in its next campaigns next to the standard
 * ones. A mission keeps the closest standard type (`baseType`): stands, bookings and contracts only know those.
 * Campaigns copy the label, so deleting a preset never changes a campaign.
 */
export interface CampaignPresetDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  kind: PresetKind;
  label: string;
  /** The label in lower case with single spaces: one preset per wording, per brand and kind. */
  key: string;
  /** Missions only: the standard type it is closest to. */
  baseType?: CampaignType | null;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<CampaignPresetDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: PRESET_KINDS, required: true },
    label: { type: String, required: true, trim: true, maxlength: 60 },
    key: { type: String, required: true, maxlength: 60 },
    baseType: { type: String, enum: CAMPAIGN_TYPES, default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, kind: 1, key: 1 }, { unique: true }); // a brand's list, each wording once

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignPreset) mongoose.deleteModel('CampaignPreset');
export const CampaignPreset: Model<CampaignPresetDoc> = mongoose.model<CampaignPresetDoc>('CampaignPreset', schema);
