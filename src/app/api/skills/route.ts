import { route } from '@/lib/http/route';
import { skillListResponse } from '@/lib/skills/schemas';
import { listActiveSkills } from '@/lib/skills/service';

export const GET = route(
  {
    summary: 'List active skills',
    description: 'Returns the active skill repository sorted by category and name. Restricted applicants may read it for self-service profile editing.',
    access: 'any',
    allowRestricted: true,
    response: skillListResponse,
  },
  async () => listActiveSkills(),
);
