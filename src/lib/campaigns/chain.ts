import { type Abi, type Address, createPublicClient, createWalletClient, getAddress, type Hex, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { bookingFactoryAbi, predictAgreementAddress, standAgreementAbi } from './agreement';
import { CHAIN_KEYS, CHAINS, type ChainKey } from './chains';

// Server side of the contracts of blockchain/, on each testnet of chains.ts: the app's owner account has BookingFactory
// create one StandAgreement per stand rental, and relays the parties' signatures to it (it pays the gas). Keys come from
// env() only, and never leave this file.

const ENV_NAMES: Record<ChainKey, string> = { sepolia: 'CONTRACT_OWNER_PRIVATE_KEY', 'hedera-testnet': 'HEDERA_CONTRACT_OWNER_PRIVATE_KEY' };

/** A chain is offered when its factory address, RPC URL and owner key are all set. */
export const chainConfigured = (key: ChainKey) => {
  const { factoryAddress, rpcUrl, ownerKey } = env().chains[key];
  return Boolean(factoryAddress && rpcUrl && ownerKey);
};

/** The chains campaigns can pick, in the order of chains.ts. */
export const configuredChains = (): ChainKey[] => CHAIN_KEYS.filter(chainConfigured);

/** Contract generation is shown when at least one chain is configured. */
export const contractsConfigured = () => configuredChains().length > 0;

/**
 * A private key from .env as viem wants it: tolerates surrounding quotes or spaces and a missing 0x (MetaMask exports
 * the key without it). Anything else is a configuration error (503), reported by variable name, never by value.
 */
export function toPrivateKey(raw: string, variable: string): Hex {
  const key = raw.trim().replace(/^["']|["']$/g, '').trim();
  const hex = /^[0-9a-fA-F]{64}$/.test(key) ? `0x${key}` : key;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) {
    console.error(`${variable} is not a 0x + 64 hex characters private key`);
    throw new HttpError(503, 'Les contrats de location sont mal configurés', 'CONTRACTS_MISCONFIGURED');
  }
  return hex as Hex;
}

function clients(key: ChainKey) {
  const { factoryAddress, rpcUrl, ownerKey } = env().chains[key];
  if (!factoryAddress || !rpcUrl || !ownerKey) throw new HttpError(503, 'Les contrats de location ne sont pas configurés sur ce réseau', 'CONTRACTS_DISABLED');
  const chain = CHAINS[key].viem;
  const transport = http(rpcUrl, { timeout: 20_000 });
  return {
    factory: factoryAddress as Address,
    account: privateKeyToAccount(toPrivateKey(ownerKey, ENV_NAMES[key])),
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ chain, transport }),
  };
}

/** Sends a contract call from the owner account and waits until it is mined. 502 `CHAIN_FAILED` on any failure. */
async function send(key: ChainKey, address: Address, abi: Abi, functionName: string, args: readonly unknown[]): Promise<Hex> {
  const { account, publicClient, walletClient } = clients(key);
  try {
    const hash = await walletClient.writeContract({ address, abi, functionName, args, account } as Parameters<typeof walletClient.writeContract>[0]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== 'success') throw new Error('reverted');
    return hash;
  } catch (e) {
    // Log the kind of failure only: never the key, never the RPC URL.
    console.error(`${functionName} failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'La transaction sur la blockchain a échoué, réessayez', 'CHAIN_FAILED');
  }
}

/** Each factory's StandAgreement implementation (immutable): read once per factory, then reused. */
const implementations = new Map<string, Promise<Address>>();

/**
 * The address of a rental's own StandAgreement on `key`, known before it is created (CREATE2). One read of the
 * factory's implementation per process, then pure computation. 502 `CHAIN_FAILED` if that read fails.
 */
export async function agreementAddressOf(key: ChainKey, agreementId: Hex): Promise<Address> {
  const { factory, publicClient } = clients(key);
  const cacheKey = `${key}:${factory.toLowerCase()}`;
  let implementation = implementations.get(cacheKey);
  if (!implementation) {
    implementation = publicClient.readContract({ address: factory, abi: bookingFactoryAbi, functionName: 'implementation' }).then(getAddress);
    implementations.set(cacheKey, implementation);
    implementation.catch(() => implementations.delete(cacheKey)); // a failed read is retried next time
  }
  try {
    return predictAgreementAddress(factory, await implementation, agreementId);
  } catch (e) {
    console.error(`BookingFactory.implementation failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, "La blockchain n'a pas pu être lue, réessayez", 'CHAIN_FAILED');
  }
}

/**
 * True when the rental's StandAgreement already exists on chain. Only the factory's owner (the app) can create it there,
 * so an existing one is ours: created by an earlier attempt whose result never reached the database. 502 `CHAIN_FAILED`.
 */
export async function agreementExists(key: ChainKey, agreement: Address): Promise<boolean> {
  const { publicClient } = clients(key);
  try {
    const code = await publicClient.getCode({ address: agreement });
    return Boolean(code && code !== '0x');
  } catch (e) {
    console.error(`getCode failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, "La blockchain n'a pas pu être lue, réessayez", 'CHAIN_FAILED');
  }
}

/**
 * The transaction that created the rental's contract (`AgreementRegistered`) or relayed `signer`'s signature
 * (`AgreementSigned`), found in that contract's own events. Used to recover a transaction the app sent but whose hash
 * was lost. Best effort: null when the RPC can't search that far back (never throws).
 */
export async function findAgreementTx(key: ChainKey, agreement: Address, event: 'AgreementRegistered' | 'AgreementSigned', signer?: Address): Promise<Hex | null> {
  try {
    const { publicClient } = clients(key);
    const logs = await publicClient.getContractEvents({
      address: agreement,
      abi: standAgreementAbi,
      eventName: event,
      ...(event === 'AgreementSigned' && signer ? { args: { signer } } : {}),
      fromBlock: 'earliest',
    });
    return logs[0]?.transactionHash ?? null;
  } catch (e) {
    console.error(`${event} lookup failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    return null;
  }
}

/** Creates the rental's StandAgreement (at agreementAddressOf), with its document and both parties. */
export const createAgreement = (key: ChainKey, agreementId: Hex, documentHash: Hex, brand: Address, hypermarket: Address) =>
  send(key, clients(key).factory, bookingFactoryAbi, 'create', [agreementId, documentHash, brand, hypermarket]);

/** Relays a party's EIP-712 signature to the rental's own StandAgreement. */
export const submitSignature = (key: ChainKey, agreement: Address, signature: Hex) => send(key, agreement, standAgreementAbi, 'sign', [signature]);

export type OnChainAgreement = {
  documentHash: Hex;
  brand: Address;
  hypermarket: Address;
  registeredAt: bigint;
  brandSignedAt: bigint;
  hypermarketSignedAt: bigint;
};

/** What a rental's StandAgreement holds. Read-only: no gas. 502 `CHAIN_FAILED` (also when it doesn't exist). */
export async function readAgreement(key: ChainKey, agreement: Address): Promise<OnChainAgreement> {
  const { publicClient } = clients(key);
  try {
    return (await publicClient.readContract({ address: agreement, abi: standAgreementAbi, functionName: 'getAgreement' })) as OnChainAgreement;
  } catch (e) {
    console.error(`StandAgreement.getAgreement failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, "La blockchain n'a pas pu être lue, réessayez", 'CHAIN_FAILED');
  }
}
