"use client";

import { Ban, CircleCheck, Circle, Clock, ExternalLink, FileSignature, FileText, Network, PenLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { Hex } from "viem";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { explorerTx, signAgreementTypedData } from "@/lib/campaigns/agreement";
import { CHAINS, type WalletKind } from "@/lib/campaigns/chains";
import type { ContractView } from "@/lib/campaigns/schemas";
import { withTaxes } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { type ConnectedWallet, connectWallet, type WalletProblem } from "@/lib/client/wallets";
import { cn } from "@/lib/utils";
import { ContractVerification } from "./contract-verification";
import { formatDay, formatTnd } from "./format";
import { RentalDeposit } from "./rental-deposit";

const tone = { pending: "neutral", to_sign: "warning", brand_signed: "info", hypermarket_signed: "info", signed: "success", cancelled: "danger", expired: "danger" } as const;
const icon = { pending: <Clock />, to_sign: <PenLine />, brand_signed: <PenLine />, hypermarket_signed: <PenLine />, signed: <CircleCheck />, cancelled: <Ban />, expired: <Clock /> };

/** The signer's wallet (brand or hypermarket) signs the EIP-712 message for this exact PDF, on the contract's chain. */
async function signAgreement(c: ContractView, w: ConnectedWallet): Promise<{ wallet: string; signature: Hex } | WalletProblem> {
  try {
    const signature = await w.client.signTypedData({ account: w.account, ...signAgreementTypedData(c.chain, c.contractAddress as Hex, c.agreementId as Hex, c.documentHash as Hex) });
    return { wallet: w.account, signature };
  } catch {
    return "rejected";
  }
}

/**
 * One stand contract, from the request to both signatures: where it stands, its PDF, the viewer's own signature
 * and the transactions on its chain (the campaign's). `side` is who looks at it: the brand (campaign and contracts
 * pages) or the hypermarket (contracts page). Each party signs only for itself, with a wallet its chain offers
 * (MetaMask on Sepolia; HashPack or MetaMask on Hedera).
 */
export function ContractCard({ contract: c, enabled, readOnly = false, showCampaign = false, side = "brand", walletConnectProjectId = null }: {
  contract: ContractView; enabled: boolean; readOnly?: boolean; showCampaign?: boolean; side?: "brand" | "hypermarket"; walletConnectProjectId?: string | null;
}) {
  const t = useTranslations("Campaigns.contract");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<React.ReactNode>(null);
  const [, startTransition] = React.useTransition();
  const chain = CHAINS[c.chain];
  // HashPack needs a WalletConnect project id; without one, only the extension is offered.
  const wallets = chain.wallets.filter((k) => k !== "hashpack" || walletConnectProjectId);
  const [walletKind, setWalletKind] = React.useState<WalletKind>(wallets[0] ?? "injected");
  const base = `/api/campaigns/${c.campaignId}/contracts/${c.id}`;
  const otherSigned = side === "brand" ? "hypermarket_signed" : "brand_signed"; // the other party went first
  const canSign = (c.status === "to_sign" || c.status === otherSigned) && !readOnly;
  const tx = c.hypermarketSignTx ?? c.brandSignTx ?? c.registerTx;
  // Signed before the other party had a wallet: the signature is kept, not on chain yet.
  // Fully signed means both are on chain, even when a recovered signature's transaction couldn't be found.
  const mySignatureWaiting = c.status !== "signed" && (side === "brand" ? Boolean(c.brandSignedAt && !c.brandSignTx) : Boolean(c.hypermarketSignedAt && !c.hypermarketSignTx));

  function showProblem(p: WalletProblem) {
    if (p === "noWallet") {
      setError(<>{t("noWallet")} <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{t("installWallet")}</a></>);
    } else if (p === "wrongNetwork") {
      setError(t("wrongNetworkOn", { network: chain.label }));
    } else {
      setError(t(p));
    }
  }

  const connect = () => connectWallet(walletKind, c.chain, walletConnectProjectId);

  async function linkWalletAndSign() {
    setError(null);
    setBusy(true);
    try {
      const w = await connect();
      if (typeof w === "string") return showProblem(w);
      const challengeRes = await api<{ challengeMessage?: string }>("/api/users/me/wallet");
      if (!challengeRes.ok || !challengeRes.data?.challengeMessage) {
        setError(t("errors.linkFailed"));
        return;
      }
      const message = `${challengeRes.data.challengeMessage}\nWallet: ${w.account.toLowerCase()}`;
      const signature = await w.client.signMessage({ account: w.account, message });
      const linkRes = await api("/api/users/me/wallet", { method: "POST", body: { wallet: w.account, signature, message } });
      if (!linkRes.ok) {
        setError(t("errors.linkFailed"));
        return;
      }
      // Linked with proof of possession: now sign the contract with the same wallet.
      const signed = await signAgreement(c, w);
      if (typeof signed === "string") return showProblem(signed);
      const r = await api(`${base}/sign`, { method: "POST", body: signed });
      if (!r.ok) setError(tc("errors.generic"));
    } catch {
      setError(t("errors.linkFailed"));
    } finally {
      setBusy(false);
      startTransition(() => router.refresh());
    }
  }

  async function sign() {
    setError(null);
    setBusy(true);
    const w = await connect();
    const signed = typeof w === "string" ? w : await signAgreement(c, w);
    if (typeof signed === "string") {
      setBusy(false);
      showProblem(signed);
      return;
    }
    const r = await api(`${base}/sign`, { method: "POST", body: signed });
    setBusy(false);
    if (!r.ok) {
      const code = (r.data as { code?: string } | null)?.code;
      if (code === "WALLET_NOT_LINKED") {
        setError(
          <div className="grid gap-2">
            <p>{t("errors.walletNotLinked")}</p>
            <Button size="sm" variant="outline" className="w-fit" onClick={linkWalletAndSign} disabled={busy}>
              {t("linkWallet")}
            </Button>
          </div>
        );
        return;
      }
      const byCode: Record<string, string> = {
        CONTRACT_NOT_READY: t("errors.notReady"), CONTRACT_NO_CHAIN: t("errors.noChain"),CONTRACT_CANCELLED: t("errors.cancelled"), CONTRACT_EXPIRED: t("errors.expired"), ALREADY_SIGNED: t("errors.already"),
        WALLET_NOT_LINKED: t("errors.walletNotLinked"), WALLET_MISMATCH: t("errors.mismatch"), SAME_WALLET: t("errors.sameWallet"), CHAIN_FAILED: t("errors.chain"), CONTRACTS_DISABLED: t("disabled"), CONTRACTS_MISCONFIGURED: t("errors.misconfigured"),
      };
      setError(r.network ? tc("errors.network") : r.status === 429 ? t("errors.rate") : (code && byCode[code]) || (r.status === 400 ? t("errors.signature") : tc("errors.generic")));
    }
    startTransition(() => router.refresh());
  }

  const steps = [
    { label: t("steps.requested"), done: true },
    { label: t("steps.accepted"), done: c.hasPdf },
    { label: t("steps.brand"), done: Boolean(c.brandSignedAt) },
    { label: t("steps.hypermarket"), done: Boolean(c.hypermarketSignedAt) },
  ];

  return (
    <Card className="@container grid content-start gap-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-semibold [overflow-wrap:anywhere]">{c.stand.name}</h3>
          <p className="text-sm text-muted-foreground">{c.stand.storeName} · {c.stand.city}</p>
          {showCampaign && <p className="text-sm">{t("campaign", { name: c.campaignName })}</p>}
        </div>
        <Badge tone={tone[c.status]} icon={icon[c.status]} className="shrink-0">{t(`status.${c.status}`)}</Badge>
      </div>

      <div className="grid gap-1 text-sm">
        <p>
          {t("period", { from: formatDay(c.from), to: formatDay(c.to) })} · <span className="tabular-nums">{c.price === null ? t("pricePending") : t("price", { price: formatTnd(withTaxes(c.price)), ht: formatTnd(c.price) })}</span>
        </p>
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <Network className="size-4 shrink-0" aria-hidden="true" />{t("network", { network: chain.label })}
        </p>
      </div>

      {c.status === "cancelled" ? (
        <p className="text-sm text-muted-foreground">{c.withdrawnAt ? t("withdrawnNote") : t("cancelledNote")}</p>
      ) : c.status === "expired" ? (
        <p className="text-sm text-muted-foreground">{t("expiredNote")}</p>
      ) : (
        <ol
          // Columns follow the card's width, not the screen's: cards sit in a grid and side panels (wallet) shrink them.
          aria-label={t("steps.label")} className="grid gap-x-3 gap-y-1.5 text-sm @sm:grid-cols-2 @2xl:grid-cols-4">
          {steps.map((s) => (
            <li key={s.label} className={cn("flex min-w-0 items-start gap-1.5", s.done ? "font-medium" : "text-muted-foreground")}>
              {s.done ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /> : <Circle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              {s.label}
              <span className="sr-only">: {s.done ? t("steps.done") : t("steps.todo")}</span>
            </li>
          ))}
        </ol>
      )}

      {canSign && enabled && wallets.length > 1 && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">{t("walletChoice")}</legend>
          <div className="flex flex-wrap gap-2">
            {wallets.map((k) => (
              <label key={k} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm", walletKind === k ? "border-primary bg-primary/5 font-medium" : "border-input")}>
                <input type="radio" name={`wallet-${c.id}`} value={k} checked={walletKind === k} onChange={() => setWalletKind(k)} disabled={busy} className="accent-[var(--primary)]" />
                {t(`wallets.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {canSign && (enabled ? (
          <Button size="sm" onClick={sign} disabled={busy} aria-busy={busy}>
            <FileSignature />{busy ? t("signing") : t("sign")}<span className="sr-only">: {c.stand.name}</span>
          </Button>
        ) : <span className="text-sm text-muted-foreground">{t("disabled")}</span>)}
        {c.hasPdf && (
          <Button asChild variant="outline" size="sm">
            <a href={`${base}/pdf`} target="_blank" rel="noopener"><FileText />{t("download")}<span className="sr-only">: {c.stand.name}</span></a>
          </Button>
        )}
        {tx && (
          <Button asChild variant="ghost" size="sm">
            <a href={explorerTx(c.chain, tx)} target="_blank" rel="noopener noreferrer"><ExternalLink />{t("explorerOn", { network: chain.label })}</a>
          </Button>
        )}
        {showCampaign && side === "brand" && (
          <Button asChild variant="ghost" size="sm" className="ms-auto"><Link href={`/app/campagnes/${c.campaignId}`}>{t("seeCampaign")}</Link></Button>
        )}
      </div>
      {canSign && enabled && <p className="text-sm text-muted-foreground" aria-live="polite">{busy ? t("signingHintOn", { network: chain.label }) : t("signHint")}</p>}
      {mySignatureWaiting && <p className="text-sm text-muted-foreground">{t("signatureWaiting")}</p>}
      {/* A div, not a p: some errors carry a paragraph and a button (wallet not linked). */}
      {error && <div role="alert" className="text-sm font-medium text-danger">{error}</div>}
      <RentalDeposit contract={c} side={side} walletKind={walletKind} walletConnectProjectId={walletConnectProjectId} enabled={enabled} readOnly={readOnly} />
      {c.registered && <ContractVerification campaignId={c.campaignId} contractId={c.id} chain={c.chain} />}
    </Card>
  );
}
