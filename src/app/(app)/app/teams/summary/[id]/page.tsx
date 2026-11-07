import { ArrowLeft, Download, Star } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PresenceBadge } from "@/components/teams/presence-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { formatWorked } from "@/lib/teams/attendance";
import { missionSummary } from "@/lib/teams/summary";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Mission summary" };

const dayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fmt = (day: string) => dayShort.format(new Date(`${day}T00:00:00Z`));
const pct = (v: number | null) => (v === null ? "-" : `${v}%`);

/**
 * End-of-mission summary of one assignment (or how it stands so far): attendance and hours, results reported against
 * the goals, stand photos, store checks, evaluation, day by day. "Download the PDF" gives the same for the brand.
 * The day table scrolls sideways on a phone, so it is focusable for keyboard users.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/teams" });
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams.missionSummary" });
  const tp = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams.missionSummary.pdfText.presence" });
  await connectDb();
  const s = await missionSummary(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const came = s.attendance.present + s.attendance.late;
  const tiles = [
    { key: "days", value: `${came} / ${s.plannedDays}` },
    { key: "hours", value: formatWorked(s.workedMin) },
    { key: "onTime", value: pct(s.attendance.punctuality) },
    { key: "absences", value: String(s.attendance.absent + s.attendance.reported) },
  ];
  const results = [
    { key: "sales", value: String(s.totals.sales) },
    { key: "contacts", value: String(s.totals.contacts) },
    { key: "samples", value: String(s.totals.samples) },
    { key: "goal", value: s.goalDays.withGoal ? t("goalValue", { reached: s.goalDays.reached, days: s.goalDays.withGoal, pct: pct(s.salesVsGoal) }) : t("noGoal") },
  ];

  return (
    <div className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <Button asChild variant="ghost" size="sm" className="justify-self-start"><Link href={`/app/teams/${s.promoter.id}`}><ArrowLeft />{t("back", { name: s.promoter.name })}</Link></Button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("title")}</h1>
          <p className="font-medium">{t("lead", { name: s.promoter.name, where: [s.storeName, s.place].filter(Boolean).join(", ") || "-" })}</p>
          <p className="text-sm text-muted-foreground">{t("period", { from: fmt(s.startsAt), to: fmt(s.endsAt), shiftFrom: s.shift.from, shiftTo: s.shift.to })} · {s.over ? t("final") : t("soFar")}</p>
        </div>
        <Button asChild><a href={`/api/teams/assignments/${s.id}/summary/pdf`} download><Download />{t("pdf")}</a></Button>
      </div>

      {[{ title: t("attendance"), list: tiles }, { title: t("results"), list: results }].map((group) => (
        <section key={group.title} className="grid gap-3" aria-label={group.title}>
          <h2 className="text-lg font-semibold">{group.title}</h2>
          <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
            {group.list.map((k) => (
              <Card key={k.key} className="grid content-between gap-1 p-3 sm:p-5">
                <dt className="text-sm leading-5 text-muted-foreground">{t(`tiles.${k.key}`)}</dt>
                <dd className="tabular text-xl font-bold sm:text-2xl">{k.value}</dd>
              </Card>
            ))}
          </dl>
        </section>
      ))}
      {s.totals.stockAlerts > 0 && <p className="text-sm font-medium text-warning">{t("stockAlerts", { count: s.totals.stockAlerts })}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="grid content-start gap-2 p-4 sm:p-5">
          <h2 className="font-semibold">{t("checks")}</h2>
          <p className="text-sm">{s.checks.visits ? t("checksValue", { visits: s.checks.visits, issues: s.checks.issues }) : t("noChecks")}</p>
          {s.checks.notes.map((n) => <p key={n.day + n.note} className="text-sm text-muted-foreground">{fmt(n.day)}: &quot;{n.note}&quot;</p>)}
        </Card>
        <Card className="grid content-start gap-2 p-4 sm:p-5">
          <h2 className="font-semibold">{t("evaluation")}</h2>
          {!s.evaluation ? (
            <p className="text-sm text-muted-foreground">{t("noEvaluation")}</p>
          ) : s.evaluation.attended ? (
            <p className="flex items-center gap-2 text-sm font-medium"><Star className="size-4 fill-current text-warning" aria-hidden="true" />{t("rating", { rating: s.evaluation.rating })}</p>
          ) : (
            <p className="text-sm font-medium text-danger">{t("noShow")}</p>
          )}
          {s.evaluation?.comment && <p className="text-sm text-muted-foreground">&quot;{s.evaluation.comment}&quot;</p>}
        </Card>
      </div>

      <section className="grid gap-3" aria-labelledby="summary-photos">
        <h2 id="summary-photos" className="text-lg font-semibold">{t("photosTitle")} <span className="text-sm font-normal text-muted-foreground">{t("photosCount", { count: s.photoCount })}</span></h2>
        {s.photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {s.photos.map((p) => (
              <li key={p.id}>
                {/* Served by our own API with the session cookie: a plain img, not next/image. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/teams/photos/${p.id}`} alt={t("photoAlt", { day: fmt(p.day) })} className="aspect-square w-full rounded-md border border-border object-cover" loading="lazy" />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="summary-days">
        <h2 id="summary-days" className="text-lg font-semibold">{t("days")}</h2>
        {s.days.length === 0 ? (
          <p className="text-muted-foreground">{t("nothing")}</p>
        ) : (
          <div tabIndex={0} role="region" aria-labelledby="summary-days" className="overflow-x-auto rounded-lg border border-border bg-card focus-visible:outline-2 focus-visible:outline-ring">
            <table className="w-full min-w-[36rem] text-sm">
              <caption className="sr-only">{t("days")}</caption>
              <thead>
                <tr className="border-b border-border">
                  {(["day", "attendance", "arrival", "departure", "hours", "sales", "contacts"] as const).map((c) => (
                    <th key={c} scope="col" className={c === "day" || c === "attendance" ? "p-3 text-start font-semibold" : "p-3 text-end font-semibold"}>{t(`cols.${c}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.days.map((d) => (
                  <tr key={d.day} className="border-b border-border last:border-0">
                    <th scope="row" className="whitespace-nowrap p-3 text-start font-medium">{fmt(d.day)}</th>
                    <td className="whitespace-nowrap p-3"><PresenceBadge presence={d.presence} label={tp(d.presence)} /></td>
                    <td className="tabular p-3 text-end">{d.arrival ?? "-"}</td>
                    <td className="tabular p-3 text-end">{d.departure ?? "-"}</td>
                    <td className="tabular whitespace-nowrap p-3 text-end">{d.paidMin ? formatWorked(d.paidMin) : "-"}</td>
                    <td className="tabular p-3 text-end">{d.report ? `${d.report.sales}${d.report.goal ? ` / ${d.report.goal}` : ""}` : "-"}</td>
                    <td className="tabular p-3 text-end">{d.report?.contacts ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
