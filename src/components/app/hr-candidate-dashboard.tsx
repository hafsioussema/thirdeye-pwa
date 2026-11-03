"use client";

import {
  Ban,
  Briefcase,
  CheckCircle2,
  Clock,
  Filter,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  Award,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HrInterviewPanel } from "@/components/interviews/hr-interview-panel";
import { api } from "@/lib/client/api";
import { TUNISIA_REGIONS } from "@/lib/constants/tunisia-regions";
import type { PublicInterview } from "@/lib/interviews/schemas";
import { offlineCache } from "@/lib/offline/cache";

export type CandidateRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  hiredAt: string | null;
  skills: string[];
  bio: string | null;
  phone?: string | null;
  city?: string | null;
  careerLevel?: string | null;
  createdAt: string;
};

interface HrCandidateDashboardProps {
  initialCandidates: CandidateRow[];
  currentUserId?: string;
  /** Online interviews, newest first (GET /api/interviews). */
  interviews?: PublicInterview[];
  /** New interviews get a Google Meet link (Google set up on the server), else a Jitsi Meet room. */
  googleMeet?: boolean;
}

export function HrCandidateDashboard({ initialCandidates, currentUserId, interviews = [], googleMeet = false }: HrCandidateDashboardProps) {
  const t = useTranslations("App");
  const locale = useLocale();
  // The interview still to come for each applicant (the list is newest first, so the first one found wins).
  const nextInterview = React.useMemo(() => {
    const map = new Map<string, PublicInterview>();
    for (const i of interviews) if (i.status === "SCHEDULED" && !map.has(i.candidateId)) map.set(i.candidateId, i);
    return map;
  }, [interviews]);
  const router = useRouter();

  const [candidates, setCandidates] = React.useState<CandidateRow[]>(initialCandidates);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [isOfflineLoaded, setIsOfflineLoaded] = React.useState(false);

  // Filtres
  const [tab, setTab] = React.useState<"pending" | "hired" | "all">("pending");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<string>("ALL");
  const [regionFilter, setRegionFilter] = React.useState<string>("ALL");

  // Mise en cache locale offline
  React.useEffect(() => {
    if (initialCandidates && initialCandidates.length > 0) {
      offlineCache.set("hr_candidates_list", initialCandidates).catch(() => {});
    } else if (typeof window !== "undefined" && !navigator.onLine) {
      offlineCache.get<CandidateRow[]>("hr_candidates_list").then((cached) => {
        if (cached && cached.length > 0) {
          setCandidates(cached);
          setIsOfflineLoaded(true);
        }
      });
    }
  }, [initialCandidates]);

  // Action d'embauche officielle (PATCH /api/users/:id/hire)
  async function handleHire(candidate: CandidateRow) {
    setBusyId(candidate.id);
    setError(null);
    setSuccess(null);

    const res = await api(`/api/users/${candidate.id}/hire`, { method: "PATCH" });
    setBusyId(null);

    if (!res.ok) {
      setError(`Impossible d'embaucher ${candidate.name}. Veuillez vérifier vos autorisations.`);
      return;
    }

    // Mise à jour optimiste du statut
    setCandidates((prev) =>
      prev.map((c) => (c.id === candidate.id ? { ...c, hiredAt: new Date().toISOString() } : c))
    );

    setSuccess(`Félicitations ! ${candidate.name} a été officiellement validé(e) et embauché(e).`);
    setTimeout(() => setSuccess(null), 4000);
    router.refresh();
  }

  // Action de désactivation de compte
  async function handleDeactivate(candidate: CandidateRow) {
    if (!confirm(`Confirmez-vous la désactivation du compte de ${candidate.name} ?`)) return;

    setBusyId(candidate.id);
    setError(null);

    const res = await api(`/api/users/${candidate.id}/deactivate`, { method: "PATCH" });
    setBusyId(null);

    if (!res.ok) {
      setError(`Impossible de désactiver le compte de ${candidate.name}.`);
      return;
    }

    setCandidates((prev) => prev.map((c) => (c.id === candidate.id ? { ...c, isActive: false } : c)));
    router.refresh();
  }

  // Calcul des métriques KPI
  const pendingCount = candidates.filter((c) => !c.hiredAt).length;
  const hiredCount = candidates.filter((c) => !!c.hiredAt).length;
  // Sales promoters get in at sign-up (no HR approval): count the active ones.
  const promotersCount = candidates.filter((c) => c.isActive && c.role === "SALES_PROMOTER").length;
  const pmCount = candidates.filter((c) => !c.hiredAt && c.role === "PROJECT_MANAGER").length;

  // Filtrage dynamique
  const filteredCandidates = candidates.filter((c) => {
    // Onglet
    if (tab === "pending" && c.hiredAt) return false;
    if (tab === "hired" && !c.hiredAt) return false;

    // Rôle
    if (roleFilter !== "ALL" && c.role !== roleFilter) return false;

    // Gouvernorat / Région
    if (regionFilter !== "ALL") {
      if (!c.city || !c.city.toLowerCase().includes(regionFilter.toLowerCase())) return false;
    }

    // Recherche textuelle
    if (searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase();
      const matchName = c.name.toLowerCase().includes(q);
      const matchEmail = c.email.toLowerCase().includes(q);
      const matchCity = c.city ? c.city.toLowerCase().includes(q) : false;
      const matchSkills = c.skills.some((s) => s.toLowerCase().includes(q));
      if (!matchName && !matchEmail && !matchCity && !matchSkills) return false;
    }

    return true;
  });

  return (
    <div className="space-y-6">
      {/* ALERTE MODE HORS-LIGNE LOCAL */}
      {isOfflineLoaded && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          <Clock className="size-4 shrink-0" />
          <span>Données chargées depuis le cache local offline. Certaines actions nécessitent une reconnexion.</span>
        </div>
      )}

      {/* FEEDBACK NOTIFICATIONS */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive animate-in fade-in">
          <Ban className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 animate-in fade-in">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* KPI METRICS CARDS */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4 sm:p-5 flex items-center gap-4 border-l-4 border-l-amber-500 bg-card shadow-xs">
          <div className="size-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-items-center shrink-0">
            <Clock className="size-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Candidats en attente</p>
            <p className="text-2xl font-bold tracking-tight text-foreground">{pendingCount}</p>
            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">PENDING_VALIDATION</span>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center gap-4 border-l-4 border-l-primary bg-card shadow-xs">
          <div className="size-12 rounded-2xl bg-primary/10 text-primary grid place-items-center shrink-0">
            <Users className="size-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Agents & Animateurs</p>
            <p className="text-2xl font-bold tracking-tight text-foreground">{promotersCount}</p>
            <span className="text-[11px] text-muted-foreground">Accès direct, sans validation</span>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center gap-4 border-l-4 border-l-info bg-card shadow-xs">
          <div className="size-12 rounded-2xl bg-info-soft text-info grid place-items-center shrink-0">
            <Briefcase className="size-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Chefs de Projet</p>
            <p className="text-2xl font-bold tracking-tight text-foreground">{pmCount}</p>
            <span className="text-[11px] text-muted-foreground">Postulants encadrement</span>
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center gap-4 border-l-4 border-l-emerald-500 bg-card shadow-xs">
          <div className="size-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center shrink-0">
            <CheckCircle2 className="size-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Collaborateurs Validés</p>
            <p className="text-2xl font-bold tracking-tight text-foreground">{hiredCount}</p>
            <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">EMBAUCHÉ</span>
          </div>
        </Card>
      </div>

      {/* ONGLETS & FILTRES */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex rounded-xl bg-muted p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab("pending")}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                tab === "pending"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Candidatures à valider ({pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setTab("hired")}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                tab === "hired"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Collaborateurs embauchés ({hiredCount})
            </button>
            <button
              type="button"
              onClick={() => setTab("all")}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                tab === "all"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Tous ({candidates.length})
            </button>
          </div>

          <span className="text-xs text-muted-foreground">
            {filteredCandidates.length} profil(s) trouvé(s)
          </span>
        </div>

        {/* BARRE DE RECHERCHE ET SÉLECTEURS */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par nom, email, compétence…"
              className="w-full rounded-xl border border-border bg-background pl-9 pr-3.5 py-2 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-border bg-background px-3 py-2 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="ALL">Tous les postes visés</option>
            <option value="SALES_PROMOTER">Animateurs / Vendeurs terrain</option>
            <option value="PROJECT_MANAGER">Chefs de Projet</option>
          </select>

          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="rounded-xl border border-border bg-background px-3 py-2 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="ALL">Toutes les régions (Tunisie)</option>
            {TUNISIA_REGIONS.map((g) => (
              <option key={g.name} value={g.name}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* LISTE DES FICHES CANDIDATS */}
      {filteredCandidates.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center text-muted-foreground space-y-2">
          <p className="text-base font-semibold">Aucun candidat ne correspond à vos critères de recherche.</p>
          <p className="text-xs">Essayez de réinitialiser vos filtres ou de changer d&apos;onglet.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredCandidates.map((candidate) => {
            const isHired = !!candidate.hiredAt;
            const isProcessing = busyId === candidate.id;

            return (
              <Card
                key={candidate.id}
                className={`p-5 transition hover:shadow-md ${
                  !isHired ? "border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/5" : "border-border bg-card"
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  {/* IDENTITÉ ET CONTACT */}
                  <div className="space-y-2.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-foreground truncate">{candidate.name}</h3>

                      {/* Statut RH Officiel */}
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isHired
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                            : "bg-amber-500/15 text-amber-800 dark:text-amber-400 border border-amber-500/30"
                        }`}
                      >
                        {isHired ? (
                          <>
                            <CheckCircle2 className="size-3" /> EMBAUCHÉ
                          </>
                        ) : (
                          <>
                            <Clock className="size-3 animate-pulse" /> CANDIDAT (PENDING_VALIDATION)
                          </>
                        )}
                      </span>

                      {/* Rôle visé */}
                      <Badge tone="info" className="text-xs">
                        {candidate.role === "PROJECT_MANAGER" ? "Chef de Projet" : "Animateur Terrain"}
                      </Badge>

                      {/* Niveau d'expérience */}
                      {candidate.careerLevel && (
                        <Badge tone="neutral" className="text-xs flex items-center gap-1">
                          <Award className="size-3" /> {candidate.careerLevel}
                        </Badge>
                      )}
                    </div>

                    {/* Coordonnées & Localisation */}
                    <div className="flex flex-wrap items-center gap-y-1 gap-x-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Mail className="size-3.5 text-muted-foreground" /> {candidate.email}
                      </span>

                      {candidate.phone && (
                        <span className="flex items-center gap-1 font-mono">
                          <Phone className="size-3.5 text-muted-foreground" /> {candidate.phone}
                        </span>
                      )}

                      {candidate.city && (
                        <span className="flex items-center gap-1 font-medium text-foreground">
                          <MapPin className="size-3.5 text-primary" /> {candidate.city}
                        </span>
                      )}

                      <span className="text-[11px] text-muted-foreground">
                        Inscrit le {new Date(candidate.createdAt).toLocaleDateString("fr-FR")}
                      </span>
                    </div>

                    {/* Compétences extraites ou sélectionnées */}
                    {candidate.skills && candidate.skills.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-xs font-semibold text-muted-foreground mr-1">Compétences :</span>
                        {candidate.skills.slice(0, 8).map((skill, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center rounded-lg bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground border border-border"
                          >
                            {skill}
                          </span>
                        ))}
                        {candidate.skills.length > 8 && (
                          <span className="text-[11px] text-muted-foreground">
                            +{candidate.skills.length - 8} autres
                          </span>
                        )}
                      </div>
                    )}

                    {/* Bio / Présentation extraite du CV */}
                    {candidate.bio && (
                      <div className="rounded-xl bg-background/80 border border-border/60 p-3 text-xs text-foreground/90 leading-relaxed italic max-w-2xl">
                        &ldquo;{candidate.bio}&rdquo;
                      </div>
                    )}
                  </div>

                  {/* ACTIONS D'EMBAUCHE & GESTION */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pt-2 lg:pt-0">
                    {!isHired && candidate.isActive && candidate.role === "PROJECT_MANAGER" && (
                      <HrInterviewPanel candidate={candidate} interview={nextInterview.get(candidate.id) ?? null} locale={locale} googleMeet={googleMeet} />
                    )}
                    {!isHired ? (
                      <Button
                        size="sm"
                        disabled={isProcessing}
                        onClick={() => handleHire(candidate)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs text-xs px-4 py-2 min-h-10"
                      >
                        {isProcessing ? (
                          <Loader2 className="size-4 animate-spin mr-1.5" />
                        ) : (
                          <UserCheck className="size-4 mr-1.5" />
                        )}
                        Valider / Embaucher
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-3 py-2 rounded-xl">
                        <CheckCircle2 className="size-4" /> Statut actif
                      </span>
                    )}

                    {candidate.isActive && candidate.id !== currentUserId && (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={isProcessing}
                        onClick={() => handleDeactivate(candidate)}
                        className="text-xs min-h-10"
                      >
                        <Ban className="size-3.5 mr-1" /> Désactiver
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
