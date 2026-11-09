// DEV ONLY. Test data for the Campaigns module, added to accounts you ALREADY use (no new login is created):
// - your brand (COMPANY): a depot and its equipment, some pieces damaged, lost, in maintenance or retired, so the
//   "in working order" counts can be checked;
// - your hypermarket(s) (HYPERMARKET): a store if it has none, stands covering every mission type, and a published
//   offer with a price per day and per week on each of its stands that has none, so the campaign form can book them.
// - with --promoters only: 10 demo sales promoters (separate accounts, nobody logs in as them), so AI ideas and costs
//   have promoters to count.
//
// Run: npm run seed:campaigns -- <brand email> <hypermarket email> [more hypermarket emails] [--promoters]
//   or set SEED_BRAND_EMAIL and SEED_HYPERMARKET_EMAILS (comma separated) in .env. Reads MONGODB_URI from .env.
// Safe to re-run: each part is only added when missing. Fails if an email has no account or the wrong role.
import { randomBytes } from 'node:crypto';
import mongoose, { type Types } from 'mongoose';
import { hashPassword } from '../src/lib/auth/password';
import { Role } from '../src/lib/auth/roles';
import { createAssets, createPlace, moveAssets, retireAsset, setCondition } from '../src/lib/logistics/assets';
import { asCompany } from '../src/lib/logistics/tours';
import type { AllowedActivity } from '../src/lib/spaces/constants';
import { Asset } from '../src/models/Asset';
import { PromotionSpace } from '../src/models/PromotionSpace';
import { SpaceOffer } from '../src/models/SpaceOffer';
import { SpaceZone } from '../src/models/SpaceZone';
import { Store } from '../src/models/Store';
import { User } from '../src/models/User';

try {
  process.loadEnvFile(); // .env; never overrides variables already set
} catch {
  // no .env file: rely on real environment variables
}

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Set MONGODB_URI');
if (process.env.NODE_ENV === 'production') throw new Error('seed:campaigns is for development only');
if (uri.includes('_test')) console.warn('Warning: MONGODB_URI looks like the test database.');

