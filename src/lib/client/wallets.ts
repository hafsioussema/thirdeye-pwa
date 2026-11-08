"use client";

import { type Address, createWalletClient, custom, type EIP1193Provider, type WalletClient } from "viem";
import { CHAINS, type ChainKey, type WalletKind } from "@/lib/campaigns/chains";

// The browser wallets a party can sign with, behind one EIP-1193 provider each:
// - injected: a browser extension exposing window.ethereum (MetaMask, Rabby...), on any chain of chains.ts;
// - hashpack: HashPack through WalletConnect, on Hedera's EVM side (eip155:296). It signs EIP-712 like MetaMask, so
//   StandAgreement checks it the same way. The account must be an ECDSA one (Hedera's ED25519 keys can't be recovered
//   on chain). Needs a WalletConnect project id, passed down from the server (env().walletConnectProjectId).

export type WalletProblem = "noWallet" | "rejected" | "wrongNetwork" | "noProjectId";
export type ConnectedWallet = { client: WalletClient; account: Address };

/** One WalletConnect session per page load, reused by every card and the header button. */
let walletConnect: Promise<EIP1193Provider> | null = null;

async function hashpackProvider(projectId: string): Promise<EIP1193Provider> {
  walletConnect ??= (async () => {
    const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
    const hedera = CHAINS["hedera-testnet"].viem;
    const provider = await EthereumProvider.init({
      projectId,
      chains: [hedera.id],
      rpcMap: { [hedera.id]: hedera.rpcUrls.default.http[0] },
      showQrModal: true, // pairing: scan with HashPack mobile, or open the link in the HashPack extension
      methods: ["eth_requestAccounts", "eth_accounts", "eth_chainId", "personal_sign", "eth_signTypedData_v4"],
      metadata: {
        name: "ThirdEye",
        description: "Contrats de stands signés par la marque et l'hypermarché",
        url: window.location.origin,
        icons: [`${window.location.origin}/icons/icon-192.png`],
      },
    });
    if (!provider.session) await provider.connect();
    return provider as unknown as EIP1193Provider;
  })().catch((e) => {
    walletConnect = null; // closed the modal or refused: a later click opens it again
    throw e;
  });
  return walletConnect;
}

/** Ends the HashPack session (unlinking the wallet in the app). No-op when none is open. */
export async function disconnectHashpack() {
  if (!walletConnect) return;
  try {
    const p = (await walletConnect) as unknown as { disconnect?: () => Promise<void> };
    await p.disconnect?.();
  } catch {
    // already gone
  }
  walletConnect = null;
}

/** Puts the wallet on `chain`, adding the network first if the wallet doesn't know it (Hedera in MetaMask). */
async function ensureChain(client: WalletClient, chain: ChainKey) {
  const target = CHAINS[chain].viem;
  if ((await client.getChainId()) === target.id) return;
  try {
    await client.switchChain({ id: target.id });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e; // 4902: unknown chain
    await client.addChain({ chain: target });
    await client.switchChain({ id: target.id });
  }
}

/**
 * Connects `kind` on `chain` and returns a viem client with the chosen account, or why it couldn't.
 * The account prompt comes first, then the network switch (extension only: the WalletConnect session is on Hedera).
 */
export async function connectWallet(
  kind: WalletKind,
  chain: ChainKey,
  projectId?: string | null,
  // switchChain false for personal_sign (linking): it works on any chain. pickAccount: the extension shows its account
  // picker even when the site is already connected (MetaMask otherwise reuses the last account, silently), so a tester
  // with two accounts in one MetaMask can link the other one.
  { switchChain = true, pickAccount = false }: { switchChain?: boolean; pickAccount?: boolean } = {},
): Promise<ConnectedWallet | WalletProblem> {
  let provider: EIP1193Provider;
  if (kind === "hashpack") {
    if (!projectId) return "noProjectId";
    try {
      provider = await hashpackProvider(projectId);
    } catch {
      return "rejected";
    }
  } else {
    const injected = (globalThis as { ethereum?: EIP1193Provider }).ethereum;
    if (!injected) return "noWallet";
    provider = injected;
  }

  const client = createWalletClient({ chain: CHAINS[chain].viem, transport: custom(provider) });
  let account: Address | undefined;
  try {
    if (pickAccount && kind === "injected") {
      // Forget this site's connection first, so the next request opens MetaMask's connect window with its account list.
      // (wallet_requestPermissions does the same in theory but crashes recent MetaMask: "reading 'origin'".) A wallet
      // without wallet_revokePermissions just reuses its current account.
      await (provider.request as (a: { method: string; params: unknown[] }) => Promise<unknown>)({ method: "wallet_revokePermissions", params: [{ eth_accounts: {} }] }).catch(() => {});
    }
    [account] = await client.requestAddresses();
  } catch {
    return "rejected";
  }
  if (!account) return "rejected";
  if (kind === "injected" && switchChain) {
    try {
      await ensureChain(client, chain);
    } catch {
      return "wrongNetwork";
    }
  }
  return { client, account };
}
