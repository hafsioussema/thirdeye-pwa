// DEV ONLY. Demo data for the Team Leader module: a few hired Sales Promoters and a two-week team for one Project Manager,
// so /app/teams is never empty in a demo. Run: npm run seed:team  (reads SEED_TEAM_PM_EMAIL / SEED_TEAM_PM_PASSWORD from .env)
// The PM account is created (hired) if it does not exist yet and a password is given; an existing applicant PM is hired.
// Safe to re-run: demo promoters are created once, and their assignments are rebuilt around today's date.
// Also a demo brand (demo.brand@thirdeye.local, nobody can sign in) with a campaign, two booked stands and the PM's job
// offer for it, a day swap waiting for the PM and days a promoter cannot work. It never touches any other account.
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { hashPassword } from '../src/lib/auth/password';
import { Role } from '../src/lib/auth/roles';
import { minutesOf, weekDayOf } from '../src/lib/teams/attendance';
import { addDays, dayString, today } from '../src/lib/teams/days';
import { Campaign } from '../src/models/Campaign';
import { CampaignSpace } from '../src/models/CampaignSpace';
import { JobOffer } from '../src/models/JobOffer';
import { ProfessionalProfile } from '../src/models/ProfessionalProfile';
import { Skill, SkillCategory, normalizeSkillName } from '../src/models/Skill';
import { TeamAbsence } from '../src/models/TeamAbsence';
import { TeamAssignment } from '../src/models/TeamAssignment';
import { TeamBrief } from '../src/models/TeamBrief';
import { TeamCheckIn } from '../src/models/TeamCheckIn';
import { TeamHoursFix } from '../src/models/TeamHoursFix';
import { TeamSwap } from '../src/models/TeamSwap';
import { TeamTimesheet } from '../src/models/TeamTimesheet';
import { TeamUnavailability } from '../src/models/TeamUnavailability';
import { TeamDayReport } from '../src/models/TeamDayReport';
import { User } from '../src/models/User';

try {
  process.loadEnvFile(); // .env; never overrides variables already set
} catch {
  // no .env file: rely on real environment variables
}

const pmEmail = process.env.SEED_TEAM_PM_EMAIL?.trim().toLowerCase();
const pmPassword = process.env.SEED_TEAM_PM_PASSWORD;
// Optional: lets you sign in as two demo promoters to show the promoter's side of a mission: Sarah Ben Ali
// (demo.promoter1@thirdeye.local) and Nour Ben Salah (demo.promoter7@thirdeye.local). Without it, demo promoters get a
// random password nobody knows.
const promoterPassword = process.env.SEED_TEAM_PROMOTER_PASSWORD;
/** The demo promoters one can sign in as (Sarah and Nour). */
const SIGN_IN = new Set([0, 6]);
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

// Mehdi (index 3) works Monday to Friday for two weeks from the next Monday, as the campaign's job offer says.
const nextMonday = [1, 2, 3, 4, 5, 6, 7].find((n) => weekDayOf(dayString(addDays(today(), n))) === 'monday')!;
const MON_TO_FRI = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

// [promoter index, first day, last day, store, where in the store, shift], days relative to today.
// Spread over the week so every day of the Team map's day selector looks different.
const plan: [number, number, number, keyof typeof stores, string, { from: string; to: string }][] = [
  [0, -6, 3, 'monoprixMarsa', 'Aisle 7', { from: '09:00', to: '17:00' }],
  [1, -5, 4, 'tunisCity', 'Telecom corner', { from: '10:00', to: '19:00' }],
  [2, 2, 6, 'monoprixTunis', 'Entrance', { from: '09:00', to: '15:00' }],
  [3, nextMonday, nextMonday + 11, 'monoprixMarsa', 'Aisle 2', { from: '09:00', to: '17:00' }],
  [4, -12, -6, 'azizaBenArous', 'Front stand', { from: '08:30', to: '16:30' }],
  [6, -3, 2, 'mgMaxi', 'Fresh food aisle', { from: '08:00', to: '14:00' }],
  [7, 3, 8, 'tunisCity', 'Telecom corner', { from: '10:00', to: '19:00' }],
  [8, -4, 5, 'azizaBenArous', 'Beauty aisle', { from: '09:00', to: '17:00' }],
  [9, 1, 4, 'mgProxi', 'Entrance', { from: '09:00', to: '17:00' }],
  // Karim stays free, so "Add promoter" always has someone to offer.
];

