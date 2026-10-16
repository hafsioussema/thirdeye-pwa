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
  { name: 'Nour Ben Salah', skills: ['Tasting', 'English'] },
  { name: 'Hamza Kefi', skills: ['Telecom', 'Sales pitch'] },
  { name: 'Yasmine Dridi', skills: ['Beauty', 'French'] },
  { name: 'Omar Sassi', skills: ['Stand setup', 'Arabic'] },
];

// Demo stores: real Tunis stores with their real building outlines from OpenStreetMap (© OpenStreetMap contributors,
// ODbL), so the Team map draws each one in 3D on its actual building. The pin is the centre of the outline.
const stores = {
  tunisCity: { storeName: "Géant Tunis City", location: { lat: 36.900379, lng: 10.123176 }, footprint: [[10.121169, 36.899846], [10.123692, 36.901588], [10.124505, 36.901416], [10.124758, 36.901362], [10.124785, 36.901442], [10.125153, 36.901366], [10.125128, 36.901285], [10.124978, 36.900811], [10.125042, 36.900796], [10.125027, 36.900751], [10.124999, 36.900663], [10.124932, 36.900675], [10.124879, 36.90053], [10.124716, 36.900532], [10.124731, 36.90046], [10.124555, 36.900428], [10.124438, 36.900407], [10.124417, 36.900474], [10.124267, 36.900409], [10.124167, 36.900342], [10.124174, 36.900264], [10.124108, 36.900219], [10.124054, 36.900181], [10.12394, 36.900198], [10.123792, 36.900097], [10.123828, 36.900063], [10.123663, 36.899917], [10.123412, 36.899741], [10.123178, 36.899623], [10.123149, 36.899649], [10.122992, 36.899537], [10.123006, 36.899446], [10.122944, 36.899408], [10.1229, 36.899372], [10.122784, 36.899374], [10.12222, 36.898977], [10.12216, 36.898967], [10.122103, 36.898981], [10.121922, 36.899151], [10.121405, 36.899639], [10.121169, 36.899846]] as [number, number][] },
  monoprixTunis: { storeName: "Monoprix Tunis", location: { lat: 36.801825, lng: 10.183413 }, footprint: [[10.18329, 36.802069], [10.183131, 36.801848], [10.183632, 36.8016], [10.18371, 36.801698], [10.18329, 36.802069]] as [number, number][] },
  monoprixMarsa: { storeName: "Monoprix Express La Marsa", location: { lat: 36.889746, lng: 10.321257 }, footprint: [[10.321319, 36.889892], [10.321061, 36.889743], [10.321197, 36.889599], [10.32145, 36.889745], [10.321319, 36.889892]] as [number, number][] },
  mgMaxi: { storeName: "MG Maxi", location: { lat: 36.870763, lng: 10.308488 }, footprint: [[10.308632, 36.871212], [10.309023, 36.870618], [10.308352, 36.870336], [10.308284, 36.87044], [10.308184, 36.870398], [10.308075, 36.87056], [10.308247, 36.870632], [10.308181, 36.870732], [10.308124, 36.870708], [10.307976, 36.870935], [10.308632, 36.871212]] as [number, number][] },
  azizaBenArous: { storeName: "Aziza Ben Arous", location: { lat: 36.747620, lng: 10.221338 }, footprint: [[10.221168, 36.747686], [10.221364, 36.747718], [10.221469, 36.747734], [10.221506, 36.747574], [10.221258, 36.747533], [10.221224, 36.747527], [10.221168, 36.747686]] as [number, number][] },
  mgProxi: { storeName: "MG Proxi", location: { lat: 36.767878, lng: 10.269885 }, footprint: [[10.269644, 36.768183], [10.269682, 36.76768], [10.270239, 36.767712], [10.270216, 36.767914], [10.269984, 36.767906], [10.269982, 36.76793], [10.269926, 36.767932], [10.269918, 36.767989], [10.26989, 36.768007], [10.269885, 36.768046], [10.269832, 36.76805], [10.269804, 36.768191], [10.269644, 36.768183]] as [number, number][] },
};

// [promoter index, first day, last day, store, where in the store], days relative to today.
// Spread over the week so every day of the Team map's day selector looks different.
const plan: [number, number, number, keyof typeof stores, string][] = [
  [0, -2, 3, 'monoprixMarsa', 'Aisle 7'],
  [1, -1, 4, 'tunisCity', 'Telecom corner'],
  [2, 2, 6, 'monoprixTunis', 'Entrance'],
  [3, 5, 11, 'monoprixMarsa', 'Aisle 2'],
  [4, -12, -6, 'azizaBenArous', 'Front stand'],
  [6, 0, 2, 'mgMaxi', 'Fresh food aisle'],
  [7, 3, 8, 'tunisCity', 'Telecom corner'],
  [8, 0, 5, 'azizaBenArous', 'Beauty aisle'],
  [9, 1, 4, 'mgProxi', 'Entrance'],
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
  plan.map(([i, from, to, store, place]) => ({
    projectManagerId: pm._id,
    promoterId: ids[i],
    startsAt: addDays(day0, from),
    endsAt: addDays(day0, to),
    ...stores[store],
    place,
    createdBy: pm._id,
  })),
);
console.log(`Demo team ready for ${pmEmail}: ${plan.length} assignments, ${promoters.length} demo promoters`);
await mongoose.disconnect();
