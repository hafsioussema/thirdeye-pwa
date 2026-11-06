"use client";

import { ClipboardPen, CloudOff, MapPin, PackageCheck, PackageMinus, PackageX, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { MyDayReports } from "@/lib/teams/schemas";
import { DayReportForm } from "./day-report-form";
import { OfflineSync } from "./offline-sync";
import { useMissionQueue } from "./use-mission-queue";

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const fmt = (d: string) => longDay.format(new Date(`${d}T00:00:00Z`));
const STOCK = { ok: { tone: "success", Icon: PackageCheck }, low: { tone: "warning", Icon: PackageMinus }, out: { tone: "danger", Icon: PackageX } } as const;

type Day = MyDayReports["days"][number];

/** One day worked: its report (figures, stock, note) with "Modifier" while it can still change, or the form to write it. */
function DayCard({ d }: { d: Day }) {
  const t = useTranslations("App.dayReport");
  const [editing, setEditing] = React.useState(false);
  const { queue } = useMissionQueue();
  // Written offline and not sent yet: shown as written, marked as waiting.
  const waiting = queue.find((a) => a.kind === "day-report" && a.assignmentId === d.assignmentId && a.day === d.day);
  const r = waiting?.kind === "day-report" ? { contacts: waiting.contacts, samples: waiting.samples, sales: waiting.sales, stock: waiting.stock, note: waiting.note ?? null, updatedAt: waiting.at } : d.report;
  return (
    <article className="grid gap-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <h3 className="font-semibold capitalize">{fmt(d.day)}</h3>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" />{[d.storeName, d.place].filter(Boolean).join(", ") || t("noStore")}</p>
        </div>
        {waiting ? (
          <Badge tone="info" icon={<CloudOff />}>{t("waiting")}</Badge>
        ) : r ? (
          <Badge tone={STOCK[r.stock].tone} icon={React.createElement(STOCK[r.stock].Icon)}>{t(`stockLevels.${r.stock}`)}</Badge>
        ) : (
          <Badge tone="warning" icon={<ClipboardPen />}>{t("toWrite")}</Badge>
        )}
      </div>
      {r && !editing && (
        <>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {(["contacts", "samples", "sales"] as const).map((k) => (
              <div key={k} className="grid gap-0.5 rounded-md bg-muted p-2">
                <dt className="text-xs text-muted-foreground">{t(k)}</dt>
                <dd className="tabular text-xl font-bold">{r[k]}{k !== "samples" && d.goals?.[k] ? <span className="text-sm font-medium text-muted-foreground"> / {d.goals[k]}</span> : null}</dd>
              </div>
            ))}
          </dl>
          {r.note && <p className="rounded-md bg-muted px-3 py-2 text-sm">“{r.note}”</p>}
          {d.editable && <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setEditing(true)}><Pencil />{t("edit")}</Button>}
        </>
      )}
      {(!r || editing) && (d.editable ? (
        <DayReportForm assignmentId={d.assignmentId} day={d.day} initial={r ?? null} goals={d.goals} onDone={() => setEditing(false)} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("tooLate")}</p>
      ))}
    </article>
  );
}

/** The promoter's Rapports: days to write first, then the reports sent. */
export function MyDayReportsView({ data }: { data: MyDayReports }) {
  const t = useTranslations("App.dayReport");
  const { queue } = useMissionQueue();
  const waiting = (d: Day) => queue.some((a) => a.kind === "day-report" && a.assignmentId === d.assignmentId && a.day === d.day);
  const toWrite = data.days.filter((d) => !d.report && d.editable && !waiting(d));
  const sent = data.days.filter((d) => d.report || !d.editable || waiting(d));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <OfflineSync />
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {(["reports", "contacts", "samples", "sales"] as const).map((k) => (
          <div key={k} className="grid gap-1 rounded-xl border border-border bg-card p-4">
            <dt className="text-sm text-muted-foreground">{t(`totals.${k}`)}</dt>
            <dd className="tabular text-2xl font-bold">{data.totals[k]}</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby="to-write" className="grid gap-3">
        <h2 id="to-write" className="text-xl font-semibold">{t("toWriteTitle", { count: toWrite.length })}</h2>
        {toWrite.length === 0 ? <p className="text-muted-foreground">{t("allWritten")}</p> : <div className="grid gap-3 lg:grid-cols-2">{toWrite.map((d) => <DayCard key={`${d.assignmentId}-${d.day}`} d={d} />)}</div>}
      </section>
      <section aria-labelledby="sent" className="grid gap-3">
        <h2 id="sent" className="text-xl font-semibold">{t("sentTitle")}</h2>
        {sent.length === 0 ? <p className="text-muted-foreground">{t("noneSent")}</p> : <div className="grid gap-3 lg:grid-cols-2">{sent.map((d) => <DayCard key={`${d.assignmentId}-${d.day}`} d={d} />)}</div>}
      </section>
    </div>
  );
}
