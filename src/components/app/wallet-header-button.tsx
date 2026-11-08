"use client";

import { CircleCheck, ExternalLink, Loader2, Unlink, Wallet, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { CHAIN_KEYS, CHAINS, explorerAddress, type WalletKind } from "@/lib/campaigns/chains";
import { api } from "@/lib/client/api";
import { connectWallet, disconnectHashpack } from "@/lib/client/wallets";
import { cn } from "@/lib/utils";

function shortAddress(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/**
 * Links one wallet to the account, with proof of possession (personal_sign of a server challenge). The same address
 * signs contracts on every chain of chains.ts: an extension (MetaMask...) or, when WalletConnect is configured, HashPack.
 */
export function WalletHeaderButton({ initialWallet, walletConnectProjectId = null }: { initialWallet?: string | null; walletConnectProjectId?: string | null }) {
  const t = useTranslations("App.wallet");
  const router = useRouter();
  const [wallet, setWallet] = React.useState<string | null>(initialWallet ?? null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [, startTransition] = React.useTransition();
  const kinds: WalletKind[] = walletConnectProjectId ? ["injected", "hashpack"] : ["injected"];

  // A new wallet from the server (after router.refresh()) replaces the local one, during render rather than in an effect.
  const [seenInitial, setSeenInitial] = React.useState(initialWallet);
  if (seenInitial !== initialWallet) {
    setSeenInitial(initialWallet);
    setWallet(initialWallet ?? null);
  }

  async function connectAndLink(kind: WalletKind) {
    setError(null);
    setBusy(true);
    try {
      // HashPack lives on Hedera; the extension stays on whatever network it is on (personal_sign is chain-agnostic).
      const w = await connectWallet(kind, kind === "hashpack" ? "hedera-testnet" : "sepolia", walletConnectProjectId, { switchChain: false, pickAccount: true });
      if (typeof w === "string") {
        setError(w === "noWallet" ? t("noExtension") : w === "noProjectId" ? t("noProjectId") : t("rejected"));
        dialog.current?.showModal();
        return;
      }

      const challengeRes = await api<{ challengeMessage?: string }>("/api/users/me/wallet");
      if (!challengeRes.ok || !challengeRes.data?.challengeMessage) {
        setError(t("linkFailed"));
        dialog.current?.showModal();
        return;
      }
      const message = `${challengeRes.data.challengeMessage}\nWallet: ${w.account.toLowerCase()}`;
      const signature = await w.client.signMessage({ account: w.account, message });

      const linkRes = await api<{ walletAddress?: string }>("/api/users/me/wallet", {
        method: "POST",
        body: { wallet: w.account, signature, message },
      });
      if (!linkRes.ok) {
        setError(t("linkFailed"));
        dialog.current?.showModal();
        return;
      }

      setWallet(w.account.toLowerCase());
      dialog.current?.close();
      startTransition(() => router.refresh());
    } catch {
      setError(t("rejected"));
      dialog.current?.showModal();
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    const res = await api("/api/users/me/wallet", { method: "DELETE" });
    await disconnectHashpack();
    setBusy(false);
    if (res.ok) {
      setWallet(null);
      setError(null);
      dialog.current?.close();
      startTransition(() => router.refresh());
    }
  }

  // One wallet kind: connect straight away. Several: let the user pick in the dialog.
  const onButton = wallet || kinds.length > 1 ? () => dialog.current?.showModal() : () => connectAndLink("injected");

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={onButton}
        disabled={busy}
        aria-label={wallet ? t("connected") : t("connect")}
        title={wallet ? `${t("connected")} (${shortAddress(wallet)})` : t("connect")}
        className="relative"
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <Wallet className={cn("size-5", wallet ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
        )}
        {wallet && (
          <span
            className="absolute end-2 top-2 size-2 rounded-full bg-success ring-2 ring-background"
            aria-hidden="true"
          />
        )}
      </Button>

      <dialog
        ref={dialog}
        aria-labelledby="wallet-dialog-title"
        className="w-full max-w-md rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="flex items-center gap-2">
            <span className={cn("grid size-8 place-items-center rounded-full", wallet ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
              {wallet ? <CircleCheck className="size-4" aria-hidden="true" /> : <Wallet className="size-4" aria-hidden="true" />}
            </span>
            <h2 id="wallet-dialog-title" className="font-semibold">{wallet ? t("connected") : t("title")}</h2>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="grid size-11 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
            aria-label={t("close")}
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="grid gap-3 p-4">
          {error && (
            <div className="rounded-md border border-danger/30 bg-danger-soft p-3 text-sm text-danger" role="alert">
              {error}
            </div>
          )}

          {wallet ? (
            <>
              <div className="grid gap-1 rounded-md border border-input bg-muted/40 p-3">
                <span className="text-xs text-muted-foreground">{t("statusVerified")}</span>
                <p className="font-mono text-xs break-all sm:text-sm">{wallet}</p>
              </div>

              <div className="grid gap-1">
                {CHAIN_KEYS.map((k) => (
                  <Button key={k} asChild variant="ghost" size="sm" className="justify-start">
                    <a href={explorerAddress(k, wallet)} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4 me-2" aria-hidden="true" />
                      {t("explorerOn", { network: CHAINS[k].label })}
                    </a>
                  </Button>
                ))}
              </div>

              <div className="mt-2 flex justify-end border-t border-border pt-3">
                <Button variant="destructive" size="sm" onClick={disconnect} disabled={busy}>
                  <Unlink className="size-4 me-2" aria-hidden="true" />
                  {busy ? t("disconnecting") : t("disconnect")}
                </Button>
              </div>
            </>
          ) : (
            <div className="grid gap-3">
              <p className="text-sm text-muted-foreground">{t("choose")}</p>
              <div className="grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
                {kinds.map((k) => (
                  <Button key={k} variant={k === kinds[0] ? "default" : "outline"} size="sm" onClick={() => connectAndLink(k)} disabled={busy}>
                    <Wallet className="size-4 me-2" aria-hidden="true" />
                    {busy ? t("connecting") : t(`with.${k}`)}
                  </Button>
                ))}
              </div>
              {kinds.includes("hashpack") && <p className="text-xs text-muted-foreground">{t("hashpackHint")}</p>}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
