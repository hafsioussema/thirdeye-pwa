"use client";

import { Circle, CircleCheck, UserRoundSearch, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { AvailablePromoter, TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { formatDay, initials } from "./format";

/**
 * "Replace" without the map: the hired promoters free from today (or the first day) to the end of the assignment,
 * those with the same skills first; one pick hands them the rest of the mission (`POST .../replace`: same store,
 * stand and hours; the promoter replaced and the new one are both notified).
 */
export function ReplaceDialog({ member: m, today, variant = "outline" }: { member: TeamMember; today: string; variant?: "outline" | "default" }) {
  const t = useTranslations("App.teams.replace");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const from = m.startsAt > today ? m.startsAt : today;
  const [list, setList] = React.useState<AvailablePromoter[] | null>(null);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [state, setState] = React.useState<"idle" | "loading" | "saving" | "failed" | "busy">("idle");
  const [, startTransition] = React.useTransition();

  async function open() {
    dialog.current?.showModal();
    setPicked(null);
    setState("loading");
    const r = await api<AvailablePromoter[]>(`/api/teams/available-promoters?from=${from}&to=${m.endsAt}`);
    const mine = new Set(m.promoter.skills);
    // Same skills first: who can do this stand's job.
    setList(r.ok ? r.data.filter((p) => p.id !== m.promoter.id).sort((a, b) => b.skills.filter((s) => mine.has(s)).length - a.skills.filter((s) => mine.has(s)).length || a.name.localeCompare(b.name)) : []);
    setState(r.ok ? "idle" : "failed");
  }

  async function confirm() {
    if (!picked) return;
    setState("saving");
    const r = await api(`/api/teams/assignments/${m.id}/replace`, { method: "POST", body: { promoterId: picked, from } });
    if (!r.ok) return setState(r.status === 409 ? "busy" : "failed");
    startTransition(() => {
      dialog.current?.close();
      router.refresh();
    });
  }

  const shared = (p: AvailablePromoter) => p.skills.filter((s) => m.promoter.skills.includes(s));
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => void open()}><UserRoundSearch />{t("open")}<span className="sr-only">: {m.promoter.name}</span></Button>
      <dialog
        ref={dialog}
        aria-labelledby={`replace-${m.id}`}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-lg sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
          <div className="grid gap-1">
            <h2 id={`replace-${m.id}`} className="text-xl font-bold">{t("title", { name: m.promoter.name })}</h2>
            <p className="text-sm text-muted-foreground">
              {t("lead", { store: [m.storeName, m.place].filter(Boolean).join(", ") || t("noStore"), from: formatDay(from), to: formatDay(m.endsAt) })}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("close")}><X /></Button>
        </header>
        <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto px-4 py-4 sm:px-6">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {state === "loading" ? t("loading") : list && !list.length ? t("none") : t("pick")}
          </p>
          {list?.map((p) => {
            const on = picked === p.id;
            const fit = shared(p);
            return (
              <label key={p.id} className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", on ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted")}>
                <input type="radio" name={`replace-${m.id}`} value={p.id} checked={on} onChange={() => setPicked(p.id)} className="sr-only" />
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-muted text-sm font-semibold text-primary">{initials(p.name)}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">{p.name}</span>
                  <span className="truncate text-sm text-muted-foreground">{p.skills.join(", ") || t("noSkills")}</span>
                  {fit.length > 0 && <span className="text-xs font-medium text-success">{t("fit", { skills: fit.join(", ") })}</span>}
                </span>
                {on ? <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden="true" /> : <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              </label>
            );
          })}
        </div>
        <footer className="grid gap-2 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          {(state === "failed" || state === "busy") && <p role="alert" className="text-sm font-medium text-danger">{t(state)}</p>}
          <Button className="w-full" onClick={() => void confirm()} disabled={!picked || state === "saving"} aria-busy={state === "saving"}>
            {state === "saving" ? t("saving") : t("confirm")}
          </Button>
        </footer>
      </dialog>
    </>
  );
}
