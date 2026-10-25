// Creates a demo HYPERMARKET account with an associated store and promotion spaces for development.
// Run: npm run seed:hypermarket
import mongoose from 'mongoose';
import { hashPassword } from '../src/lib/auth/password';
import { Role } from '../src/lib/auth/roles';
import { User, type UserDoc } from '../src/models/User';
import { Store, type StoreDoc } from '../src/models/Store';
import { SpaceZone, type SpaceZoneDoc } from '../src/models/SpaceZone';
import { PromotionSpace } from '../src/models/PromotionSpace';

try {
  process.loadEnvFile();
} catch {}

const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/thirdeye';
const email = (process.env.SEED_HYPERMARKET_EMAIL || 'hypermarket@demo.tn').trim().toLowerCase();
const password = process.env.SEED_HYPERMARKET_PASSWORD || 'HypermarketPassword123!';
const name = process.env.SEED_HYPERMARKET_NAME || 'Gérant Hypermarché';

await mongoose.connect(uri);
await Promise.all([User.init(), Store.init(), SpaceZone.init(), PromotionSpace.init()]);

let user: UserDoc | null = await User.findOne({ email });
if (!user) {
  user = await User.create({
    email,
    name,
    role: Role.HYPERMARKET,
    passwordHash: await hashPassword(password),
  });
  console.log(`Created HYPERMARKET user: ${email} (password: ${password})`);
} else {
  // Ensure user has HYPERMARKET role
  if (user.role !== Role.HYPERMARKET) {
    await User.updateOne({ _id: user._id }, { $set: { role: Role.HYPERMARKET } });
    console.log(`Updated user ${email} to role HYPERMARKET`);
  } else {
    console.log(`HYPERMARKET user ${email} already exists`);
  }
}

let store: StoreDoc | null = await Store.findOne({ ownerId: user._id });
if (!store) {
  store = await Store.create({
    name: 'Carrefour Tunis City',
    chain: 'Carrefour',
    type: 'HYPERMARKET',
    ownerId: user._id,
    address: {
      street: 'Centre Commercial Tunis City, Route de Bizerte',
      city: 'Tunis',
      postalCode: '2032',
      country: 'Tunisie',
    },
    location: {
      type: 'Point',
      coordinates: [10.123176, 36.900379],
    },
    openingHours: '08:30 - 22:00, 7j/7',
    photos: [],
    contactEmail: email,
    contactPhone: '+216 71 123 456',
    isActive: true,
  });
  console.log(`Created Store: ${store.name}`);
} else {
  console.log(`Store ${store.name} already exists for this owner`);
}

let zone: SpaceZoneDoc | null = await SpaceZone.findOne({ storeId: store._id });
if (!zone) {
  zone = await SpaceZone.create({
    storeId: store._id,
    name: 'Allée Centrale & Entrée',
    description: 'Zone principale à fort passage',
    color: '#8b5cf6',
    order: 0,
  });
  console.log(`Created SpaceZone: ${zone.name}`);
}

const existingSpacesCount = await PromotionSpace.countDocuments({ storeId: store._id });
if (existingSpacesCount === 0) {
  await PromotionSpace.create({
    storeId: store._id,
    zoneId: zone._id,
    name: 'Stand A1 - Entrée Principale',
    surfaceArea: 12,
    agentCapacity: 4,
    allowedActivities: ['ANIMATION', 'VENTE_DIRECTE', 'DEGUSTATION'],
    equipmentProvided: ['Prise 220V', 'Comptoir d’accueil', 'Wi-Fi haut débit'],
    photos: [],
    floorSpot: { x: 0.35, y: 0.4 },
    dimensions: { widthM: 3.5, depthM: 3.4, rotationDeg: 0 },
    status: 'ACTIVE',
  });

  await PromotionSpace.create({
    storeId: store._id,
    zoneId: zone._id,
    name: 'Stand B2 - Galerie Marchande',
    surfaceArea: 8,
    agentCapacity: 2,
    allowedActivities: ['ANIMATION', 'LANCEMENT_PRODUIT'],
    equipmentProvided: ['Prise 220V', 'Éclairage spot LED'],
    photos: [],
    floorSpot: { x: 0.65, y: 0.55 },
    dimensions: { widthM: 2.8, depthM: 2.8, rotationDeg: 0 },
    status: 'ACTIVE',
  });
  console.log('Seeded 2 default promotion spaces for Carrefour Tunis City');
}

await mongoose.disconnect();
console.log('Done!');
