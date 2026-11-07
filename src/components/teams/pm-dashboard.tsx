import { ArrowRightLeft, BellRing, CalendarDays, CalendarX, ClipboardCheck, Clock3, MapIcon, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatWorked } from "@/lib/teams/attendance";
import type { Indicators } from "@/lib/teams/schemas";
import { AttendanceTrend } from "./attendance-trend";
import { AutoRefresh } from "./auto-refresh";
import { PresenceLegend, Ring } from "./charts";
import { formatDay } from "./format";

/**
 * The Project Manager's dashboard (S4-1, D6): only their team's real data. Today's attendance first (alert when
 * someone has not checked in), then the team, the stores needing cover this week and the last 30 days.
 */
export async function PmDashboard({ name, data, todo = { swaps: 0, hoursToFix: 0 } }: { name: string; data: Indicators; todo?: { swaps: number; hoursToFix: number; hoursWeek?: string } }) {
  const t = await getTranslations({ locale: "en", namespace: "App.teams.dashboard" });
  const today = data.today;
  const checkedIn = today.present + today.late;
  const pct = (v: number | null) => (v === null ? "-" : `${v}%`);
  const missing = data.alerts.filter((r) => r.presence === "missing");
  const reported = data.alerts.filter((r) => r.presence === "reported");
  const reasons = await getTranslations({ locale: "en", namespace: "App.teams.today.reasons" });
  const tiles = [
    { key: "checkedIn", value: `${checkedIn} / ${data.team.onDuty}`, href: "/app/missions" },
    { key: "late", value: String(today.late), href: "/app/missions" },
    { key: "missing", value: String(today.missing + today.absent), href: "/app/missions" }, // shift on (missing) or over (absent)
    { key: "rate", value: pct(data.last30.rate), href: "/app/rapports" },
  ];

  return (
    <div className="grid max-w-6xl gap-6">
      <AutoRefresh />
      <div className="grid gap-1">
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("title", { name: name.split(/\s+/)[0] })}</h1>
        <p className="text-muted-foreground">{t("lead", { day: formatDay(data.day) })}</p>
      </div>

      {missing.length > 0 && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger bg-danger-soft p-4 text-danger">
          <div className="grid gap-1">
            <p className="flex items-center gap-2 font-semibold"><BellRing className="size-5 shrink-0" aria-hidden="true" />{t("alert", { count: missing.length })}</p>
            <p className="text-sm">{missing.map((r) => `${r.member.promoter.name} (${r.member.storeName ?? "-"}, ${r.member.shift?.from ?? ""})`).join(", ")}</p>
          </div>
          <Button asChild variant="outline"><Link href="/app/missions">{t("alertAction")}</Link></Button>
        </div>
      )}
      {(reported.length > 0 || data.upcomingAbsences.length > 0) && (
        <div className="grid gap-2 rounded-lg border border-warning bg-warning-soft p-4 text-warning">
          <p className="flex items-center gap-2 font-semibold"><CalendarX className="size-5 shrink-0" aria-hidden="true" />{t("absences", { count: reported.length + data.upcomingAbsences.length })}</p>
          <ul className="grid gap-1 text-sm">
            {reported.map((r) => <li key={r.member.id}>{t("absenceLine", { day: t("todayWord"), name: r.member.promoter.name, store: r.member.storeName ?? "-", reason: r.absence ? reasons(r.absence.reason) : "-" })}</li>)}
            {data.upcomingAbsences.map((a) => <li key={`${a.member.id}-${a.day}`}>{t("absenceLine", { day: formatDay(a.day), name: a.member.promoter.name, store: a.member.storeName ?? "-", reason: reasons(a.reason) })}</li>)}
          </ul>
          <Button asChild variant="outline" size="sm" className="justify-self-start"><Link href="/app/map"><MapIcon />{t("gaps.action")}</Link></Button>
        </div>
      )}

      {(todo.swaps > 0 || todo.hoursToFix > 0) && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {todo.swaps > 0 && (
            <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
              <p className="flex items-center gap-2 font-semibold"><ArrowRightLeft className="size-5 shrink-0 text-primary" aria-hidden="true" />{t("todo.swaps", { count: todo.swaps })}</p>
              <Button asChild variant="outline" size="sm"><Link href="/app/teams/week#swaps">{t("todo.swapsAction")}</Link></Button>
            </li>
          )}
          {todo.hoursToFix > 0 && (
            <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4">
              <p className="flex items-center gap-2 font-semibold"><Clock3 className="size-5 shrink-0 text-danger" aria-hidden="true" />{t("todo.hours", { count: todo.hoursToFix })}</p>
              <Button asChild variant="outline" size="sm"><Link href={todo.hoursWeek ? `/app/teams/hours?start=${todo.hoursWeek}` : "/app/teams/hours"}>{t("todo.hoursAction")}</Link></Button>
            </li>
          )}
        </ul>
      )}

      <section aria-labelledby="dash-today" className="grid gap-3">
        <h2 id="dash-today" className="text-lg font-semibold">{t("today")}</h2>
        <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {tiles.map((k) => (
            <Card key={k.key} className="relative grid content-between gap-1 p-3 focus-within:ring-2 focus-within:ring-ring sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">
                <Link href={k.href} className="after:absolute after:inset-0 focus-visible:outline-none">{t(`tiles.${k.key}`)}</Link>
              </dt>
              <dd className="tabular text-2xl font-bold sm:text-3xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="grid content-start gap-4 p-4 sm:p-5">
          <h2 className="font-semibold">{t("rings.title")}</h2>
          <div className="grid grid-cols-3 gap-2">
            <Ring value={data.team.onDuty ? Math.round((checkedIn / data.team.onDuty) * 100) : null} label={t("rings.today")} detail={t("rings.todayDetail", { count: checkedIn, total: data.team.onDuty })} tone="success" size={96} />
            <Ring value={data.last30.rate} label={t("rings.attendance")} detail={t("rings.days30")} size={96} />
            <Ring value={data.last30.punctuality} label={t("rings.onTime")} detail={t("rings.days30")} tone="warning" size={96} />
          </div>
        </Card>
        <Card className="grid content-start gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">{t("trend.title")}</h2>
            <Link href="/app/rapports" className="text-sm font-medium text-primary underline-offset-4 hover:underline">{t("trend.more")}</Link>
          </div>
          <AttendanceTrend data={data.trend} labels={{ present: t("trend.present"), late: t("trend.late"), reported: t("trend.reported"), absent: t("trend.absent") }} height={190} />
          <PresenceLegend labels={{ present: t("trend.present"), late: t("trend.late"), reported: t("trend.reported"), absent: t("trend.absent") }} />
          <p className="sr-only">{t("trend.summary", { present: data.last30.present, late: data.last30.late, reported: data.last30.reported, absent: data.last30.absent })}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="grid content-start gap-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Users className="size-5 text-primary" aria-hidden="true" />{t("team.title")}</h2>
          <dl className="grid gap-2 text-sm">
            {(["people", "onDuty", "startingSoon", "inactive"] as const).map((k) => (
              <div key={k} className="flex justify-between gap-2"><dt className="text-muted-foreground">{t(`team.${k}`)}</dt><dd className="tabular font-semibold">{data.team[k]}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link href="/app/teams">{t("team.open")}</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/app/teams/week"><CalendarDays />{t("team.week")}</Link></Button>
          </div>
        </Card>

        <Card className="grid content-start gap-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><TriangleAlert className="size-5 text-warning" aria-hidden="true" />{t("gaps.title")}</h2>
          {data.gaps.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("gaps.none")}</p>
          ) : (
            <ul className="grid gap-1.5 text-sm">
              {data.gaps.map((g) => <li key={g.day}><span className="font-medium">{formatDay(g.day)}</span>: {g.stores.join(", ")}</li>)}
            </ul>
          )}
          <Button asChild variant="outline" size="sm" className="justify-self-start"><Link href="/app/map"><MapIcon />{t("gaps.action")}</Link></Button>
        </Card>

        <Card className="grid content-start gap-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-semibold"><ClipboardCheck className="size-5 text-primary" aria-hidden="true" />{t("last30.title")}</h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t("last30.rate")}</dt><dd className="tabular font-semibold">{pct(data.last30.rate)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t("last30.punctuality")}</dt><dd className="tabular font-semibold">{pct(data.last30.punctuality)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t("last30.absent")}</dt><dd className="tabular font-semibold">{data.last30.absent + data.last30.reported}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t("last30.hours")}</dt><dd className="tabular font-semibold">{formatWorked(data.workedMin30)}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t("last30.visits")}</dt><dd className="tabular font-semibold">{t("last30.visitsValue", { count: data.visits.count, issues: data.visits.issues })}</dd></div>
          </dl>
          <Button asChild variant="outline" size="sm" className="justify-self-start"><Link href="/app/rapports">{t("last30.action")}</Link></Button>
        </Card>
      </div>
    </div>
  );
}
