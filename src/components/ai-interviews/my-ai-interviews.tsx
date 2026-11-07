"use client";

import { Video } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { CandidateAiInterview } from "@/lib/ai-interviews/schemas";

/** On "Mes candidatures": the recorded interviews a project manager asked for, with a button to take them. */
export function MyAiInterviews() {
  const t = useTranslations("aiInterview.mine");
  const locale = useLocale();
  const [items, setItems] = React.useState<CandidateAiInterview[]>([]);

  React.useEffect(() => {
    void api<{ items: CandidateAiInterview[] }>("/api/ai-interviews/me").then((r) => r.ok && r.data && setItems(r.data.items));
  }, []);

  if (!items.length) return null;
  return (
    <section aria-labelledby="ai-interviews-title" className="mb-6 grid gap-3">
      <h2 id="ai-interviews-title" className="text-lg font-bold">{t("title")}</h2>
      {items.map((i) => {
        const open = i.status === "INVITED" || i.status === "IN_PROGRESS";
        return (
          <div key={i.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 ${open ? "border-info" : "border-border"}`}>
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-pill bg-info-soft text-info"><Video aria-hidden="true" /></span>
              <div className="min-w-0">
                <p className="font-semibold">{i.offerTitle ?? t("mission")}</p>
                <p className="text-sm text-muted-foreground">
                  {open
                    ? t("before", { date: new Date(i.expiresAt).toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }), count: i.questionCount })
                    : t(`status.${i.status}`)}
                </p>
              </div>
            </div>
            {open ? (
              <Button asChild><Link href={`/app/entretien-ia/${i.id}`}>{i.status === "IN_PROGRESS" ? t("resume") : t("take")}</Link></Button>
            ) : (
              <Badge tone={i.status === "ANALYZED" ? "success" : "neutral"}>{t(`status.${i.status}`)}</Badge>
            )}
          </div>
        );
      })}
    </section>
  );
}
