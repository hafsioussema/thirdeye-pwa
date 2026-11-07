"use client";

import { ArrowRightLeft, Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import type { Swap } from "@/lib/teams/schemas";

const dayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fmt = (day: string) => dayShort.format(new Date(`${day}T00:00:00Z`));
const ERRORS = ["ASSIGNMENT_CONFLICT", "PROMOTER_UNAVAILABLE", "ALREADY_CHECKED_IN", "DAY_OVER", "MISSION_CHANGED", "NOT_WAITING", "EXPIRED"];

/** Day swaps the colleague accepted, for the PM to approve or refuse (Week planner). Nothing shown when none waits. */
export function SwapRequests({ waiting }: { waiting: Swap[] }) {
  const t = useTranslations("App.teams.swaps");
  const router = useRouter();
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  if (!waiting.length) return null;

  async function decide(s: Swap, approve: boolean) {
    setPending(s.id);
    const r = await api(`/api/teams/swaps/${s.id}/decision`, { method: "PATCH", body: { approve } });
    setPending(null);
    if (!r.ok) {
      const code = (r.data as { code?: string } | null)?.code;
      return setErrors((e) => ({ ...e, [s.id]: code && ERRORS.includes(code) ? t(`errors.${code}`) : t("errors.error") }));
    }
    startTransition(() => router.refresh());
  }

  return (
    <section id="swaps" aria-labelledby="swaps-title" className="grid scroll-mt-20 gap-3">
      <div className="grid gap-1">
        <h2 id="swaps-title" className="flex items-center gap-2 text-lg font-semibold"><ArrowRightLeft className="size-5 text-primary" aria-hidden="true" />{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {waiting.map((s) => {
          const names = { day: fmt(s.day), from: s.from.name, to: s.to.name };
          return (
            <li key={s.id}>
              <Card className="grid gap-2 p-4">
                <p className="font-medium">{t("line", names)}</p>
                <p className="text-sm text-muted-foreground">{t("where", { where: [s.storeName, s.place].filter(Boolean).join(", ") || "-", from: s.shift.from, to: s.shift.to })}</p>
                {s.note && <p className="text-sm text-muted-foreground">&quot;{s.note}&quot;</p>}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={pending === s.id} onClick={() => void decide(s, true)} aria-label={t("approveFor", names)}><Check />{t("approve")}</Button>
                  <Button size="sm" variant="outline" disabled={pending === s.id} onClick={() => void decide(s, false)} aria-label={t("refuseFor", names)}><X />{t("refuse")}</Button>
                </div>
                {errors[s.id] && <p role="alert" className="text-sm font-medium text-danger">{errors[s.id]}</p>}
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
