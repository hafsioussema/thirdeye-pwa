"use client";

import { Ban, CalendarClock, Check, CircleCheck, Circle, MapPin, Pencil, Phone, Sparkles, UserMinus, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { StandTemplate } from "@/lib/stores/schemas";
import { rankCandidates, shiftDay } from "@/lib/teams/cover";
import { type MapStore, standKey, storeKey } from "@/lib/teams/map";
import type { AvailablePromoter, TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { formatDay, formatKm, initials } from "../format";
import { fitSkills, standTopics } from "./stand-fit";
import { standsOf } from "./store-floor";

/** A stand as the team tools need it: its key and name, and what it is about (for "Good fit"). */
export type TeamStand = { key: string; name: string | null; template?: StandTemplate | null; tagline?: string | null };

const current = (m: TeamMember) => m.status === "planned" || m.status === "active";

/** The caller's current assignments on a stand (any day, not only the map's day), first day first. */
export function standMembers(team: TeamMember[], store: Pick<MapStore, "key">, key: string): TeamMember[] {
  return team.filter((m) => current(m) && storeKey(m) === store.key && standKey(m.place) === key).sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.promoter.name.localeCompare(b.promoter.name));
}

export type Added = { added: TeamMember[]; busy: number; failed: number; network: boolean };

/**
 * One assignment per picked promoter on this stand, for these days: the store's exact name and pin and the stand's
 * name, so each one lands on it. Returns those added, and how many were busy meanwhile or could not be added.
 */
export async function addToStand(store: MapStore, place: string | null, ids: string[], from: string, to: string): Promise<Added> {
  const out: Added = { added: [], busy: 0, failed: 0, network: false };
  for (const promoterId of ids) {
    const r = await api<TeamMember>("/api/teams/assignments", {
      method: "POST",
      body: { promoterId, startsAt: from, endsAt: to, storeName: store.name, location: { lat: store.lat, lng: store.lng }, ...(store.footprint && { footprint: store.footprint }), ...(place && { place }) },
    });
    if (r.ok) out.added.push(r.data);
    else if (r.status === 409) out.busy++;
    else {
      out.failed++;
      out.network ||= Boolean(r.network);
    }
  }
  return out;
}

/** What to tell after adding promoters: how many were added (from which day), and why the others were not. */
export function addedMessages(t: (key: string, values?: Record<string, string | number>) => string, r: Added, place: string, from: string) {
  return {
    notice: r.added.length ? t("map.standTeam.added", { count: r.added.length, place, day: formatDay(from) }) : null,
    error: r.network ? t("errors.network") : r.busy ? t("map.standTeam.someFailed", { count: r.busy }) : r.failed ? t("map.standTeam.notAdded", { count: r.failed }) : null,
  };
}

/** The first day to offer: the map's day, never before today. */
export const firstDay = (day: string, today: string) => (day < today ? today : day);

/**
 * Promoters to put on a stand: the days first (only those free on all of them are listed), then any number of them,
 * those whose skills fit the stand first ("Good fit"), then those working nearby, then by name.
 */
export function PromoterPicker({ id, stand, store, team, today, from, to, onFrom, onTo, picked, onPicked }: {
  id: string;
  stand: TeamStand;
  store: MapStore;
  team: TeamMember[];
  today: string;
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  picked: string[];
  onPicked: (ids: string[]) => void;
}) {
  const t = useTranslations("App.teams");
  const [filter, setFilter] = React.useState("");
  const [result, setResult] = React.useState<{ key: string; list: AvailablePromoter[] | null } | null>(null);
  const datesOk = Boolean(from && to && to >= from && from >= today);
  const query = datesOk ? `from=${from}&to=${to}` : null;

  React.useEffect(() => {
    if (!query) return;
    let stale = false;
    api<AvailablePromoter[]>(`/api/teams/available-promoters?${query}`).then((r) => {
      if (!stale) setResult({ key: query, list: r.ok ? r.data : null });
    });
    return () => {
      stale = true;
    };
  }, [query]);

  const loading = query !== null && result?.key !== query;
  const list = !loading && query ? (result?.list ?? null) : null;
  const topics = React.useMemo(() => standTopics(stand), [stand]);
  const ranked = React.useMemo(() => {
    if (!list) return [];
    return rankCandidates(list, team, store, from)
      .map((p) => ({ ...p, fit: fitSkills(p.skills, topics) }))
      .sort((a, b) => b.fit.length - a.fit.length || (a.km ?? Infinity) - (b.km ?? Infinity) || a.name.localeCompare(b.name));
  }, [list, team, store, from, topics]);
  const needle = filter.trim().toLowerCase();
  const shown = ranked.filter((p) => `${p.name} ${p.skills.join(" ")}`.toLowerCase().includes(needle));
  // Someone picked who is no longer free on the new days is dropped from the selection.
  const pickedOk = picked.filter((p) => !list || list.some((x) => x.id === p));
  const status = !datesOk
    ? t("dialog.pickDates")
    : loading
      ? t("dialog.loading")
      : !list
        ? t("errors.generic")
        : !list.length
          ? t("dialog.none")
          : !shown.length
            ? t("dialog.noMatch")
            : null;

  function toggle(p: string) {
    onPicked(pickedOk.includes(p) ? pickedOk.filter((x) => x !== p) : [...pickedOk, p]);
  }

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${id}-from`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required label={t("dialog.from")} value={from} min={today} onChange={(e) => onFrom(e.target.value)} />
        <Field id={`${id}-to`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required label={t("dialog.to")} value={to} min={from || today} onChange={(e) => onTo(e.target.value)}
          error={from && to && to < from ? t("errors.dates") : undefined} />
      </div>
      {list && list.length > 6 && <Field id={`${id}-filter`} type="search" label={t("dialog.filter")} value={filter} onChange={(e) => setFilter(e.target.value)} autoComplete="off" />}
      <p aria-live="polite" className={cn("text-sm text-muted-foreground", !status && "sr-only")}>{status ?? t("map.standTeam.picked", { count: pickedOk.length })}</p>
      {shown.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="sr-only">{t("dialog.promoters")}</legend>
          {shown.map((p) => {
            const on = pickedOk.includes(p.id);
            return (
              <label
                key={p.id}
                className={cn(
                  "relative flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                  on ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted",
                )}
              >
                <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="sr-only" />
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-muted text-sm font-semibold text-primary">{initials(p.name)}</span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="font-semibold">{p.name}</span>
                  <span className="truncate text-sm text-muted-foreground">{p.skills.length ? p.skills.join(", ") : t("dialog.noSkills")}</span>
                  <span className="flex flex-wrap gap-1.5">
                    {p.fit.length > 0 && <Badge tone="success" icon={<Sparkles />}>{t("map.standTeam.fit", { skills: p.fit.join(", ") })}</Badge>}
                    {p.km !== null && <span className="text-xs text-muted-foreground">{p.km < 0.1 ? t("map.standTeam.here") : t("map.standTeam.near", { km: formatKm(p.km) })}</span>}
                  </span>
                </span>
                {on ? <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden="true" /> : <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              </label>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}

/**
 * Who is on a stand, with what the team knows of each (skills, days, phone while current) and what the PM can change:
 * the days (the first one only before it starts), the stand (another one of this store), or take them off it (a
 * planned assignment is cancelled, an active one ends today). Each change is saved at once. Profiles (name, phone,
 * skills) belong to the promoters and HR, so they are shown, not edited.
 */
export function StandMembers({ members, store, today, onChanged }: { members: TeamMember[]; store: MapStore; today: string; onChanged: (message: string) => void }) {
  const t = useTranslations("App.teams");
  const stands = React.useMemo(() => [...new Set(standsOf(store).map((s) => s.place).filter((p): p is string => Boolean(p)))], [store]);
  if (!members.length) return <p className="rounded-md border border-dashed border-input p-3 text-sm text-muted-foreground">{t("map.standTeam.nobody")}</p>;
  return (
    <ul className="grid gap-2">
      {members.map((m) => <MemberItem key={m.id} member={m} stands={stands} today={today} onChanged={onChanged} />)}
    </ul>
  );
}

function MemberItem({ member: m, stands, today, onChanged }: { member: TeamMember; stands: string[]; today: string; onChanged: (message: string) => void }) {
  const t = useTranslations("App.teams");
  const [mode, setMode] = React.useState<"view" | "edit" | "remove">("view");
  const [from, setFrom] = React.useState(m.startsAt);
  const [to, setTo] = React.useState(m.endsAt);
  const [place, setPlace] = React.useState(m.place ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const started = m.status === "active";
  const name = m.promoter.name;
  const options = m.place && !stands.some((s) => standKey(s) === standKey(m.place)) ? [m.place, ...stands] : stands;
  const changed = from !== m.startsAt || to !== m.endsAt || standKey(place) !== standKey(m.place);

  function open(next: "edit" | "remove") {
    setFrom(m.startsAt);
    setTo(m.endsAt);
    setPlace(m.place ?? "");
    setError(null);
    setMode(next);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!changed) return setMode("view");
    if (to < from) return setError(t("errors.dates"));
    setBusy(true);
    setError(null);
    const body = {
      ...(from !== m.startsAt && { startsAt: from }),
      ...(to !== m.endsAt && { endsAt: to }),
      ...(standKey(place) !== standKey(m.place) && { place: place || null }),
    };
    const r = await api(`/api/teams/assignments/${m.id}`, { method: "PATCH", body });
    setBusy(false);
    if (r.ok) {
      setMode("view");
      onChanged(standKey(place) !== standKey(m.place) ? t("map.standTeam.moved", { name, place: place || t("map.plan.noPlace") }) : t("map.standTeam.changed", { name }));
      return;
    }
    setError(r.network ? t("errors.network") : r.status === 409 ? t("map.standTeam.busy") : r.status === 400 ? t("map.standTeam.badDays") : t("errors.end"));
  }

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await api(`/api/teams/assignments/${m.id}/end`, { method: "PATCH" });
    setBusy(false);
    if (r.ok) {
      setMode("view");
      onChanged(t(started ? "map.standTeam.ended" : "map.standTeam.cancelled", { name }));
      return;
    }
    setError(r.network ? t("errors.network") : t("errors.end"));
  }

  return (
    <li className="grid rounded-md border border-border bg-card">
      <div className="flex items-start gap-3 px-3 py-2.5">
        <span aria-hidden="true" className={cn("grid size-10 shrink-0 place-items-center rounded-pill text-sm font-bold", started ? "bg-success-soft text-success" : "bg-info-soft text-info")}>{initials(name)}</span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold">{name}</span>
            {started ? <Badge tone="success" icon={<CircleCheck />}>{t("status.active")}</Badge> : <Badge tone="info" icon={<CalendarClock />}>{t("status.planned")}</Badge>}
            {!m.promoter.isActive && <Badge tone="danger" icon={<Ban />}>{t("status.inactive")}</Badge>}
          </span>
          <span className="text-sm text-muted-foreground">{t("period", { from: formatDay(m.startsAt), to: formatDay(m.endsAt) })}</span>
          <span className="truncate text-sm text-muted-foreground">{m.promoter.skills.length ? m.promoter.skills.join(", ") : t("dialog.noSkills")}</span>
        </span>
        {m.promoter.phone && (
          <Button asChild variant="ghost" size="icon">
            <a href={`tel:${m.promoter.phone.replace(/\s+/g, "")}`} aria-label={t("call", { name })}><Phone /></a>
          </Button>
        )}
      </div>

      {mode === "view" && (
        <div className="flex flex-wrap gap-2 border-t border-border px-3 py-2">
          <Button size="sm" variant="outline" onClick={() => open("edit")}><Pencil />{t("map.standTeam.change")}<span className="sr-only">: {name}</span></Button>
          <Button size="sm" variant="ghost" onClick={() => open("remove")}><UserMinus />{t("map.standTeam.remove")}<span className="sr-only">: {name}</span></Button>
        </div>
      )}

      {mode === "edit" && (
        <form onSubmit={save} noValidate className="grid gap-3 border-t border-border px-3 py-3">
          <div className="grid grid-cols-2 gap-3">
            <Field id={`m-${m.id}-from`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" label={t("dialog.from")} value={from} min={today} disabled={started}
              hint={started ? t("map.standTeam.startedHint") : undefined} onChange={(e) => setFrom(e.target.value)} />
            <Field id={`m-${m.id}-to`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" label={t("dialog.to")} value={to} min={from > today ? from : today} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`m-${m.id}-place`} className="text-sm font-medium">{t("map.standTeam.stand")}</label>
            <select
              id={`m-${m.id}-place`}
              value={options.find((o) => standKey(o) === standKey(place)) ?? ""}
              onChange={(e) => setPlace(e.target.value)}
              className="h-11 rounded-md border border-input bg-card px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {options.map((o) => <option key={o} value={o}>{o}</option>)}
              <option value="">{t("map.plan.noPlace")}</option>
            </select>
          </div>
          {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || !changed} aria-busy={busy}><Check />{busy ? t("map.cover.saving") : t("map.standTeam.save")}</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMode("view")}>{t("map.plan.cancel")}</Button>
          </div>
        </form>
      )}

      {mode === "remove" && (
        <div role="group" aria-label={t("map.standTeam.confirmRemove", { name })} className="grid gap-2 border-t border-border px-3 py-3">
          <p className="text-sm font-medium">{t("map.standTeam.confirmRemove", { name })}</p>
          <p className="text-sm text-muted-foreground">{t(started ? "map.standTeam.endHint" : "map.standTeam.cancelHint")}</p>
          {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="destructive" disabled={busy} aria-busy={busy} onClick={remove}><UserMinus />{t(started ? "map.standTeam.endYes" : "map.standTeam.cancelYes")}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("view")}>{t("map.plan.cancel")}</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * "Promoters" of a stand, from the store plan or the walk, for any store on the map: who is on it and the changes
 * above, then add one or more promoters for chosen days. A full-screen sheet on phones, a dialog from 640px.
 */
export function StandTeamDialog({ store, stand, team, today, day, onClose }: { store: MapStore; stand: TeamStand; team: TeamMember[]; today: string; day: string; onClose: () => void }) {
  const t = useTranslations("App.teams");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const start = firstDay(day, today);
  const [from, setFrom] = React.useState(start);
  const [to, setTo] = React.useState(shiftDay(start, 6));
  const [picked, setPicked] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  // Those just added show at once, before the page has refreshed (then the team's own rows take over).
  const [fresh, setFresh] = React.useState<TeamMember[]>([]);
  const members = standMembers([...team, ...fresh.filter((f) => !team.some((m) => m.id === f.id))], store, stand.key);
  const name = stand.name ?? t("map.plan.noPlace");

  React.useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  function changed(message: string) {
    setError(null);
    startTransition(() => {
      setNotice(message);
      router.refresh();
    });
  }

  /** Adds the ticked promoters; true when all of them were added. */
  async function add() {
    if (!picked.length) {
      setError(t("errors.pickPromoter"));
      return false;
    }
    setBusy(true);
    setError(null);
    const r = await addToStand(store, stand.name, picked, from, to);
    setBusy(false);
    setPicked([]);
    setFresh((f) => [...f, ...r.added]);
    const m = addedMessages(t, r, name, from);
    setError(m.error);
    if (m.notice) changed(m.notice);
    return !m.error;
  }

  /** Done: promoters still ticked are added first (ticking is choosing), then the dialog closes. */
  async function done() {
    if (picked.length && !(await add())) return;
    dialog.current?.close();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="stand-team-title"
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[90dvh] sm:max-w-xl sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
        <div className="grid gap-1">
          <h2 id="stand-team-title" className="flex items-center gap-2 text-xl font-bold"><MapPin className="size-5 shrink-0 text-pop-strong" aria-hidden="true" />{t("map.standTeam.title", { place: name })}</h2>
          <p className="text-sm text-muted-foreground">{t("map.standTeam.lead", { store: store.name })}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("dialog.close")}><X /></Button>
      </header>

      <div className="relative grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
        <p aria-live="polite" className={cn("text-sm font-medium text-success", !notice && "sr-only")}>{notice}</p>
        <section aria-labelledby="stand-team-now" className="grid gap-2">
          <h3 id="stand-team-now" className="font-semibold">{t("map.standTeam.now", { count: members.length })}</h3>
          <StandMembers members={members} store={store} today={today} onChanged={changed} />
        </section>
        <section aria-labelledby="stand-team-add" className="grid gap-2 border-t border-border pt-4">
          <h3 id="stand-team-add" className="font-semibold">{t("map.standTeam.addTitle")}</h3>
          <p className="text-sm text-muted-foreground">{t("map.standTeam.addLead")}</p>
          <PromoterPicker id="stand-team" stand={stand} store={store} team={team} today={today} from={from} to={to} onFrom={(v) => { setFrom(v); setPicked([]); }} onTo={(v) => { setTo(v); setPicked([]); }} picked={picked} onPicked={setPicked} />
          {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}
        </section>
      </div>

      <footer className="flex flex-wrap gap-2 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:justify-end sm:px-6 sm:pb-5">
        <Button variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={done}>{t(picked.length ? "map.standTeam.addAndClose" : "map.standTeam.done")}</Button>
        <Button className="flex-1 sm:flex-none" disabled={busy || !picked.length} aria-busy={busy} onClick={add}>
          <UserPlus />{busy ? t("dialog.submitting") : t("map.standTeam.addButton", { count: picked.length })}
        </Button>
      </footer>
    </dialog>
  );
}