await mongoose.connect(uri);
await TeamAssignment.init();
await TeamCheckIn.init();
await TeamAbsence.init();
await TeamDayReport.init();
await TeamBrief.init();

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

// Promoters call their project manager from their mission: the demo PM gets a phone if they have none.
if (!pm.phone) await User.updateOne({ _id: pm._id }, { $set: { phone: '+216 71 000 100' } });

const ids: mongoose.Types.ObjectId[] = [];
for (const [i, p] of promoters.entries()) {
  const email = `demo.promoter${i + 1}@thirdeye.local`;
  const existing = await User.findOne({ email });
  if (existing) {
    if (SIGN_IN.has(i) && promoterPassword && promoterPassword.length >= 12) await User.updateOne({ _id: existing._id }, { $set: { passwordHash: await hashPassword(promoterPassword) } });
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
    passwordHash: await hashPassword(SIGN_IN.has(i) && promoterPassword && promoterPassword.length >= 12 ? promoterPassword : randomBytes(24).toString('base64url')),
  });
  ids.push(created._id);
}

// A complete professional profile (phone, city, bio, skills), so a demo promoter who signs in lands on their missions
// rather than on the profile set-up, and their skills come from the same catalogue as everyone's.
const LANGUAGES = new Set(['Arabic', 'French', 'English']);
for (const [i, p] of promoters.entries()) {
  const skills = [];
  for (const name of p.skills) {
    const nameKey = normalizeSkillName(name);
    const skill = (await Skill.findOne({ nameKey })) ?? (await Skill.create({ name, nameKey, category: LANGUAGES.has(name) ? SkillCategory.LANGUES : SkillCategory.VENTE }));
    skills.push(skill._id);
  }
  await ProfessionalProfile.updateOne(
    { userId: ids[i] },
    { $set: { phone: `+216 2${i} 100 ${200 + i}`, city: 'Tunis', bio: `Demo promoter: ${p.skills.join(', ')}. Works with the demo project manager's team.`, skills } },
    { upsert: true },
  );
}

await TeamAssignment.deleteMany({ promoterId: { $in: ids } });
await TeamCheckIn.deleteMany({ promoterId: { $in: ids } });
await TeamAbsence.deleteMany({ promoterId: { $in: ids } });
await TeamDayReport.deleteMany({ promoterId: { $in: ids } });
await TeamBrief.deleteMany({ projectManagerId: pm._id });
await TeamHoursFix.deleteMany({ projectManagerId: pm._id });
await TeamTimesheet.deleteMany({ projectManagerId: pm._id });
await TeamSwap.deleteMany({ $or: [{ fromId: { $in: ids } }, { toId: { $in: ids } }] });
await TeamUnavailability.deleteMany({ promoterId: { $in: ids } });
const day0 = today();

// The campaign side: a demo brand's campaign with two stands booked and accepted at Monoprix Express La Marsa, and the
// PM's job offer for it (Monday to Friday, 6 TND an hour). Sarah's mission belongs to it (its cost and sales reach the
// campaign module), and Mehdi's follows the offer: Monday to Friday, on a booked stand. Rebuilt on every run.
const brandEmail = 'demo.brand@thirdeye.local';
const brand = (await User.findOne({ email: brandEmail })) ?? (await User.create({ email: brandEmail, name: 'Délice (demo brand)', role: Role.COMPANY, passwordHash: await hashPassword(randomBytes(24).toString('base64url')) }));
const oldCampaigns = await Campaign.find({ companyId: brand._id }, { _id: 1 }).lean();
await CampaignSpace.deleteMany({ campaignId: { $in: oldCampaigns.map((c) => c._id) } });
await Campaign.deleteMany({ companyId: brand._id });
await JobOffer.deleteMany({ ownerId: pm._id, title: 'Tasting promoters, Délice week' });
const campaign = await Campaign.create({
  companyId: brand._id, name: 'Délice tasting week', client: 'Délice', type: 'degustation', budget: 6000,
  startsAt: addDays(day0, -7), endsAt: addDays(day0, nextMonday + 14), needs: { promoters: { count: 3 } }, createdBy: brand._id,
});
const booked = (name: string) =>
  CampaignSpace.create({
    campaignId: campaign._id, companyId: brand._id, bookingId: `demo-${name}`, status: 'accepted', from: addDays(day0, -7), to: addDays(day0, nextMonday + 14),
    stand: { id: `demo-${name}`, name, storeName: stores.monoprixMarsa.storeName, city: 'La Marsa', hypermarketId: 'demo-hypermarket' },
  });
