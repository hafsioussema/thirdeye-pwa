import { type Address, createPublicClient, createWalletClient, type Hex, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { bookingContractAbi, CONTRACT_CHAIN } from './agreement';

// Server side of BookingContract: the app's owner account registers contracts and relays signatures (it pays the gas).
// Keys come from env() only, and never leave this file.

/** Contract generation needs the contract address, an RPC URL and the owner key; without them it is hidden. */
export const contractsConfigured = () => {
  const { bookingContractAddress, sepoliaRpcUrl, contractOwnerKey } = env();
  return Boolean(bookingContractAddress && sepoliaRpcUrl && contractOwnerKey);
};

/**
 * A private key from .env as viem wants it: tolerates surrounding quotes or spaces and a missing 0x (MetaMask exports
 * the key without it). Anything else is a configuration error (503), reported by variable name, never by value.
 */
export function toPrivateKey(raw: string, variable: string): Hex {
  const key = raw.trim().replace(/^["']|["']$/g, '').trim();
  const hex = /^[0-9a-fA-F]{64}$/.test(key) ? `0x${key}` : key;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) {
    console.error(`${variable} is not a 0x + 64 hex characters private key`);
    throw new HttpError(503, 'Booking contracts are misconfigured', 'CONTRACTS_MISCONFIGURED');
  }
  return hex as Hex;
}

function clients() {
  const { bookingContractAddress, sepoliaRpcUrl, contractOwnerKey } = env();
  if (!bookingContractAddress || !sepoliaRpcUrl || !contractOwnerKey) throw new HttpError(503, 'Booking contracts are not configured', 'CONTRACTS_DISABLED');
  const transport = http(sepoliaRpcUrl, { timeout: 20_000 });
  return {
    address: bookingContractAddress as Address,
    account: privateKeyToAccount(toPrivateKey(contractOwnerKey, 'CONTRACT_OWNER_PRIVATE_KEY')),
    publicClient: createPublicClient({ chain: CONTRACT_CHAIN, transport }),
    walletClient: createWalletClient({ chain: CONTRACT_CHAIN, transport }),
  };
}

/** Sends a contract call from the owner account and waits until it is mined. 502 `CHAIN_FAILED` on any failure. */
async function send(functionName: 'register' | 'sign', args: readonly unknown[]): Promise<Hex> {
  const { address, account, publicClient, walletClient } = clients();
  try {
    const hash = await walletClient.writeContract({ address, abi: bookingContractAbi, functionName, args, account } as Parameters<typeof walletClient.writeContract>[0]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== 'success') throw new Error('reverted');
    return hash;
  } catch (e) {
    // Log the kind of failure only: never the key, never the RPC URL.
    console.error(`BookingContract.${functionName} failed`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'The blockchain transaction failed, try again', 'CHAIN_FAILED');
  }
}

export const registerAgreement = (agreementId: Hex, documentHash: Hex, brand: Address, hypermarket: Address) =>
  send('register', [agreementId, documentHash, brand, hypermarket]);

export const submitSignature = (agreementId: Hex, signature: Hex) => send('sign', [agreementId, signature]);

export const contractAddress = () => clients().address;

export type OnChainAgreement = {
  documentHash: Hex;
  brand: Address;
  hypermarket: Address;
  registeredAt: bigint;
  brandSignedAt: bigint;
  hypermarketSignedAt: bigint;
};

/** What BookingContract holds for an agreement (all zeros when unknown). Read-only: no gas. 502 `CHAIN_FAILED`. */
export async function readAgreement(agreementId: Hex): Promise<OnChainAgreement> {
  const { address, publicClient } = clients();
  try {
    return (await publicClient.readContract({ address, abi: bookingContractAbi, functionName: 'getAgreement', args: [agreementId] })) as OnChainAgreement;
  } catch (e) {
    console.error('BookingContract.getAgreement failed', e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'The blockchain could not be read, try again', 'CHAIN_FAILED');
  }
}
