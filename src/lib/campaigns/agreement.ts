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

/** The on-chain key of one of our contracts: keccak256 of its database id. */
export const agreementIdOf = (contractId: string): Hex => keccak256(toHex(contractId));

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
