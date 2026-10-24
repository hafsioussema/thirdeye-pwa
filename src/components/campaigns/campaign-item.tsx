"use client";

import { Archive, CalendarClock, CircleCheck, History, PencilLine, Rocket, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { alertFor, percentOf } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { BudgetMeter } from "./budget-meter";
import { formatDay, formatTnd } from "./format";

const tone = { draft: "neutral", planned: "info", active: "success", finished: "neutral", archived: "neutral" } as const;
const icon = { draft: <PencilLine />, planned: <CalendarClock />, active: <CircleCheck />, finished: <History />, archived: <Archive /> };

/** One campaign with the actions its status allows. Archive and delete ask for a second tap, so a stray touch changes nothing. */
export function CampaignItem({ campaign: c, today }: { campaign: CampaignView; today: string }) {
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
    startTransition(() => router.refresh()); // also after a 409: show what changed
  }

  return (
    <Card className="grid content-start gap-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">{c.name}</h3>
          <p className="text-sm text-muted-foreground">{t("client", { client: c.client })}</p>
        </div>
        <Badge tone={tone[c.status]} icon={icon[c.status]} className="shrink-0">{t(`status.${c.status}`)}</Badge>
      </div>

      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground">{t("typeLabel")}</dt>
          <dd className="font-medium">{t(`types.${c.type}`)}</dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground">{t("budget")}</dt>
          <dd className="tabular font-semibold">{formatTnd(c.budget)}</dd>
        </div>
        <div className="col-span-2 grid gap-0.5">
          <dt className="sr-only">{t("periodLabel")}</dt>
          <dd>{t("period", { from: formatDay(c.startsAt), to: formatDay(c.endsAt) })}</dd>
        </div>
      </dl>

      {c.objective && <p className="text-sm">{t("objectiveLabel", { objective: t(`objectives.${c.objective}`) })}</p>}

      <BudgetMeter spent={c.spent} budget={c.budget} percent={percentOf(c.spent, c.budget)} alert={alertFor(c.spent, c.budget)} />

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {confirming ? (
            <div role="group" aria-label={t(`actions.${confirming}Question`)} className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{t(`actions.${confirming}Question`)}</span>
              <Button variant="destructive" size="sm" onClick={() => run(confirming)} disabled={busy} aria-busy={busy}>{t(`actions.${confirming}Confirm`)}</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(null)} disabled={busy}>{t("actions.keep")}</Button>
            </div>
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={`/app/campagnes/${c.id}`}><Wallet />{t("seeBudget")}<span className="sr-only">: {c.name}</span></Link>
              </Button>
              {canEdit && (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/app/campagnes/${c.id}/modifier`}><PencilLine />{t("actions.edit")}<span className="sr-only">: {c.name}</span></Link>
                </Button>
              )}
              {canLaunch && (
                <Button size="sm" onClick={() => run("launch")} disabled={busy} aria-busy={busy}>
                  <Rocket />{busy ? t("actions.launching") : t("actions.launch")}<span className="sr-only">: {c.name}</span>
                </Button>
              )}
              {isDraft ? (
                <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setConfirming("delete")}>
                  {t("actions.delete")}<span className="sr-only">: {c.name}</span>
                </Button>
              ) : canArchive && (
                <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setConfirming("archive")}>
                  <Archive />{t("actions.archive")}<span className="sr-only">: {c.name}</span>
                </Button>
              )}
            </>
          )}
      </div>
    </Card>
  );
}
