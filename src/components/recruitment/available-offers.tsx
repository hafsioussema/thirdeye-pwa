"use client";

import { Search, ChevronDown, ChevronUp, CheckCircle2, Lock, WifiOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { CAREER_LEVEL_ORDER, type CareerLevelKey } from "@/lib/career/levels";
import { TUNISIA_REGIONS_MAP } from "@/lib/constants/tunisia-regions";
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
  status: string;
};

type SkillOption = { id: string; name: string; category: string };

function formatDate(iso: string, locale: string): string {
  const dateLocale = locale === "en" ? "en-GB" : "fr-FR";
  return new Date(iso).toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" });
}

function formatPay(cents: number, locale: string): string {
  const formatter = new Intl.NumberFormat(locale === "en" ? "en-GB" : "fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return formatter.format(cents / 1000);
}

type OfferDetailProps = {
  offer: Offer;
  skills: SkillOption[];
  expanded: boolean;
  onToggle: () => void;
  onApply: (offerId: string) => Promise<void>;
  alreadyApplied: boolean;
  /** The agent's career level, once loaded: an offer asking for more can't be applied to (the API refuses it too). */
  myLevel: CareerLevelKey | null;
  applying: boolean;
  t: ReturnType<typeof useTranslations<"recruitment.offers">>;
  locale: string;
};

/** True when `level` is below the offer's minimum (unknown levels never block: the API has the last word). */
function levelTooLow(level: CareerLevelKey | null, min: string) {
  if (!level) return false;
  return CAREER_LEVEL_ORDER.indexOf(level) < CAREER_LEVEL_ORDER.indexOf(min as CareerLevelKey);
}

function OfferDetail({ offer, skills, expanded, onToggle, onApply, applying, alreadyApplied, myLevel, t, locale }: OfferDetailProps) {
  const offerSkills = skills.filter((s) => offer.requiredSkills.includes(s.id));
  const tooLow = !alreadyApplied && levelTooLow(myLevel, offer.minLevel);
  const required = t(`levels.${offer.minLevel}`);
  const daysText = offer.schedule.days.map((d) => t(`daysOfWeek.${d}`)).join(", ");

  async function handleApply() {
    if (alreadyApplied) return;
    await onApply(offer.id);
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="w-full rounded-lg p-5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1">
            <h3 className="mb-1 text-lg font-semibold">{offer.title}</h3>
            <p className="text-sm text-muted-foreground">{offer.city}</p>
            {offer.minLevel !== CAREER_LEVEL_ORDER[0] && (
              <p className="mt-1 text-sm text-muted-foreground">{t("levelBadge.required", { level: required })}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {tooLow && (
              <Badge tone="warning" icon={<Lock />}>
                {t("levelBadge.tooLow")}
              </Badge>
            )}
            {alreadyApplied && (
              <Badge className="bg-info-soft text-info">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                {t("actions.alreadyApplied")}
              </Badge>
            )}
            <Badge className="bg-success-soft text-success">{t(`status.${offer.status}`)}</Badge>
            {expanded ? <ChevronUp className="size-5 text-muted-foreground" /> : <ChevronDown className="size-5 text-muted-foreground" />}
          </div>
        </div>
        <p className={expanded ? "text-sm" : "line-clamp-2 text-sm text-muted-foreground"}>{offer.description}</p>
      </button>
      {expanded && (
        <div className="border-t border-border px-5 pb-5 pt-4">
          <div className="mb-4 grid gap-3 text-sm">
            <div>
              <span>{t("detail.headcount", { count: offer.headcount })}</span>
            </div>
            <div>
              <span className="font-semibold">{t("detail.period")}:</span> {formatDate(offer.startDate, locale)} - {formatDate(offer.endDate, locale)}
            </div>
            <div>
              <span className="font-semibold">{t("detail.schedule")}:</span> {daysText}, {offer.schedule.from} - {offer.schedule.to}
            </div>
            <div>
              <span className="font-semibold">{t("detail.pay")}:</span>{" "}
              <span className="font-mono">
                {formatPay(offer.payCents, locale)} TND {t(`payUnits.${offer.payUnit}`).toLowerCase()}
              </span>
            </div>
            <div>
              <span className="font-semibold">{t("detail.level")}:</span> {t(`levels.${offer.minLevel}`)}
            </div>
          </div>
          {offerSkills.length > 0 ? (
            <div className="mb-4">
              <p className="mb-2 text-sm font-semibold">{t("detail.skills")}:</p>
              <div className="flex flex-wrap gap-2">
                {offerSkills.map((skill) => (
                  <Badge key={skill.id} className="bg-muted text-foreground">
                    {skill.name}
                  </Badge>
                ))}
              </div>
            </div>
          ) : (
            <p className="mb-4 text-sm text-muted-foreground">{t("detail.noSkills")}</p>
          )}
          {tooLow && (
            <p id={`level-hint-${offer.id}`} className="mb-3 flex items-start gap-2 rounded-md bg-warning-soft p-3 text-sm text-warning">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t("levelHint", { required, current: t(`levels.${myLevel}`) })}
            </p>
          )}
          <Button
            onClick={handleApply}
            disabled={applying || alreadyApplied || tooLow}
            aria-describedby={tooLow ? `level-hint-${offer.id}` : undefined}
            variant={alreadyApplied || tooLow ? "outline" : "default"}
          >
            {tooLow ? <Lock /> : null}
            {alreadyApplied ? <CheckCircle2 className="text-success" /> : null}
            {alreadyApplied ? t("actions.alreadyApplied") : applying ? t("actions.applying") : t("actions.apply")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Same height and border as `Input`; custom chevron so the long option text never runs under it. */
const selectClass =
  "min-h-12 w-full min-w-0 appearance-none truncate rounded-sm border border-input bg-card ps-4 pe-10 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function AvailableOffers() {
  const t = useTranslations("recruitment.offers");
  const locale = useLocale();
  const [offers, setOffers] = React.useState<Offer[]>([]);
  const [skills, setSkills] = React.useState<SkillOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [nextCursor, setNextCursor] = React.useState<string | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [isOfflineLoaded, setIsOfflineLoaded] = React.useState(false);

  const [filters, setFilters] = React.useState({
    governorate: "",
    delegation: "",
    skill: "",
    minPay: "",
  });
  const [activeFilters, setActiveFilters] = React.useState({
    governorate: "",
    delegation: "",
    skill: "",
    minPay: "",
  });
  const [applying, setApplying] = React.useState(false);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);
  const [myAppliedOfferIds, setMyAppliedOfferIds] = React.useState<Set<string>>(new Set());
  const [myLevel, setMyLevel] = React.useState<CareerLevelKey | null>(null);
  // Applied / not applied: filters the loaded offers on the spot, no new search needed.
  const [appliedFilter, setAppliedFilter] = React.useState<"all" | "applied" | "notApplied">("all");

  async function loadSkills() {
    const result = await api<SkillOption[]>("/api/skills");
    if (result.ok && result.data) {
      setSkills(result.data);
    }
  }

  async function loadMyLevel() {
    const result = await api<{ careerLevel: CareerLevelKey }>("/api/profiles/me");
    if (result.ok && result.data) setMyLevel(result.data.careerLevel);
  }

  async function loadMyApplications() {
    const result = await api<{ items: Array<{ offerId: string }> }>("/api/applications/me?limit=100");
    if (result.ok && result.data) {
      setMyAppliedOfferIds(new Set(result.data.items.map((application) => application.offerId)));
    }
  }

  async function loadOffers(cursor?: string, append = false, currentFilters = activeFilters) {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    const params = new URLSearchParams({ limit: "20" });
    if (cursor) params.set("cursor", cursor);

    const effectiveCity = (currentFilters.delegation || currentFilters.governorate).trim();
    if (effectiveCity) params.set("city", effectiveCity);
    if (currentFilters.skill) params.set("skill", currentFilters.skill);
    if (currentFilters.minPay) {
      params.set("minPayCents", String(Math.round(parseFloat(currentFilters.minPay) * 1000)));
    }

    try {
      const result = await api<{ items: Offer[]; nextCursor: string | null }>(`/api/offers/open?${params}`);
      setLoading(false);
      setLoadingMore(false);

      if (result.ok && result.data) {
        setOffers((prev) => (append ? [...prev, ...result.data.items] : result.data.items));
        setNextCursor(result.data.nextCursor);
        setIsOfflineLoaded(false);

        // Cache localement pour consultation hors-ligne
        if (!append && !effectiveCity && !currentFilters.skill) {
          void offlineCache.set("cached_open_offers", result.data.items);
        }
      } else {
        await fallbackToOffline(currentFilters);
      }
    } catch {
      await fallbackToOffline(currentFilters);
    }
  }

  async function fallbackToOffline(currentFilters = activeFilters) {
    setLoading(false);
    setLoadingMore(false);
    const cached = await offlineCache.get<Offer[]>("cached_open_offers");
    if (cached && cached.length > 0) {
      let filtered = cached;
      if (currentFilters.governorate) {
        filtered = filtered.filter((o) => o.city.toLowerCase().includes(currentFilters.governorate.toLowerCase()));
      }
      if (currentFilters.delegation) {
        filtered = filtered.filter((o) => o.city.toLowerCase().includes(currentFilters.delegation.toLowerCase()));
      }
      if (currentFilters.skill) {
        filtered = filtered.filter((o) => o.requiredSkills.includes(currentFilters.skill));
      }
      if (currentFilters.minPay) {
        const minCents = Math.round(parseFloat(currentFilters.minPay) * 1000);
        filtered = filtered.filter((o) => o.payCents >= minCents);
      }
      setOffers(filtered);
      setIsOfflineLoaded(true);
      setError(null);
    } else {
      setError(t("errors.load"));
    }
  }

  async function handleApply(offerId: string) {
    if (myAppliedOfferIds.has(offerId)) return;
    setApplying(true);
    setError(null);
    setSuccessMessage(null);

    const result = await api(`/api/offers/${offerId}/applications`, {
      method: "POST",
      body: { message: "" },
    });

    setApplying(false);

    if (result.ok) {
      setSuccessMessage(t("success.applied"));
      setMyAppliedOfferIds((previous) => new Set(previous).add(offerId));
      setExpandedId(null);
      // Message disparaît après 3 secondes
      setTimeout(() => setSuccessMessage(null), 3000);
    } else {
      const payload = (typeof result.data === "object" && result.data !== null ? result.data : {}) as {
        code?: string;
        message?: string;
      };

      if (result.status === 409) {
        setError(t("errors.alreadyApplied"));
      } else if (result.status === 403) {
        // NOT_ELIGIBLE covers two refusals (src/lib/applications/service.ts): say which one, with the levels.
        const offer = offers.find((o) => o.id === offerId);
        if (payload.code === "NOT_HIRED") {
          setError(t("errors.notHired"));
        } else if (payload.message?.includes("level") && offer) {
          setError(t("errors.levelTooLow", { required: t(`levels.${offer.minLevel}`), current: myLevel ? t(`levels.${myLevel}`) : "?" }));
        } else if (payload.message?.includes("role")) {
          setError(t("errors.roleMismatch"));
        } else {
          setError(t("errors.notEligible"));
        }
      } else if (result.status === 404) {
        setError(t("errors.offerNotFound"));
      } else if (payload.message && typeof payload.message === "string") {
        setError(payload.message);
      } else {
        setError(t("errors.apply"));
      }
    }
  }


  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSkills();
      void loadOffers();
      void loadMyApplications();
      void loadMyLevel();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setActiveFilters(filters);
    setExpandedId(null);
    loadOffers(undefined, false, filters);
  }

  function handleReset() {
    const emptyFilters = { governorate: "", delegation: "", skill: "", minPay: "" };
    setFilters(emptyFilters);
    setActiveFilters(emptyFilters);
    setExpandedId(null);
    loadOffers(undefined, false, emptyFilters);
  }

  function handleLoadMore() {
    if (nextCursor) {
      loadOffers(nextCursor, true);
    }
  }

  function toggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  const appliedCount = offers.filter((o) => myAppliedOfferIds.has(o.id)).length;
  const counts = { all: offers.length, applied: appliedCount, notApplied: offers.length - appliedCount };
  const shownOffers =
    appliedFilter === "all" ? offers : offers.filter((o) => myAppliedOfferIds.has(o.id) === (appliedFilter === "applied"));

  if (loading && offers.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <p className="text-muted-foreground">{t("loading")}</p>
      </div>
    );
  }

  return (
    <div>
      {isOfflineLoaded && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
          <WifiOff className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Mode hors-ligne :</strong> Offres consultées depuis la mémoire locale (IndexedDB). Le filtrage géographique reste opérationnel.
          </span>
        </div>
      )}

      <form onSubmit={handleSearch} className="mb-6 rounded-lg border border-border bg-card p-4 sm:p-5">
        <div className="mb-4 grid gap-4 sm:grid-cols-2 2xl:grid-cols-4 [&>*]:min-w-0">
          <div className="grid gap-1.5">
            <Label htmlFor="filter-governorate">Gouvernorat</Label>
            <div className="relative">
              <select
                id="filter-governorate"
                name="governorate"
                value={filters.governorate}
                onChange={(e) => {
                  const gov = e.target.value;
                  setFilters((f) => ({ ...f, governorate: gov, delegation: "" }));
                }}
                className={selectClass}
              >
                <option value="">Tous les gouvernorats</option>
                {Object.keys(TUNISIA_REGIONS_MAP).map((gov) => (
                  <option key={gov} value={gov}>
                    {gov}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="filter-delegation">Délégation</Label>
            <div className="relative">
              <select
                id="filter-delegation"
                name="delegation"
                value={filters.delegation}
                disabled={!filters.governorate}
                onChange={(e) => setFilters((f) => ({ ...f, delegation: e.target.value }))}
                className={selectClass}
              >
                <option value="">
                  Toutes les délégations
                </option>
                {(TUNISIA_REGIONS_MAP[filters.governorate] || []).map((del) => (
                  <option key={del} value={del}>
                    {del}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="filter-skill">{t("filters.skill")}</Label>
            <div className="relative">
              <select
                id="filter-skill"
                name="skill"
                value={filters.skill}
                onChange={(e) => setFilters((f) => ({ ...f, skill: e.target.value }))}
                className={selectClass}
              >
                <option value="">{t("filters.all")}</option>
                {skills.map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>

          <Field
            id="filter-minPay"
            name="minPay"
            type="number"
            step="0.001"
            min={0}
            value={filters.minPay}
            onChange={(e) => setFilters((f) => ({ ...f, minPay: e.target.value }))}
            label={t("filters.minPay")}
            placeholder="0.000 TND"
          />
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="submit">
            <Search />
            {t("filters.search")}
          </Button>
          <Button type="button" variant="outline" onClick={handleReset}>
            {t("filters.reset")}
          </Button>
        </div>
      </form>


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

      {offers.length > 0 && (
        <div role="group" aria-label={t("appliedFilter.label")} className="mb-4 flex flex-wrap gap-2">
          {(["all", "applied", "notApplied"] as const).map((key) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={appliedFilter === key ? "default" : "outline"}
              aria-pressed={appliedFilter === key}
              onClick={() => setAppliedFilter(key)}
            >
              {key === "applied" && <CheckCircle2 aria-hidden="true" />}
              {t(`appliedFilter.${key}`, { count: counts[key] })}
            </Button>
          ))}
        </div>
      )}

      {offers.length === 0 && !error ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <p className="text-lg font-medium text-muted-foreground">{t("emptyAvailable")}</p>
        </div>
      ) : shownOffers.length === 0 && !error ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <p className="text-lg font-medium text-muted-foreground">
            {t(appliedFilter === "applied" ? "appliedFilter.emptyApplied" : "appliedFilter.emptyNotApplied")}
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {shownOffers.map((offer) => (
            <OfferDetail key={offer.id} offer={offer} skills={skills} expanded={expandedId === offer.id} onToggle={() => toggleExpand(offer.id)} onApply={handleApply} applying={applying} alreadyApplied={myAppliedOfferIds.has(offer.id)} myLevel={myLevel} t={t} locale={locale} />
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="mt-6 flex justify-center">
          <Button onClick={handleLoadMore} disabled={loadingMore} variant="outline">
            {loadingMore ? "Chargement…" : t("loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}
