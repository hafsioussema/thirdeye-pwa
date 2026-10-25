import { Skill } from '@/models/Skill';

export async function listActiveSkills() {
  const skills = await Skill.find({ isActive: true }).sort({ category: 1, nameKey: 1, _id: 1 }).lean();
  return skills.map((skill) => ({ id: String(skill._id), name: skill.name, category: skill.category }));
}
