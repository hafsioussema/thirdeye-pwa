import { CalendarClock, ChevronLeft, ChevronRight, CircleCheck, Download, Hourglass, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ApproveWeek, HoursFixDialog } from "@/components/teams/hours-actions";
import { TeamTabs } from "@/components/teams/team-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { formatWorked, storeToday } from "@/lib/teams/attendance";
import { isRealDay } from "@/lib/teams/days";
import { weekHours } from "@/lib/teams/hours";
import type { HoursDay, WeekHours } from "@/lib/teams/schemas";
import { shiftWeek, weekStartOf } from "@/lib/teams/week";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Hours" };

const dayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const range = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const d = (day: string) => new Date(`${day}T00:00:00Z`);

type T = Awaited<ReturnType<typeof getTranslations<"App.teams.hours">>>;
type Block = WeekHours["promoters"][number];

const STATE = {
  approved: { tone: "success", Icon: CircleCheck },
  open: { tone: "info", Icon: Hourglass },
  "to-fix": { tone: "danger", Icon: TriangleAlert },
  ready: { tone: "warning", Icon: CalendarClock },
} as const;

/** What a day's "Counts" cell says: the time, or why there is none. */
function counted(x: HoursDay, t: T) {
  if (x.state === "pending") return t("pending");
  if (x.state === "no-departure") return t("noDeparture");
  if (!x.arrival && !x.fix) return x.presence === "reported" ? t("reported") : t("notThere");
  return formatWorked(x.paidMin);
}

