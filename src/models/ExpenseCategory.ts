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

export const DEFAULT_EXPENSE_CATEGORIES = [
  {
    code: 'transport',
    name: 'Transport',
    description: 'Déplacement, carburant, indemnités kilométriques et logistique locale',
    color: '#3B82F6',
    icon: 'Car',
  },
  {
    code: 'impression',
    name: 'Impression',
    description: 'PLV, affiches, flyers, kakemonos et supports visuels',
    color: '#8B5CF6',
    icon: 'Printer',
  },
  {
    code: 'evenements',
    name: 'Événements',
    description: 'Location stands, matériel événementiel et animations magasins',
    color: '#EC4899',
    icon: 'Calendar',
  },
  {
    code: 'digital',
    name: 'Digital',
    description: 'Campagnes réseaux sociaux, publicité digitale et marketing SMS',
    color: '#10B981',
    icon: 'Globe',
  },
  {
    code: 'salaires_equipe',
    name: 'Salaires équipe',
    description: 'Rémunération des promoteurs, animateurs et primes de mission',
    color: '#F59E0B',
    icon: 'Users',
  },
] as const;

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
