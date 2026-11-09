// DEV/DEMO. Demo data for the logistics module (module 5) on one brand account, so every screen has something to show:
// depots and stores in Tunisia with map pins, ~55 pieces in every status and condition with their history, orders at
// every step (draft, to prepare, being prepared, ready, on the road, delivered, delivered with issues), a run on the road
// with a live position, a planned run and a finished one with receptions and incidents, each with its van (load plan).
// Run: npm run seed:logistics [-- someone@example.com]   (default: demo.marque@thirdeye.local; reads MONGODB_URI from .env)
// More ready orders, not on a run yet (to plan runs and their load): npm run seed:logistics -- --ready   (as often as wanted)
// A return ready for a run, and repair files in each state: npm run seed:logistics -- --returns   (as often as wanted)
// Consumables with barcodes, their stock and counts on two stores (one about to run out), and an order of consumables to
// prepare: npm run seed:logistics -- --supplies   (once)
// It goes through the module's own services, so everything is consistent. It only ever adds to that one account, and
// runs once: a second run stops (pass --force to add another set).
import mongoose from 'mongoose';
import { Role } from '../src/lib/auth/roles';
import { createAssets, createPlace, moveAssets, retireAsset, setCondition } from '../src/lib/logistics/assets';
import { createOrder, createReturn, listOrders, pickAssets, updateOrder } from '../src/lib/logistics/orders';
import { openRepair, updateRepair } from '../src/lib/logistics/repairs';
import { returnable } from '../src/lib/logistics/returns';
import { createSupply, saveMoves } from '../src/lib/logistics/supplies';
import { confirmReception } from '../src/lib/logistics/reception';
import { linkToken } from '../src/lib/logistics/tokens';
import { asCompany, createTour, driverLink, driverPosition, updateTour } from '../src/lib/logistics/tours';
import { Asset } from '../src/models/Asset';
import { Consumable } from '../src/models/Consumable';
import { LogisticsPlace } from '../src/models/LogisticsPlace';
import { User } from '../src/models/User';
import { vehicleById } from '../src/lib/logistics/vehicles';

try {
  process.loadEnvFile(); // .env; never overrides variables already set
} catch {
  // no .env file: rely on real environment variables
}

const email = (process.argv.slice(2).find((a) => a.includes('@')) ?? 'demo.marque@thirdeye.local').toLowerCase();
const force = process.argv.includes('--force');
const readyOnly = process.argv.includes('--ready');
const returnsOnly = process.argv.includes('--returns');
const suppliesOnly = process.argv.includes('--supplies');
if (!process.env.MONGODB_URI) throw new Error('Set MONGODB_URI');
const MARKER = 'Dépôt Charguia';

await mongoose.connect(process.env.MONGODB_URI);
const user = await User.findOne({ email }).lean();
if (!user || user.role !== Role.COMPANY) throw new Error(`${email}: no brand (COMPANY) account with this email`);
const company = asCompany(user._id);
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const uuid = () => crypto.randomUUID();

if (returnsOnly) {
  // A delivered order with pieces still on site becomes a return; damaged or worn pieces at the depot get repair files.
  const orders = await listOrders(company);
  const toCollect = returnable(orders, day(0));
  const back = toCollect[0] ? await createReturn(company, toCollect[0].order.id, { date: day(1) }) : null;
  const atDepot = await Asset.find({ companyId: user._id, status: 'depot', retiredAt: null, inRepair: { $ne: true } }).limit(3).lean();
  const [first, second, third] = atDepot;
  if (first) await openRepair(company, first.code, { problem: 'Fixation abîmée pendant le transport' });
  if (second) {
    const r = await openRepair(company, second.code, { problem: 'Structure fissurée', repairer: 'Atelier Ben Salah' });
    await updateRepair(company, r.id, { costCents: 8500, action: 'send' });
  }
  if (third) {
    const r = await openRepair(company, third.code, { problem: 'Pièce de fixation à remplacer', repairer: 'Atelier Ben Salah' });
    await updateRepair(company, r.id, { costCents: 3500, action: 'done', depotId: String(third.placeId) });
  }
  console.log(`${email}: ${back ? `return ${back.number} ready for a run` : 'nothing to bring back'}, ${atDepot.length} repair files. ${Math.max(0, toCollect.length - 1)} more orders to collect on the Returns page.`);
  await mongoose.disconnect();
  process.exit(0);
}

