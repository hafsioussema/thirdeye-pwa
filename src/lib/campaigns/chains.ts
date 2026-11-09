import type { Chain } from 'viem';
import { hederaTestnet, sepolia } from 'viem/chains';

// The testnets a booking contract can live on. Shared with client components (no server-only imports).
// A campaign picks one at creation; its contracts are registered and signed there. The EIP-712 message signed by each
// party carries the chain id, so a contract can never move to another chain once someone signed it.
// Each chain needs BookingFactory deployed on it (blockchain/) and its env vars (src/lib/env.ts), else it is hidden.

export const CHAIN_KEYS = ['sepolia', 'hedera-testnet'] as const;
export type ChainKey = (typeof CHAIN_KEYS)[number];
export const DEFAULT_CHAIN: ChainKey = 'sepolia';

/** How a party can sign on a chain: a browser extension (window.ethereum), or HashPack through WalletConnect. */
export type WalletKind = 'injected' | 'hashpack';

type ChainInfo = {
  key: ChainKey;
  viem: Chain;
  /** Shown to users. */
  label: string;
  /** Wallets offered on this chain, the first one being the default. */
  wallets: readonly WalletKind[];
  explorer: string;
  /**
   * The hypermarket's deposit (StandAgreement.depositAmount) is in the chain's native unit as the EVM sees it: wei on
   * Sepolia (18 decimals), tinybar on Hedera (8 decimals). A wallet transaction's `value` is always in 18 decimals
   * (Hedera's JSON-RPC relay divides by 10^10), so `valueScale` turns the contract's amount into the value to send.
   */
  depositDecimals: number;
  valueScale: bigint;
};

export const CHAINS: Record<ChainKey, ChainInfo> = {
  sepolia: {
    key: 'sepolia',
    viem: sepolia,
    label: 'Ethereum Sepolia',
    wallets: ['injected'],
    explorer: sepolia.blockExplorers.default.url,
    depositDecimals: 18,
    valueScale: BigInt(1),
  },
  'hedera-testnet': {
    key: 'hedera-testnet',
    viem: hederaTestnet,
    label: 'Hedera Testnet',
    // HashPack signs EIP-712 over WalletConnect (eip155:296) with an ECDSA account; MetaMask works there too.
    wallets: ['hashpack', 'injected'],
    explorer: 'https://hashscan.io/testnet',
    depositDecimals: 8,
    valueScale: BigInt('10000000000'),
  },
};

/** "0.001 ETH", "1 HBAR": a deposit amount (contract units, as a decimal string) for people. */
export function formatDeposit(key: ChainKey, amount: string): string {
  const { depositDecimals, viem } = CHAINS[key];
  const raw = BigInt(amount).toString().padStart(depositDecimals + 1, '0');
  const whole = raw.slice(0, raw.length - depositDecimals);
  const fraction = raw.slice(raw.length - depositDecimals).replace(/0+$/, '');
  return `${whole}${fraction ? `,${fraction}` : ''} ${viem.nativeCurrency.symbol}`;
}

export const isChainKey = (v: unknown): v is ChainKey => typeof v === 'string' && (CHAIN_KEYS as readonly string[]).includes(v);
/** The chain of a stored campaign or contract; older ones, made before multi-chain, are on Sepolia. */
export const chainOf = (key: unknown): ChainInfo => CHAINS[isChainKey(key) ? key : DEFAULT_CHAIN];

export const explorerTx = (key: ChainKey, hash: string) => `${CHAINS[key].explorer}/tx/${hash}`;
export const explorerAddress = (key: ChainKey, address: string) =>
  key === 'hedera-testnet' ? `${CHAINS[key].explorer}/account/${address}` : `${CHAINS[key].explorer}/address/${address}`;
