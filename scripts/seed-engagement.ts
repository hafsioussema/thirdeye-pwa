// DEMO ONLY, SYNTHETIC DATA. Module 6 (Engagement client): the "Délice" yogurt scenario with two supermarkets, a published
// survey, a 1 TND offer (200 coupons), two live sessions, and realistic but INVENTED feedback with different redemption rates
// (Tunis about 70 %, Ariana about 30 %). Every session is flagged `isDemo`, so screens and exports label it as demonstration data.
// Run: npm run seed:engagement [-- brand@example.com]     (default brand: demo.marque@thirdeye.local; reads MONGODB_URI from .env)
// Safety: it only ever ADDS records for that brand (never updates or deletes anything), it runs once per brand (a second run
// stops), it refuses NODE_ENV=production, and it refuses a database that is not on this machine unless you pass --allow-remote.
// Demo staff accounts are created if missing, with the password in SEED_ENGAGEMENT_PASSWORD (else a random one is printed).
import { randomBytes } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { hashPassword } from '../src/lib/auth/password';
import type { Principal } from '../src/lib/auth/principal';
import { Role } from '../src/lib/auth/roles';
import { createIncentive, changeIncentiveStatus } from '../src/lib/engagement/incentives';
import { changeSessionStatus, createSession } from '../src/lib/engagement/sessions';
import { createSurvey, publishSurvey } from '../src/lib/engagement/surveys';
import { codeLookup, couponCode } from '../src/lib/engagement/tokens';
import type { Answer } from '../src/lib/engagement/survey-schema';
import { Campaign } from '../src/models/Campaign';
import { CampaignSpace } from '../src/models/CampaignSpace';
import { EngagementCoupon } from '../src/models/EngagementCoupon';
import { EngagementResponse } from '../src/models/EngagementResponse';
import { EngagementSession } from '../src/models/EngagementSession';
import { User } from '../src/models/User';

try {
  process.loadEnvFile();
} catch {
  /* no .env file: rely on real environment variables */
}

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Set MONGODB_URI');
if (process.env.NODE_ENV === 'production') throw new Error('Refusing to add demo data with NODE_ENV=production.');
const host = new URL(uri).hostname;
if (!['localhost', '127.0.0.1', '::1', '[::1]', 'mongo'].includes(host) && !process.argv.includes('--allow-remote')) {
  throw new Error(`Refusing to add demo data to ${host}: this is not a local database. Pass --allow-remote if you are sure.`);
}

const email = (process.argv.slice(2).find((a) => a.includes('@')) ?? 'demo.marque@thirdeye.local').toLowerCase();
const MARKER = 'Délice yaourt (démonstration)';
const password = process.env.SEED_ENGAGEMENT_PASSWORD ?? randomBytes(9).toString('base64url');
let printed = false;

await mongoose.connect(uri);
console.log('*** DEMO DATA: synthetic sessions, answers and coupons for the Délice scenario. Not real results. ***');

async function account(addr: string, name: string, role: Role) {
  const found = await User.findOne({ email: addr }).lean();
  if (found) {
    if (found.role !== role) throw new Error(`${addr} exists with another role (${found.role})`);
    return found;
  }
  const created = await User.create({ email: addr, name, role, passwordHash: await hashPassword(password), isActive: true, mustChangePassword: false, hiredAt: role === Role.SALES_PROMOTER ? new Date() : undefined });
  if (!printed && !process.env.SEED_ENGAGEMENT_PASSWORD) {
    printed = true;
    console.log(`New demo accounts use the password: ${password}  (set SEED_ENGAGEMENT_PASSWORD to choose yours)`);
  }
  return created.toObject();
}

const brandRow = await account(email, 'Délice (démonstration)', Role.COMPANY);
if (await Campaign.exists({ companyId: brandRow._id, name: MARKER })) {
  console.log(`${email} already has the engagement demo ("${MARKER}"). Nothing was added.`);
  await mongoose.disconnect();
  process.exit(0);
}
const brand: Principal = { id: String(brandRow._id), email, role: Role.COMPANY, sessionId: String(new Types.ObjectId()), isHired: true, mustChangePassword: false };

const day = (n: number) => new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z').getTime() + n * 86_400_000;
const ymd = (n: number) => new Date(day(n)).toISOString().slice(0, 10);

