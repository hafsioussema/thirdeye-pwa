"use client";

import { ArrowLeft, Check, CircleDashed, Crosshair, Footprints, MapPin, Paintbrush, Plus, RotateCcw, Trash2, TriangleAlert, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { MapStore } from "@/lib/teams/map";
import type { FloorSpot, TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { formatDay } from "../format";
import type { Problem } from "./placement";
import { type Stand, standsOf } from "./store-floor";
import { RemoveStore } from "./remove-store";
import { ScanPanel } from "./scan-panel";
import { inCatalog, type StandDraft, StandEditor } from "./stand-editor";
import { addedMessages, StandTeamDialog, standMembers, type TeamStand } from "./stand-team";
import { DirectionsLink, MemberRow, StoreCount } from "./store-list";

/**
 * The store plan's list: every stand of the store and who works on it that day, in the same order as on the plan.
 * It is the accessible equivalent of the plan (README 6.4); picking a stand here or on the plan highlights it in both.
 * "Place on the plan" (S4-7): the map shows a pin in its middle, the PM moves the map under it (drag, tap, arrow keys)
 * and confirms; every promoter on that stand then finds it there.
 * In a store of the shared catalog, stands are also added from ready-made models (stand-editor.tsx) and branded: name,
 * slogan, colours, logo; the promoters whose place has a stand's name stand on it.
 */
export function StorePlanPanel({ store, team, today, day, live, dayName, stand, onStand, placing, onPlacing, placement, onReplace, onEnter, onClose }: {
  store: MapStore;
  /** The caller's whole team (a stand's promoters on every day, who works nearby). */
  team: TeamMember[];
  today: string;
  /** The map's day. */
  day: string;
  live: boolean;
  dayName: string;
  stand: string | null;
  onStand: (key: string) => void;
  /** The stand being placed (its key), or null. */
  placing: string | null;
  onPlacing: (key: string | null) => void;
  /** Where the stand being placed goes: the pin's spot, or the nearest free one and why (placement.ts); null when the store has no free spot near the pin. */
  placement: { spot: FloorSpot; problem: Problem | null } | null;
  onReplace: (member: TeamMember) => void;
  /** Walk in the store, at eye height (walk/store-walk.tsx). */
  onEnter: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("App.teams");
  const router = useRouter();
  const stands = React.useMemo(() => standsOf(store), [store]);
  const refs = React.useRef(new Map<string, HTMLLIElement>());
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<StandDraft | null>(null);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [staffing, setStaffing] = React.useState<TeamStand | null>(null);
  // The store as the stand editor needs it: in the shared catalog (added on the fly the first time).
  const [editing, setEditing] = React.useState<MapStore | null>(null);

  /** Opens the stand editor; a store not in the shared catalog yet is added to it first. */
  async function openEditor(next: StandDraft) {
    setNotice(null);
    setError(null);
    if (store.catalog) {
      setEditing(store);
      return setDraft(next);
    }
    setSaving(true);
    const s = await inCatalog(store);
    setSaving(false);
    if (!s) return setError(t("map.stands.catalogFailed"));
    setEditing(s);
    setDraft(next);
    startTransition(() => router.refresh());
  }
  const [, startTransition] = React.useTransition();
  const catalogId = store.catalog?.id ?? null;
  const target = stands.find((s) => s.key === placing) ?? null;
  const name = (s: Pick<Stand, "place">) => s.place ?? t("map.plan.noPlace");

  // A stand tapped on the plan: bring its row into view inside the panel (never scroll the page away from the map).
  React.useEffect(() => {
    const item = stand ? refs.current.get(stand) : undefined;
    const box = item?.closest<HTMLElement>("[data-plan-scroll]");
    if (!item || !box || box.scrollHeight <= box.clientHeight) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: item.offsetTop - box.offsetTop - 8, behavior: smooth ? "smooth" : "auto" });
  }, [stand]);

  async function save(s: Pick<Stand, "id" | "place" | "config">, spot: FloorSpot | null) {
    setSaving(true);
    setError(null);
    // A stand made from a model keeps its own spot; the others are placed through one of their assignments.
    const r = s.config && catalogId
      ? await api(`/api/stores/${catalogId}/stands/${s.config.id}`, { method: "PATCH", body: { spot } })
      : await api(`/api/teams/assignments/${s.id}/spot`, { method: "PATCH", body: { spot } });
    setSaving(false);
    if (r.ok) {
      startTransition(() => {
        setNotice(t(spot ? "map.plan.placed" : "map.plan.resetDone", { place: name(s) }));
        onPlacing(null);
        router.refresh();
      });
      return;
    }
    setError(r.network ? t("errors.network") : r.status === 404 || r.status === 409 ? t("map.plan.gone") : t("errors.generic"));
  }

  async function remove(s: Omit<Stand, "at">) {
    if (!s.config || !catalogId) return;
    setSaving(true);
    setError(null);
    const r = await api(`/api/stores/${catalogId}/stands/${s.config.id}`, { method: "DELETE" });
    setSaving(false);
    setRemoving(null);
    if (r.ok) {
      startTransition(() => {
        setNotice(t("map.stands.removed", { name: name(s) }));
        router.refresh();
      });
      return;
    }
    setError(r.network ? t("errors.network") : r.status === 404 ? t("map.plan.gone") : t("errors.generic"));
  }

  return (
    <section aria-labelledby="plan-title" className="grid content-start gap-3">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onClose} aria-label={t("map.plan.back")} className="-ms-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="grid min-w-0 flex-1 gap-1 pt-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="plan-title" className="truncate font-semibold">{t("map.plan.title", { store: store.name })}</h2>
            <StoreCount store={store} live={live} />
          </div>
          <p className="text-sm text-muted-foreground">{t("map.plan.lead", { day: dayName, count: stands.length })}</p>
        </div>
      </div>

      {!target && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={onEnter}>
            <Footprints />{t("map.walk.enter")}<span className="sr-only">: {store.name}</span>
          </Button>
          <Button variant="outline" disabled={saving} onClick={() => openEditor({ stand: null })}>
            <Plus />{t("map.stands.add")}
          </Button>
        </div>
      )}
      {!target && <RemoveStore store={store} onRemoved={onClose} />}

      <p aria-live="polite" className={cn("text-sm font-medium text-success", !notice && "sr-only")}>{notice}</p>
      {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}

      {target ? (
        // Placing a stand: the pin in the middle of the map is the new spot.
        <div className="grid gap-3 rounded-md border-2 border-primary bg-card p-3">
          <p className="font-semibold">{t("map.plan.placingTitle", { place: name(target) })}</p>
          <p className="text-sm text-muted-foreground">{t("map.plan.placingHint")}</p>
          {/* Never anywhere: a spot a stand can't take moves to the nearest free one (dashed ring), and says why. */}
          <p aria-live="polite" className={cn("flex items-start gap-2 text-sm font-medium", !placement ? "text-danger" : placement.problem ? "text-warning" : "text-success")}>
            {!placement || placement.problem ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <Crosshair className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
            {!placement
              ? t("map.plan.noRoom")
              : !placement.problem
                ? t("map.plan.fits")
                : placement.problem.reason === "stand"
                  ? t("map.plan.tooClose", { place: placement.problem.near ?? t("map.plan.noPlace") })
                  : placement.problem.reason === "entrance"
                    ? t("map.plan.entrance")
                    : t("map.plan.wall")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!placement || saving} onClick={() => placement && save(target, placement.spot)}>
              <Check />{saving ? t("map.cover.saving") : t(placement?.problem ? "map.plan.confirmSnapped" : "map.plan.confirm")}
            </Button>
            <Button size="sm" variant="outline" disabled={saving} onClick={() => { setError(null); onPlacing(null); }}>{t("map.plan.cancel")}</Button>
          </div>
        </div>
      ) : stands.length === 0 ? (
        <p className="rounded-md border border-dashed border-input p-4 text-sm text-muted-foreground">{t("map.stands.noStands")}</p>
      ) : (
        <ul className="grid gap-2">
          {stands.map((s) => {
            const picked = s.key === stand;
            return (
              <li
                key={s.key}
                ref={(el) => { if (el) refs.current.set(s.key, el); else refs.current.delete(s.key); }}
                className={cn("grid rounded-md border bg-card", picked ? "border-primary ring-1 ring-primary" : "border-border", !s.members.length && "border-dashed")}
              >
                <button
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onStand(s.key)}
                  className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <MapPin className={cn("size-4 shrink-0", s.members.length ? "text-pop-strong" : "text-muted-foreground")} aria-hidden="true" />
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate font-semibold">{name(s)}</span>
                    {s.config && (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {/* The brand's colours, as they are: data, not theme. Decorative, the model name says what it is. */}
                        <span aria-hidden="true" className="flex shrink-0">
                          <span className="size-3 rounded-full border border-border" style={{ background: s.config.primary }} />
                          <span className="-ms-1 size-3 rounded-full border border-border" style={{ background: s.config.accent }} />
                        </span>
                        {t("map.stands.model", { template: t(`map.stands.templates.${s.config.template}.name`) })}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground">{t(s.spot ? "map.plan.placedTag" : "map.plan.autoTag")}</span>
                </button>
                {s.members.length > 0 ? (
                  <ul className="divide-y divide-border border-t border-border px-3">
                    {s.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => onReplace(m)} />)}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 border-t border-dashed border-input px-3 py-2 text-sm text-muted-foreground">
                    <CircleDashed className="size-4 shrink-0" aria-hidden="true" />
                    {/* Nobody that day, but someone booked later: say who and when, rather than an empty stand. */}
                    {(() => {
                      const next = standMembers(team, store, s.key).find((m) => m.startsAt > day);
                      return next ? t("map.plan.next", { name: next.promoter.name, day: formatDay(next.startsAt) }) : t("map.plan.nobody");
                    })()}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 border-t border-border px-3 py-2">
                  <Button size="sm" variant="outline" onClick={() => { setNotice(null); setError(null); onPlacing(s.key); }}>
                    <Crosshair />{t(s.spot ? "map.plan.move" : "map.plan.place")}<span className="sr-only">: {name(s)}</span>
                  </Button>
                  {s.spot && (
                    <Button size="sm" variant="ghost" disabled={saving} onClick={() => save(s, null)}>
                      <RotateCcw />{t("map.plan.reset")}<span className="sr-only">: {name(s)}</span>
                    </Button>
                  )}
                  {(s.config || s.key) && (
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => openEditor(s.config ? { stand: s.config } : { stand: null, name: s.place ?? "", spot: s.spot })}>
                      <Paintbrush />{t(s.config ? "map.stands.customize" : "map.stands.brand")}<span className="sr-only">: {name(s)}</span>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => { setNotice(null); setError(null); setStaffing({ key: s.key, name: s.place, template: s.config?.template ?? null, tagline: s.config?.tagline ?? null }); }}>
                    <Users />{t("map.standTeam.open")}<span className="sr-only">: {name(s)}</span>
                  </Button>
                  {s.config && removing !== s.key && (
                    <Button size="sm" variant="ghost" disabled={saving} onClick={() => setRemoving(s.key)}>
                      <Trash2 />{t("map.stands.remove")}<span className="sr-only">: {name(s)}</span>
                    </Button>
                  )}
                </div>
                {s.config && removing === s.key && (
                  <div role="group" aria-label={t("map.stands.confirmRemove", { name: name(s) })} className="grid gap-2 border-t border-border px-3 py-2">
                    <p className="text-sm font-medium">{t("map.stands.confirmRemove", { name: name(s) })}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="destructive" disabled={saving} aria-busy={saving} onClick={() => remove(s)}>
                        <Trash2 />{t("map.stands.removeYes")}
                      </Button>
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => setRemoving(null)}>{t("map.stands.cancel")}</Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!target && <p className="text-xs text-muted-foreground">{t("map.plan.estimated")}</p>}
      {!target && <ScanPanel store={store} />}
      {draft && editing?.catalog && (
        <StandEditor
          store={editing}
          team={team}
          today={today}
          day={day}
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={(saved, key, added) => {
            const standName = saved.stands.find((x) => x.key === key)?.name ?? "";
            // A brand new stand is placed from its name: the pin opens on it at once, to put it where it really is.
            const isNew = !draft.stand && !draft.spot && !draft.name;
            const team = added && addedMessages(t, added, standName, added.added[0]?.startsAt ?? day);
            if (team?.error) setError(team.error);
            startTransition(() => {
              setNotice(team?.notice ? `${t("map.stands.saved", { name: standName })} ${team.notice}` : t("map.stands.saved", { name: standName }));
              router.refresh();
              if (isNew) onPlacing(key);
              else onStand(key);
            });
          }}
        />
      )}
      {!target && <DirectionsLink store={store} />}
      {staffing && <StandTeamDialog store={store} stand={staffing} team={team} today={today} day={day} onClose={() => { setStaffing(null); }} />}
    </section>
  );
}
