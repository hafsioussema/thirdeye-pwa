"use client";

import { CircleAlert, ExternalLink, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { CHAINS, type ChainKey, explorerAddress } from "@/lib/campaigns/chains";
import type { ContractVerification as Verification } from "@/lib/campaigns/schemas";
import { api } from "@/lib/client/api";

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" });

/**
 * BF-20: checks a registered contract against the blockchain on demand. Certified when the stored PDF still hashes to
 * what both parties signed on chain; otherwise each failed check is listed, so the brand knows what is wrong.
 */
export function ContractVerification({ campaignId, contractId, chain }: { campaignId: string; contractId: string; chain: ChainKey }) {
  const t = useTranslations("Campaigns.contract.verify");
  const tc = useTranslations("Campaigns");
  const [result, setResult] = React.useState<Verification | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setError(null);
    const r = await api<Verification>(`/api/campaigns/${campaignId}/contracts/${contractId}/verify`);
    setBusy(false);
    if (r.ok) return setResult(r.data);
    setError(r.network ? tc("errors.network") : r.status === 429 ? t("rate") : r.status === 502 ? t("chain") : tc("errors.generic"));
  }

  const failed = result && !result.certified
    ? [!result.registered && t("notRegistered"), result.registered && !result.fileMatches && t("fileChanged"), !result.signedByBoth && t("notSignedByBoth"), result.registered && !result.partiesMatch && t("partiesChanged")].filter(Boolean)
    : [];

  return (
    <div className="grid gap-2">
      <Button variant="outline" size="sm" className="justify-self-start" onClick={verify} disabled={busy} aria-busy={busy}>
        <ShieldCheck />{busy ? t("checking") : result ? t("again") : t("button")}
      </Button>
      <div aria-live="polite">
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        {result?.certified && (
          <div className="grid gap-1 rounded-md border border-success bg-success-soft px-3 py-2.5 text-sm text-success">
            <p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="size-4 shrink-0" aria-hidden="true" />{t("certified")}</p>
            <p>{t("certifiedText", { network: CHAINS[chain].label, date: result.hypermarketSignedAt ? dateTime.format(new Date(result.hypermarketSignedAt)) : "" })}</p>
            <p className="break-all font-mono text-xs">{t("hash", { hash: result.pdfHash })}</p>
            <a href={explorerAddress(chain, result.contractAddress)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 justify-self-start font-medium underline underline-offset-4">
              {t("seeOnChain")}<ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </div>
        )}
        {result && !result.certified && (
          <div role="alert" className="grid gap-1 rounded-md border border-danger bg-danger-soft px-3 py-2.5 text-sm text-danger">
            <p className="flex items-center gap-1.5 font-semibold"><CircleAlert className="size-4 shrink-0" aria-hidden="true" />{t("notCertified")}</p>
            <ul className="grid list-disc gap-0.5 ps-5">{failed.map((f) => <li key={String(f)}>{f}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}
