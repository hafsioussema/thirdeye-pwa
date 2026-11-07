"use client";

import { CalendarX, Clock, MapPin, Navigation } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { isWorkDay } from "@/lib/teams/attendance";
import type { Mission } from "@/lib/teams/schemas";
import { formatWorkDays } from "@/components/teams/format";
import { AbsenceForm } from "./absence-form";
import { useMissionQueue } from "./use-mission-queue";

const short = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
const fmt = (d: string) => short.format(new Date(`${d}T00:00:00Z`));

/** A mission of the coming days: its days as chips (reported ones marked), where, hours, and "I can't come" for one day. */
export function UpcomingMission({ mission: m, days }: { mission: Mission; days: string[] }) {
  const t = useTranslations("App.missions");
  const [absent, setAbsent] = React.useState(false);
  const { queue } = useMissionQueue();
  // Days reported on the server, and those reported offline, waiting to be sent.
  const reportedDays = [...m.reportedDays, ...queue.flatMap((a) => (a.kind === "absence" && a.assignmentId === m.id ? [a.day] : []))];
  const mine = days.filter((d) => d >= m.startsAt && d <= m.endsAt && isWorkDay(m, d)); // its work days only
  const open = mine.filter((d) => !reportedDays.includes(d));
  return (
    <article className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h3 className="font-semibold">{m.storeName ?? t("noStore")}</h3>
          {m.place && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4" aria-hidden="true" />{m.place}</p>}
        </div>
        <p className="tabular flex items-center gap-1 text-sm font-medium"><Clock className="size-4 text-primary" aria-hidden="true" />{m.shift.from} - {m.shift.to}</p>
      </div>
      {m.workDays && <p className="text-sm text-muted-foreground">{t("workDays.line", { days: formatWorkDays(m.workDays, (from, to) => t("workDays.range", { from, to })) })}</p>}
      <ul className="flex flex-wrap gap-1.5" aria-label={t("days")}>
        {mine.map((d) => {
          const reported = reportedDays.includes(d);
          return (
            <li key={d} className={reported ? "rounded-pill bg-warning-soft px-2.5 py-1 text-xs font-semibold capitalize text-warning line-through" : "rounded-pill bg-muted px-2.5 py-1 text-xs font-semibold capitalize"}>
              {fmt(d)}{reported && <span className="sr-only"> ({t("reported")})</span>}
            </li>
          );
        })}
        {m.endsAt > (mine.at(-1) ?? m.endsAt) && <li className="px-1 py-1 text-xs text-muted-foreground">{t("until", { day: fmt(m.endsAt) })}</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        {m.location && (
          <Button asChild variant="outline" size="sm">
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${m.location.lat},${m.location.lng}`} target="_blank" rel="noopener noreferrer"><Navigation />{t("directions")}</a>
          </Button>
        )}
        {open.length > 0 && !absent && <Button variant="ghost" size="sm" className="text-danger" onClick={() => setAbsent(true)}><CalendarX />{t("cantCome")}</Button>}
      </div>
      {absent && <AbsenceForm assignmentId={m.id} days={open} onClose={() => setAbsent(false)} />}
    </article>
  );
}
