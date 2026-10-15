// DEV ONLY. Demo data for the Team Leader module: a few hired Sales Promoters and a two-week team for one Project Manager,
// so /app/teams is never empty in a demo. Run: npm run seed:team  (reads SEED_TEAM_PM_EMAIL / SEED_TEAM_PM_PASSWORD from .env)
// The PM account is created (hired) if it does not exist yet and a password is given; an existing applicant PM is hired.
// Safe to re-run: demo promoters are created once, and their assignments are rebuilt around today's date.
// It never touches any other account.
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { hashPassword } from '../src/lib/auth/password';
import { Role } from '../src/lib/auth/roles';
import { addDays, today } from '../src/lib/teams/days';
import { TeamAssignment } from '../src/models/TeamAssignment';
import { User } from '../src/models/User';

try {
  process.loadEnvFile(); // .env; never overrides variables already set
} catch {
  // no .env file: rely on real environment variables
}

const pmEmail = process.env.SEED_TEAM_PM_EMAIL?.trim().toLowerCase();
const pmPassword = process.env.SEED_TEAM_PM_PASSWORD;
const uri = process.env.MONGODB_URI;
if (!pmEmail) throw new Error('Set SEED_TEAM_PM_EMAIL (and SEED_TEAM_PM_PASSWORD, min 12 chars, to create the account)');
if (!uri) throw new Error('Set MONGODB_URI');
if (process.env.NODE_ENV === 'production') throw new Error('seed:team is for development only');

const promoters = [
  { name: 'Sarah Ben Ali', skills: ['Tasting', 'Arabic', 'French'] },
  { name: 'Youssef Trabelsi', skills: ['Sales pitch', 'Telecom'] },
  { name: 'Amira Jlassi', skills: ['Beauty', 'English'] },
  { name: 'Mehdi Gharbi', skills: ['Stand setup', 'Inventory'] },
  { name: 'Ines Mansour', skills: ['Tasting', 'Kids events'] },
  { name: 'Karim Haddad', skills: ['Sales pitch', 'French'] },
];

// [promoter index, first day, last day, place], days relative to today
const plan: [number, number, number, string][] = [
  [0, -2, 3, 'Carrefour La Marsa, aisle 7'],
  [1, -1, 4, 'Géant Tunis City, telecom corner'],
  [2, 2, 6, 'Monoprix Lac 2, entrance'],
  [3, 5, 11, 'Carrefour La Marsa, aisle 7'],
  [4, -12, -6, 'Aziza Ennasr, front stand'],
  // Karim stays free, so "Add promoter" always has someone to offer.
];

await mongoose.connect(uri);
await TeamAssignment.init();

let pm = await User.findOne({ email: pmEmail });
if (pm && pm.role !== Role.PROJECT_MANAGER) throw new Error(`${pmEmail} exists but is not a PROJECT_MANAGER`);
if (!pm) {
  if (!pmPassword || pmPassword.length < 12) throw new Error(`No account ${pmEmail}: set SEED_TEAM_PM_PASSWORD (min 12 chars) to create it`);
  pm = await User.create({ email: pmEmail, name: 'Demo Project Manager', role: Role.PROJECT_MANAGER, hiredAt: new Date(), passwordHash: await hashPassword(pmPassword) });
  console.log(`Created hired PROJECT_MANAGER ${pmEmail}`);
} else if (!pm.hiredAt) {
  await User.updateOne({ _id: pm._id }, { $set: { hiredAt: new Date() } });
  console.log(`Hired ${pmEmail} (demo shortcut for what an HR Manager does)`);
}

const ids: mongoose.Types.ObjectId[] = [];
for (const [i, p] of promoters.entries()) {
  const email = `demo.promoter${i + 1}@thirdeye.local`;
  const existing = await User.findOne({ email });
  if (existing) {
    ids.push(existing._id);
    continue;
  }
  const created = await User.create({
    email,
    name: p.name,
    role: Role.SALES_PROMOTER,
    skills: p.skills,
    phone: `+216 2${i} 100 ${200 + i}`,
    hiredAt: new Date(),
    passwordHash: await hashPassword(randomBytes(24).toString('base64url')), // nobody logs in as a demo promoter
  });
  ids.push(created._id);
}

await TeamAssignment.deleteMany({ promoterId: { $in: ids } });
const day0 = today();
await TeamAssignment.insertMany(
  plan.map(([i, from, to, place]) => ({
    projectManagerId: pm._id,
    promoterId: ids[i],
    startsAt: addDays(day0, from),
    endsAt: addDays(day0, to),
    place,
    createdBy: pm._id,
  })),
);
console.log(`Demo team ready for ${pmEmail}: ${plan.length} assignments, ${promoters.length} demo promoters`);
await mongoose.disconnect();
