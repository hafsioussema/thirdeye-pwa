"use client";

import { Ban, CalendarClock, Megaphone, Target, CircleCheck, History, MapIcon, MapPin, Phone, Star, UserX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import type { TeamMember } from "@/lib/teams/schemas";
import { EvaluateDialog } from "./evaluate-dialog";
import { EditAssignmentDialog } from "./edit-assignment-dialog";
import { ReplaceDialog } from "./replace-dialog";
import { formatDay, formatWorkDays, initials } from "./format";

const tone = { planned: "info", active: "success", finished: "neutral", ended: "neutral", cancelled: "neutral" } as const;
const icon = { planned: <CalendarClock />, active: <CircleCheck />, finished: <History />, ended: <History />, cancelled: <Ban /> };

/** One promoter in the PM's team. Ending asks for a second tap, so a stray touch on a phone changes nothing. */
export function MemberCard({ member: m, today }: { member: TeamMember; today?: string }) {
  const t = useTranslations("App.teams");
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const canEnd = m.status === "planned" || m.status === "active";
  // Over and not evaluated yet: the PM rates the promoter, which feeds their stats and career level.
  const canEvaluate = (m.status === "finished" || m.status === "ended") && !m.evaluation;

  async function end() {
    setBusy(true);
    setError(null);
    const r = await api(`/api/teams/assignments/${m.id}/end`, { method: "PATCH" });
    if (!r.ok) {
      setBusy(false);
      setConfirming(false);
      return setError(r.network ? t("errors.network") : t("errors.end"));
    }
    startTransition(() => router.refresh());
  }

  return (
    <Card className="grid gap-4 p-4 sm:p-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-pill bg-muted text-base font-semibold text-primary">
          {initials(m.promoter.name)}
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h3 className="truncate text-lg font-semibold">
            <Link href={`/app/teams/${m.promoter.id}`} className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{m.promoter.name}</Link>
          </h3>
          <p className="text-sm text-muted-foreground">{t("period", { from: formatDay(m.startsAt), to: formatDay(m.endsAt) })}</p>
          {m.shift && <p className="tabular text-sm text-muted-foreground">{t("today.shift", { from: m.shift.from, to: m.shift.to })}</p>}
          {m.workDays && <p className="text-sm text-muted-foreground">{t("workDays.line", { days: formatWorkDays(m.workDays, (from, to) => t("workDays.range", { from, to })) })}</p>}
          {m.goals && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Target className="size-4 shrink-0 text-primary" aria-hidden="true" />{t("goals.line", { sales: m.goals.sales ?? "-", contacts: m.goals.contacts ?? "-" })}</p>}
          {m.campaign && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Megaphone className="size-4 shrink-0 text-primary" aria-hidden="true" />{t(m.bookedStand ? "campaign.booked" : "campaign.line", { name: m.campaign.name })}</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Badge tone={tone[m.status]} icon={icon[m.status]}>{t(`status.${m.status}`)}</Badge>
        {!m.promoter.isActive && <Badge tone="danger" icon={<Ban />}>{t("status.inactive")}</Badge>}
        {m.evaluation &&
          (m.evaluation.attended ? (
            <Badge tone="info" icon={<Star />}>{t("evaluate.rated", { rating: m.evaluation.rating })}</Badge>
          ) : (
            <Badge tone="warning" icon={<UserX />}>{t("evaluate.noShow")}</Badge>
          ))}
      </div>

      {(m.storeName || m.place) && <p className="flex items-center gap-2 text-sm"><MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />{[m.storeName, m.place].filter(Boolean).join(", ")}</p>}

      {m.promoter.skills.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {m.promoter.skills.map((s) => <li key={s} className="rounded-pill border border-border px-2.5 py-0.5 text-sm">{s}</li>)}
        </ul>
      )}

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}

      {(m.promoter.phone || canEnd || canEvaluate) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {m.promoter.phone && (
            <Button asChild variant="outline" size="sm">
              <a href={`tel:${m.promoter.phone.replace(/\s+/g, "")}`}>
                <Phone />
                <span className="sr-only">{t("call", { name: m.promoter.name })}: </span>
                <span className="tabular">{m.promoter.phone}</span>
              </a>
            </Button>
          )}
          {m.location && canEnd && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/map?focus=${m.id}`}><MapIcon />{t("showOnMap")}<span className="sr-only">: {m.promoter.name}</span></Link>
            </Button>
          )}
          {canEvaluate && <EvaluateDialog member={m} />}
          {canEnd && today && <ReplaceDialog member={m} today={today} />}
          {canEnd && today && <EditAssignmentDialog member={m} today={today} />}
          {canEnd && !confirming && (
            <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setConfirming(true)}>{t(`end.${m.status}`)}</Button>
          )}
          {canEnd && confirming && (
            <div role="group" aria-label={t("end.question")} className="ms-auto flex items-center gap-2">
              <span className="text-sm font-medium">{t("end.question")}</span>
              <Button variant="destructive" size="sm" onClick={end} disabled={busy} aria-busy={busy}>{t("end.confirm")}</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>{t("end.keep")}</Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
