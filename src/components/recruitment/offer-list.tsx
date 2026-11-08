"use client";

import { Plus, Edit, CheckCircle, XCircle, FileCheck, WifiOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { OfferForm, type StoreOption } from "./offer-form";
import { api } from "@/lib/client/api";
import { offlineCache } from "@/lib/offline/cache";

type Offer = {
  id: string;
  targetRole: string;
  title: string;
  description: string;
  headcount: number;
  city: string;
  startDate: string;
  endDate: string;
  schedule: { days: string[]; from: string; to: string };
  payCents: number;
  payUnit: string;
  requiredSkills: string[];
  minLevel: string;
  store?: { name: string; location: { lat: number; lng: number } } | null;
  status: string;
  publishedAt: string | null;
  closedAt: string | null;
};

type SkillOption = { id: string; name: string; category: string };

function formatDate(iso: string, locale: string): string {
  const dateLocale = locale === "en" ? "en-GB" : "fr-FR";
  return new Date(iso).toLocaleDateString(dateLocale, { day: "numeric", month: "short", year: "numeric" });
}

function formatPay(cents: number, locale: string): string {
  const formatter = new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return formatter.format(cents / 1000);
}

type OfferCardProps = {
  offer: Offer;
  onEdit: (offer: Offer) => void;
  onPublish: (id: string) => void;
  onClose: (id: string) => void;
  onDelete: (id: string) => void;
  deleting: string | null;
  publishing: string | null;
  closing: string | null;
  t: ReturnType<typeof useTranslations<"recruitment.offers">>;
  locale: string;
  canEditPublished: boolean;
  canManageApplications: boolean;
};

function OfferCard({ offer, onEdit, onPublish, onClose, onDelete, deleting, publishing, closing, t, locale, canEditPublished, canManageApplications }: OfferCardProps) {
  const statusColors = {
    DRAFT: "bg-info-soft text-info",
    OPEN: "bg-success-soft text-success",
    CLOSED: "bg-muted text-muted-foreground",
    FILLED: "bg-primary/10 text-primary",
  };

  const canEdit = offer.status === "DRAFT" || (canEditPublished && offer.status === "OPEN" && offer.targetRole === "PROJECT_MANAGER");
  const canPublish = offer.status === "DRAFT";
  const canClose = offer.status === "OPEN";
  const isPending = publishing === offer.id || closing === offer.id;

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1">
          <h3 className="mb-1 text-lg font-semibold">{offer.title}</h3>
          <p className="text-sm text-muted-foreground">{t(`targetRole.${offer.targetRole}`)}</p>
        </div>
        <Badge className={statusColors[offer.status as keyof typeof statusColors]}>{t(`status.${offer.status}`)}</Badge>
      </div>
      <p className="mb-4 line-clamp-2 text-sm text-muted-foreground">{offer.description}</p>
      <div className="mb-4 grid gap-2 text-sm">
        <div className="flex items-center gap-2">
          <span>{t("detail.headcount", { count: offer.headcount })}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-medium">{t("detail.period")}:</span>
          <span>
            {formatDate(offer.startDate, locale)} - {formatDate(offer.endDate, locale)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-medium">{offer.city}</span>
        </div>
        {offer.store && (
          <div className="flex items-center gap-2">
            <span className="font-medium">{t("detail.store")}:</span>
            <span>{offer.store.name}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <span className="font-medium">{t("detail.pay")}:</span>
          <span className="font-mono">
            {formatPay(offer.payCents, locale)} TND {t(`payUnits.${offer.payUnit}`).toLowerCase()}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => onEdit(offer)}>
            <Edit />
            {t("actions.edit")}
          </Button>
        )}
        {!canEdit && (
          <Button size="sm" variant="ghost" disabled title={t("editDisabled")}>
            <Edit />
            {t("actions.edit")}
          </Button>
        )}
        {canPublish && (
          <Button size="sm" onClick={() => onPublish(offer.id)} disabled={isPending}>
            <CheckCircle />
            {isPending ? t("actions.publishing") : t("actions.publish")}
          </Button>
        )}
        {canPublish && (
          <Button size="sm" variant="ghost" onClick={() => onDelete(offer.id)} disabled={isPending || deleting === offer.id}>
            <Trash2 />
            {deleting === offer.id ? t("actions.deleting") : t("actions.delete")}
          </Button>
        )}
        {canClose && (
          <Button size="sm" variant="destructive" onClick={() => onClose(offer.id)} disabled={isPending}>
            <XCircle />
            {isPending ? t("actions.closing") : t("actions.close")}
          </Button>
        )}
        {canManageApplications && offer.targetRole === "SALES_PROMOTER" && (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/app/offres/${offer.id}`}>
              <FileCheck />
              {t("actions.viewApplications")}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}

export function OfferList({ canEditPublished = false, canManageApplications = false, stores }: { canEditPublished?: boolean; canManageApplications?: boolean; stores?: StoreOption[] }) {
  const t = useTranslations("recruitment.offers");
  const locale = useLocale();
  const [offers, setOffers] = React.useState<Offer[]>([]);
  const [skills, setSkills] = React.useState<SkillOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [showForm, setShowForm] = React.useState(false);
  const [isOfflineLoaded, setIsOfflineLoaded] = React.useState(false);
  const [editingOffer, setEditingOffer] = React.useState<Offer | null>(null);
  const [publishing, setPublishing] = React.useState<string | null>(null);
  const [closing, setClosing] = React.useState<string | null>(null);
  const [deleting, setDeleting] = React.useState<string | null>(null);

  /** Reloads the list after a change: shows the loader again, then fetches. */
  function loadOffers() {
    setLoading(true);
    setError(null);
    return fetchOffers();
  }

  /** The request itself; state changes only once it answers (on mount, `loading` already starts true). */
  async function fetchOffers() {
    try {
      const result = await api<{ items: Offer[] }>("/api/offers?limit=100");
      setLoading(false);
      if (result.ok && result.data) {
        setOffers(result.data.items);
        setIsOfflineLoaded(false);
        void offlineCache.set("cached_my_offers", result.data.items);
      } else {
        await fallbackToOffline();
      }
    } catch {
      await fallbackToOffline();
    }
  }

  async function fallbackToOffline() {
    setLoading(false);
    const cached = await offlineCache.get<Offer[]>("cached_my_offers");
    if (cached && cached.length > 0) {
      setOffers(cached);
      setIsOfflineLoaded(true);
      setError(null);
    } else {
      setError(t("errors.load"));
    }
  }

  async function loadSkills() {
    const result = await api<SkillOption[]>("/api/skills");
    if (result.ok && result.data) {
      setSkills(result.data);
    }
  }

  React.useEffect(() => {
    void fetchOffers();
    void loadSkills();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  function handleEdit(offer: Offer) {
    setEditingOffer(offer);
    setShowForm(true);
  }

  function handleCreateNew() {
    setEditingOffer(null);
    setShowForm(true);
  }

  function handleFormSuccess() {
    setShowForm(false);
    setEditingOffer(null);
    loadOffers();
  }

  function handleFormCancel() {
    setShowForm(false);
    setEditingOffer(null);
  }

  async function handlePublish(id: string) {
    if (!confirm(t("confirmPublish"))) return;
    setPublishing(id);
    const result = await api(`/api/offers/${id}/publish`, { method: "POST" });
    setPublishing(null);
    if (result.ok) {
      loadOffers();
    } else {
      const payload = typeof result.data === "object" && result.data !== null ? (result.data as { code?: string }) : {};
      if (result.status === 409 && payload.code === "ALREADY_PUBLISHED") {
        alert(t("errors.alreadyPublished"));
      } else {
        alert(t("errors.publish"));
      }
    }
  }

  async function handleDelete(id: string) {
    if (!confirm(t("confirmDelete"))) return;
    setDeleting(id);
    const result = await api(`/api/offers/${id}`, { method: "DELETE" });
    setDeleting(null);
    if (result.ok) {
      loadOffers();
    } else {
      alert(t("errors.delete"));
    }
  }

  async function handleClose(id: string) {
    if (!confirm(t("confirmClose"))) return;
    setClosing(id);
    const result = await api(`/api/offers/${id}/close`, { method: "POST" });
    setClosing(null);
    if (result.ok) {
      loadOffers();
    } else {
      alert(t("errors.close"));
    }
  }

  if (showForm) {
    const initial = editingOffer
      ? {
          id: editingOffer.id,
          title: editingOffer.title,
          description: editingOffer.description,
          headcount: editingOffer.headcount,
          city: editingOffer.city,
          startDate: editingOffer.startDate,
          endDate: editingOffer.endDate,
          days: editingOffer.schedule.days,
          from: editingOffer.schedule.from,
          to: editingOffer.schedule.to,
          payCents: editingOffer.payCents,
          payUnit: editingOffer.payUnit as "HOUR" | "DAY" | "MISSION",
          minLevel: editingOffer.minLevel,
          requiredSkills: editingOffer.requiredSkills,
          store: editingOffer.store ?? null,
        }
      : undefined;

    return (
      <div>
        <h2 className="mb-4 text-xl font-semibold">{editingOffer ? t("edit") : t("create")}</h2>
        <OfferForm mode={editingOffer ? "edit" : "create"} initial={initial} skillOptions={skills} stores={stores} onSuccess={handleFormSuccess} onCancel={handleFormCancel} />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">{t("loading")}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-danger bg-danger-soft p-4 text-danger">
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div>
      {isOfflineLoaded && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
          <WifiOff className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Mode hors-ligne :</strong> Vos offres sont affichées depuis le cache local (IndexedDB). La création et la publication reprendront dès le retour du réseau.
          </span>
        </div>
      )}

      <div className="mb-6 flex items-center justify-end">
        <Button onClick={handleCreateNew} disabled={isOfflineLoaded}>
          <Plus />
          {t("create")}
        </Button>
      </div>

      {offers.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <p className="mb-2 text-lg font-medium text-muted-foreground">{t("empty")}</p>
          <p className="text-sm text-muted-foreground">{t("emptyHint")}</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {offers.map((offer) => (
            <OfferCard key={offer.id} offer={offer} onEdit={handleEdit} onPublish={handlePublish} onClose={handleClose} onDelete={handleDelete} deleting={deleting} publishing={publishing} closing={closing} t={t} locale={locale} canEditPublished={canEditPublished} canManageApplications={canManageApplications} />
          ))}
        </div>
      )}
    </div>
  );
}
