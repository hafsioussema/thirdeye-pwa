"use client";

import { CalendarX, ClipboardPen, Clock, CloudOff, LogIn, Target, LogOut, MapPin, MapPinOff, Navigation, Phone, Store, TriangleAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { checkInWindow, formatWorked, presenceOf, storeTime, workedMin } from "@/lib/teams/attendance";
import type { Mission } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { AbsenceForm } from "./absence-form";
import { StandPhotos } from "./stand-photos";
import { StandPlan } from "./stand-plan";
import { useMissionQueue, useOnline } from "./use-mission-queue";

const dist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace(".", ",")} km` : `${m} m`);

type State = { kind: "idle" } | { kind: "locating" } | { kind: "sending" } | { kind: "denied" } | { kind: "error"; message: string };

const codes: Record<string, string> = { ALREADY_CHECKED_IN: "already", TOO_EARLY: "tooEarly", SHIFT_OVER: "shiftOver", NOT_TODAY: "notToday", ALREADY_CHECKED_OUT: "alreadyOut" };

/**
 * Today's mission, the promoter's main screen: where and when, the day as three steps (arrival, on duty, departure),
 * one main action at a time (check in, then check out), and what links them to their project manager: call them, or
 * tell them "I can't come" so they find cover. The position is asked on tap; the server keeps only the distance.
 */
export function MissionCheckIn({ mission: m, today }: { mission: Mission; today: string }) {
  const t = useTranslations("App.missions");
  const tr = useTranslations("App.dayReport");
  const router = useRouter();
  const [state, setState] = React.useState<State>({ kind: "idle" });
  const [absent, setAbsent] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const online = useOnline();
  const { queue, add } = useMissionQueue();

  // What the server knows, completed by what waits on the phone (taken offline, not sent yet).
  const qIn = queue.find((a) => a.kind === "check-in" && a.assignmentId === m.id);
  const qOut = queue.find((a) => a.kind === "check-out" && a.assignmentId === m.id);
  const qAbsent = queue.some((a) => a.kind === "absence" && a.assignmentId === m.id && a.day === today);
  const c = m.checkIn ?? (qIn ? { at: qIn.at, leftAt: null, workedMin: null, offline: true, onSite: null, distanceM: null } : null);
  const leftAt = c?.leftAt ?? qOut?.at ?? null;
  const worked = c?.workedMin ?? (c && leftAt ? workedMin({ at: c.at, leftAt }) : null);
  const pending = Boolean((!m.checkIn && qIn) || (!m.checkIn?.leftAt && qOut));
  const local = qIn && !m.checkIn ? presenceOf({ day: today, shift: m.shift, checkedInAt: qIn.at, now: new Date(qIn.at) }) : null;
  const late = local ? local.presence === "late" : m.presence === "late";
  const lateMin = local ? local.lateMin : m.lateMin;
  // Offline, the page may be the copy kept on the phone: the check-in window is worked out here.
  const win = online ? m.window : checkInWindow(m.shift, new Date());
  const step = m.absence || qAbsent ? "absent" : leftAt ? "done" : c ? "onDuty" : "before";

  /** Sends now, or keeps it on the phone when there is no network (it goes by itself once the network is back). */
  async function post(kind: "check-in" | "check-out", body: Record<string, unknown>) {
    const keep = () => {
      const kept = add(kind === "check-in" ? { kind, assignmentId: m.id, ...(body.position ? { position: body.position as { lat: number; lng: number; accuracy: number } } : {}) } : { kind, assignmentId: m.id });
      setState(kept ? { kind: "idle" } : { kind: "error", message: t("offline.storageFull") });
    };
    if (!navigator.onLine) return keep();
    setState({ kind: "sending" });
    const r = await api(kind === "check-in" ? "/api/teams/check-ins" : "/api/teams/check-outs", { method: "POST", body });
    if (r.network) return keep();
    if (!r.ok) {
      const code = codes[(r.data as { code?: string } | null)?.code ?? ""];
      setState({ kind: "error", message: code ? t(code, { from: m.shift.from, to: m.shift.to }) : t("failed") });
      return;
    }
    setState({ kind: "idle" });
    startTransition(() => router.refresh());
  }

  function send(position?: GeolocationPosition) {
    void post("check-in", {
      assignmentId: m.id,
      ...(position && { position: { lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy } }),
    });
  }

  function checkIn() {
    if (!("geolocation" in navigator)) return send();
    setState({ kind: "locating" });
    // GPS works without a network: the position goes with the check-in, even one kept offline.
    navigator.geolocation.getCurrentPosition(send, () => setState({ kind: "denied" }), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  }

  const busy = state.kind === "locating" || state.kind === "sending";
  const status = {
    before: win === "open" ? { tone: "info", text: m.presence === "missing" ? t("status.missing", { from: m.shift.from }) : t("status.ready") } : win === "early" ? { tone: "neutral", text: t("status.early", { from: m.shift.from }) } : { tone: "danger", text: t("status.closed") },
    onDuty: { tone: late ? "warning" : "success", text: late ? t("status.late", { minutes: lateMin }) : t("status.onDuty") },
    done: { tone: "success", text: t("status.done", { worked: formatWorked(worked ?? 0) }) },
    absent: { tone: "warning", text: t("status.absent") },
  }[step];

  const steps = [
    { key: "in", Icon: LogIn, label: t("steps.in"), value: c ? storeTime(c.at) : m.shift.from, done: Boolean(c), late },
    { key: "duty", Icon: Store, label: t("steps.duty"), value: worked != null ? formatWorked(worked) : c ? t("steps.now") : "", done: Boolean(leftAt), late: false },
    { key: "out", Icon: LogOut, label: t("steps.out"), value: leftAt ? storeTime(leftAt) : m.shift.to, done: Boolean(leftAt), late: false },
  ];

  return (
    <article aria-labelledby={`mission-${m.id}`} className="grid overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      {/* Where and when. */}
      <div className="grid gap-3 bg-primary p-5 text-primary-foreground">
        <div className="flex items-start justify-between gap-3">
          <div className="grid gap-1">
            <p className="text-sm font-medium opacity-80">{t("today")}</p>
            <h2 id={`mission-${m.id}`} className="text-2xl font-bold leading-tight">{m.storeName ?? t("noStore")}</h2>
            {m.place && <p className="flex items-center gap-1.5 text-sm opacity-90"><MapPin className="size-4" aria-hidden="true" />{m.place}</p>}
            {m.goals && (
              <p className="flex items-center gap-1.5 text-sm font-semibold"><Target className="size-4" aria-hidden="true" />{t("goal", { sales: m.goals.sales ?? "-", contacts: m.goals.contacts ?? "-" })}</p>
            )}
          </div>
          <p className="tabular shrink-0 rounded-pill bg-primary-foreground/15 px-3 py-1 text-sm font-semibold"><Clock className="me-1 inline size-4 align-[-3px]" aria-hidden="true" />{m.shift.from} - {m.shift.to}</p>
        </div>
        <p role="status" aria-live="polite" className={cn(
          "justify-self-start rounded-pill px-3 py-1 text-sm font-semibold",
          status.tone === "success" && "bg-success-soft text-success",
          status.tone === "warning" && "bg-warning-soft text-warning",
          status.tone === "danger" && "bg-danger-soft text-danger",
          (status.tone === "info" || status.tone === "neutral") && "bg-card text-foreground",
        )}>{status.text}</p>
        {pending && (
          <p className="flex items-center gap-1.5 justify-self-start rounded-pill bg-info-soft px-3 py-1 text-sm font-semibold text-info"><CloudOff className="size-4" aria-hidden="true" />{t("offline.pending")}</p>
        )}
      </div>

      <div className="grid gap-5 p-5">
        {/* The day in three steps. */}
        {step !== "absent" && (
          <ol className="grid grid-cols-3 gap-2" aria-label={t("steps.label")}>
            {steps.map(({ key, Icon, label, value, done, late: wasLate }, i) => (
              <li key={key} className="relative grid justify-items-center gap-1 text-center">
                {i > 0 && <span aria-hidden="true" className={cn("absolute end-1/2 top-5 h-0.5 w-full -translate-y-1/2", steps[i - 1].done ? "bg-primary" : "bg-border")} />}
                <span className={cn("relative grid size-10 place-items-center rounded-pill border-2", done ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground")}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="text-xs font-medium text-muted-foreground">{label}{done && <span className="sr-only"> ({t("steps.done")})</span>}</span>
                <span className={cn("tabular text-sm font-semibold", wasLate && "text-warning")}>{value}</span>
                {wasLate && <span className="text-xs font-medium text-warning">{t("steps.late", { minutes: lateMin })}</span>}
              </li>
            ))}
          </ol>
        )}

        {/* Proof the stand is set up, once on site. */}
        {m.checkIn && (
          <div className="grid gap-2">
            <p className="text-sm font-semibold">{t("photos.title")}</p>
            <StandPhotos assignmentId={m.id} photos={m.photos} />
          </div>
        )}

        {m.plan && <StandPlan plan={m.plan} t={t} />}

        {m.absence && (
          <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning">
            <CalendarX className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t("absentNote", { reason: t(`absence.reasons.${m.absence.reason}`), name: m.projectManager.name || t("yourPm") })}
          </p>
        )}

        {m.checkIn && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            {m.checkIn.onSite === false ? <MapPinOff className="size-4 text-warning" aria-hidden="true" /> : <Navigation className="size-4 text-primary" aria-hidden="true" />}
            {m.checkIn.distanceM === null ? t("noLocation") : m.checkIn.onSite === false ? t("offSite") : t("distance", { meters: dist(m.checkIn.distanceM) })}
          </p>
        )}

        {/* One main action at a time. */}
        {step === "before" && (
          <Button variant="pop" size="lg" className="w-full" onClick={checkIn} disabled={busy || win !== "open"} aria-busy={busy}>
            <LogIn />{state.kind === "locating" ? t("locate") : state.kind === "sending" ? t("sending") : t("checkin")}
          </Button>
        )}
        {step === "done" && !pending && (
          <Button asChild variant="pop" size="lg" className="w-full">
            <Link href="/app/rapports"><ClipboardPen />{tr("write")}</Link>
          </Button>
        )}
        {step === "onDuty" && (
          <Button size="lg" className="w-full" onClick={() => void post("check-out", { assignmentId: m.id })} disabled={busy} aria-busy={busy}>
            <LogOut />{state.kind === "sending" ? t("sending") : t("checkout")}
          </Button>
        )}

        {state.kind === "error" && <p role="alert" className="flex items-center gap-2 text-sm font-medium text-danger"><TriangleAlert className="size-4" aria-hidden="true" />{state.message}</p>}
        {state.kind === "denied" && (
          <div role="alert" className="grid gap-2">
            <p className="text-sm font-medium text-danger">{t("denied")}</p>
            <Button variant="outline" onClick={() => send()}>{t("withoutLocation")}</Button>
          </div>
        )}

        {/* What links them to the project manager and the store. */}
        <div className="grid gap-2 border-t border-border pt-4 sm:grid-cols-2">
          <div className="flex min-w-0 items-center gap-3 sm:col-span-2">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-muted text-primary"><UserRound className="size-5" /></span>
            <p className="min-w-0 text-sm"><span className="block text-muted-foreground">{t("yourPm")}</span><span className="block truncate font-semibold">{m.projectManager.name}</span></p>
          </div>
          {m.projectManager.phone && (
            <Button asChild variant="outline"><a href={`tel:${m.projectManager.phone.replace(/\s+/g, "")}`}><Phone />{t("callPm")}</a></Button>
          )}
          {m.location && (
            <Button asChild variant="outline">
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${m.location.lat},${m.location.lng}`} target="_blank" rel="noopener noreferrer"><Navigation />{t("directions")}</a>
            </Button>
          )}
          {step === "before" && !absent && (
            <Button variant="ghost" className="text-danger sm:col-span-2" onClick={() => setAbsent(true)}><CalendarX />{t("cantCome")}</Button>
          )}
        </div>
        {absent && <AbsenceForm assignmentId={m.id} days={[today]} onClose={() => setAbsent(false)} />}
      </div>
    </article>
  );
}

