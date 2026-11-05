"use client";

import { CircleCheck, ExternalLink, Loader2, Unlink, Wallet, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { createWalletClient, custom, type EIP1193Provider } from "viem";
import { Button } from "@/components/ui/button";
import { CONTRACT_CHAIN, explorerAddress } from "@/lib/campaigns/agreement";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

function shortAddress(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function WalletHeaderButton({ initialWallet }: { initialWallet?: string | null }) {
  const t = useTranslations("App.wallet");
  const router = useRouter();
  const [wallet, setWallet] = React.useState<string | null>(initialWallet ?? null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [, startTransition] = React.useTransition();

  // A new wallet from the server (after router.refresh()) replaces the local one, during render rather than in an effect.
  const [seenInitial, setSeenInitial] = React.useState(initialWallet);
  if (seenInitial !== initialWallet) {
    setSeenInitial(initialWallet);
    setWallet(initialWallet ?? null);
  }

  async function connectAndLink() {
    setError(null);
    const provider = (globalThis as { ethereum?: EIP1193Provider }).ethereum;
    if (!provider) {
      setError(t("noExtension"));
      dialog.current?.showModal();
      return;
    }

    setBusy(true);
    try {
      const client = createWalletClient({ chain: CONTRACT_CHAIN, transport: custom(provider) });

      // 1. Check if already connected to avoid duplicate popup
      let account: `0x${string}` | undefined;
      try {
        const existing = (await provider.request({ method: "eth_accounts" })) as `0x${string}`[];
        if (existing && existing.length > 0) {
          account = existing[0];
        }
      } catch {
        // fallback to requestAddresses
      }

      if (!account) {
        try {
          const requested = await client.requestAddresses();
          account = requested[0];
          // Brief pause to allow MetaMask's window manager to settle before opening signature prompt
          await new Promise((resolve) => setTimeout(resolve, 350));
        } catch {
          setError(t("rejected"));
          dialog.current?.showModal();
          return;
        }
      }

      if (!account) {
        setError(t("rejected"));
        dialog.current?.showModal();
        return;
      }

      // 2. Fetch challenge and sign message (personal_sign is chain-agnostic, no need to switchChain here)
      const challengeRes = await api<{ challengeMessage?: string }>("/api/users/me/wallet");
      if (!challengeRes.ok || !challengeRes.data?.challengeMessage) {
        setError(t("linkFailed"));
        dialog.current?.showModal();
        return;
      }

      const message = `${challengeRes.data.challengeMessage}\nWallet: ${account.toLowerCase()}`;
      const signature = await client.signMessage({ account, message });

      // 3. Register link on backend
      const linkRes = await api<{ walletAddress?: string }>("/api/users/me/wallet", {
        method: "POST",
        body: { wallet: account, signature, message },
      });

      if (!linkRes.ok) {
        setError(t("linkFailed"));
        dialog.current?.showModal();
        return;
      }

      setWallet(account.toLowerCase());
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
    setBusy(false);
    if (res.ok) {
      setWallet(null);
      setError(null);
      dialog.current?.close();
      startTransition(() => router.refresh());
    }
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={wallet ? () => dialog.current?.showModal() : connectAndLink}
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
        className="w-full max-w-md rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg backdrop:bg-black/40"
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="flex items-center gap-2">
            <span className={cn("grid size-8 place-items-center rounded-full", wallet ? "bg-success/15 text-success" : "bg-muted text-muted-foreground")}>
              {wallet ? <CircleCheck className="size-4" aria-hidden="true" /> : <Wallet className="size-4" aria-hidden="true" />}
            </span>
            <h2 className="font-semibold">{wallet ? t("connected") : t("title")}</h2>
          </div>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="grid size-11 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
            aria-label="Fermer"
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
                <span className="text-xs text-muted-foreground">{t("network")} · {t("statusVerified")}</span>
                <p className="font-mono text-xs break-all sm:text-sm">{wallet}</p>
              </div>

              <Button asChild variant="ghost" size="sm" className="justify-start">
                <a href={explorerAddress(wallet)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4 me-2" aria-hidden="true" />
                  {t("explorer")}
                </a>
              </Button>

              <div className="mt-2 flex justify-end border-t border-border pt-3">
                <Button variant="destructive" size="sm" onClick={disconnect} disabled={busy}>
                  <Unlink className="size-4 me-2" aria-hidden="true" />
                  {busy ? t("disconnecting") : t("disconnect")}
                </Button>
              </div>
            </>
          ) : (
            <div className="grid gap-3">
              <p className="text-sm text-muted-foreground">{t("connect")}</p>
              <div className="flex justify-end border-t border-border pt-3">
                <Button variant="default" size="sm" onClick={connectAndLink} disabled={busy}>
                  <Wallet className="size-4 me-2" aria-hidden="true" />
                  {busy ? t("connecting") : t("connect")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
