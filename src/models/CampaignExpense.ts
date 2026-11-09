import mongoose, { Model, Schema, Types } from 'mongoose';
import { EXPENSE_CATEGORIES, EXPENSE_SOURCES, type ExpenseCategory, type ExpenseSource, RECEIPT_TYPES, type ReceiptType } from '@/lib/campaigns/types';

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
  /** Invoice or receipt number. */
  reference?: string;
  /** The uploaded receipt; its bytes live in GridFS (src/lib/campaigns/receipt-store.ts). */
  receipt?: { fileId: Types.ObjectId; name: string; type: ReceiptType; size: number };
  /** Set when the expense was typed offline and sent later: sending it twice (flaky network) adds it once. */
  batchId?: string | null;
  /** Where it comes from (EXPENSE_SOURCES); absent on older expenses, read as `manual`. */
  source?: ExpenseSource;
  /** For a reported cost: the reporting module's id for it (a booking, a tour...), so it is recorded once. */
  sourceRef?: string | null;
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
    receipt: {
      type: new Schema(
        {
          fileId: { type: Schema.Types.ObjectId, required: true },
          name: { type: String, required: true, maxlength: 120 },
          type: { type: String, enum: RECEIPT_TYPES, required: true },
          size: { type: Number, required: true, min: 1 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    batchId: { type: String, default: undefined },
    source: { type: String, enum: EXPENSE_SOURCES, default: 'manual' },
    sourceRef: { type: String, maxlength: 100, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, campaignId: 1, spentOn: -1 }); // a campaign's expenses, and spend per campaign for a brand
schema.index({ companyId: 1, batchId: 1 }, { unique: true, partialFilterExpression: { batchId: { $type: 'string' } } }); // offline sends: once
schema.index({ campaignId: 1, source: 1, sourceRef: 1 }, { unique: true, partialFilterExpression: { sourceRef: { $type: 'string' } } }); // a reported cost: once

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignExpense) mongoose.deleteModel('CampaignExpense');
export const CampaignExpense: Model<CampaignExpenseDoc> = mongoose.model<CampaignExpenseDoc>('CampaignExpense', schema);
