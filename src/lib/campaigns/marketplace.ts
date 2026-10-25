import { privateKeyToAccount } from 'viem/accounts';
import { env } from '../env';
import { toPrivateKey } from './chain';
import type { Bookings, HypermarketWallets, StandDirectory } from './emna-integrations';
import { realBookings, realStandDirectory } from './real-marketplace';

// THE one place where Campaigns binds étudiant 1's marketplace: the real one (src/lib/spaces), through the adapter in
// real-marketplace.ts. Its booking changes reach Campaigns by syncing on read (syncSpaces in spaces.ts).

export const standDirectory: StandDirectory = realStandDirectory;
export const bookings: Bookings = realBookings;

/** The stands come from the real marketplace: no "exemple" notice, no simulate buttons. */
export const MARKETPLACE_IS_SAMPLE = false;

/**
 * Hypermarkets have no wallet in the marketplace yet: every hypermarket signs with the one test wallet from
 * SAMPLE_HYPERMARKET_PRIVATE_KEY, automatically after the brand. Replace with étudiant 1's wallets when they exist.
 */
export const HYPERMARKET_WALLETS_ARE_SAMPLE = true;

export const hypermarketWallets: HypermarketWallets = {
  async walletOf() {
    const key = env().sampleHypermarketKey;
    return key ? privateKeyToAccount(toPrivateKey(key, 'SAMPLE_HYPERMARKET_PRIVATE_KEY')).address : null;
  },
};