// ---- people and places ----
const places = [
  { key: 'tunis', store: 'Carrefour Tunis Centre', city: 'Tunis', promoter: 'promo.tunis.demo@thirdeye.local', hyper: 'hyper.tunis.demo@thirdeye.local', target: 80, n: 64, redeem: 0.72, ratings: [0.02, 0.05, 0.13, 0.4, 0.4] },
  { key: 'ariana', store: 'Carrefour Market Ariana', city: 'Ariana', promoter: 'promo.ariana.demo@thirdeye.local', hyper: 'hyper.ariana.demo@thirdeye.local', target: 80, n: 48, redeem: 0.3, ratings: [0.1, 0.2, 0.35, 0.25, 0.1] },
] as const;
const people = new Map<string, Awaited<ReturnType<typeof account>>>();
for (const p of places) {
  people.set(p.promoter, await account(p.promoter, `Promotrice ${p.city} (démo)`, Role.SALES_PROMOTER));
  people.set(p.hyper, await account(p.hyper, `${p.store} (démo)`, Role.HYPERMARKET));
}

// ---- campaign and accepted stand bookings (inserted directly: the marketplace is not involved in a demo) ----
const campaign = await Campaign.create({ companyId: brandRow._id, createdBy: brandRow._id, name: MARKER, client: 'Délice', type: 'degustation', objective: 'ventes', budget: 4500, startsAt: new Date(day(-8)), endsAt: new Date(day(14)), launchedAt: new Date(day(-8)) });
const spaces: Record<string, { _id: Types.ObjectId }> = {};
for (const p of places) {
  spaces[p.key] = await CampaignSpace.create({
    campaignId: campaign._id,
    companyId: brandRow._id,
    bookingId: String(new Types.ObjectId()), // no such booking in the marketplace: campaigns keeps the stored status
    stand: { id: String(new Types.ObjectId()), name: 'Tête de gondole produits frais', storeName: p.store, city: p.city, hypermarketId: String(people.get(p.hyper)!._id) },
    from: new Date(day(-8)),
    to: new Date(day(10)),
    status: 'accepted',
    estimatedPrice: 900,
    agreedPrice: 900,
  });
}

// ---- survey, offer ----
const survey = await createSurvey(brand, {
  title: 'Votre avis sur le yaourt Délice',
  description: 'Trois questions rapides. Vos réponses sont anonymes.',
  locale: 'fr',
  campaignId: String(campaign._id),
  questions: [
    { id: 'overall', type: 'rating', prompt: 'Quelle note donnez-vous au produit ?', required: true, options: [], metric: 'overall_rating' },
    { id: 'why_low', type: 'single', prompt: 'Qu’est-ce qui vous a le moins plu ?', required: false, options: [{ id: 'price', label: 'Le prix' }, { id: 'taste', label: 'Le goût' }, { id: 'texture', label: 'La texture' }, { id: 'other', label: 'Autre chose' }], showIf: { questionId: 'overall', op: 'lte', value: 3 } },
    { id: 'flavours', type: 'multiple', prompt: 'Quels parfums aimeriez-vous trouver ?', required: false, options: [{ id: 'nature', label: 'Nature' }, { id: 'fraise', label: 'Fraise' }, { id: 'vanille', label: 'Vanille' }, { id: 'miel', label: 'Miel' }], maxSelect: 2 },
    { id: 'comment', type: 'text', prompt: 'Un commentaire pour nous aider ?', required: false, options: [], maxLength: 300 },
  ],
});
await publishSurvey(brand, survey.id);
const offer = await createIncentive(brand, { campaignId: String(campaign._id), title: '1 TND de réduction sur le yaourt nature', description: 'Valable sur le yaourt nature Délice 4x125 g.', redemptionInstructions: 'Présentez ce code à la caisse avant de payer.', productLabel: 'Yaourt nature Délice 4x125 g', discount: 1, validFrom: ymd(-8), validTo: ymd(10), maxQuantity: 200, eligibility: { couponValidDays: null } });
await changeIncentiveStatus(brand, offer.id, 'activate');

// ---- sessions (through the module's own services) ----
const sessions: Record<string, string> = {};
for (const p of places) {
  const s = await createSession(brand, {
    name: `Dégustation ${p.city}`,
    campaignId: String(campaign._id),
    campaignSpaceId: String(spaces[p.key]._id),
    surveyId: survey.id,
    incentiveId: offer.id,
    promoterEmail: p.promoter,
    startsAt: new Date(day(-6) + 9 * 3_600_000),
    endsAt: new Date(day(2) + 20 * 3_600_000),
    target: p.target,
  });
  await changeSessionStatus(brand, s.id, 'schedule', new Date(day(-6)));
  await changeSessionStatus(brand, s.id, 'open', new Date(day(-6) + 9 * 3_600_000));
  await EngagementSession.updateOne({ _id: s.id }, { $set: { isDemo: true, openedAt: new Date(day(-6) + 9 * 3_600_000) } });
  sessions[p.key] = s.id;
}