/**
 * Hours: each promoter's week, day by day, with what counts. The PM sets the time of a day without a departure (or
 * any day, with a reason), then approves the week; approved weeks are locked until reopened. Phones: one card per
 * promoter with a list of days. From 768 px the days are a table.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/teams/hours" });
  const tt = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams.hours" });
  await connectDb();
  const today = storeToday();
  const { start: asked } = await searchParams;
  const data = await weekHours(user, asked && isRealDay(asked) ? asked : today);
  const thisWeek = weekStartOf(today) === data.start;
  const ready = data.promoters.filter((p) => p.state === "ready").length;
  const toFix = data.promoters.reduce((n, p) => n + p.toFix, 0);

  return (
    <div className="grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="grid gap-4">
        <div className="grid gap-1">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("title")}</h1>
          <p className="max-w-[60ch] text-muted-foreground">{t("lead")}</p>
        </div>
        <TeamTabs current="hours" labels={{ label: tt("tabs.label"), team: tt("tabs.team"), week: tt("tabs.week"), briefs: tt("tabs.briefs"), hours: tt("tabs.hours") }} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={t("nav")} className="flex flex-wrap items-center gap-1">
          <Button asChild variant="outline" size="icon"><Link href={`/app/teams/hours?start=${shiftWeek(data.start, -1)}`} aria-label={t("previous")}><ChevronLeft /></Link></Button>
          <p className="min-w-44 text-center font-semibold" aria-live="polite">{t("range", { from: range.format(d(data.start)), to: range.format(d(data.end)) })}</p>
          <Button asChild variant="outline" size="icon"><Link href={`/app/teams/hours?start=${shiftWeek(data.start, 1)}`} aria-label={t("next")}><ChevronRight /></Link></Button>
          {!thisWeek && <Button asChild variant="ghost" size="sm"><Link href="/app/teams/hours">{t("thisWeek")}</Link></Button>}
        </nav>
        <Button asChild variant="outline">
          <a href={`/api/teams/reports/attendance/export?from=${data.start}&to=${data.end < today ? data.end : today < data.start ? data.start : today}`} download><Download />{t("export")}</a>
        </Button>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <p className="tabular font-semibold">{t("total", { hours: formatWorked(data.totalMin) })}</p>
        <p className="text-muted-foreground">{t("summary", { count: ready })}</p>
        {toFix > 0 && <p className="flex items-center gap-1 font-medium text-danger"><TriangleAlert className="size-4" aria-hidden="true" />{t("toFixSummary", { count: toFix })}</p>}
      </div>

      {data.promoters.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-4">
          {data.promoters.map((p) => (
            <li key={p.promoter.id}><PromoterWeek p={p} week={data.start} t={t} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PromoterWeek({ p, week, t }: { p: Block; week: string; t: T }) {
  const { tone, Icon } = STATE[p.state];
  const locked = p.state === "approved";
  const fixable = (x: HoursDay) => !locked && x.state !== "pending";
  return (
    <Card className="grid gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1.5">
          <h2 className="text-lg font-semibold"><Link href={`/app/teams/${p.promoter.id}`} className="underline-offset-4 hover:underline">{p.promoter.name}</Link></h2>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={tone} icon={<Icon />}>{t(`state.${p.state}`, { count: p.toFix })}</Badge>
            <span className="tabular text-sm font-semibold">{formatWorked(p.totalMin)}</span>
          </div>
          {p.approval && <p className="text-sm text-muted-foreground">{t("approvedOn", { day: dayShort.format(new Date(p.approval.approvedAt)), hours: formatWorked(p.approval.totalMin) })}</p>}
        </div>
        {(p.state === "ready" || p.state === "approved") && <ApproveWeek promoterId={p.promoter.id} name={p.promoter.name} week={week} totalMin={p.totalMin} approvalId={p.approval?.id ?? null} />}
      </div>

      {/* Phones: one line per day. */}
      <ul className="grid gap-2 md:hidden">
        {p.days.map((x) => (
          <li key={`${x.assignmentId}-${x.day}`} className={cn("grid gap-2 rounded-md border p-3", x.state === "no-departure" ? "border-danger" : "border-border")}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">{dayShort.format(d(x.day))}</span>
              <span className={cn("tabular text-sm font-semibold", x.state === "no-departure" && "text-danger")}>{counted(x, t)}</span>
            </div>
            <p className="text-sm text-muted-foreground">{[x.storeName, x.place].filter(Boolean).join(", ") || "-"}{x.arrival && <span className="tabular"> · {x.arrival} - {x.departure ?? "?"}</span>}</p>
            {x.fix && <p className="text-sm text-muted-foreground">{t("fixedNote", { note: x.fix.note })}</p>}
            {fixable(x) && <div><HoursFixDialog day={x} name={p.promoter.name} label={dayShort.format(d(x.day))} /></div>}
          </li>
        ))}
      </ul>

      {/* From 768 px: a table. */}
      <div className="hidden overflow-x-auto rounded-md border border-border md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">{p.promoter.name}</caption>
          <thead>
            <tr className="border-b border-border text-start">
              {(["day", "where", "arrival", "departure", "checked", "counted"] as const).map((c) => (
                <th key={c} scope="col" className={cn("p-3 font-semibold", c === "day" || c === "where" ? "text-start" : "text-end")}>{t(`cols.${c}`)}</th>
              ))}
              <th scope="col" className="p-3"><span className="sr-only">{t("fix.open")}</span></th>
            </tr>
          </thead>
          <tbody>
            {p.days.map((x) => (
              <tr key={`${x.assignmentId}-${x.day}`} className={cn("border-b border-border last:border-0", x.state === "no-departure" && "bg-danger-soft")}>
                <th scope="row" className="whitespace-nowrap p-3 text-start font-medium">{dayShort.format(d(x.day))}</th>
                <td className="p-3">
                  {[x.storeName, x.place].filter(Boolean).join(", ") || "-"}
                  {x.fix && <span className="block text-xs text-muted-foreground">{t("fixedNote", { note: x.fix.note })}</span>}
                </td>
                <td className="tabular p-3 text-end">{x.arrival ?? "-"}</td>
                <td className="tabular p-3 text-end">{x.departure ?? "-"}</td>
                <td className="tabular whitespace-nowrap p-3 text-end">{x.checkedMin === null ? "-" : formatWorked(x.checkedMin)}</td>
                <td className={cn("tabular whitespace-nowrap p-3 text-end font-semibold", x.state === "no-departure" && "text-danger")}>{counted(x, t)}</td>
                <td className="p-2 text-end">{fixable(x) && <HoursFixDialog day={x} name={p.promoter.name} label={dayShort.format(d(x.day))} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