const [aisle7, aisle2] = [await booked('Aisle 7'), await booked('Aisle 2')];
const offer = await JobOffer.create({
  ownerId: pm._id, targetRole: Role.SALES_PROMOTER, title: 'Tasting promoters, Délice week', description: 'Tasting of the new Délice range on two stands at Monoprix Express La Marsa.',
  headcount: 3, city: 'La Marsa', startDate: addDays(day0, -7), endDate: addDays(day0, nextMonday + 14),
  schedule: { days: MON_TO_FRI, from: '09:00', to: '17:00' }, payCents: 6000, payUnit: 'HOUR', campaignId: campaign._id, status: 'OPEN',
});
const linkOf = (i: number) =>
  i === 0 ? { offerId: offer._id, campaignId: campaign._id, campaignSpaceId: aisle7._id }
  : i === 3 ? { offerId: offer._id, campaignId: campaign._id, campaignSpaceId: aisle2._id, workDays: MON_TO_FRI }
  : {};
const rows = await TeamAssignment.insertMany(
  plan.map(([i, from, to, store, place, shift]) => ({
    projectManagerId: pm._id,
    promoterId: ids[i],
    startsAt: addDays(day0, from),
    endsAt: addDays(day0, to),
    ...stores[store],
    place,
    shift,
    // Daily goals on the stands that sell (telecom and tastings): shown to the promoter, compared with their reports.
    ...(store === 'tunisCity' || place === 'Aisle 7' ? { goals: { sales: 15, contacts: 40 } } : {}),
    ...linkOf(i),
    createdBy: pm._id,
  })),
);

// Attendance history: most days on time, some late, a few absences, never anything after now. Today, Nour (index 6)
// does not check in, so the "not checked in" alert shows once her shift has started. Tunisia is UTC+1.
const now = Date.now();
const checkIns = rows.flatMap((row, n) => {
  const [i, from, to, , , shift] = plan[n];
  return Array.from({ length: Math.min(to, 0) - from + 1 }, (_, k) => from + k).flatMap((d) => {
    if (d === 0 && i === 6) return [];
    const seed = Math.abs(i * 7 + d * 3);
    if (d < 0 && seed % 11 === 0) return []; // absent
    const offset = seed % 5 === 0 ? 20 + (seed % 17) : (seed % 13) - 8; // late, or a few minutes around the start
    const day = addDays(day0, d);
    const at = new Date(day.getTime() + (minutesOf(shift.from) + offset - 60) * 60_000);
    if (at.getTime() > now) return [];
    const distanceM = 40 + (seed % 9) * 25;
    // They leave at the end of the shift, give or take a few minutes; today only once the shift is over.
    const leftAt = new Date(day.getTime() + (minutesOf(shift.to) + (seed % 11) - 5 - 60) * 60_000);
    // Hours: Youssef (index 1) forgot to check out two days ago, so his week has a day to fix.
    if (i === 1 && d === -2) return [{ assignmentId: row._id, projectManagerId: pm._id, promoterId: row.promoterId, day, at, distanceM, accuracyM: 15, onSite: true }];
    return [{ assignmentId: row._id, projectManagerId: pm._id, promoterId: row.promoterId, day, at, distanceM, accuracyM: 15, onSite: true, ...(leftAt.getTime() <= now && { leftAt }) }];
  });
});
await TeamCheckIn.insertMany(checkIns);