// ---- synthetic answers (invented sentences; a small seeded generator keeps runs reproducible) ----
let seed = 20260101;
const rnd = () => ((seed = (seed + 0x6d2b79f5) | 0), ((Math.imul(seed ^ (seed >>> 15), 1 | seed) + 2 ** 32) % 2 ** 32) / 2 ** 32);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const weighted = (w: readonly number[]) => { let r = rnd(); for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i + 1; } return w.length; };
const POSITIVE = ['Très bon goût, texture onctueuse.', 'Mes enfants ont adoré.', 'Le meilleur yaourt nature que j’ai goûté.', 'Bonne dégustation, promotrice souriante.', 'Je vais l’acheter cette semaine.', 'Frais et pas trop sucré, parfait.'];
const NEUTRAL = ['Correct, rien d’exceptionnel.', 'Bon produit mais je préfère ma marque habituelle.', 'Texture un peu liquide.'];
const NEGATIVE_ARIANA = ['Un peu cher pour la taille du pot.', 'Je n’ai pas trouvé le produit en rayon après la dégustation.', 'Le coupon est difficile à utiliser en caisse, la caissière ne connaissait pas l’offre.', 'La dégustation était vide quand je suis passé.', 'Pas assez de parfums.', 'Prix trop élevé par rapport aux autres marques.'];
const NEGATIVE_TUNIS = ['Un peu trop acide pour moi.', 'Le pot est petit.'];

let serial = 0;
const now = Date.now();
for (const p of places) {
  const sess = (await EngagementSession.findById(sessions[p.key]).lean())!;
  const promoter = people.get(p.promoter)!;
  const times = Array.from({ length: p.n }, () => day(-6 + Math.floor(rnd() * 7)) + (9 + Math.floor(rnd() * 10)) * 3_600_000 + Math.floor(rnd() * 3_600_000)).filter((t) => t < now).sort((a, b) => a - b);
  const redeemSet = new Set<number>();
  while (redeemSet.size < Math.round(times.length * p.redeem)) redeemSet.add(Math.floor(rnd() * times.length));
  for (let i = 0; i < times.length; i++) {
    const rating = weighted(p.ratings);
    const answers: Answer[] = [{ questionId: 'overall', n: rating }];
    if (rating <= 3 && rnd() < 0.7) answers.push({ questionId: 'why_low', c: [pick(p.key === 'ariana' ? ['price', 'price', 'taste', 'other'] : ['taste', 'texture'])] });
    if (rnd() < 0.6) answers.push({ questionId: 'flavours', c: [...new Set([pick(['nature', 'fraise', 'vanille', 'miel']), pick(['fraise', 'vanille', 'miel'])])].slice(0, 2) });
    if (rnd() < 0.55) answers.push({ questionId: 'comment', t: rating >= 4 ? pick(POSITIVE) : rating === 3 ? pick(NEUTRAL) : pick(p.key === 'ariana' ? NEGATIVE_ARIANA : NEGATIVE_TUNIS) });
    const at = new Date(times[i]);
    const [response] = await EngagementResponse.create(
      [{ companyId: sess.companyId, sessionId: sess._id, campaignId: sess.campaignId, surveyId: sess.surveyId, surveySeriesId: sess.surveySeriesId, surveyVersion: sess.surveyVersion, submissionKey: crypto.randomUUID(), answers, rating, couponOutcome: 'issued', submittedAt: at, createdAt: at, updatedAt: at }],
      { timestamps: false },
    );
    const _id = new Types.ObjectId();
    const redeemed = redeemSet.has(i);
    const redeemedAt = redeemed ? new Date(Math.min(now - 60_000, times[i] + (600 + Math.floor(rnd() * 40 * 3600)) * 1000)) : null;
    await EngagementCoupon.create(
      [{ _id, companyId: sess.companyId, campaignId: sess.campaignId, sessionId: sess._id, responseId: response._id, incentiveId: new Types.ObjectId(offer.id), serial: ++serial, lookup: codeLookup(couponCode(String(_id))), terms: { title: offer.title, productLabel: offer.productLabel, discount: offer.discount, redemptionInstructions: offer.redemptionInstructions, termsRevision: 1 }, issuedAt: at, expiresAt: new Date(day(11) - 1), status: redeemed ? 'redeemed' : 'issued', redeemedAt, redeemedBy: redeemed ? promoter._id : null, redemptionKey: redeemed ? crypto.randomUUID() : null, createdAt: at, updatedAt: redeemedAt ?? at }],
      { timestamps: false },
    );
  }
  console.log(`${p.store}: ${times.length} synthetic answers, ${redeemSet.size} coupons redeemed`);
}

console.log(`Done. Brand: ${email}. Open /app/engagement. Remember: these figures are invented.`);
await mongoose.disconnect();
