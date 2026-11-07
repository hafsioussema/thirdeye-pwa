"use client";

import { CalendarClock, ExternalLink, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatInterviewDate } from "@/components/interviews/hr-interview-panel";
import type { PublicInterview } from "@/lib/interviews/schemas";

/**
 * For a project manager applicant on /profil (their page until HR hires them): the online interview HR scheduled,
 * with the meeting link. Dates are written in the browser's time zone, hence a client component.
 */
export function MyInterviewCard({ interviews }: { interviews: PublicInterview[] }) {
  const t = useTranslations("App.interviews.mine");
  const locale = useLocale();
  if (!interviews.length) return null;

  return (
    <section aria-labelledby="my-interview-title" className="grid w-full max-w-xl gap-4 rounded-lg border border-info bg-card p-5 shadow-[var(--shadow-float)]">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-pill bg-info-soft text-info"><Video aria-hidden="true" /></span>
        <div>
          <h2 id="my-interview-title" className="text-lg font-bold">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("lead")}</p>
        </div>
      </div>
      {interviews.map((i) => (
        <div key={i.id} className="grid gap-3 border-t border-border pt-4">
          <p className="flex items-start gap-2 font-semibold first-letter:uppercase">
            <CalendarClock className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
            <span className="first-letter:uppercase">{formatInterviewDate(i.scheduledAt, locale)} · {t("minutes", { count: i.durationMinutes })}</span>
          </p>
          {i.hrName && <p className="text-sm text-muted-foreground">{t("with", { name: i.hrName })}</p>}
          {i.note && <p className="rounded-md bg-muted px-4 py-3 text-sm">{i.note}</p>}
          <Button asChild className="w-full sm:w-auto sm:justify-self-start">
            <a href={i.meetUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />{t("join")}</a>
          </Button>
          <p className="break-all text-xs text-muted-foreground">{t("linkLabel")} <a href={i.meetUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">{i.meetUrl}</a></p>
        </div>
      ))}
    </section>
  );
}
