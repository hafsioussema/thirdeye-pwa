"use client";

import { FileText, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { sessionFetch } from "@/lib/client/api";

/**
 * Downloads the campaign's end report (PDF). Fetched rather than linked, so an expired session is refreshed first;
 * writing the AI summary can take a few seconds, so the button says it is working.
 */
export function CampaignReportButton({ campaignId }: { campaignId: string }) {
  const t = useTranslations("Campaigns.report");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState(false);

  async function download() {
    setPending(true);
    setError(false);
    try {
      const res = await sessionFetch(`/api/campaigns/${campaignId}/report/pdf`);
      if (!res.ok) return setError(true);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "bilan.pdf";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={download} disabled={pending} aria-busy={pending || undefined}>
        {pending ? <Loader2 className="animate-spin" /> : <FileText />}
        {t(pending ? "downloading" : "download")}
      </Button>
      {error && <p role="alert" className="basis-full text-sm font-medium text-danger">{t("error")}</p>}
    </>
  );
}
