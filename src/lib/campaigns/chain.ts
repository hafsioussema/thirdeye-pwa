import { type Abi, type Address, createPublicClient, createWalletClient, getAddress, type Hex, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { bookingFactoryAbi, DEPOSIT_STATES, type DepositState, predictAgreementAddress, RENTAL_STATUSES, rentalCardAbi, standAgreementAbi } from './agreement';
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

/**
 * Creates the rental's StandAgreement (at agreementAddressOf), with its document, both parties and its period: the
 * start of its first day and the end of its last day, in UTC seconds (the deposit rules count from them).
 */
export const createAgreement = (key: ChainKey, agreementId: Hex, documentHash: Hex, brand: Address, hypermarket: Address, startsAt: bigint, endsAt: bigint) =>
  send(key, clients(key).factory, bookingFactoryAbi, 'create', [agreementId, documentHash, brand, hypermarket, startsAt, endsAt]);

/** The app relays the end of a rental: the deposit goes back to the hypermarket (StandAgreement.releaseDeposit). */
export const releaseDeposit = (key: ChainKey, agreement: Address) => send(key, agreement, standAgreementAbi, 'releaseDeposit', []);

/**
 * Waits until a transaction a party sent from its own wallet is mined, and checks it was sent to `to` (the rental's
 * contract). 502 `CHAIN_FAILED` if it failed or never came; 400 if it is another contract's transaction.
 */
export async function waitForTx(key: ChainKey, hash: Hex, to: Address): Promise<void> {
  const { publicClient } = clients(key);
  let receipt: Awaited<ReturnType<typeof publicClient.waitForTransactionReceipt>>;
  try {
    receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
  } catch (e) {
    console.error(`transaction wait failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'La transaction sur la blockchain a échoué, réessayez', 'CHAIN_FAILED');
  }
  if (!receipt.to || receipt.to.toLowerCase() !== to.toLowerCase()) throw new HttpError(400, "tx : cette transaction ne concerne pas ce contrat");
  if (receipt.status !== 'success') throw new HttpError(502, 'La transaction sur la blockchain a échoué, réessayez', 'CHAIN_FAILED');
}

/** The deposit, the period and the state of a rental, as its StandAgreement holds them now. */
export type OnChainRental = {
  status: (typeof RENTAL_STATUSES)[number];
  depositState: DepositState;
  depositAmount: bigint;
  depositPaidAt: bigint;
  cancelledAt: bigint;
  completed: boolean;
};

/**
 * Reads a rental's deposit and state. null for a contract created before deposits existed (an older factory: these
 * functions don't exist there) or that doesn't exist yet. Never throws on that: 502 `CHAIN_FAILED` only when the chain
 * can't be reached at all.
 */
export async function readRental(key: ChainKey, agreement: Address): Promise<OnChainRental | null> {
  const { publicClient } = clients(key);
  const read = <T>(functionName: 'status' | 'depositState' | 'depositAmount' | 'depositPaidAt' | 'cancelledAt' | 'completed') =>
    publicClient.readContract({ address: agreement, abi: standAgreementAbi, functionName }) as unknown as Promise<T>;
  try {
    const [status, depositState, depositAmount, depositPaidAt, cancelledAt, completed] = await Promise.all([
      read<number>('status'),
      read<number>('depositState'),
      read<bigint>('depositAmount'),
      read<bigint>('depositPaidAt'),
      read<bigint>('cancelledAt'),
      read<boolean>('completed'),
    ]);
    return { status: RENTAL_STATUSES[status] ?? 'pending', depositState: DEPOSIT_STATES[depositState] ?? 'none', depositAmount, depositPaidAt, cancelledAt, completed };
  } catch (e) {
    if (!(await agreementExists(key, agreement))) return null;
    // It exists but has no deposit functions: an agreement from before deposits.
    if (e instanceof Error && /revert|returned no data|ContractFunctionZeroData|execution reverted/i.test(`${e.name} ${e.message}`)) return null;
    console.error(`StandAgreement state read failed on ${key}`, e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, "La blockchain n'a pas pu être lue, réessayez", 'CHAIN_FAILED');
  }
}

/** The deposit the current factory asks per rental (contract units): read once per factory, then reused. */
const deposits = new Map<string, Promise<bigint>>();
export async function factoryDeposit(key: ChainKey): Promise<bigint | null> {
  const { factory, publicClient } = clients(key);
  const cacheKey = `${key}:${factory.toLowerCase()}`;
  let amount = deposits.get(cacheKey);
  if (!amount) {
    amount = publicClient.readContract({ address: factory, abi: bookingFactoryAbi, functionName: 'depositAmount' });
    deposits.set(cacheKey, amount);
    amount.catch(() => deposits.delete(cacheKey));
  }
  return amount.catch(() => null); // an older factory, without deposits
}

/**
 * The brand's collection card of a rental, drawn on chain: its SVG picture (a data: URI) and name, decoded from the
 * card's tokenURI. null when the card isn't minted (rental not complete) or the factory has no collection.
 */
export async function readRentalCard(key: ChainKey, agreementId: Hex): Promise<{ name: string; image: string } | null> {
  const { factory, publicClient } = clients(key);
  try {
    const card = await publicClient.readContract({ address: factory, abi: bookingFactoryAbi, functionName: 'card' });
    const uri = await publicClient.readContract({ address: card, abi: rentalCardAbi, functionName: 'tokenURI', args: [BigInt(agreementId)] });
    const prefix = 'data:application/json;base64,';
    if (!uri.startsWith(prefix)) return null;
    const meta = JSON.parse(Buffer.from(uri.slice(prefix.length), 'base64').toString('utf8')) as { name?: unknown; image?: unknown };
    if (typeof meta.image !== 'string' || !meta.image.startsWith('data:image/svg+xml;base64,')) return null;
    return { name: typeof meta.name === 'string' ? meta.name : '', image: meta.image };
  } catch {
    return null; // not minted yet (ERC721NonexistentToken), or an older factory
  }
}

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
