import { getAddress, verifyMessage } from 'viem';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { User } from '@/models/User';

export function buildWalletProofMessage(user: Principal, wallet?: string): string {
  const w = wallet ? `\nWallet: ${wallet.toLowerCase()}` : '';
  return `ThirdEye Security Verification\n\nLink wallet to account:\nUser ID: ${user.id}\nEmail: ${user.email.toLowerCase()}${w}`;
}

export async function getLinkedWallet(actor: Principal) {
  const user = await User.findById(actor.id, { walletAddress: 1, walletLinkedAt: 1 }).lean();
  if (!user) throw new HttpError(404, 'User not found');
  return {
    walletAddress: user.walletAddress ?? null,
    walletLinkedAt: user.walletLinkedAt ? user.walletLinkedAt.toISOString() : null,
    challengeMessage: buildWalletProofMessage(actor),
  };
}

export async function linkWallet(
  actor: Principal,
  data: { wallet: string; signature: `0x${string}`; message: string },
) {
  const address = getAddress(data.wallet);

  // 1. Verify message integrity: must reference this user account
  const expectedPrefix = `ThirdEye Security Verification\n\nLink wallet to account:\nUser ID: ${actor.id}\nEmail: ${actor.email.toLowerCase()}`;
  if (!data.message.startsWith(expectedPrefix)) {
    throw new HttpError(400, 'Verification message does not match current user account', 'PROOF_MISMATCH');
  }

  // 2. Cryptographic proof of possession: verify signature against the address
  let isValid = false;
  try {
    isValid = await verifyMessage({
      address,
      message: data.message,
      signature: data.signature,
    });
  } catch {
    isValid = false;
  }

  if (!isValid) {
    throw new HttpError(400, 'Invalid cryptographic signature for wallet proof of possession', 'INVALID_SIGNATURE');
  }

  // 3. Verify wallet not already attached to another account
  const existing = await User.findOne({ walletAddress: address.toLowerCase(), _id: { $ne: actor.id } }).lean();
  if (existing) {
    throw new HttpError(409, 'This wallet is already linked to another account', 'WALLET_ALREADY_LINKED');
  }

  // 4. Persist linked wallet
  const now = new Date();
  const updated = await User.findByIdAndUpdate(
    actor.id,
    { $set: { walletAddress: address.toLowerCase(), walletLinkedAt: now } },
    { returnDocument: 'after' },
  ).lean();

  if (!updated) throw new HttpError(404, 'User not found');

  audit('user.wallet_linked', { actorId: actor.id, userId: actor.id, wallet: address.toLowerCase() });

  return {
    walletAddress: address.toLowerCase(),
    walletLinkedAt: now.toISOString(),
  };
}

export async function unlinkWallet(actor: Principal) {
  const user = await User.findById(actor.id).lean();
  if (!user) throw new HttpError(404, 'User not found');

  await User.findByIdAndUpdate(actor.id, { $set: { walletAddress: null, walletLinkedAt: null } });
  audit('user.wallet_unlinked', { actorId: actor.id, userId: actor.id, wallet: user.walletAddress ?? null });

  return { walletAddress: null, walletLinkedAt: null };
}
