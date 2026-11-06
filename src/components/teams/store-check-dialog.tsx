"use client";

import { ClipboardCheck, ClipboardPen, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { CheckableStore } from "@/lib/teams/inspections";
import { cn } from "@/lib/utils";
import { NO_CHECKS, StandChecklist, type StandState, tally, toStandBody } from "./map/walk/checklist";

/**
 * "Check the stand" without the 3D walk: the same four items and note per stand, the same visit saved through
 * `POST /api/teams/inspections` (so Reports, the promoters' feedback and the walk all see it). A full-screen sheet on
 * phones. Opened on one store (and stand) from Today's missions, or with a store picker from Reports.
 */
export function StoreCheckDialog({ stores, storeKey, standKey, label, variant = "outline", size = "sm" }: {
  stores: CheckableStore[];
  storeKey?: string;
  standKey?: string;
  label: string;
  variant?: "outline" | "default" | "pop" | "ghost";
  size?: "sm" | "default";
}) {
  const t = useTranslations("App.teams.storeCheck");
  const tc = useTranslations("App.teams.map.walk.check");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [key, setKey] = React.useState(storeKey ?? stores[0]?.key ?? "");
  const store = stores.find((s) => s.key === key) ?? null;
  // Saved today already (walk or form): the stand's items, the note, and each promoter's "there and in uniform".
  const initial = React.useCallback(
    (s: CheckableStore | null) =>
      Object.fromEntries((s?.stands ?? []).map((st) => [st.key, { checks: st.checks, note: st.note, people: Object.fromEntries(st.promoters.map((p) => [p.id, p.check])) }])) as Record<string, StandState>,
    [],
  );
  const [checks, setChecks] = React.useState<Record<string, StandState>>(() => initial(store));
  const [state, setState] = React.useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [, startTransition] = React.useTransition();

  function open() {
    setChecks(initial(store));
    setState("idle");
    dialog.current?.showModal();
    // The stand the PM came from first.
    if (standKey) requestAnimationFrame(() => document.getElementById(`store-check-${standKey || "none"}`)?.scrollIntoView({ block: "start" }));
  }

  function pick(next: string) {
    setKey(next);
    setChecks(initial(stores.find((s) => s.key === next) ?? null));
    setState("idle");
  }

  const total = store ? store.stands.reduce((n, st) => ({ checked: n.checked + (tally(checks[st.key]).checked ? 1 : 0), issues: n.issues + tally(checks[st.key]).issues }), { checked: 0, issues: 0 }) : { checked: 0, issues: 0 };

  async function save() {
    if (!store) return;
    setState("saving");
    const r = await api("/api/teams/inspections", {
      method: "POST",
      body: {
        storeName: store.name,
        location: store.location,
        stands: store.stands.map((st) => ({ place: st.place, ...toStandBody(checks[st.key]) })),
      },
    });
    setState(r.ok ? "saved" : "failed");
    if (r.ok) startTransition(() => router.refresh());
  }

  if (!stores.length) return null;
  return (
    <>
      <Button variant={variant} size={size} onClick={open}><ClipboardPen />{label}</Button>
      <dialog
        ref={dialog}
        aria-labelledby="store-check-title"
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[88dvh] sm:max-w-2xl sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
          <div className="grid gap-1">
            <h2 id="store-check-title" className="text-xl font-bold">{t("title")}</h2>
            <p className="text-sm text-muted-foreground">{t("lead")}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("close")}><X /></Button>
        </header>

        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-4 sm:px-6">
          {stores.length > 1 && (
            <div className="grid gap-1.5">
              <label htmlFor="store-check-store" className="text-sm font-medium">{t("store")}</label>
              <select id="store-check-store" value={key} onChange={(e) => pick(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-base">
                {stores.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
              </select>
            </div>
          )}
          {store?.saved && <p className="rounded-md bg-info-soft px-3 py-2 text-sm text-info">{t("resume")}</p>}
          {store?.stands.map((st) => {
            const x = tally(checks[st.key]);
            return (
              <section key={st.key} id={`store-check-${st.key || "none"}`} aria-labelledby={`store-check-h-${st.key || "none"}`} className={cn("grid scroll-mt-2 gap-3 rounded-lg border p-3", standKey === st.key ? "border-primary" : "border-border")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="grid gap-0.5">
                    <h3 id={`store-check-h-${st.key || "none"}`} className="font-semibold">{st.place ?? t("noPlace")}</h3>
                    <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Users className="size-4 shrink-0" aria-hidden="true" />{st.promoters.length ? st.promoters.map((p) => p.name).join(", ") : t("nobody")}</p>
                  </div>
                  {x.checked > 0 && (
                    <span className={cn("rounded-pill px-2.5 py-0.5 text-xs font-semibold", x.issues ? "bg-warning-soft text-warning" : "bg-success-soft text-success")}>
                      {x.issues ? tc("issuesTag", { count: x.issues }) : tc("checkedTag")}
                    </span>
                  )}
                </div>
                <StandChecklist
                  id={`form-${st.key || "none"}`}
                  people={st.promoters}
                  value={checks[st.key] ?? { checks: NO_CHECKS, note: "" }}
                  onChange={(v) => { setChecks({ ...checks, [st.key]: v }); setState("idle"); }}
                />
              </section>
            );
          })}
        </div>

        <footer className="grid gap-2 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          <p role="status" aria-live="polite" className={cn("text-sm", state === "failed" ? "font-medium text-danger" : "text-muted-foreground")}>
            {state === "saved" ? t("saved") : state === "failed" ? t("failed") : t("summary", { checked: total.checked, count: store?.stands.length ?? 0, issues: total.issues })}
          </p>
          <Button className="w-full" onClick={save} disabled={!store || total.checked === 0 || state === "saving"} aria-busy={state === "saving"}>
            <ClipboardCheck />{state === "saving" ? t("saving") : store?.saved ? t("update") : t("save")}
          </Button>
        </footer>
      </dialog>
    </>
  );
}
