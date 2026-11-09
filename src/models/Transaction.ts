import mongoose, { Model, Schema, Types } from 'mongoose';
import { RECEIPT_TYPES, type ReceiptType } from '@/lib/campaigns/types';

export const TRANSACTION_TYPES = ['expense', 'income', 'transfer'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_STATUSES = ['pending', 'validated', 'rejected'] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const PAYMENT_METHODS = ['virement', 'cheque', 'especes', 'carte'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface TransactionDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  allocationId?: Types.ObjectId | null;
  campaignId?: Types.ObjectId | null;
  /**
   * Set when this transaction mirrors a campaign expense (src/lib/finance/campaign-sync.ts). Such a transaction is
   * owned by the campaign: Finance shows it but never edits or deletes it, so the two never disagree.
   */
  campaignExpenseId?: Types.ObjectId | null;
  type: TransactionType;
  /** Montant de la transaction en TND (toujours positif) */
  amount: number;
  currency: string;
  /** Code de la catégorie de dépense ou recette */
  category: string;
  categoryId?: Types.ObjectId | null;
  label: string;
  description?: string | null;
  date: Date;
  region?: string | null;
  teamId?: Types.ObjectId | null;
  teamName?: string | null;
  reference?: string | null;
  paymentMethod?: PaymentMethod | null;
  /** Pièce justificative stockée dans GridFS */
  receipt?: {
    fileId: Types.ObjectId;
    name: string;
    type: ReceiptType;
    size: number;
  } | null;
  status: TransactionStatus;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TransactionDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    allocationId: { type: Schema.Types.ObjectId, ref: 'BudgetAllocation', default: null },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
    campaignExpenseId: { type: Schema.Types.ObjectId, ref: 'CampaignExpense', default: null },
    type: { type: String, enum: TRANSACTION_TYPES, required: true },
    amount: { type: Number, required: true, min: 0.001 },
    currency: { type: String, default: 'TND', trim: true, maxlength: 10 },
    category: { type: String, required: true, trim: true, lowercase: true, maxlength: 50 },
    categoryId: { type: Schema.Types.ObjectId, ref: 'ExpenseCategory', default: null },
    label: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500, default: null },
    date: { type: Date, required: true },
    region: { type: String, trim: true, maxlength: 60, default: null },
    teamId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    teamName: { type: String, trim: true, maxlength: 80, default: null },
    reference: { type: String, trim: true, maxlength: 80, default: null },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: null },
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
      default: null,
    },
    status: { type: String, enum: TRANSACTION_STATUSES, default: 'validated' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, date: -1 });
schema.index({ companyId: 1, allocationId: 1, type: 1 });
schema.index({ companyId: 1, region: 1 });
schema.index({ companyId: 1, category: 1 });
schema.index({ companyId: 1, teamName: 1 });
// One mirror per campaign expense, even when two syncs run at once.
schema.index({ campaignExpenseId: 1 }, { unique: true, partialFilterExpression: { campaignExpenseId: { $type: 'objectId' } } });
schema.index({ companyId: 1, campaignId: 1 });

if (mongoose.models.Transaction) mongoose.deleteModel('Transaction');
export const Transaction: Model<TransactionDoc> = mongoose.model<TransactionDoc>('Transaction', schema);
