import { type Address, type Hex, keccak256, parseAbi, toHex } from 'viem';
import { sepolia } from 'viem/chains';

// What the app shares with BookingContract (blockchain/contracts/BookingContract.sol), on Sepolia.
// Shared with client components (no server-only imports): the browser builds the same EIP-712 message for MetaMask.
// agreement.test.ts checks this ABI against the deployed artifact, so the two can't drift apart.

export const CONTRACT_CHAIN = sepolia;

export const bookingContractAbi = parseAbi([
  'function register(bytes32 agreementId, bytes32 documentHash, address brand, address hypermarket)',
  'function sign(bytes32 agreementId, bytes signature)',
  'function getAgreement(bytes32 agreementId) view returns ((bytes32 documentHash, address brand, address hypermarket, uint64 registeredAt, uint64 brandSignedAt, uint64 hypermarketSignedAt))',
  'function verify(bytes32 agreementId, bytes32 documentHash) view returns (bool)',
]);

/** Salt used in agreementId generation to prevent collision or precomputation. */
export const AGREEMENT_SALT = 'thirdeye-agreement-v1-salt';

/**
 * BF-18: The on-chain key of one of our contracts: keccak256(contractId + brandAddress + hypermarketAddress + salt).
 * Guarantees uniqueness, cryptographic integrity and non-malleability across parties.
 */
export const agreementIdOf = (contractId: string, brandAddress?: string, hypermarketAddress?: string, salt = AGREEMENT_SALT): Hex => {
  const payload = `${contractId}:${brandAddress?.toLowerCase() ?? ''}:${hypermarketAddress?.toLowerCase() ?? ''}:${salt}`;
  return keccak256(toHex(payload));
};

/** What each party signs with its wallet: this agreement, for exactly this document (see SIGN_TYPEHASH). */
export function signAgreementTypedData(contractAddress: Address, agreementId: Hex, documentHash: Hex) {
  return {
    domain: { name: 'ThirdEye BookingContract', version: '1', chainId: CONTRACT_CHAIN.id, verifyingContract: contractAddress },
    types: { SignAgreement: [{ name: 'agreementId', type: 'bytes32' }, { name: 'documentHash', type: 'bytes32' }] },
    primaryType: 'SignAgreement' as const,
    message: { agreementId, documentHash },
  };
}

const explorer = CONTRACT_CHAIN.blockExplorers.default.url;
export const explorerTx = (hash: string) => `${explorer}/tx/${hash}`;
export const explorerAddress = (address: string) => `${explorer}/address/${address}`;

/** What the app stored, and what BookingContract holds, for one contract. */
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
