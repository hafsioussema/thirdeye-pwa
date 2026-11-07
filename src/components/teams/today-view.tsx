import { BellRing, CalendarX, ClipboardCheck, CloudOff, ChevronLeft, ChevronRight, LogOut, MapIcon, MapPin, MapPinOff, Phone, UserRound } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatWorked, storeTime } from "@/lib/teams/attendance";
import type { AttendanceRow, DayAttendance } from "@/lib/teams/schemas";
import { standKey } from "@/lib/teams/map";
import type { CheckableStore } from "@/lib/teams/inspections";
import { AutoRefresh } from "./auto-refresh";
import { PhotoStrip } from "./photo-strip";
import { ReplaceDialog } from "./replace-dialog";
import { StoreCheckDialog } from "./store-check-dialog";
import { formatDay, formatKm, initials } from "./format";
import { PresenceBadge } from "./presence-badge";

type T = Awaited<ReturnType<typeof getTranslations>>;

const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The badge text of a row: when they checked in, how late, when they were due. */
export function presenceLabel(t: T, r: Pick<AttendanceRow, "presence" | "lateMin" | "checkIn"> & { shift: { from: string }; absence?: AttendanceRow["absence"] }) {
  const time = r.checkIn ? storeTime(r.checkIn.at) : "";
  switch (r.presence) {
    case "present": return t("today.presence.present", { time });
    case "late": return t("today.presence.late", { time, minutes: r.lateMin });
    case "missing": return t("today.presence.missing", { time: r.shift.from });
    case "reported": return t("today.presence.reported", { reason: r.absence ? t(`today.reasons.${r.absence.reason}`) : "-" });
    case "absent": return t("today.presence.absent");
    case "due": return t("today.presence.due", { time: r.shift.from });
    default: return t("today.presence.upcoming");
  }
}

/**
 * The Project Manager's "Missions": the team's missions of a day and who checked in, who is late, who has not checked
 * in although the shift started (an alert), who was absent. Refreshes itself every minute.
 */
