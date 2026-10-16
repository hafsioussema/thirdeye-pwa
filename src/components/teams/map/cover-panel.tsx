"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { type Candidate, gapAround, rankCandidates } from "@/lib/teams/cover";
import type { MapStore } from "@/lib/teams/map";
import type { AvailablePromoter, TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { formatDay, formatKm, initials } from "../format";

/** Closer than this, the candidate works at this very store (on other days). */
export const SAME_STORE_KM = 0.1;

/**
 * Finding cover from the Team map: a gap (nobody planned) gets a new assignment at the store; an absent or deactivated
 * promoter is replaced for the rest of their period (same store and place). Only promoters free on every day are
 * offered, nearest first, and the map draws a line from where each one works (team-map-view.tsx).
 */
export function CoverPanel({ store, member, day, today, members, onCandidates, onClose, onDone }: {
  store: MapStore;
  /** The promoter to replace; null to fill a gap. */
  member: TeamMember | null;
  day: string;
  today: string;
  members: TeamMember[];
  onCandidates: (list: Candidate[]) => void;
  onClose: () => void;
  /** Saved: the message to announce. */
  onDone: (message: string) => void;
}) {
  const t = useTranslations("App.teams");
  const router = useRouter();
  const gap = React.useMemo(() => gapAround(members, store.key, day, today), [members, store.key, day, today]);
  const [whole, setWhole] = React.useState(true);
  const from = member ? (day < today ? today : day) : whole ? gap.from : day;
  const to = member ? member.endsAt : whole ? gap.to : day;
  const period = (a: string, b: string) => (a === b ? formatDay(a) : t("period", { from: formatDay(a), to: formatDay(b) }));

  const [reload, setReload] = React.useState(0);
  const key = `from=${from}&to=${to}#${reload}`;
  const [result, setResult] = React.useState<{ key: string; list: AvailablePromoter[] | null } | null>(null);
  const [pending, setPending] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();

  React.useEffect(() => {
    let stale = false;
    api<AvailablePromoter[]>(`/api/teams/available-promoters?from=${from}&to=${to}`).then((r) => {
      if (!stale) setResult({ key: `from=${from}&to=${to}#${reload}`, list: r.ok ? r.data : null });
    });
    return () => { stale = true; };
  }, [from, to, reload]);

  const loading = result?.key !== key;
  const failed = !loading && result?.list === null;
  const ranked = React.useMemo(
    () => (!loading && result?.list ? rankCandidates(result.list.filter((p) => p.id !== member?.promoter.id), members, store, day) : []),
    [loading, result, members, store, day, member],
  );
  React.useEffect(() => onCandidates(ranked), [ranked, onCandidates]);

  async function choose(c: Candidate) {
    setPending(c.id);
    setError(null);
    const r = member
      ? await api(`/api/teams/assignments/${member.id}/replace`, { method: "POST", body: { promoterId: c.id, from } })
      : await api("/api/teams/assignments", {
          method: "POST",
          body: { promoterId: c.id, startsAt: from, endsAt: to, storeName: store.name, location: { lat: store.lat, lng: store.lng }, ...(store.footprint && { footprint: store.footprint }) },
        });
    if (r.ok) {
      // Announce, close and refresh in one transition: the store turns covered as the panel goes away.
      startTransition(() => {
        onDone(t("map.cover.done", { name: c.name, store: store.name, period: period(from, to) }));
        router.refresh();
      });
      return;
    }
    setPending(null);
    if (r.status === 409 || r.status === 404) setReload((n) => n + 1); // someone was booked meanwhile: ask again
    setError(r.network ? t("errors.network") : r.status === 409 ? t("errors.conflict") : r.status === 404 ? t("errors.unavailable") : t("errors.generic"));
  }

  return (
    <section aria-labelledby="cover-title" className="grid content-start gap-3">
      <div className="flex items-start gap-2">
        <Button variant="ghost" size="icon" className="-ms-2 shrink-0" onClick={onClose} aria-label={t("map.cover.back")}><ArrowLeft /></Button>
        <div className="grid min-w-0 gap-0.5 pt-1">
          <h2 id="cover-title" className="font-semibold">{member ? t("map.cover.replaceTitle", { name: member.promoter.name }) : t("map.cover.title")}</h2>
          <p className="text-sm text-muted-foreground">{store.name}: {period(from, to)}</p>
        </div>
      </div>

      {!member && gap.from !== gap.to && (
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">{t("map.cover.days")}</legend>
          <div className="flex flex-wrap gap-2">
            {[true, false].map((w) => (
              <label key={String(w)} className={cn("inline-flex min-h-11 cursor-pointer items-center rounded-pill border px-4 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring", whole === w ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card")}>
                <input type="radio" name="cover-days" checked={whole === w} onChange={() => setWhole(w)} className="sr-only" />
                {w ? t("map.cover.whole", { period: period(gap.from, gap.to) }) : t("map.cover.only", { day: formatDay(day) })}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <p aria-live="polite" className="text-sm text-muted-foreground">
        {loading ? t("dialog.loading") : failed ? t("errors.generic") : ranked.length ? t("map.cover.count", { count: ranked.length }) : t("dialog.none")}
      </p>
      {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{error}</p>}

      <ul className="grid gap-2">
        {ranked.map((c) => (
          <li key={c.id} className="flex items-center gap-3 rounded-md border border-border bg-card p-2.5">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-info-soft text-sm font-bold text-info">{initials(c.name)}</span>
            <span className="grid min-w-0 flex-1">
              <span className="truncate font-semibold">{c.name}</span>
              <span className="truncate text-sm text-muted-foreground">
                {c.km === null || !c.from ? t("map.cover.outside") : c.km < SAME_STORE_KM ? t("map.cover.here") : t("map.cover.near", { km: formatKm(c.km), store: c.from.name })}
              </span>
              {c.skills.length > 0 && <span className="truncate text-xs text-muted-foreground">{c.skills.join(", ")}</span>}
            </span>
            <Button variant="outline" size="sm" onClick={() => choose(c)} disabled={pending !== null}>
              {pending === c.id ? t("map.cover.saving") : member ? t("map.cover.replace") : t("map.cover.assign")}
              <span className="sr-only">: {c.name}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