if (suppliesOnly) {
  const places = await LogisticsPlace.find({ companyId: user._id }).lean();
  const byName = (name: string) => places.find((p) => p.name === name);
  const [depot, geant, lac] = [byName(MARKER), byName('Géant Tunis City'), byName('Monoprix Lac 2')];
  if (!depot || !geant || !lac) throw new Error(`${email}: run the demo first (npm run seed:logistics)`);
  if (await Consumable.exists({ companyId: user._id, name: 'Flyer « Fraîcheur été »' })) {
    console.log(`${email} already has the consumables demo.`);
    await mongoose.disconnect();
    process.exit(0);
  }
  /** A real-looking EAN-13 (619 = Tunisia) with its check digit. */
  const ean = (n: number) => {
    const base = `619${String(n).padStart(9, '0')}`;
    const sum = [...base].reverse().reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
    return `${base}${(10 - (sum % 10)) % 10}`;
  };
  const flyer = await createSupply(company, { name: 'Flyer « Fraîcheur été »', kind: 'flyer', ean: ean(100001), unitCostCents: 15, minStock: 100 });
  const sample = await createSupply(company, { name: 'Échantillon jus 20 cl', kind: 'sample', ean: ean(100002), unitCostCents: 120, minStock: 30 });
  const product = await createSupply(company, { name: 'Pack jus 1 L x 6', kind: 'product', ean: ean(100003), unitCostCents: 1450 });
  const goodies = await createSupply(company, { name: 'Casquette brodée', kind: 'goodies', ean: ean(100004), unitCostCents: 800, minStock: 10 });
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  const oid = (id: string) => new mongoose.Types.ObjectId(id);
  const by = 'Démo';
  const moves: Parameters<typeof saveMoves>[1] = [];
  const add = (supplyId: string, placeId: mongoose.Types.ObjectId, type: 'in' | 'received' | 'count', quantity: number, days: number, who = by) =>
    moves.push({ consumableId: oid(supplyId), placeId, type, quantity, batchId: `seed:${uuid()}`, by: who, at: ago(days) });
  for (const [s, n] of [[flyer, 5000], [sample, 1200], [product, 300], [goodies, 150]] as const) add(s.id, depot._id, 'in', n, 12);
  // Monoprix Lac 2: flyers go fast (about 90 a day) and will run out within days; samples last.
  add(flyer.id, lac._id, 'received', 1000, 10); add(sample.id, lac._id, 'received', 300, 10); add(goodies.id, lac._id, 'received', 40, 10);
  add(flyer.id, lac._id, 'count', 640, 6, 'Amel'); add(sample.id, lac._id, 'count', 270, 6, 'Amel'); add(goodies.id, lac._id, 'count', 30, 6, 'Amel');
  add(flyer.id, lac._id, 'count', 370, 3, 'Amel'); add(sample.id, lac._id, 'count', 255, 3, 'Amel'); add(goodies.id, lac._id, 'count', 21, 3, 'Amel');
  add(flyer.id, lac._id, 'count', 200, 1, 'Amel'); add(sample.id, lac._id, 'count', 246, 1, 'Amel'); add(goodies.id, lac._id, 'count', 14, 1, 'Amel');
  // Géant Tunis City: one count only (no forecast yet), packs under no minimum.
  add(flyer.id, geant._id, 'received', 800, 5); add(product.id, geant._id, 'received', 60, 5);
  add(flyer.id, geant._id, 'count', 650, 2, 'Karim'); add(product.id, geant._id, 'count', 48, 2, 'Karim');
  // In date order: each count is measured against the stock at its own time.
  for (const m of moves.sort((a, b) => a.at!.getTime() - b.at!.getTime())) await saveMoves(user._id, [m]);
  // An order of consumables for Géant, confirmed: to prepare in the depot, send and count on arrival.
  const refill = await createOrder(company, { siteId: String(geant._id), depotId: String(depot._id), from: day(1), to: day(15), lines: [], supplies: [{ supplyId: flyer.id, quantity: 500 }, { supplyId: goodies.id, quantity: 20 }], note: 'Réassort flyers' });
  await updateOrder(company, refill.id, { status: 'confirmed' });
  const lacPlace = await LogisticsPlace.findById(lac._id).lean();
  console.log(`Consumables demo added to ${email}: 4 products with barcodes, stock in ${MARKER}, counts on Monoprix Lac 2 (flyers running out) and Géant Tunis City, order ${refill.number} to prepare.`);
  console.log(`Count page of Monoprix Lac 2: /comptage/${linkToken('count', String(lac._id), lacPlace?.countLinkVersion ?? 0)}`);
  console.log(`Barcodes to type: ${[flyer, sample, product, goodies].map((s) => `${s.name} ${s.ean}`).join(' · ')}`);
  await mongoose.disconnect();
  process.exit(0);
}

