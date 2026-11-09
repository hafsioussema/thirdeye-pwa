"use client";

import { CloudOff, MapPin, Phone, RefreshCw } from "lucide-react";
import * as React from "react";
import { parseCopy, TEAM_COPY_KEY, type TeamCopy } from "@/lib/teams/offline-copy";

// The PM area is English. This page is shown by the service worker without a network: it holds no data itself.
/** The wording, from messages (App.teams.offlineCopy) at build time; `{name}`-style holes are filled here. */
export type OfflineLabels = {
  banner: string; saved: string; nothing: string; retry: string; today: string; nobody: string; noStore: string;
  call: string; team: string; period: string; late: string; presence: Record<string, string>;
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));
const TONE: Record<string, string> = { present: "text-success", late: "text-warning", missing: "text-danger", reported: "text-warning", absent: "text-danger", due: "text-muted-foreground", upcoming: "text-muted-foreground" };
const when = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const d = (s: string) => short.format(new Date(`${s}T00:00:00Z`));

function subscribe(l: () => void) {
  window.addEventListener("storage", l);
  return () => window.removeEventListener("storage", l);
}
const read = () => {
  try {
    return localStorage.getItem(TEAM_COPY_KEY);
  } catch {
    return null;
  }
};

/** The PM's team and today's missions from the copy kept on the phone, read-only, with "call" links that work offline. */
export function OfflineTeam({ labels: L }: { labels: OfflineLabels }) {
  const raw = React.useSyncExternalStore(subscribe, read, () => null);
  const copy: TeamCopy | null = React.useMemo(() => parseCopy(raw), [raw]);
  return (
    // The PM area is English, the document French: say so, so screen readers read it right.
    <main lang="en" className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-6">
      <div className="grid gap-2 rounded-xl border border-info bg-info-soft p-4 text-info">
        <p className="flex items-center gap-2 font-semibold"><CloudOff className="size-5" aria-hidden="true" />{L.banner}</p>
        <p className="text-sm">{copy ? fill(L.saved, { when: when.format(new Date(copy.at)) }) : L.nothing}</p>
        <button type="button" onClick={() => location.reload()} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-pill border border-info px-4 text-sm font-medium"><RefreshCw className="size-4" aria-hidden="true" />{L.retry}</button>
      </div>
      {copy && (
        <>
          <section aria-labelledby="off-today" className="grid gap-3">
            <h1 id="off-today" className="text-2xl font-bold">{fill(L.today, { day: d(copy.day) })}</h1>
            {copy.today.length === 0 ? <p className="text-muted-foreground">{L.nobody}</p> : (
              <ul className="grid gap-2">
                {copy.today.map((r, i) => (
                  <li key={i} className="grid gap-1 rounded-lg border border-border bg-card p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{r.name}</span>
                      <span className={`text-sm font-medium ${TONE[r.presence] ?? ""}`}>{L.presence[r.presence] ?? r.presence}{r.time ? ` ${r.time}` : ""}{r.presence === "late" ? `, ${fill(L.late, { min: r.lateMin })}` : ""}</span>
                    </div>
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" />{[r.store, r.place].filter(Boolean).join(", ") || L.noStore} · <span className="tabular">{r.shift}</span></p>
                    {r.phone && <a href={`tel:${r.phone.replace(/\s+/g, "")}`} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-pill border border-input px-4 text-sm font-medium"><Phone className="size-4" aria-hidden="true" />{fill(L.call, { name: r.name.split(" ")[0] })}</a>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="off-team" className="grid gap-3">
            <h2 id="off-team" className="text-xl font-semibold">{L.team}</h2>
            <ul className="grid gap-2">
              {copy.team.map((m, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-sm">
                  <span className="grid">
                    <span className="font-semibold">{m.name}</span>
                    <span className="text-muted-foreground">{[m.store, m.place].filter(Boolean).join(", ") || L.noStore} · {fill(L.period, { from: d(m.from), to: d(m.to) })}</span>
                  </span>
                  {m.phone && <a href={`tel:${m.phone.replace(/\s+/g, "")}`} aria-label={fill(L.call, { name: m.name })} className="grid size-11 place-items-center rounded-pill border border-input"><Phone className="size-4" aria-hidden="true" /></a>}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
