import { CircleCheck, Hourglass } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatWorked } from "@/lib/teams/attendance";
import type { MyHours as Weeks } from "@/lib/teams/schemas";

const dayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const d = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * "My hours" on the promoter's Missions page: the time that counts each week, approved or waiting, and the days
 * with their project manager's note when a time was set for them. The bell's hours notices link here (#my-hours).
 */
export async function MyHours({ weeks }: { weeks: Weeks }) {
  const t = await getTranslations({ locale: "en", namespace: "App.missions.hours" });
  return (
    <section id="my-hours" aria-labelledby="my-hours-title" className="grid scroll-mt-20 gap-3">
      <div className="grid gap-1">
        <h2 id="my-hours-title" className="text-xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>
      {weeks.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-2">
          {weeks.slice(0, 4).map((w) => (
            <li key={w.start}>
              <Card className="grid gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{t("week", { day: dayShort.format(d(w.start)) })}</span>
                  <span className="tabular text-lg font-bold">{formatWorked(w.approval?.totalMin ?? w.totalMin)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {w.approval ? <Badge tone="success" icon={<CircleCheck />}>{t("approved")}</Badge> : <Badge tone="neutral" icon={<Hourglass />}>{t("waiting")}</Badge>}
                  {w.approval && <span className="text-sm text-muted-foreground">{t("approvedOn", { day: dayShort.format(new Date(w.approval.approvedAt)) })}</span>}
                </div>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary underline-offset-4 hover:underline">{t("details")}</summary>
                  <ul className="grid gap-1.5 pt-1">
                    {w.days.map((x, i) => (
                      <li key={`${x.day}-${i}`} className="grid gap-0.5 text-sm">
                        <span className="flex flex-wrap justify-between gap-2">
                          <span>{dayShort.format(d(x.day))}{x.storeName && <span className="text-muted-foreground"> · {x.storeName}</span>}</span>
                          <span className="tabular font-medium">{x.paidMin ? formatWorked(x.paidMin) : t("noTime")}</span>
                        </span>
                        {x.fixNote && <span className="text-muted-foreground">{t("note", { note: x.fixNote })}</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
