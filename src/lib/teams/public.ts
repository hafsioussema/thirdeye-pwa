import { Role } from '@/lib/auth/roles';
import { User } from '@/models/User';

// What the team module offers other modules about sales promoters. Other modules call these functions, never the user
// or team models directly.

/** How many active sales promoters the platform has (a disabled account joins no team). */
export async function promoterCount(): Promise<number> {
  return User.countDocuments({ role: Role.SALES_PROMOTER, isActive: true });
}
