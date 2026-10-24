import type { Bookings, StandDirectory } from './emna-integrations';
import { sampleBookings, sampleStandDirectory } from './sample-marketplace';

// THE one place where Campaigns binds étudiant 1's marketplace. Today: the sample stand-in.
// When the marketplace ships: point these at its implementations, set MARKETPLACE_IS_SAMPLE to false,
// and delete sample-marketplace.ts, src/models/SampleBooking.ts and sampleStands (src/lib/sample.ts).

export const standDirectory: StandDirectory = sampleStandDirectory;
export const bookings: Bookings = sampleBookings;

/** Shows the "exemple" notice and the simulate buttons while the stands are sample data. */
export const MARKETPLACE_IS_SAMPLE = true;
