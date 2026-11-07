import { ArrowLeft, Ban, FileText, MapIcon, MapPin, Phone, Star } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MemberCard } from "@/components/teams/member-card";
import { formatDay, initials } from "@/components/teams/format";
import { PresenceLegend, PresenceWeeks } from "@/components/teams/charts";
import { PresenceBadge } from "@/components/teams/presence-badge";
import { presenceLabel } from "@/components/teams/today-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { formatWorked, storeToday } from "@/lib/teams/attendance";
import { nextDays } from "@/lib/teams/map";
import { memberDetail } from "@/lib/teams/presence";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Team member" };

const LEVELS: Record<string, string> = { BEGINNER: "Beginner", CONFIRMED: "Confirmed", SENIOR: "Senior", PROJECT_MANAGER: "Project manager" };

/**
 * A promoter of the PM's team (S3-4): current assignments (with end, replace on the map, evaluate), attendance over
 * every assignment with this PM, the last working days and the full history. 404 for anyone never in the team.
 */
const dayBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/teams" });
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams" });
  await connectDb();
  const data = await memberDetail(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const { promoter: p, attendance: a } = data;
  const current = data.assignments.filter((m) => m.status === "planned" || m.status === "active");
  const pinned = current.find((m) => m.location);
  const legend = { present: t("reports.attendance.status.present"), late: t("reports.attendance.status.late"), reported: t("reports.attendance.status.reported"), absent: t("reports.attendance.status.absent"), missing: t("reports.attendance.status.missing") };
  const tiles = [
    { key: "rate", value: a.rate === null ? "-" : `${a.rate}%` },
    { key: "punctuality", value: a.punctuality === null ? "-" : `${a.punctuality}%` },
    { key: "late", value: String(a.late) },
    { key: "absent", value: String(a.absent + a.reported) },
    { key: "hours", value: formatWorked(data.workedMin) },
  ];

  return (
    <div className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <Button asChild variant="ghost" size="sm" className="justify-self-start"><Link href="/app/teams"><ArrowLeft />{t("member.back")}</Link></Button>

      <div className="flex flex-wrap items-start gap-4">
        <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-pill bg-muted text-xl font-bold text-primary">{initials(p.name)}</span>
        <div className="grid min-w-0 flex-1 gap-2">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{p.name}</h1>
          <div className="flex flex-wrap gap-2">
            {!p.isActive && <Badge tone="danger" icon={<Ban />}>{t("status.inactive")}</Badge>}
            {p.careerLevel && <Badge tone="info">{t("member.level", { level: LEVELS[p.careerLevel] ?? p.careerLevel })}</Badge>}
            {p.ratingAvg !== null && <Badge tone="neutral" icon={<Star />}>{t("member.rating", { rating: p.ratingAvg.toFixed(1) })}</Badge>}
          </div>
          {p.skills.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label={t("member.skills")}>
              {p.skills.map((s) => <li key={s} className="rounded-pill border border-border px-2.5 py-0.5 text-sm">{s}</li>)}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {p.phone && <Button asChild variant="outline"><a href={`tel:${p.phone.replace(/\s+/g, "")}`}><Phone /><span className="tabular">{p.phone}</span></a></Button>}
          {pinned && <Button asChild variant="outline"><Link href={`/app/map?focus=${pinned.id}`}><MapIcon />{t("member.map")}</Link></Button>}
        </div>
      </div>

      <section aria-labelledby="member-attendance" className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <h2 id="member-attendance" className="text-lg font-semibold">{t("member.attendance")}</h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
          {tiles.map((k) => (
            <Card key={k.key} className="grid content-between gap-1 p-3 sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">{t(`member.tiles.${k.key}`)}</dt>
              <dd className="tabular text-2xl font-bold sm:text-3xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
        <PresenceWeeks caption={t("member.calendar")} days={nextDays(dayBefore(storeToday(), 13), 14)} labels={legend} values={Object.fromEntries(data.recent.map((r) => [r.day, r.presence]))} />
        <PresenceLegend labels={legend} />
        <p className="text-sm text-muted-foreground">{t("member.counted", { present: a.present, late: a.late, absent: a.absent, reported: a.reported })}</p>
      </section>

      {current.length > 0 && (
        <section aria-labelledby="member-current" className="grid gap-3">
          <h2 id="member-current" className="text-lg font-semibold">{t("member.current")}</h2>
          <ul className="grid gap-3 md:grid-cols-2">{current.map((m) => <li key={m.id}><MemberCard member={m} today={storeToday()} /></li>)}</ul>
        </section>
      )}

      <section aria-labelledby="member-recent" className="grid gap-3">
        <h2 id="member-recent" className="text-lg font-semibold">{t("member.recent")}</h2>
        {data.recent.length === 0 ? (
          <p className="text-muted-foreground">{t("member.noRecent")}</p>
        ) : (
          <ul className="grid gap-2">
            {data.recent.map((r) => {
              const shift = data.assignments.find((m) => m.id === r.assignmentId)?.shift ?? { from: "09:00", to: "17:00" };
              return (
                <li key={`${r.assignmentId}-${r.day}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
                  <span className="grid">
                    <span className="font-medium">{formatDay(r.day)}</span>
                    <span className="text-sm text-muted-foreground">{r.storeName ?? t("today.noStore")}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {r.checkIn?.workedMin != null && <span className="tabular text-sm text-muted-foreground">{formatWorked(r.checkIn.workedMin)}</span>}
                    <PresenceBadge presence={r.presence} label={presenceLabel(t, { ...r, shift })} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="member-history" className="grid gap-3">
        <h2 id="member-history" className="text-lg font-semibold">{t("member.history")}</h2>
        <ul className="grid gap-2">
          {data.assignments.map((m) => (
            <li key={m.id} className="grid gap-1 rounded-md border border-border bg-card p-3 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="grid gap-0.5">
                <p className="font-medium">{t("period", { from: formatDay(m.startsAt), to: formatDay(m.endsAt) })}</p>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" />{[m.storeName, m.place].filter(Boolean).join(", ") || t("today.noStore")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={m.status === "active" ? "success" : m.status === "planned" ? "info" : "neutral"}>{t(`status.${m.status}`)}</Badge>
                {m.status !== "cancelled" && m.status !== "planned" && (
                  <span className="tabular text-muted-foreground">{t("member.days", { present: m.attendance.present + m.attendance.late, total: m.attendance.present + m.attendance.late + m.attendance.absent })}</span>
                )}
                {m.evaluation && <span className="text-muted-foreground">{m.evaluation.attended ? t("evaluate.rated", { rating: m.evaluation.rating }) : t("evaluate.noShow")}</span>}
                {m.status !== "cancelled" && m.status !== "planned" && (
                  <Button asChild variant="outline" size="sm"><Link href={`/app/teams/summary/${m.id}`} aria-label={t("missionSummary.openFor", { from: formatDay(m.startsAt), to: formatDay(m.endsAt) })}><FileText />{t("missionSummary.open")}</Link></Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
