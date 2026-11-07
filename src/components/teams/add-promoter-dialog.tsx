"use client";

import { CalendarX, Circle, CircleCheck, IdCard, MapPinned, UserPlus, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { KnownStore } from "@/lib/teams/map";
import { DEFAULT_SHIFT, isWorkDay, trimToWorkDays, WEEK_DAYS } from "@/lib/teams/attendance";
import type { AvailablePromoter, BusyPromoter, Planning } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { formatDay, initials } from "./format";
import { PromoterPreview } from "./promoter-preview";
import { WorkDaysPicker } from "./work-days-picker";
import type { Pin } from "./map/pin-map";

// The pin map (MapLibre) is only downloaded when the PM opens it.
const PinMap = dynamic(() => import("./map/pin-map").then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" />,
});

/** Choices of the store and stand selects that are not a store or a stand. */
const OTHER = "__other";

/**
 * "Add promoter": a full-screen sheet on phones, a centred dialog from 640px (native <dialog>: focus trap and Esc for free).
 * Days come first, so the list only ever shows promoters who are free on those days: conflicts are visible before submitting.
 * One or more promoters at once. The store and its stand are picked from the stores the PM knows (the shared catalog and
 * their team's stores), so the promoters land on that stand of the Team map; a store not on the map yet can still be
 * typed and pinned.
 */
