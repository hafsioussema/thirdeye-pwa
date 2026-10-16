"use client";

import { CircleCheck, MapPinned, UserPlus, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { AvailablePromoter } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { initials } from "./format";
import type { Pin } from "./map/pin-map";

// The pin map (MapLibre) is only downloaded when the PM opens it.
const PinMap = dynamic(() => import("./map/pin-map").then((m) => m.PinMap), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse bg-muted" />,
});

/**
 * "Add promoter": a full-screen sheet on phones, a centred dialog from 640px (native <dialog>: focus trap and Esc for free).
 * Days come first, so the list only ever shows promoters who are free on those days: conflicts are visible before submitting.
 */
export function AddPromoterDialog({ today }: { today: string }) {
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
  const [picked, setPicked] = React.useState("");
  const [errors, setErrors] = React.useState<string[]>([]);
  const [pending, setPending] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const [result, setResult] = React.useState<{ key: string; list: AvailablePromoter[] | null } | null>(null);
  const [, startTransition] = React.useTransition();

  const datesOk = Boolean(from && to && to >= from);
  const query = open && datesOk ? `from=${from}&to=${to}` : null;
  const key = `${query}#${reload}`;

  React.useEffect(() => {
    if (!query) return;
    let stale = false;
    api<AvailablePromoter[]>(`/api/teams/available-promoters?${query}`).then((r) => {
      if (!stale) setResult({ key: `${query}#${reload}`, list: r.ok ? r.data : null });
    });
    return () => { stale = true; };
  }, [query, reload]);

  React.useEffect(() => { if (errors.length) summary.current?.focus(); }, [errors]);

  const loading = query !== null && result?.key !== key;
  const list = !loading && query ? (result?.list ?? null) : null;
  const failed = !loading && query !== null && result?.key === key && result.list === null;
  const needle = filter.trim().toLowerCase();
  const shown = list?.filter((p) => `${p.name} ${p.skills.join(" ")}`.toLowerCase().includes(needle)) ?? [];
  const pickedOk = Boolean(list?.some((p) => p.id === picked));

  function show() {
    setOpen(true);
    dialog.current?.showModal();
  }

  function reset() {
    setOpen(false);
    setFrom(today);
    setTo(today);
    setPlace("");
    setStoreName("");
    setPin(null);
    setPinOpen(false);
    setFilter("");
    setPicked("");
    setErrors([]);
    setPending(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: string[] = [];
    if (!datesOk) next.push(t("errors.dates"));
    if (!pickedOk) next.push(t("errors.pickPromoter"));
    if (pin && !storeName.trim()) next.push(t("errors.storeForPin"));
    setErrors(next);
    if (next.length) return;

    setPending(true);
    const body = {
      promoterId: picked,
      startsAt: from,
      endsAt: to,
      ...(storeName.trim() && { storeName: storeName.trim() }),
      ...(pin && { location: { lat: pin.lat, lng: pin.lng } }),
      ...(pin?.footprint && { footprint: pin.footprint }),
      ...(place.trim() && { place: place.trim() }),
    };
    const r = await api("/api/teams/assignments", { method: "POST", body });
    if (r.ok) {
      // Close and refresh in one transition, so the new card appears as the sheet goes away.
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    if (r.status === 409 || r.status === 404) {
      setPicked("");
      setReload((n) => n + 1); // the list changed under us: fetch it again
    }
    setErrors([r.network ? t("errors.network") : r.status === 409 ? t("errors.conflict") : r.status === 404 ? t("errors.unavailable") : t("errors.generic")]);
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

          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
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

            <fieldset className="grid gap-3">
              <legend className="mb-1 text-sm font-medium">{t("dialog.promoters")}</legend>
              {list && list.length > 0 && (
                <Field id="team-filter" type="search" label={t("dialog.filter")} value={filter} onChange={(e) => setFilter(e.target.value)} autoComplete="off" />
              )}
              <p aria-live="polite" className={cn("text-sm text-muted-foreground", !status && "sr-only")}>{status}</p>
              <div className="grid gap-2">
                {shown.map((p) => {
                  const active = picked === p.id;
                  return (
                    <label
                      key={p.id}
                      className={cn(
                        "relative flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                        active ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted",
                      )}
                    >
                      <input type="radio" name="promoter" value={p.id} checked={active} onChange={() => setPicked(p.id)} className="sr-only" />
                      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-muted text-sm font-semibold text-primary">{initials(p.name)}</span>
                      <span className="grid min-w-0">
                        <span className="font-semibold">{p.name}</span>
                        <span className="truncate text-sm text-muted-foreground">{p.skills.length ? p.skills.join(", ") : t("dialog.noSkills")}</span>
                      </span>
                      {active && <CircleCheck className="ms-auto size-5 shrink-0 text-primary" aria-hidden="true" />}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Field id="team-store" label={t("dialog.store")} hint={t("dialog.storeHint")} value={storeName} maxLength={80} onChange={(e) => setStoreName(e.target.value)}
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
          </div>

          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>{pending ? t("dialog.submitting") : t("dialog.submit")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
