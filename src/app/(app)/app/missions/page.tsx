import { CalendarDays, Star, Timer } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { MissionCheckIn } from "@/components/app/mission-check-in";
import { MyBriefs } from "@/components/app/my-briefs";
import { MyHours } from "@/components/app/my-hours";
import { MySwaps, type SwapDay } from "@/components/app/my-swaps";
import { MyUnavailability } from "@/components/app/my-unavailability";
import { OfflineSync } from "@/components/app/offline-sync";
import { UpcomingMission } from "@/components/app/upcoming-mission";
import { PresenceLegend, PresenceWeeks, Ring } from "@/components/teams/charts";
import { PresenceBadge } from "@/components/teams/presence-badge";
import { TodayView } from "@/components/teams/today-view";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { requireRole } from "@/lib/auth/server";
import { Role } from "@/lib/auth/roles";
import { connectDb } from "@/lib/db";
import { me } from "@/lib/users/service";
import { isRealDay } from "@/lib/teams/days";
import { formatWorked, storeTime, storeToday } from "@/lib/teams/attendance";
import { nextDays } from "@/lib/teams/map";
import { myBriefs } from "@/lib/teams/briefs";
import { myHours } from "@/lib/teams/hours";
import { myUnavailability } from "@/lib/teams/unavailability";
import { mySwaps, swapDayOver } from "@/lib/teams/swaps";
import { daysWithin } from "@/lib/teams/attendance";
import { checkableStores } from "@/lib/teams/inspections";
import { dayAttendance, myHistory, myMissions, teamOfflineCopy } from "@/lib/teams/presence";
import { TeamOfflineCopy } from "@/components/teams/team-offline-copy";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Missions" };

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const d = (day: string) => new Date(`${day}T00:00:00Z`);
const LEVELS: Record<string, string> = { BEGINNER: "Beginner", CONFIRMED: "Confirmed", SENIOR: "Senior", PROJECT_MANAGER: "Project manager" };

