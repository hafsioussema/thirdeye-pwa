import mongoose, { Model, Schema, Types } from 'mongoose';
import { PAYMENT_METHODS, type PaymentMethod, PAYMENT_STATUSES, type PaymentStatus } from '@/lib/campaigns/types';

/**
 * The invoice of a stand contract signed by both parties (BF-22), with the payments recorded against it (BF-24).
 * Amount and terms are a snapshot of the contract. The status (unpaid, partial, paid, overdue) is derived from the
 * payments and the due day (`invoiceStatusOf` in src/lib/campaigns/types.ts). Days are UTC midnight.
 */
export interface InvoicePayment {
  _id: Types.ObjectId;
  amount: number;
  paidOn: Date;
  method: PaymentMethod;
  reference?: string | null;
  status: PaymentStatus;
  confirmedAt?: Date | null;
  confirmedBy?: Types.ObjectId | null;
  disputedAt?: Date | null;
  disputeReason?: string | null;
  /** Online payments only: the PSP's payment reference (one payment per reference, see online-payment.ts). */
  pspRef?: string | null;
  recordedBy: Types.ObjectId;
  createdAt: Date;
}

export interface CampaignInvoiceDoc {
  _id: Types.ObjectId;
  campaignId: Types.ObjectId;
  companyId: Types.ObjectId;
  contractId: Types.ObjectId;
  /** FAC-YYYY-NNNN, in order per brand. */
  number: string;
  amount: number;
  issuedOn: Date;
  dueOn: Date;
  terms: { campaignName: string; client: string; standName: string; storeName: string; city: string; hypermarketId?: string; from: Date; to: Date };
  payments: InvoicePayment[];
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<InvoicePayment>(
  {
    amount: { type: Number, required: true, min: 0 },
    paidOn: { type: Date, required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: { type: String, trim: true, maxlength: 60, default: null },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'declared' },
    confirmedAt: { type: Date, default: null },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    disputedAt: { type: Date, default: null },
    disputeReason: { type: String, trim: true, maxlength: 250, default: null },
    pspRef: { type: String, default: null },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const schema = new Schema<CampaignInvoiceDoc>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    contractId: { type: Schema.Types.ObjectId, ref: 'CampaignContract', required: true },
    number: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    issuedOn: { type: Date, required: true },
    dueOn: { type: Date, required: true },
    terms: {
      campaignName: { type: String, required: true },
      client: { type: String, required: true },
      standName: { type: String, required: true },
      storeName: { type: String, required: true },
      city: { type: String, required: true },
      hypermarketId: { type: String },
      from: { type: Date, required: true },
      to: { type: Date, required: true },
    },
    payments: { type: [paymentSchema], default: [] },
  },
  { timestamps: true },
);

schema.index({ contractId: 1 }, { unique: true }); // one invoice per contract
schema.index({ companyId: 1, number: 1 }, { unique: true }); // numbers never repeat for a brand
schema.index({ companyId: 1, dueOn: 1 }); // a brand's invoices by due day
schema.index({ 'terms.hypermarketId': 1, dueOn: 1 }); // a hypermarket's invoices by due day

// Re-register on every evaluation so `next dev` hot reload never keeps an old schema (see TeamAssignment).
if (mongoose.models.CampaignInvoice) mongoose.deleteModel('CampaignInvoice');
export const CampaignInvoice: Model<CampaignInvoiceDoc> = mongoose.model<CampaignInvoiceDoc>('CampaignInvoice', schema);
