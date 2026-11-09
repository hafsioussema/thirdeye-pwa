"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { offlineCache } from "@/lib/offline/cache";

type Application = {
  id: string;
  offerId: string;
  status: string;
  score: number;
  appliedAt: string;
  decidedAt: string | null;
  offer?: {
    id: string;
    title: string;
    city: string;
    startDate: string;
    endDate: string;
    payCents: number;
    payUnit: string;
    status: string;
  } | null;
};

function formatDate(iso: string, locale: string): string {
  const dateLocale = locale === "en" ? "en-GB" : "fr-FR";
  return new Date(iso).toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" });
}

function formatPay(cents: number, locale: string): string {
  const formatter = new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return formatter.format(cents / 1000);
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
  onWithdraw: (id: string) => Promise<void>;
  withdrawing: boolean;
  t: ReturnType<typeof useTranslations<"recruitment.applications">>;
  locale: string;
};

function ApplicationCard({ application, onWithdraw, withdrawing, t, locale }: ApplicationCardProps) {
  const canWithdraw = application.status === "APPLIED" || application.status === "SHORTLISTED";

  async function handleWithdraw() {
    if (window.confirm(t("myApplications.confirmWithdraw"))) {
      await onWithdraw(application.id);
    }
  }

  const offer = application.offer;

  if (!offer) {
    return (
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="mb-1 text-lg font-semibold text-muted-foreground">Mission (Réf: {application.offerId})</h3>
            <p className="text-sm text-muted-foreground">Détails de l’offre archivés ou indisponibles</p>
          </div>
          <Badge className={getStatusColor(application.status)}>{t(`status.${application.status}`)}</Badge>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1">
          <h3 className="mb-1 text-lg font-semibold">{offer.title}</h3>
          <p className="text-sm text-muted-foreground">{offer.city}</p>
        </div>
        <Badge className={getStatusColor(application.status)}>{t(`status.${application.status}`)}</Badge>
      </div>

      <div className="mb-4 grid gap-2 text-sm">
        <div>
          <span className="font-semibold">{t("myApplications.period")}:</span> {formatDate(offer.startDate, locale)} - {formatDate(offer.endDate, locale)}
        </div>
        <div>
          <span className="font-semibold">{t("myApplications.pay")}:</span>{" "}
          <span className="font-mono">
            {formatPay(offer.payCents, locale)} TND {t(`payUnits.${offer.payUnit}`).toLowerCase()}
          </span>
        </div>
        <div>
          <span className="font-semibold">{t("myApplications.score")}:</span> {application.score.toFixed(1)}/100
        </div>
        <div>
          <span className="font-semibold">{t("myApplications.appliedAt")}:</span> {formatDate(application.appliedAt, locale)}
        </div>

        {application.decidedAt && (
          <div>
            <span className="font-semibold">{t("myApplications.decidedAt")}:</span> {formatDate(application.decidedAt, locale)}
          </div>
        )}
      </div>

      {canWithdraw && (
        <Button variant="outline" onClick={handleWithdraw} disabled={withdrawing} className="text-danger hover:bg-danger-soft">
          {withdrawing ? t("myApplications.withdrawing") : t("myApplications.withdraw")}
        </Button>
      )}
    </div>
  );
}

export function MyApplications() {
  const t = useTranslations("recruitment.applications");
  const locale = useLocale();
  const [applications, setApplications] = React.useState<Application[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [withdrawing, setWithdrawing] = React.useState(false);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);
  const [offline, setOffline] = React.useState(false);

  /** Loaded once, on mount: `loading` starts true, so no state is set before the request returns. */
  async function loadApplications() {
    const result = await api<{ items: Application[] }>("/api/applications/me");
    setLoading(false);

    if (result.ok && result.data) {
      setApplications(result.data.items);
      void offlineCache.set("my_applications", result.data.items); // shown again when offline
    } else {
      // Offline (or server down): the last list seen online, if any.
      const cached = result.network ? await offlineCache.get<Application[]>("my_applications") : null;
      if (cached) {
        setApplications(cached);
        setOffline(true);
      } else {
        setError(t("myApplications.errors.load"));
      }
    }
  }

  async function handleWithdraw(id: string) {
    setWithdrawing(true);
    setError(null);
    setSuccessMessage(null);

    const result = await api(`/api/applications/${id}`, {
      method: "DELETE",
    });

    setWithdrawing(false);

    if (result.ok) {
      setSuccessMessage(t("myApplications.success.withdrawn"));
      // Retirer l'application de la liste
      setApplications((prev) => prev.filter((app) => app.id !== id));
      // Message disparaît après 3 secondes
      setTimeout(() => setSuccessMessage(null), 3000);
    } else {
      if (result.status === 403) {
        setError(t("myApplications.errors.cannotWithdraw"));
      } else if (result.status === 404) {
        setError(t("myApplications.errors.notFound"));
      } else {
        setError(t("myApplications.errors.withdraw"));
      }
    }
  }

  React.useEffect(() => {
    void loadApplications();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">{t("loading")}</p>
      </div>
    );
  }

  return (
    <div>
      {offline && (
        <p role="status" className="mb-4 rounded-lg border border-border bg-muted p-4 text-sm text-muted-foreground">{t("myApplications.offline")}</p>
      )}
      {successMessage && (
        <div className="mb-4 rounded-lg border border-success bg-success-soft p-4 text-success">
          <p>{successMessage}</p>
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-lg border border-danger bg-danger-soft p-4 text-danger">
          <p>{error}</p>
        </div>
      )}

      {applications.length === 0 && !error ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <p className="text-lg font-medium text-muted-foreground">{t("myApplications.empty")}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("myApplications.emptyHint")}</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {applications.map((application) => (
            <ApplicationCard key={application.id} application={application} onWithdraw={handleWithdraw} withdrawing={withdrawing} t={t} locale={locale} />
          ))}
        </div>
      )}
    </div>
  );
}
