// Backfill SpaceDayLock entries for existing ACCEPTED bookings.
// Reports overlaps found instead of failing, allowing safe operational migrations.
// Run: npx tsx scripts/spaces/backfill-day-locks.ts
import mongoose from 'mongoose';
import { Booking } from '../../src/models/Booking';
import { SpaceDayLock, getDaysListUtc } from '../../src/models/SpaceDayLock';

try {
  process.loadEnvFile();
} catch {
  // Rely on process.env
}

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('Erreur: MONGODB_URI n\'est pas défini dans les variables d\'environnement.');
  process.exit(1);
}

await mongoose.connect(uri);
await SpaceDayLock.init();

console.log('--- Début du backfill des verrous SpaceDayLock ---');

const acceptedBookings = await Booking.find({ status: 'ACCEPTED' }).sort({ startsAt: 1 });
console.log(`Nombre de réservations ACCEPTED trouvées : ${acceptedBookings.length}`);

let totalLocksCreated = 0;
let totalLocksSkipped = 0;
let totalOverlapsFound = 0;

for (const booking of acceptedBookings) {
  const days = getDaysListUtc(booking.startsAt, booking.endsAt);
  for (const day of days) {
    // Check if lock already exists for this exact booking
    const existing = await SpaceDayLock.findOne({ spaceId: booking.spaceId, day });
    if (existing) {
      if (String(existing.bookingId) === String(booking._id)) {
        totalLocksSkipped++;
        continue;
      }
      // Conflict with another booking!
      totalOverlapsFound++;
      console.warn(
        `[ATTENTION CONFLIT] Espace ${booking.spaceId} le ${day} : ` +
          `Réservation ${booking._id} en conflit avec la réservation existante ${existing.bookingId}`,
      );
      continue;
    }

    try {
      await SpaceDayLock.create({
        spaceId: booking.spaceId,
        day,
        bookingId: booking._id,
      });
      totalLocksCreated++;
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: unknown }).code === 11000) {
        totalOverlapsFound++;
        console.warn(
          `[ATTENTION CONFLIT E11000] Espace ${booking.spaceId} le ${day} déjà verrouillé (réservation ${booking._id})`,
        );
      } else {
        throw err;
      }
    }
  }
}

console.log('--- Rapport du backfill ---');
console.log(`Verrous créés avec succès : ${totalLocksCreated}`);
console.log(`Verrous déjà existants (inchangés) : ${totalLocksSkipped}`);
console.log(`Conflits / chevauchements détectés : ${totalOverlapsFound}`);

await mongoose.disconnect();
console.log('Backfill terminé.');
