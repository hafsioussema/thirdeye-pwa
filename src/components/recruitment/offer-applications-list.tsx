"use client";

import { CheckCircle2, ChevronDown, ChevronUp, CircleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { AiInterviewBadge, AiInterviewPanel } from "@/components/ai-interviews/ai-interview-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { OwnerAiInterview } from "@/lib/ai-interviews/schemas";

type Application = {
  id: string;
  applicantId: string;
  status: string;
  score: number;
  scoreBreakdown: Array<{
    criterion: string;
    weight: number;
    value: number;
    contribution: number;
  }>;
  appliedAt: string;
  decidedAt: string | null;
  applicant: {
    id: string;
    name: string | null;
    email: string | null;
    phone: string | null;
    headline: string | null;
    city: string | null;
    careerLevel: string;
    skills: string[];
  };
};

type Offer = {
  id: string;
  title: string;
  headcount: number;
  filledCount: number;
  status: string;
};

function formatDate(iso: string, locale: string): string {
  const dateLocale = locale === "en" ? "en-GB" : "fr-FR";
  return new Date(iso).toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" });
}

function getStatusColor(status: string): string {
  switch (status) {
    case "APPLIED":
      return "bg-info-soft text-info";
    case "SHORTLISTED":
      return "bg-warning-soft text-warning";
    case "ACCEPTED":
      return "bg-success-soft text-success";
    case "REJECTED":
      return "bg-danger-soft text-danger";
    case "WITHDRAWN":
      return "bg-muted text-muted-foreground";
    default:
      return "bg-muted text-foreground";
  }
}

type ApplicationCardProps = {
  application: Application;
  onShortlist: (id: string) => Promise<void>;
  onAccept: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  processing: boolean;
  t: ReturnType<typeof useTranslations<"recruitment.applications">>;
  locale: string;
  /** The latest recorded interview with AI questions for this application, if any. */
  aiInterview: OwnerAiInterview | null;
  onAiInterviewChanged: () => void;
};

function ApplicationCard({ application, onShortlist, onAccept, onReject, processing, t, locale, aiInterview, onAiInterviewChanged }: ApplicationCardProps) {
  const [expanded, setExpanded] = React.useState(false);

  const canShortlist = application.status === "APPLIED";
  const canAccept = application.status === "APPLIED" || application.status === "SHORTLISTED";
  const canReject = application.status === "APPLIED" || application.status === "SHORTLISTED";

  async function handleShortlist() {
    await onShortlist(application.id);
  }

  // Accept and reject ask first, in the middle of the screen (not the browser's own confirm box at the top).
  const [confirming, setConfirming] = React.useState<"accept" | "reject" | null>(null);

  async function confirmAction() {
    const action = confirming;
    setConfirming(null);
    if (action === "accept") await onAccept(application.id);
    if (action === "reject") await onReject(application.id);
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      {confirming && (
        <CenteredNotice
          tone={confirming === "accept" ? "success" : "danger"}
          message={t(confirming === "accept" ? "offerApplications.confirmAccept" : "offerApplications.confirmReject")}
          okLabel={t(`offerApplications.actions.${confirming}`)}
          onClose={confirmAction}
          cancelLabel={t("offerApplications.cancel")}
          onCancel={() => setConfirming(null)}
        />
      )}
      <button type="button" onClick={() => setExpanded(!expanded)} className="w-full p-5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1">
            <h3 className="mb-1 text-lg font-semibold">{application.applicant.name || "Sans nom"}</h3>
            <p className="text-sm text-muted-foreground">
              {application.applicant.headline || application.applicant.city || "—"}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Badge className={getStatusColor(application.status)}>{t(`status.${application.status}`)}</Badge>
            {aiInterview && <AiInterviewBadge interview={aiInterview} />}
            <div className="rounded-md bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
              {application.score.toFixed(1)}/100
            </div>
            {expanded ? <ChevronUp className="size-5 text-muted-foreground" /> : <ChevronDown className="size-5 text-muted-foreground" />}
          </div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-border px-5 pb-5 pt-4">
          <div className="mb-4 grid gap-3 text-sm">
            <div>
              <span className="font-semibold">{t("offerApplications.level")}:</span> {t(`levels.${application.applicant.careerLevel}`)}
            </div>
            {application.applicant.email && (
              <div>
                <span className="font-semibold">{t("offerApplications.email")}:</span>{" "}
                <a href={`mailto:${application.applicant.email}`} className="text-primary hover:underline">
                  {application.applicant.email}
                </a>
              </div>
            )}
            {application.applicant.phone && (
              <div>
                <span className="font-semibold">{t("offerApplications.phone")}:</span>{" "}
                <a href={`tel:${application.applicant.phone}`} className="text-primary hover:underline">
                  {application.applicant.phone}
                </a>
              </div>
            )}
            <div>
              <span className="font-semibold">{t("offerApplications.appliedAt")}:</span> {formatDate(application.appliedAt, locale)}
            </div>
            <div>
              <span className="font-semibold">{t("offerApplications.city")}:</span> {application.applicant.city || "—"}
            </div>
            <div>
              <span className="font-semibold">{t("offerApplications.skills")}:</span>{" "}
              {application.applicant.skills.length > 0 ? application.applicant.skills.join(", ") : "—"}
            </div>
            {application.decidedAt && (
              <div>
                <span className="font-semibold">{t("offerApplications.decidedAt")}:</span> {formatDate(application.decidedAt, locale)}
              </div>
            )}
          </div>

          <div className="mb-4">
            <p className="mb-2 text-sm font-semibold">{t("offerApplications.scoreBreakdown")}:</p>
            <div className="grid gap-2 text-sm">
              {application.scoreBreakdown.map((item) => (
                <div key={item.criterion} className="flex justify-between">
                  <span className="text-muted-foreground">
                    {t(`criteria.${item.criterion}`)} ({(item.weight * 100).toFixed(0)}%)
                  </span>
                  <span className="font-mono">
                    {item.value.toFixed(1)} → +{item.contribution.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mb-4">
            <AiInterviewPanel applicationId={application.id} applicationStatus={application.status} interview={aiInterview} onChanged={onAiInterviewChanged} />
          </div>

          <div className="flex flex-wrap gap-3">
            {canShortlist && (
              <Button onClick={handleShortlist} disabled={processing} variant="outline">
                {t("offerApplications.actions.shortlist")}
              </Button>
            )}
            {canAccept && (
              <Button onClick={() => setConfirming("accept")} disabled={processing} className="bg-success hover:bg-success/90">
                {t("offerApplications.actions.accept")}
              </Button>
            )}
            {canReject && (
              <Button onClick={() => setConfirming("reject")} disabled={processing} variant="outline" className="text-danger hover:bg-danger-soft">
                {t("offerApplications.actions.reject")}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type OfferApplicationsListProps = {
  offerId: string;
};

export function OfferApplicationsList({ offerId }: OfferApplicationsListProps) {
  const t = useTranslations("recruitment.applications");
  const locale = useLocale();
  const [applications, setApplications] = React.useState<Application[]>([]);
  const [offer, setOffer] = React.useState<Offer | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [processing, setProcessing] = React.useState(false);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);
  const [aiInterviews, setAiInterviews] = React.useState<OwnerAiInterview[]>([]);

  // Recorded interviews of this offer, newest first: the first one found per application is the current one.
  const loadAiInterviews = React.useCallback(async () => {
    const r = await api<{ items: OwnerAiInterview[] }>(`/api/ai-interviews?offerId=${offerId}`);
    if (r.ok && r.data) setAiInterviews(r.data.items);
  }, [offerId]);
  const aiByApplication = React.useMemo(() => {
    const map = new Map<string, OwnerAiInterview>();
    for (const i of aiInterviews) if (!map.has(i.applicationId)) map.set(i.applicationId, i);
    return map;
  }, [aiInterviews]);

  const loadApplications = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    const result = await api<{ items: Application[]; offer: Offer }>(`/api/offers/${offerId}/applications/list`);
    setLoading(false);

    if (result.ok && result.data) {
      setApplications(result.data.items);
      setOffer(result.data.offer);
    } else {
      if (result.status === 404) {
        setError(t("offerApplications.errors.offerNotFound"));
      } else if (result.status === 403) {
        setError(t("offerApplications.errors.notOwner"));
      } else {
        setError(t("offerApplications.errors.load"));
      }
    }
  }, [offerId, t]);

  async function handleShortlist(id: string) {
    setProcessing(true);
    setError(null);
    setSuccessMessage(null);

    const result = await api(`/api/applications/${id}/shortlist`, {
      method: "PATCH",
    });

    setProcessing(false);

    if (result.ok) {
      setSuccessMessage(t("offerApplications.success.shortlisted"));
      await loadApplications();
      setTimeout(() => setSuccessMessage(null), 3000);
    } else {
      handleError(result.status, (result.data as { code?: string } | null)?.code);
    }
  }

  async function handleAccept(id: string) {
    setProcessing(true);
    setError(null);
    setSuccessMessage(null);

    type Period = { startsAt: string; endsAt: string };
    const result = await api<{ assignment?: { periods: Period[]; busy: Period[] } }>(`/api/applications/${id}/status`, {
      method: "PATCH",
      body: { status: "ACCEPTED" },
    });

    setProcessing(false);

    if (result.ok) {
      // A promoter booked elsewhere or unavailable on some of the offer's days is added to the team on the other days.
      const { periods = [], busy = [] } = result.data?.assignment ?? {};
      const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
      const list = (ranges: Period[]) => ranges.map((r) => (r.startsAt === r.endsAt ? day(r.startsAt) : `${day(r.startsAt)} - ${day(r.endsAt)}`)).join(", ");
      setSuccessMessage(
        !busy.length
          ? t("offerApplications.success.accepted")
          : periods.length
            ? t("offerApplications.success.acceptedPartly", { periods: list(periods), busy: list(busy) })
            : t("offerApplications.success.acceptedNoDays", { busy: list(busy) }),
      );
      await loadApplications();
      setTimeout(() => setSuccessMessage(null), busy.length ? 8000 : 3000);
    } else {
      handleError(result.status, (result.data as { code?: string } | null)?.code);
    }
  }

  async function handleReject(id: string) {
    setProcessing(true);
    setError(null);
    setSuccessMessage(null);

    const result = await api(`/api/applications/${id}/status`, {
      method: "PATCH",
      body: { status: "REJECTED" },
    });

    setProcessing(false);

    if (result.ok) {
      setSuccessMessage(t("offerApplications.success.rejected"));
      await loadApplications();
      setTimeout(() => setSuccessMessage(null), 3000);
    } else {
      handleError(result.status, (result.data as { code?: string } | null)?.code);
    }
  }

  /** One message per server reason (src/lib/applications/service.ts), not one for every 409. */
  function handleError(status: number, code?: string) {
    if (status === 404) {
      setError(t("offerApplications.errors.applicationNotFound"));
    } else if (code === "OFFER_FILLED") {
      setError(t("offerApplications.errors.offerFilled"));
    } else if (code === "OFFER_NOT_OPEN") {
      setError(t("offerApplications.errors.offerNotOpen"));
    } else if (code === "ASSIGNMENT_CONFLICT") {
      setError(t("offerApplications.errors.conflict"));
    } else if (code === "INVALID_STATUS" || status === 403) {
      setError(t("offerApplications.errors.invalidTransition"));
    } else {
      setError(t("offerApplications.errors.action"));
    }
  }

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadApplications();
      void loadAiInterviews();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadApplications, loadAiInterviews]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">{t("loading")}</p>
      </div>
    );
  }

  if (error && !offer) {
    return (
      <div className="rounded-lg border border-danger bg-danger-soft p-4 text-danger">
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div>
      {offer && (
        <div className="mb-6 rounded-lg border border-border bg-card p-5">
          <h2 className="mb-2 text-xl font-semibold">{offer.title}</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Badge className={offer.status === "OPEN" ? "bg-success-soft text-success" : "bg-muted text-muted-foreground"}>
              {t(`offerStatus.${offer.status}`)}
            </Badge>
            <p className="text-sm">
              <span className="font-semibold">{t("offerApplications.filled")}:</span> {offer.filledCount} / {offer.headcount}
            </p>
          </div>
        </div>
      )}

      {successMessage && <CenteredNotice tone="success" message={successMessage} okLabel={t("offerApplications.ok")} onClose={() => setSuccessMessage(null)} />}
      {error && <CenteredNotice tone="danger" message={error} okLabel={t("offerApplications.ok")} onClose={() => setError(null)} />}

      {applications.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <p className="text-lg font-medium text-muted-foreground">{t("offerApplications.empty")}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("offerApplications.emptyHint")}</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {applications.map((application) => (
            <ApplicationCard
              key={application.id}
              application={application}
              onShortlist={handleShortlist}
              onAccept={handleAccept}
              onReject={handleReject}
              processing={processing}
              t={t}
              locale={locale}
              aiInterview={aiByApplication.get(application.id) ?? null}
              onAiInterviewChanged={() => void loadAiInterviews()}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Message in the middle of the screen, where the PM is looking, instead of above a list they may have scrolled past.
 * Without `onCancel` it reports a result (OK, Esc or a click outside closes it). With `onCancel` it asks a question:
 * the main button confirms, Cancel, Esc or a click outside cancel.
 */
function CenteredNotice({ tone, message, okLabel, onClose, cancelLabel, onCancel }: {
  tone: "success" | "danger";
  message: string;
  okLabel: string;
  onClose: () => void;
  cancelLabel?: string;
  onCancel?: () => void;
}) {
  const ok = React.useRef<HTMLButtonElement>(null);
  const dismiss = onCancel ?? onClose;
  React.useEffect(() => {
    ok.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dismiss]);
  const Icon = tone === "success" ? CheckCircle2 : CircleAlert;
  const asking = Boolean(onCancel);
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-background/60 p-4 motion-safe:animate-in motion-safe:fade-in-0" onClick={dismiss}>
      <div
        role={asking ? "alertdialog" : tone === "danger" ? "alert" : "status"}
        aria-modal={asking || undefined}
        aria-live={asking ? undefined : tone === "danger" ? "assertive" : "polite"}
        aria-label={asking ? message : undefined}
        onClick={(e) => e.stopPropagation()}
        className={`grid w-full max-w-md justify-items-center gap-4 rounded-lg border bg-card p-6 text-center shadow-[var(--shadow-float)] ${tone === "success" ? "border-success" : "border-danger"}`}
      >
        <Icon className={`size-10 ${tone === "success" ? "text-success" : "text-danger"}`} aria-hidden="true" />
        <p className="text-base">{message}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {asking && (
            <Button onClick={onCancel} variant="outline" className="min-w-28">{cancelLabel}</Button>
          )}
          <Button
            ref={ok}
            onClick={onClose}
            variant={asking && tone === "danger" ? "destructive" : "default"}
            className={`min-w-28 ${asking && tone === "success" ? "bg-success hover:bg-success/90" : ""}`}
          >
            {okLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
