import { type Address, createPublicClient, createWalletClient, type Hex, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { bookingContractAbi } from './agreement';
import { CHAIN_KEYS, CHAINS, type ChainKey } from './chains';

// Server side of BookingContract, on each testnet of chains.ts: the app's owner account registers contracts and relays
// signatures (it pays the gas). Keys come from env() only, and never leave this file.

const ENV_NAMES: Record<ChainKey, string> = { sepolia: 'CONTRACT_OWNER_PRIVATE_KEY', 'hedera-testnet': 'HEDERA_CONTRACT_OWNER_PRIVATE_KEY' };

/** A chain is offered when its contract address, RPC URL and owner key are all set. */
export const chainConfigured = (key: ChainKey) => {
  const { contractAddress, rpcUrl, ownerKey } = env().chains[key];
  return Boolean(contractAddress && rpcUrl && ownerKey);
};

/** The chains campaigns can pick, in the order of chains.ts. */
export const configuredChains = (): ChainKey[] => CHAIN_KEYS.filter(chainConfigured);

/** Contract generation is shown when at least one chain is configured. */
export const contractsConfigured = () => configuredChains().length > 0;

/** The BookingContract address on a chain, or null when that chain isn't configured. */
export const contractAddressOn = (key: ChainKey): Address | null => (env().chains[key].contractAddress as Address | undefined) ?? null;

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

function clients(key: ChainKey) {
  const { contractAddress, rpcUrl, ownerKey } = env().chains[key];
  if (!contractAddress || !rpcUrl || !ownerKey) throw new HttpError(503, 'Booking contracts are not configured on this chain', 'CONTRACTS_DISABLED');
  const chain = CHAINS[key].viem;
  const transport = http(rpcUrl, { timeout: 20_000 });
  return {
    address: contractAddress as Address,
    account: privateKeyToAccount(toPrivateKey(ownerKey, ENV_NAMES[key])),
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ chain, transport }),
  };
}

/** Sends a contract call from the owner account and waits until it is mined. 502 `CHAIN_FAILED` on any failure. */
async function send(key: ChainKey, functionName: 'register' | 'sign', args: readonly unknown[]): Promise<Hex> {
  const { address, account, publicClient, walletClient } = clients(key);
  try {
    const hash = await walletClient.writeContract({ address, abi: bookingContractAbi, functionName, args, account } as Parameters<typeof walletClient.writeContract>[0]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== 'success') throw new Error('reverted');
    return hash;
  } catch (e) {
    // Log the kind of failure only: never the key, never the RPC URL.
    console.error(`BookingContract.${functionName} failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'The blockchain transaction failed, try again', 'CHAIN_FAILED');
  }
}

export const registerAgreement = (key: ChainKey, agreementId: Hex, documentHash: Hex, brand: Address, hypermarket: Address) =>
  send(key, 'register', [agreementId, documentHash, brand, hypermarket]);

export const submitSignature = (key: ChainKey, agreementId: Hex, signature: Hex) => send(key, 'sign', [agreementId, signature]);

/** The BookingContract address on a chain; 503 when that chain isn't configured. */
export const contractAddress = (key: ChainKey) => clients(key).address;

export type OnChainAgreement = {
  documentHash: Hex;
  brand: Address;
  hypermarket: Address;
  registeredAt: bigint;
  brandSignedAt: bigint;
  hypermarketSignedAt: bigint;
};

/** What BookingContract holds for an agreement (all zeros when unknown). Read-only: no gas. 502 `CHAIN_FAILED`. */
export async function readAgreement(key: ChainKey, agreementId: Hex): Promise<OnChainAgreement> {
  const { address, publicClient } = clients(key);
  try {
    return (await publicClient.readContract({ address, abi: bookingContractAbi, functionName: 'getAgreement', args: [agreementId] })) as OnChainAgreement;
  } catch (e) {
    console.error(`BookingContract.getAgreement failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'The blockchain could not be read, try again', 'CHAIN_FAILED');
  }
}