// Hours: three days ago the PM set Sarah's (index 0) time by hand, with the reason the promoter sees.
const fixed = checkIns.find((c) => String(c.promoterId) === String(ids[0]) && c.day.getTime() === addDays(day0, -3).getTime());
if (fixed) await TeamHoursFix.create({ assignmentId: fixed.assignmentId, projectManagerId: pm._id, promoterId: fixed.promoterId, day: fixed.day, workedMin: 7 * 60 + 30, note: 'Phone without battery, left at 17:00 (checked with the store)' });

// End-of-day reports for the past days worked; Sarah (index 0) has not written yesterday's yet, so her Rapports page
// shows a day to write. Youssef (index 1) ran low on stock two days ago: a stock alert in the PM's field reports.
const reports = checkIns.flatMap((c) => {
  const n = plan.findIndex((_, k) => String(rows[k]._id) === String(c.assignmentId));
  const i = plan[n][0];
  const d = Math.round((c.day.getTime() - day0.getTime()) / 86_400_000);
  if (d >= 0 || (i === 0 && d === -1)) return [];
  const seed = Math.abs(i * 11 + d * 7);
  const contacts = 25 + (seed % 30);
  return [{
    assignmentId: c.assignmentId,
    projectManagerId: pm._id,
    promoterId: c.promoterId,
    day: c.day,
    contacts,
    samples: Math.round(contacts * 0.6),
    sales: 6 + (seed % 15),
    stock: i === 1 && d === -2 ? 'low' : 'ok',
    ...(i === 1 && d === -2 && { note: 'Only 3 boxes left of the new range' }),
  }];
});
await TeamDayReport.insertMany(reports);

// A brief to the whole team this morning: Youssef read it and answered, the others have not read it yet.
const workingNow = [...new Set(rows.filter((r) => r.endsAt >= day0).map((r) => String(r.promoterId)))];
const youssef = String(ids[1]);
await TeamBrief.create({
  projectManagerId: pm._id,
  target: 'team',
  text: 'New range on tasting this week: put it at the front of the stand and offer it to every shopper.',
  recipients: workingNow.map((id) => ({
    promoterId: id,
    ...(id === youssef && { readAt: new Date(day0.getTime() + 8.5 * 3_600_000), reply: 'Got it, the range is at the front of the stand.', repliedAt: new Date(day0.getTime() + 8.6 * 3_600_000) }),
  })),
  createdAt: new Date(day0.getTime() + 7 * 3_600_000),
});

// Yasmine (index 8) told the PM in advance she cannot come in two days: the dashboard shows it, with time to find cover.
const yasmine = rows[plan.findIndex(([i]) => i === 8)];
await TeamAbsence.create({ assignmentId: yasmine._id, projectManagerId: pm._id, promoterId: yasmine.promoterId, day: addDays(day0, 2), reason: 'family', note: 'Family wedding, sorry' });

// Karim (index 5, free) said he cannot work in 8 and 9 days: "Add promoter" names him with those dates.
await TeamUnavailability.create({ promoterId: ids[5], startsAt: addDays(day0, 8), endsAt: addDays(day0, 9), note: 'Exams' });
// Amira (index 2) asked Karim to take her day in 4 days and he agreed: the PM approves it on the Week planner.
const amira = rows[plan.findIndex(([i]) => i === 2)];
await TeamSwap.create({ assignmentId: amira._id, projectManagerId: pm._id, fromId: ids[2], toId: ids[5], day: addDays(day0, 4), note: 'Medical appointment that morning', status: 'accepted', answeredAt: new Date() });
console.log(`Demo team ready for ${pmEmail}: ${plan.length} assignments, ${checkIns.length} check-ins, ${reports.length} day reports, ${promoters.length} demo promoters, campaign "${campaign.name}" with 2 booked stands, 1 day swap to approve`);
await mongoose.disconnect();