export async function TodayView({ data, today, checkable = [] }: { data: DayAttendance; today: string; checkable?: CheckableStore[] }) {
  const t = await getTranslations({ locale: "en", namespace: "App.teams" });
  const isToday = data.day === today;
  const missing = data.rows.filter((r) => r.presence === "missing");
  const reported = data.rows.filter((r) => r.presence === "reported");
  const tiles = [
    { key: "planned", value: data.rows.length },
    { key: "checkedIn", value: data.counts.present + data.counts.late },
    { key: "late", value: data.counts.late },
    // Today: everyone who did not check in, whether their shift is still on (missing) or over (absent).
    isToday ? { key: "missing", value: data.counts.missing + data.counts.absent } : { key: "absent", value: data.counts.absent },
  ];

  return (
    <div className="grid max-w-5xl gap-6">
      {isToday && <AutoRefresh />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("today.title")}</h1>
          <p className="max-w-[56ch] text-muted-foreground">{t("today.lead")}</p>
        </div>
        <nav aria-label={t("today.dayNav")} className="flex items-center gap-1">
          <Button asChild variant="outline" size="icon"><Link href={`/app/missions?day=${shiftDay(data.day, -1)}`} aria-label={t("today.previous")}><ChevronLeft /></Link></Button>
          <p className="min-w-32 text-center font-semibold" aria-live="polite">{isToday ? t("today.todayLabel", { day: formatDay(data.day) }) : formatDay(data.day)}</p>
          <Button asChild variant="outline" size="icon"><Link href={`/app/missions?day=${shiftDay(data.day, 1)}`} aria-label={t("today.next")}><ChevronRight /></Link></Button>
          {!isToday && <Button asChild variant="ghost" size="sm"><Link href="/app/missions">{t("today.backToday")}</Link></Button>}
        </nav>
      </div>

      {missing.length > 0 && (
        <div role="alert" className="grid gap-2 rounded-lg border border-danger bg-danger-soft p-4 text-danger">
          <p className="flex items-center gap-2 font-semibold"><BellRing className="size-5 shrink-0" aria-hidden="true" />{t("today.alert", { count: missing.length })}</p>
          <ul className="grid gap-1 text-sm">
            {missing.map((r) => (
              <li key={r.member.id}>{t("today.alertLine", { name: r.member.promoter.name, store: r.member.storeName ?? t("today.noStore"), time: r.member.shift?.from ?? "" })}</li>
            ))}
          </ul>
        </div>
      )}

      {reported.length > 0 && (
        <div className="grid gap-2 rounded-lg border border-warning bg-warning-soft p-4 text-warning">
          <p className="flex items-center gap-2 font-semibold"><CalendarX className="size-5 shrink-0" aria-hidden="true" />{t("today.reportedAlert", { count: reported.length })}</p>
          <ul className="grid gap-1 text-sm">
            {reported.map((r) => (
              <li key={r.member.id}>{t("today.reportedLine", { name: r.member.promoter.name, store: r.member.storeName ?? t("today.noStore"), reason: r.absence ? t(`today.reasons.${r.absence.reason}`) : "-" })}</li>
            ))}
          </ul>
        </div>
      )}

      <section aria-label={t("today.summary")}>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {tiles.map((k) => (
            <Card key={k.key} className="grid content-between gap-1 p-3 sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">{t(`today.tiles.${k.key}`)}</dt>
              <dd className="tabular text-2xl font-bold sm:text-3xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
      </section>

      {data.rows.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <h2 className="text-xl font-semibold">{t("today.empty.title")}</h2>
          <p className="max-w-[48ch] text-muted-foreground">{t("today.empty.text")}</p>
          <Button asChild variant="outline"><Link href="/app/teams/week">{t("today.empty.action")}</Link></Button>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.rows.map((r) => <li key={r.member.id}><Row row={r} t={t} today={today} checkable={isToday ? checkable : []} /></li>)}
        </ul>
      )}
    </div>
  );
}

function Row({ row: r, t, today, checkable }: { row: AttendanceRow; t: T; today: string; checkable: CheckableStore[] }) {
  const m = r.member;
  const shift = m.shift ?? { from: "09:00", to: "17:00" };
  const needsCover = r.presence === "missing" || r.presence === "absent" || r.presence === "reported";
  // Check this promoter's stand today, without the 3D walk.
  const store = m.storeName && m.location ? checkable.find((s) => s.key === `${m.storeName}|${m.location!.lat}|${m.location!.lng}`) : undefined;
  return (
    <Card className="grid gap-3 p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-pill bg-muted text-sm font-semibold text-primary">{initials(m.promoter.name)}</span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <h2 className="truncate text-lg font-semibold">
            <Link href={`/app/teams/${m.promoter.id}`} className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">{m.promoter.name}</Link>
          </h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{[m.storeName, m.place].filter(Boolean).join(", ") || t("today.noStore")}</span></p>
          <p className="tabular text-sm text-muted-foreground">{t("today.shift", { from: shift.from, to: shift.to })}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PresenceBadge presence={r.presence} label={presenceLabel(t, { ...r, shift })} />
        {r.checkIn?.leftAt && (
          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            <LogOut className="size-4" aria-hidden="true" />{t("today.left", { time: storeTime(r.checkIn.leftAt), worked: formatWorked(r.checkIn.workedMin ?? 0) })}
          </span>
        )}
        {r.checkIn && (
          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
            {r.checkIn.onSite === false ? <MapPinOff className="size-4 text-warning" aria-hidden="true" /> : <MapPin className="size-4" aria-hidden="true" />}
            {r.checkIn.distanceM === null ? t("today.noLocation") : r.checkIn.onSite ? t("today.onSite") : t("today.away", { distance: formatKm(r.checkIn.distanceM / 1000) })}
            {r.checkIn.offline && <span className="ms-1 inline-flex items-center gap-1 rounded-pill bg-info-soft px-2 text-xs font-semibold text-info"><CloudOff className="size-3.5" aria-hidden="true" />{t("today.offline")}</span>}
          </span>
        )}
      </div>
      {r.report && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <ClipboardCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="font-medium">{t("today.report", { contacts: r.report.contacts, sales: m.goals?.sales ? `${r.report.sales}/${m.goals.sales}` : r.report.sales })}</span>
          <span className={r.report.stock === "ok" ? "text-muted-foreground" : r.report.stock === "low" ? "font-semibold text-warning" : "font-semibold text-danger"}>· {t(`today.stock.${r.report.stock}`)}</span>
        </p>
      )}
      <PhotoStrip photos={r.photos ?? []} label={t("today.photos", { count: r.photos?.length ?? 0 })} open={t("today.photoOpen", { name: m.promoter.name })} />
      {r.absence?.note && (
        <p className="flex items-start gap-2 rounded-sm bg-warning-soft px-3 py-2 text-sm text-warning"><CalendarX className="mt-0.5 size-4 shrink-0" aria-hidden="true" />&ldquo;{r.absence.note}&rdquo;</p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {m.promoter.phone && (
          <Button asChild variant="outline" size="sm">
            <a href={`tel:${m.promoter.phone.replace(/\s+/g, "")}`}><Phone />{t("today.call")}<span className="sr-only">: {m.promoter.name}</span></a>
          </Button>
        )}
        <Button asChild variant="outline" size="sm"><Link href={`/app/teams/${m.promoter.id}`}><UserRound />{t("today.profile")}<span className="sr-only">: {m.promoter.name}</span></Link></Button>
        {needsCover && <ReplaceDialog member={m} today={today} variant="default" />}
        {needsCover && m.location && (
          <Button asChild variant="outline" size="sm"><Link href={`/app/map?focus=${m.id}`}><MapIcon />{t("today.findCover")}<span className="sr-only">: {m.promoter.name}</span></Link></Button>
        )}
        {store && <StoreCheckDialog stores={checkable} storeKey={store.key} standKey={standKey(m.place)} label={t("today.check")} />}
      </div>
    </Card>
  );
}
