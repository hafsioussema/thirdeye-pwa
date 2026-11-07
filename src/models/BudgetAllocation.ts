import mongoose, { Model, Schema, Types } from 'mongoose';

export const ALLOCATION_TYPES = ['region', 'team', 'campaign', 'category', 'general'] as const;
export type AllocationType = (typeof ALLOCATION_TYPES)[number];

export const ALLOCATION_STATUSES = ['active', 'closed', 'exceeded'] as const;
export type AllocationStatus = (typeof ALLOCATION_STATUSES)[number];

export interface BudgetAllocationDoc {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  type: AllocationType;
  /** Zone géographique (ex: Tunis, Sousse, Sfax, etc.) */
  region?: string | null;
  /** Équipe ciblée (ID du manager ou de l'équipe) */
  teamId?: Types.ObjectId | null;
  teamName?: string | null;
  /** Campagne associée (optionnelle) */
  campaignId?: Types.ObjectId | null;
  /** Catégorie de dépense spécifique (optionnelle) */
  categoryCode?: string | null;
  /** Enveloppe budgétaire allouée en TND */
  allocatedAmount: number;
  /** Montant dépensé en TND */
  spentAmount: number;
  /** Période de validité de l'allocation */
  startDate: Date;
  endDate: Date;
  /** Seuils d'alerte configurés en % (défaut [80, 90, 100]) */
  alertThresholds: number[];
  /**
   * Seuils (de `alertThresholds`) actuellement franchis et déjà notifiés. Un seuil sort de la liste quand la
   * consommation repasse en dessous, pour être notifié de nouveau s'il est refranchi.
   */
  triggeredThresholds: number[];
  /** État des alertes déclenchées (80/90/100), tenu à jour pour compatibilité ; voir `triggeredThresholds`. */
  alertsTriggered: {
    at80: boolean;
    at90: boolean;
    at100: boolean;
    lastAlertAt?: Date | null;
  };
  status: AllocationStatus;
  notes?: string | null;
  /**
   * Set on the company's annual budget (type "general", 1 Jan to 31 Dec of that year): its spend is every validated
   * expense of the year, campaigns included. One per company and year. null on every other allocation.
   */
  annualYear?: number | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<BudgetAllocationDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    type: { type: String, enum: ALLOCATION_TYPES, required: true },
    region: { type: String, trim: true, maxlength: 60, default: null },
    teamId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    teamName: { type: String, trim: true, maxlength: 80, default: null },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
    categoryCode: { type: String, trim: true, lowercase: true, maxlength: 50, default: null },
    allocatedAmount: { type: Number, required: true, min: 0 },
    spentAmount: { type: Number, default: 0, min: 0 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    alertThresholds: { type: [Number], default: [80, 90, 100] },
    triggeredThresholds: { type: [Number], default: [] },
    alertsTriggered: {
      type: new Schema(
        {
          at80: { type: Boolean, default: false },
          at90: { type: Boolean, default: false },
          at100: { type: Boolean, default: false },
          lastAlertAt: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: () => ({ at80: false, at90: false, at100: false, lastAlertAt: null }),
    },
    status: { type: String, enum: ALLOCATION_STATUSES, default: 'active' },
    notes: { type: String, trim: true, maxlength: 500, default: null },
    annualYear: { type: Number, min: 2000, max: 2100, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, type: 1, status: 1 });
schema.index({ companyId: 1, region: 1 });
schema.index({ companyId: 1, teamName: 1 });
schema.index({ companyId: 1, startDate: -1 });
// One annual budget per company and year.
schema.index({ companyId: 1, annualYear: 1 }, { unique: true, partialFilterExpression: { annualYear: { $type: 'number' } } });
// Each campaign has exactly one envelope, kept in sync by src/lib/finance/campaign-sync.ts.
schema.index({ companyId: 1, campaignId: 1 }, { unique: true, partialFilterExpression: { type: 'campaign', campaignId: { $type: 'objectId' } } });

if (mongoose.models.BudgetAllocation) mongoose.deleteModel('BudgetAllocation');
export const BudgetAllocation: Model<BudgetAllocationDoc> = mongoose.model<BudgetAllocationDoc>('BudgetAllocation', schema);
