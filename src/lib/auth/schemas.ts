import { z } from 'zod';
import { SELF_SIGNUP_ROLES } from './roles';

/** Password policy lives here only. Max length bounds the cost of hashing. */
export const NEW_PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const email = z.string().trim().toLowerCase().pipe(z.email());
const newPassword = z.string().min(NEW_PASSWORD_MIN).max(PASSWORD_MAX);

// z.strictObject everywhere: unknown fields are a 400, never silently ignored (mass assignment).
export const loginBody = z.strictObject({ email, password: z.string().max(PASSWORD_MAX) });

/** Public sign-up. `role` is an allowlist; nothing else is accepted. */
export const registerBody = z.strictObject({
  email,
  name: z.string().trim().min(1).max(100),
  password: newPassword,
  role: z.enum(SELF_SIGNUP_ROLES),
});

export const changePasswordBody = z.strictObject({
  currentPassword: z.string().max(PASSWORD_MAX),
  newPassword,
});

export { newPassword };

/** Body of login / register / refresh (documentation only). The tokens travel in httpOnly cookies, never in the body. */
export const sessionResponse = z.object({
  expiresIn: z.number().describe('Access token lifetime in seconds'),
  user: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    role: z.string(),
    hiredAt: z.string().nullable(),
    mustChangePassword: z.boolean(),
  }),
});
