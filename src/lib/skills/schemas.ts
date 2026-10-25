import { z } from 'zod';
import { SKILL_CATEGORIES } from '@/models/Skill';

export const skillResponse = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(SKILL_CATEGORIES),
});

export const skillListResponse = z.array(skillResponse);
