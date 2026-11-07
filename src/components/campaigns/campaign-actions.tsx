"use client";

import { Archive, Copy, PencilLine, Rocket } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { api } from "@/lib/client/api";
import { CampaignReportButton } from "./campaign-report-button";

/**
 * What can be done to a campaign, on its own page: edit, launch a draft, duplicate, download its report, archive (or
 * delete a draft). Archive and delete ask for a second tap, so a stray touch changes nothing. Deleting goes back to
 * the list.
 */
export function CampaignActions({ campaign: c, today }: { campaign: CampaignView; today: string }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const [confirming, setConfirming] = React.useState<"archive" | "delete" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();

  const isDraft = c.status === "draft";
  const canEdit = isDraft || c.status === "planned" || c.status === "active";
  const canLaunch = isDraft && c.endsAt >= today;
  const canArchive = c.status !== "archived";

  async function run(action: "launch" | "archive" | "delete") {
    setBusy(true);
    setError(null);
    const r = action === "delete"
      ? await api(`/api/campaigns/${c.id}`, { method: "DELETE" })
      : await api(`/api/campaigns/${c.id}/${action}`, { method: "POST" });
    setBusy(false);
    setConfirming(null);
    if (!r.ok) setError(r.network ? t("errors.network") : r.status === 409 ? t("errors.conflict") : t("errors.generic"));
    else if (action === "delete") return startTransition(() => router.push("/app/campagnes"));
    startTransition(() => router.refresh()); // also after a 409: show what changed
  }

  if (confirming) {
    return (
      <div role="group" aria-label={t(`actions.${confirming}Question`)} className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t(`actions.${confirming}Question`)}</span>
        <Button variant="destructive" size="sm" onClick={() => run(confirming)} disabled={busy} aria-busy={busy}>{t(`actions.${confirming}Confirm`)}</Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirming(null)} disabled={busy}>{t("actions.keep")}</Button>
      </div>
    );
  }

  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {canLaunch && (
          <Button size="sm" onClick={() => run("launch")} disabled={busy} aria-busy={busy}>
            <Rocket />{busy ? t("actions.launching") : t("actions.launch")}
          </Button>
        )}
        {canEdit && (
          <Button asChild variant="outline" size="sm"><Link href={`/app/campagnes/${c.id}/modifier`}><PencilLine />{t("actions.edit")}</Link></Button>
        )}
        {/* Any campaign, archived too: a past one is the usual start of the next. */}
        <Button asChild variant="outline" size="sm"><Link href={`/app/campagnes/nouvelle?from=${c.id}`}><Copy />{t("actions.duplicate")}</Link></Button>
        {/* Once launched there is something to report; a draft has no stands, expenses or results yet. */}
        {!isDraft && <CampaignReportButton campaignId={c.id} />}
        {isDraft ? (
          <Button variant="ghost" size="sm" onClick={() => setConfirming("delete")}>{t("actions.delete")}</Button>
        ) : canArchive && (
          <Button variant="ghost" size="sm" onClick={() => setConfirming("archive")}><Archive />{t("actions.archive")}</Button>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
