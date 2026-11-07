"use client";

import { Coins, Gift, LogOut, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { Hex } from "viem";
import { Button } from "@/components/ui/button";
import { LAST_MINUTE_MS, standAgreementAbi } from "@/lib/campaigns/agreement";
import { CHAINS, explorerTx, formatDeposit, type WalletKind } from "@/lib/campaigns/chains";
import type { ContractView } from "@/lib/campaigns/schemas";
import { api } from "@/lib/client/api";
import { connectWallet, type WalletProblem } from "@/lib/client/wallets";
import { formatDay } from "./format";

const DAY_MS = 86_400_000;
const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * The blockchain side of a signed rental, under its contract card: the hypermarket's deposit (paid and withdrawn from
 * its own wallet, the rental's StandAgreement deciding where the money goes), the release at the end, and the brand's
 * collection card (an NFT drawn on chain). The server only records what the chain holds after each transaction.
 */
export function RentalDeposit({ contract: c, side, walletKind, walletConnectProjectId, enabled, readOnly }: {
  contract: ContractView; side: "brand" | "hypermarket"; walletKind: WalletKind; walletConnectProjectId: string | null; enabled: boolean; readOnly: boolean;
}) {
  const t = useTranslations("Campaigns.contract.deposit");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [busy, setBusy] = React.useState<null | "deposit" | "withdraw" | "release">(null);
  const [error, setError] = React.useState<string | null>(null);
  const [card, setCard] = React.useState<{ name: string; image: string } | null | "loading" | "missing">(null);
  const [, startTransition] = React.useTransition();

  if (!c.registered || !c.depositAmount || !c.contractAddress) return null; // no deposit on this contract (or not on chain yet)
  const chain = CHAINS[c.chain];
  const amount = formatDeposit(c.chain, c.depositAmount);
  const base = `/api/campaigns/${c.campaignId}/contracts/${c.id}`;
  const now = Date.now();
  const over = now >= dayStart(c.to) + DAY_MS; // after the end of the last day
  const lastMinute = c.status === "signed" && dayStart(c.from) - now < LAST_MINUTE_MS;
  const live = !c.withdrawnAt && c.status !== "cancelled" && c.status !== "expired";
  const act = side === "hypermarket" && enabled && !readOnly && live;
  const canDeposit = act && c.depositState === "none" && !over;
  const canWithdraw = act && c.depositState === "held" && !over;
  const canRelease = enabled && !readOnly && !c.withdrawnAt && c.depositState === "held" && over;

  function problem(p: WalletProblem) {
    setError(p === "wrongNetwork" ? t("wrongNetwork", { network: chain.label }) : p === "noWallet" ? t("noWallet") : t("rejected"));
  }

  /** Sends payDeposit or withdraw from the hypermarket's wallet, then lets the server record the result. */
  async function send(action: "deposit" | "withdraw") {
    if (action === "withdraw" && !window.confirm(lastMinute ? t("confirmLate", { amount }) : t("confirmEarly", { amount }))) return;
    setError(null);
    setBusy(action);
    try {
      const w = await connectWallet(walletKind, c.chain, walletConnectProjectId);
      if (typeof w === "string") return problem(w);
      const target = { account: w.account, chain: chain.viem, address: c.contractAddress as Hex, abi: standAgreementAbi };
      let tx: Hex;
      try {
        tx = action === "deposit"
          // The contract counts in its own unit (tinybar on Hedera); a wallet's value is always in 18 decimals.
          ? await w.client.writeContract({ ...target, functionName: "payDeposit", value: BigInt(c.depositAmount!) * chain.valueScale })
          : await w.client.writeContract({ ...target, functionName: "withdraw" });
      } catch {
        return setError(t("rejected"));
      }
      const r = await api(`${base}/chain-tx`, { method: "POST", body: { action, tx } });
      if (!r.ok) setError(r.network ? tc("errors.network") : t("recordFailed"));
    } finally {
      setBusy(null);
      startTransition(() => router.refresh());
    }
  }

  async function release() {
    setError(null);
    setBusy("release");
    const r = await api(`${base}/release`, { method: "POST" });
    setBusy(null);
    if (!r.ok) setError(r.network ? tc("errors.network") : t("releaseFailed"));
    startTransition(() => router.refresh());
  }

  async function showCard() {
    setCard("loading");
    const r = await api<{ name: string; image: string }>(`${base}/card`);
    setCard(r.ok && r.data?.image ? r.data : "missing");
  }

  const tx = c.withdrawTx ?? c.depositTx;
  const state =
    c.depositState === "none" ? (side === "hypermarket" ? t("askHypermarket", { amount }) : t("waitingBrand", { amount }))
    : c.depositState === "held" ? t("held", { amount, date: c.depositPaidAt ? formatDay(c.depositPaidAt.slice(0, 10)) : "" })
    : t(c.depositState, { amount });

  return (
    <div className="grid gap-2 rounded-md border border-border p-3 text-sm">
      <p className="flex items-start gap-1.5">
        <Coins className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span>{state}</span>
      </p>
      {canWithdraw && <p className={lastMinute ? "font-medium text-warning" : "text-muted-foreground"}>{lastMinute ? t("lateRule", { amount }) : t("earlyRule")}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {canDeposit && (
          <Button size="sm" onClick={() => send("deposit")} disabled={busy !== null} aria-busy={busy === "deposit"}>
            <Coins />{busy === "deposit" ? t("paying") : t("pay", { amount })}
          </Button>
        )}
        {canWithdraw && (
          <Button size="sm" variant="outline" onClick={() => send("withdraw")} disabled={busy !== null} aria-busy={busy === "withdraw"}>
            <LogOut />{busy === "withdraw" ? t("withdrawing") : t("withdraw")}
          </Button>
        )}
        {canRelease && (
          <Button size="sm" variant="outline" onClick={release} disabled={busy !== null} aria-busy={busy === "release"}>
            <Undo2 />{busy === "release" ? t("releasing") : t("release")}
          </Button>
        )}
        {c.cardMinted && card === null && (
          <Button size="sm" variant="ghost" onClick={showCard}><Gift />{side === "brand" ? t("seeMyCard") : t("seeCard")}</Button>
        )}
        {tx && (
          <a className="text-primary underline-offset-4 hover:underline" href={explorerTx(c.chain, tx)} target="_blank" rel="noopener noreferrer">{t("seeTx")}</a>
        )}
      </div>
      {busy === "deposit" || busy === "withdraw" ? <p className="text-muted-foreground" aria-live="polite">{t("walletHint", { network: chain.label })}</p> : null}

      {card === "loading" && <p className="text-muted-foreground" aria-live="polite">{t("cardLoading")}</p>}
      {card === "missing" && <p className="text-muted-foreground">{t("cardMissing")}</p>}
      {card && typeof card === "object" && (
        <figure className="grid justify-items-start gap-1">
          {/* The picture is drawn by the RentalCard contract itself, from the rental's live state. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG data: URI read from the chain, not a hosted image */}
          <img src={card.image} alt={card.name} width={175} height={250} className="rounded-xl shadow-sm" />
          <figcaption className="text-xs text-muted-foreground">{t("cardCaption", { network: chain.label })}</figcaption>
        </figure>
      )}
      {error && <p role="alert" className="font-medium text-danger">{error}</p>}
    </div>
  );
}
