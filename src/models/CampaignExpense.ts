import mongoose, { Model, Schema, Types } from 'mongoose';
import { EXPENSE_CATEGORIES, type ExpenseCategory } from '@/lib/campaigns/types';

/**
 * Money a brand spent on one of its campaigns, in TND (up to 3 decimals). `spentOn` is a UTC-midnight day.
 * `companyId` repeats the campaign's owner so every query can be scoped to the caller without a join.
 */
export interface CampaignExpenseDoc {
  _id: Types.ObjectId;
  campaignId: Types.ObjectId;
  companyId: Types.ObjectId;
  category: ExpenseCategory;
  label: string;
  amount: number;
  spentOn: Date;
  /** Invoice or receipt number; receipts themselves are not uploaded yet. */
  reference?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<CampaignExpenseDoc>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, required: true },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    amount: { type: Number, required: true, min: 0 },
    spentOn: { type: Date, required: true },
    reference: { type: String, trim: true, maxlength: 60 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, campaignId: 1, spentOn: -1 }); // a campaign's expenses, and spend per campaign for a brand

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignExpense) mongoose.deleteModel('CampaignExpense');
export const CampaignExpense: Model<CampaignExpenseDoc> = mongoose.model<CampaignExpenseDoc>('CampaignExpense', schema);