if (readyOnly) {
  // New pieces in the depot for each order, so nothing is taken from another one; then confirmed and fully picked.
  const places = await LogisticsPlace.find({ companyId: user._id, archived: { $ne: true } }).lean();
  const byName = (name: string) => places.find((p) => p.name === name);
  const tunis = byName(MARKER);
  const sfax = byName('Dépôt Sfax');
  if (!tunis) throw new Error(`${email}: run the demo first (npm run seed:logistics)`);
  type Line = [Parameters<typeof createAssets>[1]['category'], string, number, number];
  const ready = async (depotId: string, site: string, from: number, lines: Line[], note?: string) => {
    const siteId = byName(site)?._id;
    if (!siteId) return null;
    const codes: string[] = [];
    for (const [category, name, quantity, tnd] of lines) codes.push(...(await createAssets(company, { name, category, quantity, placeId: depotId, valueCents: tnd * 100 })).map((a) => a.code));
    const o = await createOrder(company, { siteId: String(siteId), depotId, from: day(from), to: day(from + 10), lines: lines.map(([category, , quantity]) => ({ category, quantity })), ...(note && { note }) });
    await updateOrder(company, o.id, { status: 'confirmed' });
    await pickAssets(company, o.id, { codes, batchId: uuid() });
    return `${o.number} ${site}`;
  };
  const made = (await Promise.all([
    ready(String(tunis._id), 'Carrefour La Marsa', 1, [['rollup', 'Roll-up « Rentrée »', 2, 120], ['counter', 'Comptoir lumineux 120 cm', 1, 850], ['totem', 'Totem LED', 1, 600]], 'Animation rentrée'),
    ready(String(tunis._id), 'Géant Tunis City', 1, [['fridge', 'Frigo vitrine 2 portes', 1, 2200], ['tablet', 'Tablette Samsung Tab A9', 2, 900], ['lighting', 'Spot LED sur pince', 2, 90]]),
    ready(String(tunis._id), 'Monoprix Lac 2', 2, [['furniture', 'Tabouret haut', 4, 70], ['screen', 'Écran 43 pouces', 1, 1300], ['rollup', 'Roll-up « Rentrée »', 2, 120]], 'Dégustation week-end'),
    ready(String(tunis._id), 'Carrefour Market Ennasr', 2, [['rollup', 'Roll-up « Rentrée »', 2, 120], ['tablet', 'Tablette Samsung Tab A9', 1, 900], ['lighting', 'Spot LED sur pince', 2, 90]]),
    ...(sfax ? [ready(String(sfax._id), 'MG Maxi Sousse', 3, [['rollup', 'Roll-up « Rentrée »', 2, 120], ['counter', 'Comptoir lumineux 120 cm', 1, 850]])] : []),
  ])).filter(Boolean);
  console.log(`${made.length} ready orders added to ${email}, not on a run yet: ${made.join(', ')}`);
  await mongoose.disconnect();
  process.exit(0);
}

if (!force && (await LogisticsPlace.exists({ companyId: user._id, name: MARKER }))) {
  console.log(`${email} already has the logistics demo (${MARKER}). Pass --force to add another set.`);
  await mongoose.disconnect();
  process.exit(0);
}

const van = (id: string) => { const v = vehicleById(id)!; return { model: v.id, ...v.cargo }; };

