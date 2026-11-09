import { type Address, concat, getContractAddress, type Hex, keccak256, parseAbi, toHex } from 'viem';
import { CHAINS, type ChainKey } from './chains';

// What the app shares with the contracts of blockchain/: one BookingFactory per testnet (chains.ts), which creates one
// StandAgreement per stand rental, each at its own address. Shared with client components (no server-only imports):
// the browser builds the same EIP-712 message for the wallet. agreement.test.ts checks these ABIs against the compiled
// artifacts, so the two can't drift apart.

export { explorerAddress, explorerTx } from './chains';

export const bookingFactoryAbi = parseAbi([
  'function create(bytes32 agreementId, bytes32 documentHash, address brand, address hypermarket, uint64 startsAt, uint64 endsAt) returns (address)',
  'function predictAddress(bytes32 agreementId) view returns (address)',
  'function implementation() view returns (address)',
  'function card() view returns (address)',
  'function depositAmount() view returns (uint256)',
]);

export const standAgreementAbi = parseAbi([
  'function sign(bytes signature)',
  'function getAgreement() view returns ((bytes32 documentHash, address brand, address hypermarket, uint64 registeredAt, uint64 brandSignedAt, uint64 hypermarketSignedAt))',
  'function verify(bytes32 documentHash) view returns (bool)',
  // The hypermarket's deposit (paid and withdrawn from its own wallet) and the rental's state, read by the app.
  'function payDeposit() payable',
  'function withdraw()',
  'function releaseDeposit()',
  'function status() view returns (uint8)',
  'function depositState() view returns (uint8)',
  'function depositAmount() view returns (uint256)',
  'function depositPaidAt() view returns (uint64)',
  'function cancelledAt() view returns (uint64)',
  'function completed() view returns (bool)',
  // Emitted by the rental's own contract: its creation (in the factory's transaction) and each relayed signature.
  'event AgreementRegistered(bytes32 indexed agreementId, bytes32 documentHash, address indexed brand, address indexed hypermarket)',
  'event AgreementSigned(bytes32 indexed agreementId, address indexed signer)',
]);

export const rentalCardAbi = parseAbi(['function tokenURI(uint256 tokenId) view returns (string)', 'function ownerOf(uint256 tokenId) view returns (address)']);

/** StandAgreement.Status and DepositState, in their on-chain order. */
export const RENTAL_STATUSES = ['pending', 'active', 'ended', 'cancelled'] as const;
export const DEPOSIT_STATES = ['none', 'held', 'refunded', 'forfeited', 'released'] as const;
export type DepositState = (typeof DEPOSIT_STATES)[number];

/** A withdrawal this close to the first day (or later) costs the hypermarket its deposit (StandAgreement.LAST_MINUTE). */
export const LAST_MINUTE_MS = 48 * 3_600_000;

/** Salt used in agreementId generation to prevent collision or precomputation. */
export const AGREEMENT_SALT = 'thirdeye-agreement-v1-salt';

/**
 * BF-18: The on-chain key of one of our contracts: keccak256(contractId + brandAddress + hypermarketAddress + salt).
 * Guarantees uniqueness, cryptographic integrity and non-malleability across parties. It is also the CREATE2 salt of
 * the rental's StandAgreement, so it decides that contract's address.
 */
export const agreementIdOf = (contractId: string, brandAddress?: string, hypermarketAddress?: string, salt = AGREEMENT_SALT): Hex => {
  const payload = `${contractId}:${brandAddress?.toLowerCase() ?? ''}:${hypermarketAddress?.toLowerCase() ?? ''}:${salt}`;
  return keccak256(toHex(payload));
};

/**
 * Where BookingFactory deploys (or deployed) a rental's StandAgreement: an EIP-1167 clone of `implementation` at the
 * CREATE2 address of `agreementId`, exactly as OpenZeppelin's Clones.predictDeterministicAddress computes it. Known
 * before the contract exists, so the parties can sign it in advance. Pure: no network call.
 */
export const predictAgreementAddress = (factory: Address, implementation: Address, agreementId: Hex): Address =>
  getContractAddress({
    opcode: 'CREATE2',
    from: factory,
    salt: agreementId,
    bytecode: concat(['0x3d602d80600a3d3981f3363d3d373d3d3d363d73', implementation, '0x5af43d82803e903d91602b57fd5bf3']),
  });

/** What each party signs with its wallet: this agreement, for exactly this document, on this rental's own contract. */
export function signAgreementTypedData(chain: ChainKey, agreementAddress: Address, agreementId: Hex, documentHash: Hex) {
  return {
    // The chain id and the rental's own contract are part of what is signed: a signature only counts there.
    domain: { name: 'ThirdEye StandAgreement', version: '1', chainId: CHAINS[chain].viem.id, verifyingContract: agreementAddress },
    types: { SignAgreement: [{ name: 'agreementId', type: 'bytes32' }, { name: 'documentHash', type: 'bytes32' }] },
    primaryType: 'SignAgreement' as const,
    message: { agreementId, documentHash },
  };
}


/** What the app stored, and what the rental's StandAgreement holds. */
type Stored = { documentHash: string; brandWallet: string | null; hypermarketWallet: string | null };
type OnChain = { documentHash: string; brand: string; hypermarket: string; registeredAt: bigint; brandSignedAt: bigint; hypermarketSignedAt: bigint };

const ZERO = BigInt(0);
const sameAddress = (a: string | null, b: string) => Boolean(a) && a!.toLowerCase() === b.toLowerCase();
const at = (seconds: bigint) => (seconds > ZERO ? new Date(Number(seconds) * 1000).toISOString() : null);

/**
 * BF-20: a contract is certified when the PDF's SHA-256, recomputed now, is the one registered on chain, both parties
 * signed it there, and the wallets on chain are the ones the app recorded. Each check is reported, so a failure says why.
 */
export function judgeAgreement(pdfHash: string, stored: Stored, chain: OnChain) {
  const registered = chain.registeredAt > ZERO;
  const fileMatches = registered && pdfHash.toLowerCase() === chain.documentHash.toLowerCase() && pdfHash.toLowerCase() === stored.documentHash.toLowerCase();
  const signedByBoth = chain.brandSignedAt > ZERO && chain.hypermarketSignedAt > ZERO;
  const partiesMatch = registered && sameAddress(stored.brandWallet, chain.brand) && sameAddress(stored.hypermarketWallet, chain.hypermarket);
  return {
    certified: registered && fileMatches && signedByBoth && partiesMatch,
    registered,
    fileMatches,
    signedByBoth,
    partiesMatch,
    pdfHash,
    onChainHash: registered ? chain.documentHash : null,
    registeredAt: at(chain.registeredAt),
    brandSignedAt: at(chain.brandSignedAt),
    hypermarketSignedAt: at(chain.hypermarketSignedAt),
  };
}
