import { ChevronLeft, ChevronRight, MapPin, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SwapRequests } from "@/components/teams/swap-requests";
import { TeamTabs } from "@/components/teams/team-tabs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { storeToday } from "@/lib/teams/attendance";
import { isRealDay } from "@/lib/teams/days";
import { weekPlan } from "@/lib/teams/service";
import { teamSwaps } from "@/lib/teams/swaps";
import { shiftWeek, weekRows, weekStartOf } from "@/lib/teams/week";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Week planner" };

const dayHead = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
const range = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const d = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * Week planner (S3-1): who works each day of the week and where. Phones: one list per day. Desktop: one row per
 * promoter, one column per day. Days with a store needing cover carry a warning (icon and words).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/teams/week" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams" });
  await connectDb();
  const today = storeToday();
  const { start: asked } = await searchParams;
  const [{ start, days }, swaps] = await Promise.all([weekPlan(user, asked && isRealDay(asked) ? asked : today), teamSwaps(user)]);
  const rows = weekRows(days);
  const thisWeek = weekStartOf(today) === start;
  const gaps = days.reduce((n, x) => n + x.needsCover.length, 0);

  return (
    <div className="grid max-w-6xl gap-6">
      <div className="grid gap-4">
        <div className="grid gap-1">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("week.title")}</h1>
          <p className="max-w-[56ch] text-muted-foreground">{t("week.lead")}</p>
        </div>
        <TeamTabs current="week" labels={{ label: t("tabs.label"), team: t("tabs.team"), week: t("tabs.week"), briefs: t("tabs.briefs"), hours: t("tabs.hours") }} />
      </div>

      <SwapRequests waiting={swaps.waiting} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("week.nav")} className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon"><Link href={`/app/teams/week?start=${shiftWeek(start, -1)}`} aria-label={t("week.previous")}><ChevronLeft /></Link></Button>
          <p className="min-w-44 text-center font-semibold" aria-live="polite">{t("week.range", { from: range.format(d(days[0].day)), to: range.format(d(days[6].day)) })}</p>
          <Button asChild variant="outline" size="icon"><Link href={`/app/teams/week?start=${shiftWeek(start, 1)}`} aria-label={t("week.next")}><ChevronRight /></Link></Button>
          {!thisWeek && <Button asChild variant="ghost" size="sm"><Link href="/app/teams/week">{t("week.thisWeek")}</Link></Button>}
        </nav>
        <p className={cn("flex items-center gap-2 text-sm font-medium", gaps ? "text-warning" : "text-muted-foreground")}>
          {gaps > 0 && <TriangleAlert className="size-4" aria-hidden="true" />}
          {t("week.gaps", { count: gaps })}
        </p>
      </div>

      {/* Phones and tablets: one list per day. */}
      <ol className="grid gap-3 lg:hidden">
        {days.map((x) => (
          <li key={x.day}>
            <Card className={cn("grid gap-2 p-4", x.day === today && "ring-2 ring-primary")}>
              <h2 className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
                <span>{dayLong.format(d(x.day))}{x.day === today && <span className="ms-2 text-sm font-medium text-primary">{t("week.today")}</span>}</span>
                <span className="tabular text-sm font-medium text-muted-foreground">{t("week.people", { count: x.members.length })}</span>
              </h2>
              {x.needsCover.map((s) => (
                <p key={s} className="flex items-center gap-2 text-sm font-medium text-warning"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{t("week.needsCover", { store: s })}</p>
              ))}
              {x.members.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("week.nobody")}</p>
              ) : (
                <ul className="grid gap-1.5">
                  {x.members.map((m) => (
                    <li key={m.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <Link href={`/app/teams/${m.promoter.id}`} className="font-medium underline-offset-4 hover:underline">{m.promoter.name}</Link>
                      <span className="text-muted-foreground">{[m.storeName, m.place].filter(Boolean).join(", ") || t("today.noStore")} · <span className="tabular whitespace-nowrap">{m.shift?.from}-{m.shift?.to}</span>{m.absentDays?.includes(x.day) && <span className="font-semibold text-warning"> · {t("week.reported")}</span>}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </li>
        ))}
      </ol>

      {/* Desktop: promoter by day grid. */}
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-card lg:block">
        <table className="w-full min-w-[64rem] table-fixed border-collapse text-sm">
          <caption className="sr-only">{t("week.caption")}</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="w-44 p-3 text-start font-semibold">{t("week.promoter")}</th>
              {days.map((x) => (
                <th key={x.day} scope="col" className={cn("p-3 text-start font-semibold", x.day === today && "bg-muted")}>
                  <span className="block">{dayHead.format(d(x.day))}</span>
                  <span className="tabular block text-xs font-medium text-muted-foreground">{t("week.people", { count: x.members.length })}</span>
                  {x.needsCover.length > 0 && (
                    <span className="mt-1 flex items-center gap-1 text-xs font-medium text-warning"><TriangleAlert className="size-3.5" aria-hidden="true" />{t("week.coverShort", { count: x.needsCover.length })}</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">{t("week.empty")}</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.promoter.id} className="border-b border-border last:border-0">
                <th scope="row" className="p-3 text-start font-medium">
                  <Link href={`/app/teams/${r.promoter.id}`} className="underline-offset-4 hover:underline">{r.promoter.name}</Link>
                  {!r.promoter.isActive && <span className="block text-xs text-danger">{t("status.inactive")}</span>}
                </th>
                {r.cells.map((m, i) => (
                  <td key={i} className={cn("p-1.5 align-top", days[i].day === today && "bg-muted")}>
                    {m ? (
                      <div className="grid gap-0.5 rounded-sm border-s-4 border-primary bg-background px-2 py-1.5">
                        <span className="flex items-center gap-1 truncate font-medium"><MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" /><span className="truncate">{m.storeName ?? t("today.noStore")}</span></span>
                        {m.place && <span className="truncate text-xs text-muted-foreground">{m.place}</span>}
                        <span className="tabular whitespace-nowrap text-xs text-muted-foreground">{m.shift?.from}-{m.shift?.to}</span>
                        {m.absentDays?.includes(days[i].day) && <span className="text-xs font-semibold text-warning">{t("week.reported")}</span>}
                      </div>
                    ) : (
                      <span className="sr-only">{t("week.off")}</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
