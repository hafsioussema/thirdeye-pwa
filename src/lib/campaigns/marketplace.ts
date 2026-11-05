import { Types } from 'mongoose';
import { User } from '@/models/User';
import type { Bookings, HypermarketWallets, StandDirectory } from './emna-integrations';
import { realBookingById, realBookings, realStandDirectory } from './real-marketplace';

// THE one place where Campaigns binds étudiant 1's marketplace: the real one (src/lib/spaces), through the adapter in
// real-marketplace.ts. Its booking changes reach Campaigns by syncing on read (syncSpaces in spaces.ts).

export const standDirectory: StandDirectory = realStandDirectory;
export const bookings: Bookings = realBookings;
/** Server-side only (unscoped): replays a booking change into Campaigns right after a party made it. */
export const bookingById = realBookingById;

/**
 * The wallet a hypermarket linked to its account (header "Wallet" button, proof of possession). A stand's
 * `hypermarketId` is the store owner's user id. No wallet: the contract can't be registered on chain yet.
 */
export const hypermarketWallets: HypermarketWallets = {
  async walletOf(hypermarketId) {
    if (!Types.ObjectId.isValid(hypermarketId)) return null;
    const owner = await User.findById(hypermarketId, { walletAddress: 1 }).lean();
    return owner?.walletAddress ?? null;
  },
};
