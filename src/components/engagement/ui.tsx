"use client";

import { CircleAlert, FlaskConical, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const SESSION_TONE = { draft: "neutral", scheduled: "info", live: "success", paused: "warning", closed: "neutral", archived: "neutral" } as const;
const OFFER_TONE = { draft: "neutral", active: "success", suspended: "warning", archived: "neutral" } as const;
const SURVEY_TONE = { draft: "neutral", published: "success", archived: "neutral" } as const;

export function StatusBadge({ kind, status }: { kind: "session" | "offer" | "survey"; status: string }) {
  const t = useTranslations("Engagement.status");
  const tone = ({ session: SESSION_TONE, offer: OFFER_TONE, survey: SURVEY_TONE }[kind] as Record<string, "neutral" | "info" | "success" | "warning">)[status] ?? "neutral";
  // The word carries the meaning; colour only reinforces it.
  return <Badge tone={tone}>{t(`${kind}.${status}`)}</Badge>;
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="grid content-between gap-1 rounded-lg border border-border bg-card p-3 sm:p-4">
      <dt className="text-sm leading-5 text-muted-foreground">{label}</dt>
      <dd className="tabular text-xl font-bold sm:text-2xl">{value}</dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

export function Empty({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
      <span className="grid size-12 place-items-center rounded-pill bg-muted"><Icon className="size-6" aria-hidden="true" /></span>
      <h2 className="text-xl font-semibold">{title}</h2>
      {text && <p className="max-w-[52ch] text-muted-foreground">{text}</p>}
      {action}
    </div>
  );
}

/** Synthetic data must never pass for real results. */
export function DemoBanner({ className }: { className?: string }) {
  const t = useTranslations("Engagement");
  return (
    <p role="note" className={cn("flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft p-3 text-sm font-medium text-warning", className)}>
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("demo")}
    </p>
  );
}

export function ErrorText({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="flex items-start gap-2 text-sm font-medium text-danger"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{children}</p>;
}

export function Section({ title, lead, action, children, id }: { title: string; lead?: string; action?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id ? `${id}-title` : undefined} className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="grid gap-0.5">
          <h2 id={id ? `${id}-title` : undefined} className="text-lg font-semibold">{title}</h2>
          {lead && <p className="max-w-[60ch] text-sm text-muted-foreground">{lead}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Maps an API error to a message key: known business codes get their own sentence, the rest a generic one. */
export function useApiError() {
  const t = useTranslations("Engagement.errors");
  return React.useCallback((r: { status: number; data: unknown; network?: boolean }) => {
    if (r.network) return t("network");
    const code = (r.data as { code?: string } | null)?.code;
    if (code && t.has(code)) return t(code);
    if (r.status === 429) return t("RATE_LIMITED");
    if (r.status === 403) return t("forbidden");
    if (r.status === 404) return t("notFound");
    if (r.status === 400 || r.status === 422) {
      const m = (r.data as { message?: string | string[] } | null)?.message;
      return Array.isArray(m) ? m.slice(0, 3).join(" · ") : typeof m === "string" ? m : t("invalid");
    }
    return t("generic");
  }, [t]);
}
