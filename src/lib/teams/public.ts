import { Role } from '@/lib/auth/roles';
import { User } from '@/models/User';

// What the team module offers other modules about sales promoters. Other modules call these functions, never the user
// or team models directly.

/** How many sales promoters the platform has (they are hired when they sign up). */
export async function promoterCount(): Promise<number> {
  return User.countDocuments({ role: Role.SALES_PROMOTER });
}
