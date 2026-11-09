import mongoose, { Model, Schema, Types } from 'mongoose';

export const CHECKOUT_STATUSES = ['open', 'paid', 'expired'] as const;
export type CheckoutStatus = (typeof CHECKOUT_STATUSES)[number];

/**
 * One online payment started by a brand on an invoice: the link to the PSP's payment page (Konnect) and its
 * reference. The PSP is asked for the real status on its webhook and when the brand comes back; once it says
 * "completed", the payment is added to the invoice, confirmed (src/lib/campaigns/online-payment.ts).
 */
export interface PspCheckoutDoc {
  _id: Types.ObjectId;
  invoiceId: Types.ObjectId;
  campaignId: Types.ObjectId;
  companyId: Types.ObjectId;
  /** 'mock' = PSP_MODE=mock: paid on the simulated page, nothing real. */
  provider: 'konnect' | 'mock';
  /** The PSP's payment id. */
  paymentRef: string;
  payUrl: string;
  /** TND asked for: what was left to pay when it started. */
  amount: number;
  status: CheckoutStatus;
  /** The PSP's payment page stops accepting payments after this. */
  expiresAt: Date;
  paidAt?: Date | null;
  /** Mock only: what the simulated page answered. */
  mockResult?: 'completed' | 'failed' | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<PspCheckoutDoc>(
  {
    invoiceId: { type: Schema.Types.ObjectId, ref: 'CampaignInvoice', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', required: true },
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['konnect', 'mock'], required: true },
    paymentRef: { type: String, required: true },
    payUrl: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: CHECKOUT_STATUSES, default: 'open' },
    expiresAt: { type: Date, required: true },
    paidAt: { type: Date, default: null },
    mockResult: { type: String, enum: ['completed', 'failed'], default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ provider: 1, paymentRef: 1 }, { unique: true }); // the webhook finds it by reference
schema.index({ invoiceId: 1, status: 1 }); // the open one of an invoice is reused

if (mongoose.models.PspCheckout) mongoose.deleteModel('PspCheckout');
export const PspCheckout: Model<PspCheckoutDoc> = mongoose.model<PspCheckoutDoc>('PspCheckout', schema);