export function AddPromoterDialog({ today, stores }: { today: string; stores: KnownStore[] }) {
  const t = useTranslations("App.teams");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const summary = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [from, setFrom] = React.useState(today);
  const [to, setTo] = React.useState(today);
  const [place, setPlace] = React.useState("");
  const [storeName, setStoreName] = React.useState("");
  const [pin, setPin] = React.useState<Pin | null>(null);
  const [pinOpen, setPinOpen] = React.useState(false);
  const [pinBroken, setPinBroken] = React.useState(false);
  const [filter, setFilter] = React.useState("");
  const [picked, setPicked] = React.useState<string[]>([]);
  // The promoter whose profile is open in place of the list (checked before choosing them).
  const [viewing, setViewing] = React.useState<string | null>(null);
  const [storeKey, setStoreKey] = React.useState("");
  const [standPick, setStandPick] = React.useState("");
  const [errors, setErrors] = React.useState<string[]>([]);
  const [pending, setPending] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const [result, setResult] = React.useState<{ key: string; list: AvailablePromoter[] | null; busy: BusyPromoter[] } | null>(null);
  const [shiftFrom, setShiftFrom] = React.useState<string>(DEFAULT_SHIFT.from);
  const [shiftTo, setShiftTo] = React.useState<string>(DEFAULT_SHIFT.to);
  const [skill, setSkill] = React.useState("");
  const [plannings, setPlannings] = React.useState<Planning[]>([]);
  const [planning, setPlanning] = React.useState("");
  // A stand booked for the planning's campaign (accepted by the hypermarket): the promoters work there.
  const [booked, setBooked] = React.useState("");
  // Week days worked: every day unless the planning (job offer) says otherwise or the PM unticks some.
  const [workDays, setWorkDays] = React.useState<string[]>([...WEEK_DAYS]);
  // Daily goals of the mission (optional): units sold, shoppers spoken to.
  const [goalSales, setGoalSales] = React.useState("");
  const [goalContacts, setGoalContacts] = React.useState("");
  const [, startTransition] = React.useTransition();

  const datesOk = Boolean(from && to && to >= from);
  const query = open && datesOk ? `from=${from}&to=${to}` : null;
  const key = `${query}#${reload}`;

  React.useEffect(() => {
    if (!query) return;
    let stale = false;
    // Free promoters, and the busy ones with the dates that clash: the conflict is named before submitting.
    Promise.all([api<AvailablePromoter[]>(`/api/teams/available-promoters?${query}`), api<BusyPromoter[]>(`/api/teams/busy-promoters?${query}`)]).then(([r, b]) => {
      if (!stale) setResult({ key: `${query}#${reload}`, list: r.ok ? r.data : null, busy: b.ok ? b.data : [] });
    });
    return () => { stale = true; };
  }, [query, reload]);

  // The PM's plannings (their job offers for a campaign): picking one fills in the days and hours.
  React.useEffect(() => {
    if (!open) return;
    let stale = false;
    api<Planning[]>("/api/teams/plannings").then((r) => { if (!stale && r.ok) setPlannings(r.data); });
    return () => { stale = true; };
  }, [open]);

  React.useEffect(() => { if (errors.length) summary.current?.focus(); }, [errors]);

  const loading = query !== null && result?.key !== key;
  const list = !loading && query ? (result?.list ?? null) : null;
  const failed = !loading && query !== null && result?.key === key && result.list === null;
  const needle = filter.trim().toLowerCase();
  const matches = (p: { name: string; skills: string[] }) =>
    `${p.name} ${p.skills.join(" ")}`.toLowerCase().includes(needle) && (!skill || p.skills.includes(skill));
  const shown = list?.filter(matches) ?? [];
  const busyShown = !loading && query ? (result?.busy ?? []).filter(matches) : [];
  const skills = [...new Set([...(list ?? []), ...(result?.busy ?? [])].flatMap((p) => p.skills))].sort((a, b) => a.localeCompare(b));
  const shiftOk = shiftTo > shiftFrom;
  const pickedOk = picked.filter((id) => list?.some((p) => p.id === id));
  const known = stores.find((x) => x.key === storeKey) ?? null;
  const typed = storeKey === OTHER;
  // Where in the store: the stand picked from the list, or typed (another place, or a typed store).
  const placeValue = known && standPick !== OTHER ? standPick : place;

  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }

  function reset() {
    setOpen(false);
    setViewing(null);
    setFrom(today);
    setTo(today);
    setPlace("");
    setStoreName("");
    setPin(null);
    setPinOpen(false);
    setFilter("");
    setPicked([]);
    setStoreKey("");
    setStandPick("");
    setErrors([]);
    setPending(false);
    setShiftFrom(DEFAULT_SHIFT.from);
    setShiftTo(DEFAULT_SHIFT.to);
    setSkill("");
    setPlanning("");
    setBooked("");
    setWorkDays([...WEEK_DAYS]);
    setGoalSales("");
    setGoalContacts("");
  }

  const offer = plannings.find((x) => x.id === planning);
  const stand = offer?.stands.find((x) => x.id === booked);

  function applyPlanning(id: string) {
    setPlanning(id);
    setBooked("");
    const p = plannings.find((x) => x.id === id);
    if (!p) return;
    const days = p.workDays ?? [...WEEK_DAYS];
    setWorkDays(days);
    // The first and last days are work days of the offer.
    const span = trimToWorkDays({ workDays: days }, p.startsAt < today ? today : p.startsAt, p.endsAt);
    if (span) {
      setFrom(span.startsAt);
      setTo(span.endsAt);
    }
    setShiftFrom(p.shift.from);
    setShiftTo(p.shift.to);
  }

  /** Picking a booked stand keeps the days inside its booking (and the offer's). */
  function applyStand(id: string) {
    setBooked(id);
    const s = offer?.stands.find((x) => x.id === id);
    if (!s || !offer) return;
    const first = [s.from, offer.startsAt, today].sort().at(-1)!;
    const last = [s.to, offer.endsAt].sort()[0];
    const span = last >= first ? trimToWorkDays({ workDays }, first, last) : null;
    setFrom(span?.startsAt ?? first);
    setTo(span?.endsAt ?? first);
    // The same store on the map, when known: its pin and outline go with the mission.
    const same = stores.find((x) => x.name.trim().toLowerCase() === s.storeName.trim().toLowerCase());
    setStoreKey(same ? same.key : "");
    setStandPick("");
    setPlace("");
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: string[] = [];
    if (!datesOk) next.push(t("errors.dates"));
    if (!shiftOk) next.push(t("errors.shift"));
    if (datesOk && (!isWorkDay({ workDays }, from) || !isWorkDay({ workDays }, to))) next.push(t("errors.workDays"));
    if (!pickedOk.length) next.push(t("errors.pickPromoter"));
    if (typed && pin && !storeName.trim()) next.push(t("errors.storeForPin"));
    setErrors(next);
    if (next.length) return;

    setPending(true);
    // A store from the list: its exact name, pin and outline, so the promoters land on its stand on the Team map.
    // A booked stand: the server takes its store and stand name (the pin too when that store is picked from the list).
    const where = stand
      ? { offerId: planning, campaignSpaceId: stand.id, ...(known && known.name.toLowerCase() === stand.storeName.toLowerCase() && { storeName: known.name, location: known.location, ...(known.footprint && { footprint: known.footprint }) }) }
      : known
      ? { storeName: known.name, location: known.location, ...(known.footprint && { footprint: known.footprint }) }
      : typed
        ? { ...(storeName.trim() && { storeName: storeName.trim() }), ...(pin && { location: { lat: pin.lat, lng: pin.lng } }), ...(pin?.footprint && { footprint: pin.footprint }) }
        : {};
    const failed: string[] = [];
    let network = false;
    let refetch = false;
    for (const promoterId of pickedOk) {
      const goals = { ...(goalSales && { sales: Number(goalSales) }), ...(goalContacts && { contacts: Number(goalContacts) }) };
      const body = {
        promoterId, startsAt: from, endsAt: to, shift: { from: shiftFrom, to: shiftTo }, ...where,
        ...(workDays.length < 7 && { workDays }),
        ...(planning && !stand && { offerId: planning }),
        ...(!stand && placeValue.trim() && { place: placeValue.trim() }),
        ...(Object.keys(goals).length && { goals }),
      };
      const r = await api("/api/teams/assignments", { method: "POST", body });
      if (r.ok) continue;
      failed.push(promoterId);
      network ||= Boolean(r.network);
      refetch ||= r.status === 409 || r.status === 404;
    }
    if (!failed.length) {
      // Close and refresh in one transition, so the new cards appear as the sheet goes away.
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    setPicked(failed); // those added are done; the others stay picked
    if (refetch) setReload((n) => n + 1); // the list changed under us: fetch it again
    if (failed.length < pickedOk.length) startTransition(() => router.refresh());
    setErrors([network ? t("errors.network") : t("errors.someFailed", { count: failed.length })]);
  }

  const status = !query
    ? t("dialog.pickDates")
    : loading
      ? t("dialog.loading")
      : failed
        ? t("errors.generic")
        : list && !list.length
          ? t("dialog.none")
          : list && !shown.length
            ? t("dialog.noMatch")
            : null;

  return (
    <>
      <Button variant="pop" onClick={show}><UserPlus />{t("add")}</Button>
      <dialog
        ref={dialog}
        onClose={reset}
        aria-labelledby="add-promoter-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-lg sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id="add-promoter-title" className="text-xl font-bold">{t("dialog.title")}</h2>
              <p className="text-sm text-muted-foreground">{t("dialog.lead")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("dialog.close")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {errors.length > 0 && (
              <div ref={summary} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
                <p className="font-semibold">{t("errors.summary")}</p>
                <ul className="mt-1 grid gap-0.5">{errors.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Field id="team-from" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required label={t("dialog.from")} value={from} min={today} onChange={(e) => setFrom(e.target.value)} />
              <Field id="team-to" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required label={t("dialog.to")} value={to} min={from || today} onChange={(e) => setTo(e.target.value)}
                error={from && to && to < from ? t("errors.dates") : undefined} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field id="team-shift-from" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="time" required label={t("dialog.shiftFrom")} value={shiftFrom} onChange={(e) => setShiftFrom(e.target.value)} />
              <Field id="team-shift-to" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="time" required label={t("dialog.shiftTo")} value={shiftTo} onChange={(e) => setShiftTo(e.target.value)}
                error={!shiftOk ? t("errors.shift") : undefined} />
            </div>

            <WorkDaysPicker value={workDays} onChange={setWorkDays} legend={t("workDays.legend")} hint={t("workDays.hint")} />

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("dialog.goals")}</legend>
              <div className="grid grid-cols-2 gap-3">
                <Field id="team-goal-sales" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="number" inputMode="numeric" min={0} max={10000} label={t("dialog.goalSales")} value={goalSales} onChange={(e) => setGoalSales(e.target.value)} />
                <Field id="team-goal-contacts" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="number" inputMode="numeric" min={0} max={10000} label={t("dialog.goalContacts")} value={goalContacts} onChange={(e) => setGoalContacts(e.target.value)} />
              </div>
              <p className="text-xs text-muted-foreground">{t("dialog.goalsHint")}</p>
            </fieldset>

            {plannings.length > 0 && (
              <div className="grid gap-1.5">
                <label htmlFor="team-planning" className="text-sm font-medium">{t("dialog.planning")}</label>
                <select id="team-planning" value={planning} onChange={(e) => applyPlanning(e.target.value)} aria-describedby="team-planning-hint"
                  className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <option value="">{t("dialog.noPlanning")}</option>
                  {plannings.map((p) => (
                    <option key={p.id} value={p.id}>
                      {t("dialog.planningOption", { title: p.campaign ? `${p.campaign}: ${p.title}` : p.title, from: formatDay(p.startsAt), to: formatDay(p.endsAt), hours: `${p.shift.from}-${p.shift.to}` })}
                    </option>
                  ))}
                </select>
                <p id="team-planning-hint" className="text-sm text-muted-foreground">{t("dialog.planningHint")}</p>
              </div>
            )}

            {offer && offer.stands.length > 0 && (
              <div className="grid gap-1.5">
                <label htmlFor="team-booked" className="text-sm font-medium">{t("dialog.bookedStand")}</label>
                <select id="team-booked" value={booked} onChange={(e) => applyStand(e.target.value)} aria-describedby="team-booked-hint"
                  className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <option value="">{t("dialog.noBookedStand")}</option>
                  {offer.stands.map((x) => (
                    <option key={x.id} value={x.id}>{t("dialog.bookedStandOption", { name: x.name, store: x.storeName, from: formatDay(x.from), to: formatDay(x.to) })}</option>
                  ))}
                </select>
                <p id="team-booked-hint" className="text-sm text-muted-foreground">{t("dialog.bookedStandHint")}</p>
              </div>
            )}

            {viewing ? (
              <PromoterPreview
                id={viewing}
                picked={pickedOk.includes(viewing)}
                onToggle={() => setPicked(pickedOk.includes(viewing) ? pickedOk.filter((x) => x !== viewing) : [...pickedOk, viewing])}
                onBack={() => setViewing(null)}
              />
            ) : (
            <fieldset className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
              <legend className="mb-1 text-sm font-medium">{t("dialog.promoters")}</legend>
              {list && list.length > 0 && (
                <Field id="team-filter" type="search" label={t("dialog.filter")} value={filter} onChange={(e) => setFilter(e.target.value)} autoComplete="off" />
              )}
              {skills.length > 0 && (
                <div role="group" aria-label={t("dialog.skillFilter")} className="flex flex-wrap gap-1.5">
                  {["", ...skills].map((s) => (
                    <button key={s || "all"} type="button" aria-pressed={skill === s} onClick={() => setSkill(s)}
                      className={cn("min-h-11 rounded-pill border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        skill === s ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted")}>
                      {s || t("dialog.allSkills")}
                    </button>
                  ))}
                </div>
              )}
              <p aria-live="polite" className={cn("text-sm text-muted-foreground", !status && "sr-only")}>{status}</p>
              <div className="grid gap-2">
                {shown.map((p) => {
                  const active = pickedOk.includes(p.id);
                  return (
                    <div key={p.id} className="flex items-stretch gap-2">
                    <label
                      className={cn(
                        "relative flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                        active ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted",
                      )}
                    >
                      <input type="checkbox" name="promoter" value={p.id} checked={active} onChange={() => setPicked(active ? pickedOk.filter((x) => x !== p.id) : [...pickedOk, p.id])} className="sr-only" />
                      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-muted text-sm font-semibold text-primary">{initials(p.name)}</span>
                      <span className="grid min-w-0">
                        <span className="truncate font-semibold">{p.name}</span>
                        <span className="truncate text-sm text-muted-foreground">{p.skills.length ? p.skills.join(", ") : t("dialog.noSkills")}</span>
                      </span>
                      {active ? <CircleCheck className="ms-auto size-5 shrink-0 text-primary" aria-hidden="true" /> : <Circle className="ms-auto size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    </label>
                    <Button variant="outline" onClick={() => setViewing(p.id)} aria-label={t("dialog.viewProfile", { name: p.name })} className="h-auto min-h-14 shrink-0 flex-col gap-0.5 rounded-md! px-3 text-xs">
                      <IdCard />
                      {t("dialog.profile")}
                    </Button>
                    </div>
                  );
                })}
              </div>
              {busyShown.length > 0 && (
                <div className="grid gap-2">
                  <p className="text-sm font-medium">{t("dialog.busyTitle", { count: busyShown.length })}</p>
                  <ul className="grid gap-2">
                    {busyShown.map((p) => (
                      <li key={p.id} className="flex min-h-14 items-center gap-3 rounded-md border border-dashed border-input px-3 py-2.5 text-muted-foreground">
                        <CalendarX className="size-5 shrink-0 text-warning" aria-hidden="true" />
                        <span className="grid min-w-0">
                          <span className="truncate font-semibold text-foreground">{p.name}</span>
                          {p.busy.length > 0 && (
                            <span className="text-sm">
                              {t("dialog.busyWhen", { periods: p.busy.map((b) => (b.startsAt === b.endsAt ? formatDay(b.startsAt) : `${formatDay(b.startsAt)} to ${formatDay(b.endsAt)}`)).join(", ") })}
                            </span>
                          )}
                          {p.unavailable && p.unavailable.length > 0 && (
                            <span className="text-sm">
                              {t("dialog.unavailableWhen", { periods: p.unavailable.map((b) => (b.startsAt === b.endsAt ? formatDay(b.startsAt) : `${formatDay(b.startsAt)} to ${formatDay(b.endsAt)}`)).join(", ") })}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </fieldset>
            )}

            {/* A booked stand sets the store and the stand: nothing to choose, it is said instead. */}
            {stand ? (
              <p className="flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-2.5 text-sm"><MapPinned className="size-4 shrink-0 text-primary" aria-hidden="true" />{t("dialog.bookedWhere", { name: stand.name, store: stand.storeName })}</p>
            ) : (
            <>
            {/* The store and its stand, picked from the map's stores so the promoters land on that stand. */}
            <div className="grid gap-1.5">
              <label htmlFor="team-store-pick" className="text-sm font-medium">{t("dialog.store")}</label>
              <select id="team-store-pick" value={storeKey} onChange={(e) => { setStoreKey(e.target.value); setStandPick(""); setPlace(""); }} aria-describedby="team-store-pick-hint"
                className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <option value="">{t("dialog.noStore")}</option>
                {stores.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
                <option value={OTHER}>{t("dialog.otherStore")}</option>
              </select>
              <p id="team-store-pick-hint" className="text-sm text-muted-foreground">{t("dialog.storePickHint")}</p>
            </div>

            {known && (
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <label htmlFor="team-stand-pick" className="text-sm font-medium">{t("dialog.stand")}</label>
                  <select id="team-stand-pick" value={standPick} onChange={(e) => { setStandPick(e.target.value); setPlace(""); }}
                    className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                    <option value="">{t("dialog.noStand")}</option>
                    {known.stands.map((x) => <option key={x} value={x}>{x}</option>)}
                    <option value={OTHER}>{t("dialog.otherStand")}</option>
                  </select>
                </div>
                {standPick === OTHER && <Field id="team-place" label={t("dialog.place")} hint={t("dialog.placeHint")} value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} />}
              </div>
            )}

            {typed && (
              <>
              <Field id="team-store" label={t("dialog.storeName")} hint={t("dialog.storeHint")} value={storeName} maxLength={80} onChange={(e) => setStoreName(e.target.value)}
                error={pin && !storeName.trim() && errors.length ? t("errors.storeForPin") : undefined} />

              {!pinBroken && (
                <div className="grid gap-2">
                  {!pinOpen ? (
                    <Button variant="outline" className="justify-self-start" onClick={() => setPinOpen(true)}><MapPinned />{t("dialog.pin")}</Button>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">{t("dialog.pin")}</p>
                        {pin && <Button variant="ghost" size="sm" onClick={() => setPin(null)}>{t("dialog.pinClear")}</Button>}
                      </div>
                      <p aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
                        {pin ? <><CircleCheck className="size-4 text-success" aria-hidden="true" />{t(pin.footprint ? "dialog.buildingSet" : "dialog.pinSet")}</> : t("dialog.pinHint")}
                      </p>
                      <div className="relative h-56 overflow-hidden rounded-md border border-input bg-muted">
                        <PinMap value={pin} onChange={setPin} label={t("dialog.pinMap")} onUnavailable={() => setPinBroken(true)} />
                      </div>
                    </>
                  )}
                </div>
              )}

              <Field id="team-place" label={t("dialog.place")} hint={t("dialog.placeHint")} value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} />
              </>
            )}
            </>
            )}
          </div>

          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>{pending ? t("dialog.submitting") : t("dialog.submitMany", { count: pickedOk.length })}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