const emails = process.argv.slice(2).filter((a) => a.includes('@')).map((e) => e.trim().toLowerCase());
const brandEmail = emails[0] ?? process.env.SEED_BRAND_EMAIL?.trim().toLowerCase();
const hyperEmails = emails.length > 1 ? emails.slice(1) : (process.env.SEED_HYPERMARKET_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
const withPromoters = process.argv.includes('--promoters');
if (!brandEmail || hyperEmails.length === 0) {
  throw new Error('Give your accounts: npm run seed:campaigns -- <brand email> <hypermarket email> [--promoters]');
}

await mongoose.connect(uri);
await Promise.all([Store.init(), SpaceZone.init(), PromotionSpace.init(), SpaceOffer.init(), Asset.init()]);

/** Your existing account with this email and role; never creates one. */
async function existing(email: string, role: Role): Promise<{ _id: Types.ObjectId; name: string }> {
  const u = await User.findOne({ email }, { role: 1, name: 1 }).lean();
  if (!u) throw new Error(`${email}: no account with this email. Sign up in the app first.`);
  if (u.role !== role) throw new Error(`${email} is ${u.role}, not ${role}`);
  return u;
}

// ---- Your brand's equipment: pieces in working order, and a few that must NOT count ----
const brand = await existing(brandEmail, Role.COMPANY);
if (await Asset.exists({ companyId: brand._id })) {
  console.log(`= ${brandEmail} already has equipment: left as is`);
} else {
  const company = asCompany(brand._id);
  const depot = await createPlace(company, { kind: 'depot', name: 'Dépôt Charguia', address: 'Zone industrielle Charguia 2', city: 'Tunis', location: { lat: 36.8437, lng: 10.2105 } });
  const add = async (name: string, category: Parameters<typeof createAssets>[1]['category'], quantity: number, tnd: number) =>
    (await createAssets(company, { name, category, quantity, placeId: depot.id, valueCents: tnd * 100 })).map((a) => a.code);
  const rollups = await add('Roll-up « Fraîcheur »', 'rollup', 6, 120);
  await add('Comptoir de dégustation', 'counter', 3, 850);
  const fridges = await add('Frigo vitrine', 'fridge', 3, 2200);
  await add('Tablette de collecte', 'tablet', 4, 900);
  await add('Écran 43 pouces', 'screen', 2, 1300);
  const totems = await add('Totem LED', 'totem', 2, 600);
  await add('Tabouret haut', 'furniture', 6, 70);
  const spots = await add('Spot LED sur pince', 'lighting', 4, 90);

  // Not in working order: the campaign form and the AI ideas must leave these out.
  await setCondition(company, fridges[2], { condition: 'damaged', note: 'Porte fendue' }); // fridges: 2 usable
  await moveAssets(company, { codes: [totems[1]], to: { status: 'maintenance' }, note: 'Alimentation en panne' }); // totems: 1
  await moveAssets(company, { codes: [spots[3]], to: { status: 'lost' }, note: 'Introuvable après un salon' }); // spots: 3
  await retireAsset(company, rollups[5], { note: 'Toile déchirée, jetée' }); // roll-ups: 5
  console.log(`+ equipment for ${brandEmail}: 30 pieces, 26 in working order`);
}

// ---- Your hypermarkets: a store if missing, stands for every mission type, a price on every stand ----
type StandSeed = { name: string; surface: number; agents: number; activities: AllowedActivity[]; perDay: number; perWeek: number; spot: { x: number; y: number } };
const STANDS: StandSeed[] = [
  { name: 'Stand A1, entrée principale', surface: 12, agents: 4, activities: ['DEGUSTATION', 'VENTE_DIRECTE', 'ANIMATION'], perDay: 90, perWeek: 540, spot: { x: 0.3, y: 0.4 } },
  { name: 'Stand A2, allée frais', surface: 8, agents: 2, activities: ['DEGUSTATION', 'LANCEMENT_PRODUIT'], perDay: 70, perWeek: 420, spot: { x: 0.6, y: 0.5 } },
  { name: 'Parvis, côté parking', surface: 20, agents: 5, activities: ['STREET_MARKETING', 'ANIMATION'], perDay: 60, perWeek: 360, spot: { x: 0.85, y: 0.2 } },
  { name: 'Îlot central', surface: 10, agents: 3, activities: ['VENTE_DIRECTE', 'LANCEMENT_PRODUIT'], perDay: 110, perWeek: 660, spot: { x: 0.5, y: 0.7 } },
];
/** A price for a stand this script didn't create: from its surface, 6 days' price for a week. */
const priceFor = (surface: number) => Math.max(40, Math.round(surface * 7));

for (const email of hyperEmails) {
  const owner = await existing(email, Role.HYPERMARKET);
  let store = await Store.findOne({ ownerId: owner._id });
  if (!store) {
    store = await Store.create({
      name: `${owner.name} (magasin)`, chain: 'Indépendant', type: 'HYPERMARKET', ownerId: owner._id,
      address: { street: 'Route de Bizerte', city: 'Tunis', postalCode: '2032', country: 'Tunisie' },
      location: { type: 'Point', coordinates: [10.123176, 36.900379] },
      openingHours: '08:30 - 22:00, 7j/7', photos: [], contactEmail: email, contactPhone: '+216 71 100 001', isActive: true,
    });
    console.log(`+ store for ${email}: ${store.name} (edit it in the app)`);
  }
  const zone = (await SpaceZone.findOne({ storeId: store._id })) ?? (await SpaceZone.create({ storeId: store._id, name: 'Zone principale', description: 'Fort passage', color: '#8b5cf6', order: 0 }));

  let stands = 0;
  for (const s of STANDS) {
    if (await PromotionSpace.exists({ storeId: store._id, name: s.name })) continue;
    const space = await PromotionSpace.create({
      storeId: store._id, zoneId: zone._id, name: s.name, surfaceArea: s.surface, agentCapacity: s.agents, allowedActivities: s.activities,
      equipmentProvided: ['Prise 220V'], photos: [], floorSpot: s.spot, dimensions: { widthM: 3, depthM: 3, rotationDeg: 0 }, status: 'ACTIVE',
    });
    await SpaceOffer.create({ spaceId: space._id, storeId: store._id, title: `${s.name}, ${store.name}`, pricePerDay: s.perDay, pricePerWeek: s.perWeek, minDurationDays: 1, maxDurationDays: 60, restrictions: [], isPublished: true });
    stands++;
  }

  // Your own stands that have no offer yet: published with a price, so they can be booked too.
  let priced = 0;
  for (const space of await PromotionSpace.find({ storeId: store._id, status: 'ACTIVE' }).lean()) {
    if (await SpaceOffer.exists({ spaceId: space._id })) continue;
    const perDay = priceFor(space.surfaceArea);
    await SpaceOffer.create({ spaceId: space._id, storeId: store._id, title: `${space.name}, ${store.name}`, pricePerDay: perDay, pricePerWeek: perDay * 6, minDurationDays: 1, maxDurationDays: 60, restrictions: [], isPublished: true });
    priced++;
  }
  console.log(`+ ${email}: ${stands} demo stands added, ${priced} of your stands priced and published`);
}

// ---- Promoters, only when asked (they are separate accounts) ----
if (withPromoters) {
  const names = ['Sarah Ben Ali', 'Youssef Trabelsi', 'Amira Jlassi', 'Mehdi Gharbi', 'Ines Mansour', 'Karim Haddad', 'Nour Ben Salah', 'Hamza Kefi', 'Yasmine Dridi', 'Omar Sassi'];
  let created = 0;
  for (const [i, name] of names.entries()) {
    const email = `demo.promoter${i + 1}@thirdeye.local`; // same demo accounts as seed:team
    if (await User.exists({ email })) continue;
    await User.create({ email, name, role: Role.SALES_PROMOTER, hiredAt: new Date(), phone: `+216 2${i} 100 ${200 + i}`, passwordHash: await hashPassword(randomBytes(24).toString('base64url')) });
    created++;
  }
  console.log(`+ ${created} demo promoters (nobody logs in as them)`);
} else {
  console.log(`= promoters: ${await User.countDocuments({ role: Role.SALES_PROMOTER })} in the database (add --promoters for 10 demo ones)`);
}

await mongoose.disconnect();
