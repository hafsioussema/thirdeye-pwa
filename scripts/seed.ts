// Creates the first ADMIN (who then creates Hypermarket / HR Manager accounts). Safe to re-run:
// an existing account is never modified. Run: npm run seed  (or in Docker: node seed.mjs)
import mongoose from 'mongoose';
import { hashPassword } from '../src/lib/auth/password';
import { Role } from '../src/lib/auth/roles';
import { User } from '../src/models/User';

try {
  process.loadEnvFile(); // .env; never overrides variables already set
} catch {
  // no .env file: rely on real environment variables
}

const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.SEED_ADMIN_PASSWORD;
const uri = process.env.MONGODB_URI;
if (!email || !password || password.length < 12) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (min 12 chars)');
if (!uri) throw new Error('Set MONGODB_URI');

await mongoose.connect(uri);
await User.init(); // make sure the unique email index exists
if (await User.exists({ email })) {
  console.log(`User ${email} already exists, nothing to do`);
} else {
  await User.create({
    email,
    name: process.env.SEED_ADMIN_NAME ?? 'Admin',
    role: Role.ADMIN,
    passwordHash: await hashPassword(password),
  });
  console.log(`Created ADMIN ${email}`);
}
await mongoose.disconnect();