/**
 * Missions. A Sales Promoter: today's mission (check in, check out, "I can't come", call their project manager), the
 * next 7 days and their record ("Mon suivi"), the same numbers their project manager sees. A Project Manager: their
 * team's missions of a day and who checked in, is late or has not come (TodayView).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const user = await requireRole([Role.SALES_PROMOTER, Role.PROJECT_MANAGER], { next: "/app/missions" });
  await connectDb();
  if (user.role === Role.PROJECT_MANAGER) {
    const { day } = await searchParams;
    const today = storeToday();
    const [data, checkable, copy] = await Promise.all([dayAttendance(user, day && isRealDay(day) ? day : today), checkableStores(user), teamOfflineCopy(user, "")]);
    return (
      <>
        <TeamOfflineCopy copy={copy} />
        <TodayView data={data} today={today} checkable={checkable} />
      </>
    );
  }

  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.missions" });
  const [{ day, today, upcoming }, history, { name }, briefs, hours, off, swaps] = await Promise.all([myMissions(user), myHistory(user), me(user), myBriefs(user), myHours(user), myUnavailability(user), mySwaps(user)]);
  // Days that can be handed over to a colleague: today if not checked in yet and the shift is not over, then the next two weeks of their
  // missions (`upcoming` has the running ones too), minus the days already asked for.
  const until = nextDays(day, 15).at(-1)!;
  const tomorrow = nextDays(day, 2)[1];
  const asked = new Set(swaps.sent.filter((s) => s.status === "asked" || s.status === "accepted").map((s) => s.day));
  const swapDays: SwapDay[] = [
    ...today.filter((m) => !m.checkIn && !swapDayOver(day, m.shift)).map((m) => ({ assignmentId: m.id, day })),
    ...upcoming.flatMap((m) => daysWithin(m, tomorrow, until).map((x) => ({ assignmentId: m.id, day: x }))),
  ]
    .filter((x) => !asked.has(x.day))
    .sort((a, b) => a.day.localeCompare(b.day));
  const week = nextDays(day, 8).slice(1);
  const c = history.counts;
  const legend = { present: t("record.onTimeWord"), late: t("record.lateWord"), reported: t("presence.reported"), absent: t("presence.absent"), missing: t("presence.missing") };
  const tiles = [
    { key: "hours", Icon: Timer, value: formatWorked(history.workedMin) },
    { key: "rating", Icon: Star, value: history.ratingAvg === null ? "-" : `${history.ratingAvg.toFixed(1)} / 5` },
  ];

  return (
    // Phones and tablets: one column, full width. From 1024 px: today's mission on the left (the main thing), the coming
    // days and the record on the right, so the screen is used and nothing hangs on one side.
    <div className="grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6 lg:gap-8">
      <header className="grid gap-1">
        <p className="text-sm font-medium capitalize text-muted-foreground">{longDay.format(d(day))}</p>
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("hello", { name: name.split(/\s+/)[0] })}</h1>
        <p className="text-muted-foreground">{today.length ? t("leadToday", { count: today.length }) : t("lead")}</p>
      </header>

      <OfflineSync />
      <MyBriefs briefs={briefs} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        {/* Today's mission stays in view on large screens while the right column scrolls. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:sticky lg:top-20">
          {today.length === 0 ? (
            <div className="grid justify-items-start gap-2 rounded-xl border border-dashed border-input bg-card p-6">
              <CalendarDays className="size-8 text-primary" aria-hidden="true" />
              <p className="font-semibold">{t("noneToday")}</p>
              <p className="text-sm text-muted-foreground">{upcoming.length ? t("nextOne", { day: longDay.format(d(upcoming[0].startsAt)) }) : t("empty")}</p>
            </div>
          ) : (
            today.map((m) => <MissionCheckIn key={m.id} mission={m} today={day} />)
          )}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          <section aria-labelledby="upcoming-title" className="grid gap-3">
            <h2 id="upcoming-title" className="text-xl font-semibold">{t("upcoming")}</h2>
            {upcoming.length === 0 ? (
              <p className="text-muted-foreground">{t("upcomingEmpty")}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">{upcoming.map((m) => <UpcomingMission key={m.id} mission={m} days={week} />)}</div>
            )}
          </section>

          <MySwaps received={swaps.received} sent={swaps.sent} days={swapDays} />

          <MyUnavailability periods={off} today={day} />

          <section aria-labelledby="record-title" className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="grid gap-1">
                <h2 id="record-title" className="text-xl font-semibold">{t("record.title")}</h2>
                <p className="text-sm text-muted-foreground">{t("record.lead")}</p>
              </div>
              {history.careerLevel && <p className="rounded-pill bg-info-soft px-3 py-1 text-sm font-semibold text-info">{t("record.level", { level: LEVELS[history.careerLevel] ?? history.careerLevel })}</p>}
            </div>
            <Card className="grid grid-cols-2 gap-4 p-4 sm:p-5">
              <Ring value={c.punctuality} label={t("record.tiles.punctuality")} detail={t("record.ringDetail", { count: c.present, total: c.present + c.late })} tone="success" />
              <Ring value={c.rate} label={t("record.tiles.attendance")} detail={t("record.ringDetail", { count: c.present + c.late, total: c.present + c.late + c.absent + c.reported })} />
            </Card>
            <PresenceWeeks caption={t("record.calendar")} locale="en-GB" days={nextDays(history.from, 30).slice(-14)} labels={legend} values={Object.fromEntries(history.days.map((x) => [x.day, x.presence]))} />
            <PresenceLegend labels={legend} />
            <dl className="grid grid-cols-2 gap-2 sm:gap-3">
              {tiles.map(({ key, Icon, value }) => (
                <Card key={key} className="grid gap-2 p-4">
                  <dt className="flex items-center gap-1.5 text-sm text-muted-foreground"><Icon className="size-4 text-primary" aria-hidden="true" />{t(`record.tiles.${key}`)}</dt>
                  <dd className="tabular text-2xl font-bold">{value}</dd>
                </Card>
              ))}
            </dl>
            <p className="text-sm text-muted-foreground">{t("record.counts", { present: c.present, late: c.late, absent: c.absent + c.reported })}</p>

            {history.days.length > 0 && (
              <ul className="grid gap-2">
                {history.days.slice(0, 7).map((x) => (
                  <li key={`${x.day}-${x.storeName}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
                    <span className="grid">
                      <span className="font-medium capitalize">{shortDay.format(d(x.day))}</span>
                      <span className="text-sm text-muted-foreground">{x.storeName ?? t("noStore")}{x.checkIn?.workedMin != null && ` · ${formatWorked(x.checkIn.workedMin)}`}</span>
                    </span>
                    <PresenceBadge presence={x.presence} label={t(`presence.${x.presence}`, { time: x.checkIn ? storeTime(x.checkIn.at) : "", minutes: x.lateMin })} />
                  </li>
                ))}
              </ul>
            )}

            {history.evaluations.length > 0 && (
              <div className="grid gap-2">
                <h3 className="font-semibold">{t("record.evaluations")}</h3>
                <ul className="grid gap-2">
                  {history.evaluations.map((e, i) => (
                    <li key={i} className="grid gap-1 rounded-md border border-border bg-card p-3">
                      <p className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{e.storeName ?? t("noStore")}{e.startsAt && <span className="text-sm font-normal text-muted-foreground"> · {shortDay.format(d(e.startsAt))}</span>}</span>
                        <span className="flex items-center gap-0.5" role="img" aria-label={t("record.stars", { rating: e.rating })}>
                          {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden="true" className={n <= e.rating ? "size-4 fill-current text-warning" : "size-4 text-border"} />)}
                        </span>
                      </p>
                      {e.comment && <p className="text-sm text-muted-foreground">« {e.comment} »</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <MyHours weeks={hours} />
        </div>
      </div>
    </div>
  );
}
