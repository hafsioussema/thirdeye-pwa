import mongoose from 'mongoose';
import { Skill, SkillCategory, normalizeSkillName } from '../src/models/Skill';

try {
  process.loadEnvFile();
} catch {
  // no .env file: rely on real environment variables
}

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Set MONGODB_URI');

const skills = [
  ['Mise en rayon', SkillCategory.TERRAIN],
  ['Merchandising', SkillCategory.TERRAIN],
  ['Inventaire', SkillCategory.TERRAIN],
  ['Check-in terrain', SkillCategory.TERRAIN],
  ['Prospection', SkillCategory.VENTE],
  ['Négociation', SkillCategory.VENTE],
  ['Vente conseil', SkillCategory.VENTE],
  ['Relation client', SkillCategory.VENTE],
  ['Démonstration produit', SkillCategory.ANIMATION],
  ['Animation commerciale', SkillCategory.ANIMATION],
  ['Événementiel', SkillCategory.ANIMATION],
  ['Prise de parole', SkillCategory.ANIMATION],
  ['Encadrement d’équipe', SkillCategory.GESTION],
  ['Planification', SkillCategory.GESTION],
  ['Suivi budgétaire', SkillCategory.GESTION],
  ['Reporting', SkillCategory.GESTION],
  ['Gestion des stocks', SkillCategory.LOGISTIQUE],
  ['Préparation de commande', SkillCategory.LOGISTIQUE],
  ['Gestion des livraisons', SkillCategory.LOGISTIQUE],
  ['Planification logistique', SkillCategory.LOGISTIQUE],
  ['Français', SkillCategory.LANGUES],
  ['Anglais', SkillCategory.LANGUES],
  ['Arabe', SkillCategory.LANGUES],
  ['Espagnol', SkillCategory.LANGUES],
  ['Italien', SkillCategory.LANGUES],
] as const;

await mongoose.connect(uri);
await Skill.init();
await Skill.bulkWrite(
  skills.map(([name, category]) => ({
    updateOne: {
      filter: { nameKey: normalizeSkillName(name) },
      update: { $setOnInsert: { name, nameKey: normalizeSkillName(name), category, isActive: true } },
      upsert: true,
    },
  })),
);
console.log(`Seeded ${skills.length} skills (existing skills were kept)`);
await mongoose.disconnect();
