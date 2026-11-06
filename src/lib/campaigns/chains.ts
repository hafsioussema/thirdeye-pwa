import type { Chain } from 'viem';
import { hederaTestnet, sepolia } from 'viem/chains';

// The testnets a booking contract can live on. Shared with client components (no server-only imports).
// A campaign picks one at creation; its contracts are registered and signed there. The EIP-712 message signed by each
// party carries the chain id, so a contract can never move to another chain once someone signed it.
// Each chain needs BookingContract deployed on it (blockchain/) and its env vars (src/lib/env.ts), else it is hidden.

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
};

export const CHAINS: Record<ChainKey, ChainInfo> = {
  sepolia: {
    key: 'sepolia',
    viem: sepolia,
    label: 'Ethereum Sepolia',
    wallets: ['injected'],
    explorer: sepolia.blockExplorers.default.url,
  },
  'hedera-testnet': {
    key: 'hedera-testnet',
    viem: hederaTestnet,
    label: 'Hedera Testnet',
    // HashPack signs EIP-712 over WalletConnect (eip155:296) with an ECDSA account; MetaMask works there too.
    wallets: ['hashpack', 'injected'],
    explorer: 'https://hashscan.io/testnet',
  },
};

export const isChainKey = (v: unknown): v is ChainKey => typeof v === 'string' && (CHAIN_KEYS as readonly string[]).includes(v);
/** The chain of a stored campaign or contract; older ones, made before multi-chain, are on Sepolia. */
export const chainOf = (key: unknown): ChainInfo => CHAINS[isChainKey(key) ? key : DEFAULT_CHAIN];

export const explorerTx = (key: ChainKey, hash: string) => `${CHAINS[key].explorer}/tx/${hash}`;
export const explorerAddress = (key: ChainKey, address: string) =>
  key === 'hedera-testnet' ? `${CHAINS[key].explorer}/account/${address}` : `${CHAINS[key].explorer}/address/${address}`;
