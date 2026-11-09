import mongoose, { Model, Schema, Types } from 'mongoose';

export interface ExpenseCategoryDoc {
  _id: Types.ObjectId;
  /** Company ID for custom categories; null for standard/system-wide categories */
  companyId?: Types.ObjectId | null;
  code: string;
  name: string;
  description?: string | null;
  color?: string | null;
  icon?: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * The system categories: the five of campaign expenses (EXPENSE_CATEGORIES in src/lib/campaigns/types.ts), so a cost
 * lands under the same name whether it is entered on a campaign or in Finance, plus "digital", which campaigns don't
 * have. A company adds its own on top.
 */
export const DEFAULT_EXPENSE_CATEGORIES = [
  { code: 'espaces', name: 'Espaces', description: 'Stands, espaces promotionnels et animations en magasin', color: '#0EA5E9', icon: 'Store' },
  { code: 'promoteurs', name: 'Promoteurs', description: 'Rémunération des promoteurs et animateurs, primes de mission', color: '#8B5CF6', icon: 'Users' },
  { code: 'materiel', name: 'Matériel', description: 'Matériel de campagne, PLV, affiches, flyers et kakémonos', color: '#14B8A6', icon: 'Package' },
  { code: 'logistique', name: 'Logistique', description: 'Transport, livraisons, carburant et indemnités kilométriques', color: '#64748B', icon: 'Truck' },
  { code: 'digital', name: 'Digital', description: 'Réseaux sociaux, publicité digitale et marketing SMS', color: '#10B981', icon: 'Globe' },
  { code: 'autre', name: 'Autre', description: 'Autres dépenses', color: '#94A3B8', icon: 'Tag' },
] as const;

/**
 * Former system categories that duplicated a campaign one, and the code they became. Their transactions and envelopes
 * are moved over once (ensureDefaultCategories in src/lib/finance/service.ts), then the old rows are removed.
 */
export const MERGED_EXPENSE_CATEGORIES: Readonly<Record<string, (typeof DEFAULT_EXPENSE_CATEGORIES)[number]['code']>> = {
  transport: 'logistique',
  impression: 'materiel',
  evenements: 'espaces',
  salaires_equipe: 'promoteurs',
};

const schema = new Schema<ExpenseCategoryDoc>(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    code: { type: String, required: true, trim: true, lowercase: true, maxlength: 50 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 250 },
    color: { type: String, trim: true, maxlength: 30, default: '#3B82F6' },
    icon: { type: String, trim: true, maxlength: 30, default: 'Tag' },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

schema.index({ companyId: 1, code: 1 }, { unique: true });
schema.index({ isDefault: 1, isActive: 1 });

if (mongoose.models.ExpenseCategory) mongoose.deleteModel('ExpenseCategory');
export const ExpenseCategory: Model<ExpenseCategoryDoc> = mongoose.model<ExpenseCategoryDoc>('ExpenseCategory', schema);