// ---- Places (real areas, approximate pins) ----
const depot = await createPlace(company, { kind: 'depot', name: MARKER, address: 'Zone industrielle Charguia 2', city: 'Tunis', location: { lat: 36.8437, lng: 10.2105 } });
const sfax = await createPlace(company, { kind: 'depot', name: 'Dépôt Sfax', address: 'Route de Gabès km 4', city: 'Sfax', location: { lat: 34.712, lng: 10.73 } });
const site = async (name: string, address: string, city: string, lat: number, lng: number) => createPlace(company, { kind: 'site', name, address, city, location: { lat, lng } });
const marsa = await site('Carrefour La Marsa', 'Route de la Marsa', 'La Marsa', 36.878, 10.324);
const geant = await site('Géant Tunis City', 'Route de Bizerte', 'Tunis', 36.838, 10.184);
const lac = await site('Monoprix Lac 2', 'Les Berges du Lac 2', 'Tunis', 36.846, 10.272);
const ennasr = await site('Carrefour Market Ennasr', 'Avenue Hédi Nouira, Ennasr 2', 'Ariana', 36.862, 10.164);
const sousse = await site('MG Maxi Sousse', 'Route de la Corniche, Sahloul', 'Sousse', 35.825, 10.62);
const sfaxStore = await site('Carrefour Sfax', 'Route de Tunis km 3', 'Sfax', 34.748, 10.74);

// ---- Equipment ----
const add = async (name: string, category: Parameters<typeof createAssets>[1]['category'], quantity: number, placeId: string, tnd: number, note?: string) =>
  (await createAssets(company, { name, category, quantity, placeId, valueCents: tnd * 100, ...(note && { note }) })).map((a) => a.code);
const rollups = await add('Roll-up « Fraîcheur été »', 'rollup', 8, depot.id, 120);
const counters = await add('Comptoir lumineux 120 cm', 'counter', 4, depot.id, 850, 'Habillage changeable');
const kiosks = await add('Borne tactile 32"', 'kiosk', 3, depot.id, 2400);
const totems = await add('Totem LED', 'totem', 3, depot.id, 600);
const tablets = await add('Tablette Samsung Tab A9', 'tablet', 6, depot.id, 900);
const screens = await add('Écran 43 pouces', 'screen', 3, depot.id, 1300);
const fridges = await add('Frigo vitrine 2 portes', 'fridge', 2, depot.id, 2200);
const spots = await add('Spot LED sur pince', 'lighting', 6, depot.id, 90);
const stools = await add('Tabouret haut', 'furniture', 8, depot.id, 70);
const sfaxRollups = await add('Roll-up « Fraîcheur été »', 'rollup', 4, sfax.id, 120);
const sfaxCounters = await add('Comptoir lumineux 120 cm', 'counter', 2, sfax.id, 850);
await add('Frigo vitrine 2 portes', 'fridge', 1, sfax.id, 2200);
await add('Tablette Samsung Tab A9', 'tablet', 2, sfax.id, 900);

// ---- Life of the fleet: stands already set up, a piece on the road, repairs, a loss, wear ----
const moveTo = (codes: string[], status: 'site' | 'transit' | 'maintenance' | 'lost' | 'depot', placeId?: string, note?: string, gps?: { lat: number; lng: number }) =>
  moveAssets(company, { codes, to: { status, ...(placeId && { placeId }) }, ...(note && { note }), ...(gps && { gps }) });
await moveTo([rollups[7], counters[3], screens[2]], 'site', marsa.id, 'Stand Fraîcheur, allée 7', { lat: 36.8781, lng: 10.3238 });
await moveTo([rollups[6], totems[2]], 'site', lac.id, 'Animation week-end', { lat: 36.8461, lng: 10.2719 });
await moveTo([tablets[5]], 'transit', geant.id, 'Envoi par coursier');
await moveTo([fridges[1]], 'maintenance', undefined, 'Compresseur bruyant, chez le réparateur');
await setCondition(company, fridges[1], { condition: 'damaged', note: 'Compresseur à remplacer' });
await moveTo([spots[5]], 'lost', undefined, 'Introuvable après le salon');
await setCondition(company, rollups[7], { condition: 'worn', note: 'Toile un peu délavée' });
await setCondition(company, stools[6], { condition: 'worn' });
await retireAsset(company, stools[7], { note: 'Pied cassé, jeté' });
await moveTo([sfaxRollups[3], sfaxCounters[1]], 'site', sfaxStore.id, 'Stand de rentrée', { lat: 34.7481, lng: 10.7399 });

// ---- Orders at every step ----
const order = (siteId: string, depotId: string, from: number, to: number, lines: { category: Parameters<typeof createAssets>[1]['category']; quantity: number }[], note?: string) =>
  createOrder(company, { siteId, depotId, from: day(from), to: day(to), lines, ...(note && { note }) });
const pick = (id: string, codes: string[]) => pickAssets(company, id, { codes, batchId: uuid() });

