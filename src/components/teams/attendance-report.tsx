import { Ban, Download } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatWorked } from "@/lib/teams/attendance";
import { addDays, dayString, toDay } from "@/lib/teams/days";
import type { AttendanceReport } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { AttendanceTrend } from "./attendance-trend";
import { PresenceCalendar, PresenceLegend } from "./charts";
import { formatDay } from "./format";

const pct = (v: number | null) => (v === null ? "-" : `${v}%`);

/** A rate under these is shown as a warning (with the word, not only the colour). */
const LOW = 80;

/**
 * Attendance and coverage report (S4-4): a period form (plain GET, works without JavaScript), totals, one line per
 * promoter (lowest attendance first) and per store (lowest coverage first). Cards on phones, tables from 768 px.
 */
export async function AttendanceReportView({ report: r, today }: { report: AttendanceReport; today: string }) {
  const t = await getTranslations({ locale: "en", namespace: "App.teams.reports.attendance" });
  const ago = (n: number) => dayString(addDays(toDay(today), -n));
  const presets = [
    { key: "last7", from: ago(6) },
    { key: "last30", from: ago(29) },
    { key: "last90", from: ago(89) },
  ];
  const tot = r.totals;
  const legend = { present: t("status.present"), late: t("status.late"), reported: t("status.reported"), absent: t("status.absent"), missing: t("status.missing") };
  // The calendar shows the last 31 days of the period at most, so it stays readable.
  const calendarDays = r.byDay.slice(-31).map((d) => d.day);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <form method="get" className="grid gap-3 rounded-lg border border-border bg-card p-4 print:hidden sm:flex sm:flex-wrap sm:items-end">
        <div className="grid grid-cols-2 gap-3 sm:flex">
          <label className="grid gap-1.5 text-sm font-medium">
            {t("from")}
            <input type="date" name="from" defaultValue={r.from} max={today} required className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base" />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("to")}
            <input type="date" name="to" defaultValue={r.to} max={today} required className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base" />
          </label>
        </div>
        <Button type="submit">{t("show")}</Button>
        <Button asChild variant="outline">
          <a href={`/api/teams/reports/attendance/export?from=${r.from}&to=${r.to}`} download><Download />{t("export")}</a>
        </Button>
        <div className="flex flex-wrap gap-2 sm:ms-auto">
          {presets.map((p) => (
            <Button key={p.key} asChild variant={r.from === p.from && r.to === today ? "outline" : "ghost"} size="sm">
              <a href={`/app/rapports?from=${p.from}&to=${today}`}>{t(`presets.${p.key}`)}</a>
            </Button>
          ))}
        </div>
      </form>

      <p className="text-sm text-muted-foreground">{t("period", { from: formatDay(r.from), to: formatDay(r.to) })}</p>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
        {[
          { key: "planned", value: String(tot.planned) },
          { key: "rate", value: pct(tot.rate) },
          { key: "punctuality", value: pct(tot.punctuality) },
          { key: "absent", value: String(tot.absent + tot.reported) },
          { key: "hours", value: formatWorked(tot.workedMin) },
        ].map((k) => (
          <Card key={k.key} className="grid content-between gap-1 p-3 sm:p-5">
            <dt className="text-sm leading-5 text-muted-foreground">{t(`tiles.${k.key}`)}</dt>
            <dd className="tabular text-2xl font-bold sm:text-3xl">{k.value}</dd>
          </Card>
        ))}
      </dl>

      {r.promoters.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <Card className="grid gap-3 p-4 sm:p-5">
            <h2 className="font-semibold">{t("trend")}</h2>
            <AttendanceTrend data={r.byDay} labels={legend} />
            <PresenceLegend labels={legend} />
          </Card>

          <section aria-labelledby="report-calendar" className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <div className="grid gap-1">
              <h2 id="report-calendar" className="text-lg font-semibold">{t("calendar")}</h2>
              <p className="text-sm text-muted-foreground">{t("calendarLead")}</p>
            </div>
            <PresenceCalendar caption={t("calendar")} days={calendarDays} labels={legend} rows={r.promoters.map((p) => ({ id: p.id, name: p.name, href: `/app/teams/${p.id}`, days: p.days }))} />
            <PresenceLegend labels={legend} />
          </section>

          <section aria-labelledby="report-promoters" className="grid gap-3">
            <h2 id="report-promoters" className="text-lg font-semibold">{t("promoters")}</h2>
            <ul className="grid gap-2 md:hidden">
              {r.promoters.map((p) => (
                <li key={p.id}>
                  <Card className="grid gap-2 p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <a href={`/app/teams/${p.id}`} className="font-semibold underline-offset-4 hover:underline">{p.name}</a>
                      <Rate value={p.rate} low={t("low")} />
                    </div>
                    {!p.isActive && <p className="flex items-center gap-1 text-sm text-danger"><Ban className="size-4" aria-hidden="true" />{t("inactive")}</p>}
                    <p className="tabular text-sm text-muted-foreground">{t("line", { planned: p.planned, present: p.present, late: p.late, absent: p.absent, reported: p.reported, hours: formatWorked(p.workedMin) })}</p>
                    {p.avgLateMin !== null && <p className="text-sm text-muted-foreground">{t("avgLate", { minutes: p.avgLateMin })}</p>}
                    {p.offSite > 0 && <p className="text-sm font-medium text-warning">{t("offSiteLine", { count: p.offSite })}</p>}
                  </Card>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto rounded-lg border border-border bg-card md:block">
              <table className="w-full text-sm">
                <caption className="sr-only">{t("promoters")}</caption>
                <thead>
                  <tr className="border-b border-border text-start">
                    {["name", "planned", "present", "late", "reported", "absent", "offSite", "rate", "punctuality", "avgLateCol", "hours"].map((c) => (
                      <th key={c} scope="col" className={cn("p-3 font-semibold", c === "name" ? "text-start" : "text-end")}>{t(`cols.${c}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.promoters.map((p) => (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <th scope="row" className="p-3 text-start font-medium">
                        <a href={`/app/teams/${p.id}`} className="underline-offset-4 hover:underline">{p.name}</a>
                        {!p.isActive && <span className="block text-xs text-danger">{t("inactive")}</span>}
                      </th>
                      <td className="tabular p-3 text-end">{p.planned}</td>
                      <td className="tabular p-3 text-end">{p.present}</td>
                      <td className="tabular p-3 text-end">{p.late}</td>
                      <td className="tabular p-3 text-end">{p.reported}</td>
                      <td className="tabular p-3 text-end">{p.absent}</td>
                      <td className={cn("tabular p-3 text-end", p.offSite > 0 && "font-semibold text-warning")}>{p.offSite}</td>
                      <td className="p-3 text-end"><Rate value={p.rate} low={t("low")} /></td>
                      <td className="tabular p-3 text-end">{pct(p.punctuality)}</td>
                      <td className="tabular p-3 text-end">{p.avgLateMin === null ? "-" : t("minutes", { minutes: p.avgLateMin })}</td>
                      <td className="tabular whitespace-nowrap p-3 text-end">{formatWorked(p.workedMin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="report-stores" className="grid gap-3">
            <h2 id="report-stores" className="text-lg font-semibold">{t("stores")}</h2>
            <p className="text-sm text-muted-foreground">{t("storesLead")}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {r.stores.map((s) => (
                <li key={s.name}>
                  <Card className="grid gap-2 p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{s.name || t("noStore")}</span>
                      <Rate value={s.coverage} low={t("low")} />
                    </div>
                    <p className="tabular text-sm text-muted-foreground">{t("storeLine", { covered: s.covered, days: s.days, absent: s.absent, late: s.late })}</p>
                    <div className="h-2 overflow-hidden rounded-pill bg-muted" aria-hidden="true">
                      <div className="h-full rounded-pill bg-primary" style={{ width: `${s.coverage ?? 0}%` }} />
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

function Rate({ value, low }: { value: number | null; low: string }) {
  const isLow = value !== null && value < LOW;
  return (
    <span className={cn("tabular font-semibold", isLow && "text-warning")}>
      {pct(value)}
      {isLow && <span className="ms-1 text-xs font-medium">{low}</span>}
    </span>
  );
}
