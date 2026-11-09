import { CircleCheck, ClipboardCheck, Minus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/app/coming-soon";
import { MyDayReportsView } from "@/components/app/my-day-reports";
import { FieldReportsView } from "@/components/teams/field-reports";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { getCurrentUser, requireUser } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { navFor } from "@/lib/nav";
import { AttendanceReportView } from "@/components/teams/attendance-report";
import { storeToday } from "@/lib/teams/attendance";
import { addDays, dayString, isRealDay, toDay } from "@/lib/teams/days";
import { checkableStores, listInspections } from "@/lib/teams/inspections";
import { StoreCheckDialog } from "@/components/teams/store-check-dialog";
import { myDayReports, teamDayReports } from "@/lib/teams/day-reports";
import { attendanceReport } from "@/lib/teams/presence";
import { cn } from "@/lib/utils";
import { CHECK_ITEMS, type Inspection } from "@/lib/teams/schemas";

export const instant = false; // per-user page, see layout.tsx

/** The tab in the reader's language: "Reports" in the English area of the Project Manager and their promoters. */
export async function generateMetadata() {
  const user = await getCurrentUser();
  return { title: user && localeFor(user.role) === "en" ? (user.role === Role.SALES_PROMOTER ? "My reports" : "Reports") : "Rapports" };
}

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
// Store visits happen in Tunisia: the time of day is shown there.
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

/**
 * Reports. For a Project Manager: attendance and coverage, the promoters' end-of-day reports, and their store visits
 * (the inspection round in the 3D store). For a Sales Promoter: their end-of-day reports, the days still to write
 * first. Other roles keep the "coming soon" screen until their reports exist.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string; from?: string; to?: string }> }) {
  const user = await requireUser({ next: "/app/rapports" });
  if (user.role === Role.SALES_PROMOTER) {
    const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.dayReport" });
    await connectDb();
    return (
      <div className="grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
        <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
        <MyDayReportsView data={await myDayReports(user)} />
      </div>
    );
  }
  if (user.role !== Role.PROJECT_MANAGER) {
    // Only roles that have Reports in their navigation reach it (the others got the same 404 before this page existed).
    if (!navFor[user.role].some((i) => i.href === "/app/rapports")) notFound();
    return <ComingSoon user={user} navKey="reports" />;
  }
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams" });
  await connectDb();
  const q = await searchParams;
  const tab = q.tab === "visits" ? "visits" : q.tab === "field" ? "field" : "attendance";
  const tabs = (
    <nav aria-label={t("reports.tabs.label")} className="flex gap-1 rounded-md border border-border bg-card p-1 sm:w-fit print:hidden">
      {(["attendance", "field", "visits"] as const).map((k) => (
        <Link
          key={k}
          href={k === "attendance" ? "/app/rapports" : `/app/rapports?tab=${k}`}
          aria-current={tab === k ? "page" : undefined}
          className={cn("inline-flex min-h-11 flex-1 items-center justify-center rounded-sm px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:flex-none", tab === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
        >
          {t(`reports.tabs.${k}`)}
        </Link>
      ))}
    </nav>
  );

  if (tab === "field") {
    const today = storeToday();
    const valid = q.from && q.to && isRealDay(q.from) && isRealDay(q.to) && q.to >= q.from && Date.parse(q.to) - Date.parse(q.from) <= 91 * 86_400_000;
    const to = valid ? q.to! : today;
    const from = valid ? q.from! : dayString(addDays(toDay(today), -29));
    return (
      <div className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
        <PageHeader className="mb-0" title={t("reports.title")} lead={t("reports.field.lead")} />
        {tabs}
        <FieldReportsView data={await teamDayReports(user, from, to)} today={today} />
      </div>
    );
  }

  if (tab === "attendance") {
    const today = storeToday();
    const valid = q.from && q.to && isRealDay(q.from) && isRealDay(q.to) && q.to >= q.from && Date.parse(q.to) - Date.parse(q.from) <= 91 * 86_400_000;
    const to = valid ? q.to! : today;
    const from = valid ? q.from! : dayString(addDays(toDay(today), -29));
    return (
      <div className="grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
        <PageHeader className="mb-0" title={t("reports.title")} lead={t("reports.attendance.lead")} />
        {tabs}
        <AttendanceReportView report={await attendanceReport(user, from, to)} today={today} />
      </div>
    );
  }

  const [visits, checkable] = await Promise.all([listInspections(user), checkableStores(user)]); // straight from the services

  const days = [...new Set(visits.map((v) => v.day))];
  return (
    <div className="grid max-w-4xl gap-6">
      <PageHeader
        className="mb-0"
        title={t("reports.title")}
        lead={t("reports.lead")}
        action={<StoreCheckDialog stores={checkable} label={t("storeCheck.newVisit")} variant="pop" size="default" />}
      />
      {tabs}
      {visits.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><ClipboardCheck className="size-6" aria-hidden="true" /></span>
          <h2 className="text-xl font-semibold">{t("reports.empty.title")}</h2>
          <p className="max-w-[52ch] text-muted-foreground">{t("reports.empty.text")}</p>
          <Button asChild variant="outline"><Link href="/app/map">{t("reports.empty.action")}</Link></Button>
        </div>
      ) : (
        days.map((day) => (
          <section key={day} aria-labelledby={`day-${day}`} className="grid gap-3">
            <h2 id={`day-${day}`} className="text-lg font-semibold">{longDay.format(new Date(`${day}T00:00:00Z`))}</h2>
            {visits.filter((v) => v.day === day).map((v) => <Visit key={v.id} visit={v} t={t} />)}
          </section>
        ))
      )}
    </div>
  );
}

function Visit({ visit: v, t }: { visit: Inspection; t: Awaited<ReturnType<typeof getTranslations>> }) {
  return (
    <article aria-labelledby={`visit-${v.id}`} className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h3 id={`visit-${v.id}`} className="font-semibold">{v.storeName}</h3>
          <p className="text-sm text-muted-foreground">
            {t("reports.visitedAt", { time: clock.format(new Date(v.visitedAt)) })} · {t("reports.stands", { count: v.stands.length })}
          </p>
        </div>
        {v.issues ? (
          <Badge tone="warning" icon={<TriangleAlert />}>{t("reports.issues", { count: v.issues })}</Badge>
        ) : (
          <Badge tone="success" icon={<CircleCheck />}>{t("reports.issues", { count: 0 })}</Badge>
        )}
      </div>
      <ul className="grid gap-2">
        {v.stands.map((s, i) => (
          <li key={i} className="grid gap-2 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="font-semibold">{s.place ?? t("reports.noPlace")}</span>
              <span className="text-sm text-muted-foreground">{s.promoters.length ? s.promoters.map((p) => p.name).join(", ") : t("reports.nobody")}</span>
            </div>
            {(() => {
              // "There and in uniform" was checked person by person: one line per promoter instead of one for the stand.
              const perPerson = s.promoters.some((p) => p.check !== null);
              const lines = [
                ...CHECK_ITEMS.filter((item) => !(perPerson && item === "promoter")).map((item) => ({ key: item, label: t(`map.walk.check.items.${item}`), value: s.checks[item] })),
                ...(perPerson ? s.promoters.map((p) => ({ key: p.id, label: `${p.name}: ${t("map.walk.check.items.promoter")}`, value: p.check })) : []),
              ];
              return (
                <dl className="grid gap-1 sm:grid-cols-2">
                  {lines.map(({ key, label, value }) => (
                    <div key={key} className="flex items-center justify-between gap-2 text-sm">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className={value === "ok" ? "inline-flex items-center gap-1 font-medium text-success" : value === "issue" ? "inline-flex items-center gap-1 font-medium text-warning" : "inline-flex items-center gap-1 text-muted-foreground"}>
                        {value === "ok" ? <CircleCheck className="size-4" aria-hidden="true" /> : value === "issue" ? <TriangleAlert className="size-4" aria-hidden="true" /> : <Minus className="size-4" aria-hidden="true" />}
                        {value === "ok" ? t("map.walk.check.ok") : value === "issue" ? t("map.walk.check.issue") : t("reports.notChecked")}
                      </dd>
                    </div>
                  ))}
                </dl>
              );
            })()}
            {s.note && (
              <p className="rounded-sm bg-muted px-3 py-2 text-sm"><span className="font-medium">{t("reports.note")}:</span> {s.note}</p>
            )}
          </li>
        ))}
      </ul>
    </article>
  );
}