await order(ennasr.id, depot.id, 7, 21, [{ category: 'rollup', quantity: 2 }, { category: 'kiosk', quantity: 1 }], 'Lancement nouvelle gamme'); // draft
const toPrepare = await order(sousse.id, sfax.id, 3, 10, [{ category: 'rollup', quantity: 1 }, { category: 'fridge', quantity: 1 }]);
await updateOrder(company, toPrepare.id, { status: 'confirmed' });
const preparing = await order(geant.id, depot.id, 2, 16, [{ category: 'rollup', quantity: 3 }, { category: 'counter', quantity: 1 }], 'Dégustation');
await updateOrder(company, preparing.id, { status: 'confirmed' });
await pick(preparing.id, [rollups[0]]);

const planned = await order(geant.id, depot.id, 1, 8, [{ category: 'kiosk', quantity: 1 }, { category: 'totem', quantity: 1 }]);
await updateOrder(company, planned.id, { status: 'confirmed' });
await pick(planned.id, [kiosks[0], totems[0]]);

const onRoadLac = await order(lac.id, depot.id, 0, 14, [{ category: 'tablet', quantity: 2 }, { category: 'screen', quantity: 1 }]);
await updateOrder(company, onRoadLac.id, { status: 'confirmed' });
await pick(onRoadLac.id, [tablets[0], tablets[1], screens[0]]);
const onRoadMarsa = await order(marsa.id, depot.id, 0, 7, [{ category: 'rollup', quantity: 2 }, { category: 'lighting', quantity: 2 }], 'Renfort du stand');
await updateOrder(company, onRoadMarsa.id, { status: 'confirmed' });
await pick(onRoadMarsa.id, [rollups[1], rollups[2], spots[0], spots[1]]);

const deliveredClean = await order(lac.id, depot.id, -2, 5, [{ category: 'furniture', quantity: 4 }]);
await updateOrder(company, deliveredClean.id, { status: 'confirmed' });
await pick(deliveredClean.id, stools.slice(0, 4));
const deliveredIssues = await order(geant.id, depot.id, -2, 12, [{ category: 'tablet', quantity: 2 }, { category: 'counter', quantity: 1 }]);
await updateOrder(company, deliveredIssues.id, { status: 'confirmed' });
await pick(deliveredIssues.id, [tablets[2], tablets[3], counters[0]]);

// ---- Runs: one finished yesterday (with receptions), one on the road now, one planned for tomorrow ----
const done = await createTour(company, { date: day(-1), depotId: depot.id, vehicle: 'Kangoo blanc 214 TU 8812', cargo: van('kangoo'), driverName: 'Ali Ben Ahmed', driverPhone: '22123456', orderIds: [deliveredClean.id, deliveredIssues.id] });
await updateTour(company, done.id, { action: 'start' });
await confirmReception(linkToken('reception', deliveredClean.id), { batchId: uuid(), checked: stools.slice(0, 4), extra: [], damaged: [], photoIds: [], by: 'Mme Jlassi', gps: { lat: 36.846, lng: 10.272 } });
await confirmReception(linkToken('reception', deliveredIssues.id), {
  batchId: uuid(), checked: [tablets[2], counters[0]], extra: [], damaged: [{ code: counters[0], note: 'Plateau rayé pendant le transport' }], photoIds: [], by: 'M. Trabelsi', note: 'Une tablette manquait au déchargement',
});
await updateTour(company, done.id, { costCents: 18000, action: 'finish' });

const live = await createTour(company, { date: day(0), depotId: depot.id, vehicle: 'Master 187 TU 4410', cargo: van('master-l2h2'), driverName: 'Sami Gharbi', driverPhone: '98765432', orderIds: [onRoadLac.id, onRoadMarsa.id] });
await updateTour(company, live.id, { action: 'start', costCents: 24000 });
const token = (await driverLink(company, live.id)).path.split('/').pop()!;
await driverPosition(token, { lat: 36.8452, lng: 10.2398, heading: 85, speed: 11, accuracy: 9 }); // on the way from Charguia to the Lac

await createTour(company, { date: day(1), depotId: depot.id, vehicle: 'Kangoo blanc 214 TU 8812', cargo: van('kangoo'), driverName: 'Ali Ben Ahmed', driverPhone: '22123456', orderIds: [planned.id] });

console.log(`Logistics demo added to ${email}: 2 depots, 6 stores, 55 pieces, 8 orders, 3 runs (one on the road now).`);
console.log(`The live run's driver link: /livraison/${token}`);
await mongoose.disconnect();
