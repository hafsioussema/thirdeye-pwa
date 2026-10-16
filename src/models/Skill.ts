import mongoose, { Model, Schema, Types } from 'mongoose';

export const SkillCategory = {
  TERRAIN: 'TERRAIN',
  VENTE: 'VENTE',
  ANIMATION: 'ANIMATION',
  GESTION: 'GESTION',
  LOGISTIQUE: 'LOGISTIQUE',
  LANGUES: 'LANGUES',
} as const;
export type SkillCategory = (typeof SkillCategory)[keyof typeof SkillCategory];
export const SKILL_CATEGORIES = Object.values(SkillCategory) as [SkillCategory, ...SkillCategory[]];

export interface SkillDoc {
  _id: Types.ObjectId;
  name: string;
  nameKey: string;
  category: SkillCategory;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function normalizeSkillName(name: string) {
  return name.trim().normalize('NFKC').toLocaleLowerCase('fr-FR');
}

const schema = new Schema<SkillDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true, unique: true, index: true },
    category: { type: String, enum: SKILL_CATEGORIES, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

schema.pre('validate', function setNameKey() {
  if (this.isModified('name') || !this.nameKey) this.nameKey = normalizeSkillName(this.name);
});

schema.index({ category: 1, isActive: 1 });

export const Skill: Model<SkillDoc> = (mongoose.models.Skill as Model<SkillDoc>) ?? mongoose.model<SkillDoc>('Skill', schema);
