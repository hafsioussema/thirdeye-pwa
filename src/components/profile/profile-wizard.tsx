"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  UploadCloud,
  Edit3,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  LogOut,
  MapPin,
  Phone,
  User,
  Check,
  Clock,
  Briefcase,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/client/api";
import { signOut } from "@/components/app/sign-out";
import { TUNISIA_REGIONS, findRegionByCity } from "@/lib/constants/tunisia-regions";

export type SkillOption = {
  id: string;
  name: string;
  category: string;
};

export type ProfileInitialData = {
  name: string;
  phone: string;
  city?: string;
  bio: string;
  skills: SkillOption[];
  skillOptions: SkillOption[];
};

type WizardStep = "choice" | "upload" | "form" | "submitted";

interface ExtractedData {
  fullName?: string;
  phone?: string;
  city?: string;
  bio?: string;
  detectedSkillIds: string[];
  detectedSkillNames: string[];
}

const CATEGORIES = [
  "TERRAIN",
  "VENTE",
  "ANIMATION",
  "GESTION",
  "LOGISTIQUE",
  "LANGUES",
] as const;

/**
 * `directAccess`: field agents, whose space opens as soon as the profile is saved (no HR review).
 * `canLeave`: the profile is already complete, so the agent may go back to their space without saving.
 * `onSaved` / `onCancel`: editing from the profile page; the wizard opens on the filled-in form and hands back
 * control instead of showing the confirmation screen.
 * `awaitingReview`: a project manager whose file is complete but not yet accepted by HR; the wizard opens on the
 * confirmation screen, which never offers the dashboard (the app stays closed until HR hires them).
 */
export function ProfileWizard({
  initial,
  directAccess = false,
  canLeave = false,
  onSaved,
  onCancel,
  awaitingReview = false,
}: {
  initial: ProfileInitialData;
  directAccess?: boolean;
  canLeave?: boolean;
  awaitingReview?: boolean;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();

  // Navigation dans le wizard
  const [step, setStep] = React.useState<WizardStep>(onSaved ? "form" : awaitingReview ? "submitted" : "choice");

  // États du formulaire
  const [name, setName] = React.useState(initial.name || "");
  const [phone, setPhone] = React.useState(initial.phone || "");
  const initialRegion = React.useMemo(() => findRegionByCity(initial.city), [initial.city]);
  const [governorate, setGovernorate] = React.useState(initialRegion?.governorate || "");
  const [delegation, setDelegation] = React.useState(initialRegion?.city || "");
  const [bio, setBio] = React.useState(initial.bio || "");
  const [selectedSkillIds, setSelectedSkillIds] = React.useState<Set<string>>(
    () => new Set(initial.skills.map((s) => s.id))
  );

  const delegationsForGov = React.useMemo(() => {
    const govObj = TUNISIA_REGIONS.find((g) => g.name === governorate);
    return govObj ? govObj.delegations : [];
  }, [governorate]);

  // État de détection IA / CV
  const [extractedFromCv, setExtractedFromCv] = React.useState(false);
  const [detectedSkillIds, setDetectedSkillIds] = React.useState<Set<string>>(new Set());
  const [uploadedFileName, setUploadedFileName] = React.useState<string | null>(null);

  // États d'upload & drag-and-drop
  const [dragOver, setDragOver] = React.useState(false);
  const [isExtracting, setIsExtracting] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // États de soumission et validation stricte
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    name?: string;
    phone?: string;
    governorate?: string;
    delegation?: string;
    bio?: string;
    skills?: string;
  }>({});
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = React.useState(false);

  // Validation stricte des 5 critères obligatoires
  const validateFields = (currentValues = {
    currName: name,
    currPhone: phone,
    currGov: governorate,
    currDel: delegation,
    currBio: bio,
    currSkills: selectedSkillIds,
  }) => {
    const errors: {
      name?: string;
      phone?: string;
      governorate?: string;
      delegation?: string;
      bio?: string;
      skills?: string;
    } = {};

    // 1. Nom complet : obligatoire (au moins 2 caractères)
    if (!currentValues.currName || currentValues.currName.trim().length < 2) {
      errors.name = "Le nom complet est obligatoire (au moins 2 caractères).";
    }

    // 2. Téléphone : obligatoire (au moins 8 chiffres)
    const digitsOnly = (currentValues.currPhone || "").replace(/\D/g, "");
    if (!currentValues.currPhone || digitsOnly.length < 8) {
      errors.phone = "Numéro de téléphone requis (au moins 8 chiffres).";
    }

    // 3. Gouvernorat & Ville : explicitement sélectionnés
    if (!currentValues.currGov || currentValues.currGov.trim().length === 0) {
      errors.governorate = "Veuillez sélectionner un gouvernorat tunisien.";
    }
    if (!currentValues.currDel || currentValues.currDel.trim().length === 0) {
      errors.delegation = "Veuillez sélectionner une ville / délégation.";
    }

    // 4. Bio / Présentation : minimum 20 caractères
    if (!currentValues.currBio || currentValues.currBio.trim().length < 20) {
      errors.bio = "La présentation est obligatoire (au moins 20 caractères décrivant votre parcours).";
    }

    // 5. Compétences : au moins 1 compétence sélectionnée
    if (currentValues.currSkills.size < 1) {
      errors.skills = "Veuillez sélectionner au moins une compétence dans la grille ci-dessous.";
    }

    return errors;
  };

  // Gestion du Drag & Drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = () => {
    setDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      processPdfFile(files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processPdfFile(files[0]);
    }
  };

  // Traitement et appel à l'API d'extraction
  const processPdfFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setUploadError("Veuillez sélectionner un fichier au format PDF uniquement.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Le fichier est trop volumineux (taille maximale : 5 Mo).");
      return;
    }

    setUploadError(null);
    setIsExtracting(true);
    setUploadedFileName(file.name);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/profiles/extract-cv", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Erreur lors de l'analyse du CV.");
      }

      const extracted = data as ExtractedData;

      // Pré-remplissage des champs s'ils ont été détectés
      if (extracted.fullName && extracted.fullName.trim().length > 1) {
        setName(extracted.fullName.trim());
      }
      if (extracted.phone && extracted.phone.trim().length > 5) {
        setPhone(extracted.phone.trim());
      }

      // Sécurisation stricte de la localisation :
      // Si la ville extraite n'est pas reconnue en Tunisie (ex: Dakar, Sénégal), réinitialiser à vide ""
      if (extracted.city && extracted.city.trim().length > 1) {
        const detectedRegion = findRegionByCity(extracted.city);
        if (detectedRegion) {
          setGovernorate(detectedRegion.governorate);
          setDelegation(detectedRegion.city);
        } else {
          setGovernorate("");
          setDelegation("");
        }
      } else {
        setGovernorate("");
        setDelegation("");
      }

      if (extracted.bio && extracted.bio.trim().length >= 10) {
        setBio(extracted.bio.trim());
      }

      // Pré-sélection des compétences détectées
      if (extracted.detectedSkillIds && extracted.detectedSkillIds.length > 0) {
        const detectedSet = new Set(extracted.detectedSkillIds);
        setDetectedSkillIds(detectedSet);
        setSelectedSkillIds((prev) => {
          const next = new Set(prev);
          extracted.detectedSkillIds.forEach((id) => next.add(id));
          return next;
        });
      }

      setExtractedFromCv(true);
      // Bascule automatique vers le formulaire pré-rempli
      setStep("form");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Une erreur est survenue lors de l'extraction.";
      setUploadError(msg);
    } finally {
      setIsExtracting(false);
    }
  };

  // Bascule d'une compétence dans la grille
  const toggleSkill = (skillId: string) => {
    setSelectedSkillIds((prev) => {
      const next = new Set(prev);
      if (next.has(skillId)) {
        next.delete(skillId);
      } else {
        if (next.size >= 30) return next;
        next.add(skillId);
      }
      if (hasAttemptedSubmit) {
        const errs = validateFields({
          currName: name,
          currPhone: phone,
          currGov: governorate,
          currDel: delegation,
          currBio: bio,
          currSkills: next,
        });
        setFieldErrors(errs);
      }
      return next;
    });
  };

  // Soumission finale du profil
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);
    setFormError(null);

    // Validation stricte des 5 critères
    const errors = validateFields();
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setFormError("Veuillez renseigner tous les champs obligatoires indiqués en rouge ci-dessous.");
      return;
    }

    setIsSaving(true);
    setSaveSuccess(false);

    try {
      // 1. Mise à jour du nom utilisateur si modifié
      if (name.trim() !== initial.name) {
        const resUser = await api("/api/users/me/profile", {
          method: "PATCH",
          body: { name: name.trim() },
        });
        if (!resUser.ok) {
          throw new Error("Impossible de mettre à jour votre nom.");
        }
      }

      // 2. Mise à jour du profil professionnel
      const formattedCity = governorate
        ? delegation && delegation !== governorate
          ? `${governorate}, ${delegation}`
          : governorate
        : undefined;

      const resProfile = await api("/api/profiles/me", {
        method: "PATCH",
        body: {
          phone: phone.trim() || undefined,
          city: formattedCity,
          bio: bio.trim() || undefined,
          skillIds: Array.from(selectedSkillIds),
        },
      });

      if (!resProfile.ok) {
        throw new Error("Impossible d'enregistrer vos informations professionnelles.");
      }

      if (onSaved) {
        onSaved();
        return;
      }
      setSaveSuccess(true);
      setStep("submitted");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erreur lors de l'enregistrement.";
      setFormError(msg);
    } finally {
      setIsSaving(false);
    }
  };


  const [leaving, setLeaving] = React.useState(false);
  const handleLogout = () => {
    if (leaving) return;
    setLeaving(true);
    void signOut();
  };

  // ==========================================
  // VUE 1 : CHOIX INITIAL
  // ==========================================
  if (step === "choice") {
    return (
      <div className="grid w-full grid-cols-1 max-w-2xl gap-8 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-10">
        <div className="text-center space-y-2">
          <div className="mx-auto inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="size-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Configuration de votre Profil</h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Choisissez la manière dont vous souhaitez renseigner vos compétences et expériences.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* OPTION 1 : IMPORT CV */}
          <button
            type="button"
            onClick={() => setStep("upload")}
            className="group relative flex flex-col justify-between rounded-2xl border-2 border-primary/30 bg-primary/5 p-6 text-start transition-all hover:border-primary hover:bg-primary/10 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-semibold text-primary">
                <Sparkles className="size-3" /> Recommandé
              </span>
              <div className="size-11 rounded-xl bg-primary/15 text-primary grid place-items-center">
                <UploadCloud className="size-6" />
              </div>
              <h2 className="text-lg font-bold">Importer mon CV PDF</h2>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Extraction intelligente automatisée de vos coordonnées, bio et compétences en quelques secondes.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-primary group-hover:translate-x-1 transition-transform">
              Importer mon fichier <ArrowRight className="size-3.5" />
            </div>
          </button>

          {/* OPTION 2 : SAISIE MANUELLE */}
          <button
            type="button"
            onClick={() => {
              setExtractedFromCv(false);
              setStep("form");
            }}
            className="group flex flex-col justify-between rounded-2xl border border-border bg-background p-6 text-start transition-all hover:border-foreground/30 hover:bg-muted/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                Classique
              </span>
              <div className="size-11 rounded-xl bg-muted text-foreground grid place-items-center">
                <Edit3 className="size-6" />
              </div>
              <h2 className="text-lg font-bold">Remplir manuellement</h2>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Renseignez pas à pas vos informations personnelles et sélectionnez vos compétences dans la grille.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-foreground/80 group-hover:translate-x-1 transition-transform">
              Accéder au formulaire <ArrowRight className="size-3.5" />
            </div>
          </button>
        </div>

        <div className="flex flex-wrap justify-center gap-2 border-t border-border pt-4">
          {onCancel ? (
            <Button type="button" variant="outline" onClick={onCancel} className="text-xs">
              <ArrowLeft className="size-3.5 mr-1" /> Annuler
            </Button>
          ) : (
            <>
              {canLeave && (
                <Button type="button" variant="outline" onClick={() => router.push("/app")} className="text-xs">
                  <ArrowLeft className="size-3.5 mr-1" /> Retour à mon espace
                </Button>
              )}
              <Button type="button" variant="ghost" onClick={handleLogout} disabled={leaving} aria-busy={leaving} className="text-xs text-muted-foreground">
                <LogOut className="size-3.5 mr-1" /> Se déconnecter
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // VUE 2 : UPLOAD DU CV PDF
  // ==========================================
  if (step === "upload") {
    return (
      <div className="grid w-full grid-cols-1 max-w-xl gap-6 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-9">
        <div className="flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep("choice")}
            disabled={isExtracting}
            className="text-xs"
          >
            <ArrowLeft className="size-3.5 mr-1" /> Retour
          </Button>
          <span className="text-xs text-muted-foreground">Étape 1 sur 2</span>
        </div>

        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold tracking-tight">Déposez votre CV PDF</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Notre système analyse votre document et extrait vos informations pour pré-remplir votre profil.
          </p>
        </div>

        {/* Zone Drag & Drop */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !isExtracting && fileInputRef.current?.click()}
          className={`relative flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
            dragOver
              ? "border-primary bg-primary/10 scale-[1.01]"
              : isExtracting
              ? "border-primary/40 bg-muted/30 cursor-wait"
              : "border-border hover:border-primary/60 hover:bg-muted/40"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            disabled={isExtracting}
            className="hidden"
          />

          {isExtracting ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="size-10 animate-spin text-primary" />
              <p className="text-sm font-semibold text-foreground">🤖 Analyse de votre CV en cours…</p>
              <p className="text-xs text-muted-foreground">Extraction des compétences et coordonnées</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <div className="size-14 rounded-2xl bg-primary/10 text-primary grid place-items-center">
                <FileText className="size-7" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  Glissez-déposez votre CV ici ou <span className="text-primary font-semibold underline">parcourez</span>
                </p>
                <p className="text-xs text-muted-foreground">Format accepté : PDF uniquement (max 5 Mo)</p>
              </div>
            </div>
          )}
        </div>

        {/* Erreur d'upload & Bouton de repli */}
        {uploadError && (
          <div className="space-y-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
            <div className="flex items-start gap-2">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{uploadError}</span>
            </div>
            <div className="pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setExtractedFromCv(false);
                  setStep("form");
                }}
                className="w-full text-xs"
              >
                Passer au remplissage manuel
              </Button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-4">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setExtractedFromCv(false);
              setStep("form");
            }}
            disabled={isExtracting}
            className="text-xs"
          >
            Saisie manuelle directe
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={handleLogout} disabled={leaving} aria-busy={leaving} className="text-xs text-muted-foreground">
            <LogOut className="size-3 mr-1" /> Déconnexion
          </Button>
        </div>
      </div>
    );
  }

  // ==========================================
  // VUE 4 : CONFIRMATION POST-INSCRIPTION
  // ==========================================
  if (step === "submitted") {
    const selectedSkills = initial.skillOptions.filter((s) => selectedSkillIds.has(s.id));

    return (
      <div className="grid w-full grid-cols-1 max-w-2xl gap-8 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-10 animate-in fade-in zoom-in-95 duration-200">
        <div className="text-center space-y-4">
          <div className="mx-auto inline-flex size-20 items-center justify-center rounded-3xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
            <CheckCircle2 className="size-10" />
          </div>

          <div className="flex justify-center">
            {directAccess ? (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="size-3.5" /> Statut : Profil complété
              </span>
            ) : (
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-center text-xs font-semibold text-amber-700 dark:text-amber-400">
                <Clock className="size-3.5 animate-pulse" /> Statut : En cours de validation RH
              </span>
            )}
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl text-foreground">
              {directAccess ? "Profil enregistré !" : "Profil soumis avec succès !"}
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm max-w-lg mx-auto leading-relaxed">
              {directAccess
                ? "Merci d'avoir complété vos informations. Votre espace est ouvert : consultez les offres disponibles et postulez dès maintenant."
                : "Merci d'avoir complété vos informations. Votre candidature et votre grille de compétences sont actuellement en cours de vérification par notre équipe RH."}
            </p>
          </div>
        </div>

        {/* Récapitulatif rapide */}
        <div className="min-w-0 rounded-2xl border border-border bg-muted/30 p-4 space-y-4 sm:p-5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Récapitulatif de votre dossier
          </h2>

          <div className="grid gap-3 sm:grid-cols-2 text-xs sm:text-sm">
            <div className="space-y-0.5">
              <span className="text-muted-foreground text-xs">Nom complet</span>
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <User className="size-3.5 text-muted-foreground" /> {name || initial.name}
              </p>
            </div>

            <div className="space-y-0.5">
              <span className="text-muted-foreground text-xs">Téléphone</span>
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <Phone className="size-3.5 text-muted-foreground" /> {phone || "Non renseigné"}
              </p>
            </div>

            <div className="space-y-0.5">
              <span className="text-muted-foreground text-xs">Gouvernorat & Ville</span>
              <p className="font-semibold text-foreground flex items-center gap-1.5">
                <MapPin className="size-3.5 text-muted-foreground" />{" "}
                {governorate
                  ? `${governorate}${delegation && delegation !== governorate ? ` (${delegation})` : ""}`
                  : "Non renseigné"}
              </p>
            </div>

            <div className="space-y-0.5">
              <span className="text-muted-foreground text-xs">Compétences enregistrées</span>
              <p className="font-semibold text-primary">
                {selectedSkillIds.size} compétence(s) sélectionnée(s)
              </p>
            </div>
          </div>

          {selectedSkills.length > 0 && (
            <div className="border-t border-border/60 pt-3 space-y-2">
              <span className="text-xs text-muted-foreground">Vos compétences clés :</span>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {selectedSkills.map((sk) => (
                  <Badge key={sk.id} tone="neutral" className="text-[11px] font-normal">
                    {sk.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Boutons d'actions */}
        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          {directAccess ? (
            <Button
              type="button"
              onClick={() => router.push("/app")}
              className="min-h-11 w-full font-semibold shadow-sm sm:col-span-2"
            >
              <Briefcase className="size-4 mr-2" />
              Accéder à mon espace
            </Button>
          ) : (
            // Waiting for HR: no way into the app yet. Reloading the page opens it as soon as HR has hired them.
            <Button
              type="button"
              onClick={() => router.refresh()}
              className="min-h-11 w-full font-semibold shadow-sm sm:col-span-2"
            >
              <RotateCcw className="size-4 mr-2" />
              Actualiser mon statut
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setStep("form")}
            className="min-h-11 w-full text-xs"
          >
            <Edit3 className="size-4 mr-1.5" />
            Modifier mes informations
          </Button>
          <Button type="button" variant="ghost" onClick={handleLogout} disabled={leaving} aria-busy={leaving} className="min-h-11 w-full text-xs text-muted-foreground">
            <LogOut className="size-4 mr-1.5" />
            Déconnexion
          </Button>
        </div>
      </div>
    );
  }

  // ==========================================
  // VUE 3 : FORMULAIRE DE PROFIL COMPLET
  // ==========================================
  return (
    <div className="grid w-full grid-cols-1 max-w-3xl gap-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-9">
      {/* Header Formulaire */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Mon Profil Professionnel</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Vérifiez et complétez vos coordonnées ainsi que votre grille de compétences.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStep("choice")}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <RotateCcw className="size-3" /> Changer de mode
        </button>
      </div>

      {/* BANNIÈRE INFORMATIVE SI EXTRAIT PAR IA */}
      {extractedFromCv && (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-primary/40 bg-primary/10 p-4 sm:p-5 text-xs sm:text-sm shadow-sm">
          <div className="size-8 rounded-xl bg-primary/20 text-primary grid place-items-center shrink-0">
            <Sparkles className="size-4.5" />
          </div>
          <div className="space-y-1">
            <p className="font-bold text-foreground sm:text-base">
              💡 Informations extraites de votre CV {uploadedFileName ? `(${uploadedFileName})` : ""}
            </p>
            <p className="text-xs text-muted-foreground sm:text-sm leading-relaxed">
              Veuillez relire attentivement, vérifier votre localisation et ajuster votre bio avant d&apos;enregistrer.
            </p>
          </div>
        </div>
      )}

      {/* Feedback Messages */}
      {formError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {saveSuccess && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>Profil enregistré avec succès ! Redirection en cours…</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* COORDONNÉES */}
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Nom */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <User className="size-3.5 text-muted-foreground" /> Nom complet <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                const val = e.target.value;
                setName(val);
                if (hasAttemptedSubmit) {
                  setFieldErrors(validateFields({ currName: val, currPhone: phone, currGov: governorate, currDel: delegation, currBio: bio, currSkills: selectedSkillIds }));
                }
              }}
              placeholder="Ex : Karim Ben Salem"
              className={`w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 ${
                hasAttemptedSubmit && fieldErrors.name
                  ? "border-destructive focus:ring-destructive"
                  : "border-border focus:ring-primary"
              }`}
            />
            {hasAttemptedSubmit && fieldErrors.name && (
              <p className="text-[11px] font-medium text-destructive flex items-center gap-1 mt-1">
                <AlertCircle className="size-3 shrink-0" /> {fieldErrors.name}
              </p>
            )}
          </div>

          {/* Téléphone */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Phone className="size-3.5 text-muted-foreground" /> Téléphone <span className="text-destructive">*</span>
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => {
                const val = e.target.value;
                setPhone(val);
                if (hasAttemptedSubmit) {
                  setFieldErrors(validateFields({ currName: name, currPhone: val, currGov: governorate, currDel: delegation, currBio: bio, currSkills: selectedSkillIds }));
                }
              }}
              placeholder="+216 98 123 456"
              className={`w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 ${
                hasAttemptedSubmit && fieldErrors.phone
                  ? "border-destructive focus:ring-destructive"
                  : "border-border focus:ring-primary"
              }`}
            />
            {hasAttemptedSubmit && fieldErrors.phone && (
              <p className="text-[11px] font-medium text-destructive flex items-center gap-1 mt-1">
                <AlertCircle className="size-3 shrink-0" /> {fieldErrors.phone}
              </p>
            )}
          </div>

          {/* Gouvernorat */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <MapPin className="size-3.5 text-muted-foreground" /> Gouvernorat <span className="text-destructive">*</span>
            </label>
            <select
              value={governorate}
              onChange={(e) => {
                const newGov = e.target.value;
                setGovernorate(newGov);
                const govObj = TUNISIA_REGIONS.find((g) => g.name === newGov);
                const newDel = govObj?.delegations[0] || "";
                setDelegation(newDel);
                if (hasAttemptedSubmit) {
                  setFieldErrors(validateFields({ currName: name, currPhone: phone, currGov: newGov, currDel: newDel, currBio: bio, currSkills: selectedSkillIds }));
                }
              }}
              className={`w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 ${
                hasAttemptedSubmit && fieldErrors.governorate
                  ? "border-destructive focus:ring-destructive"
                  : "border-border focus:ring-primary"
              }`}
            >
              <option value="">Sélectionnez un gouvernorat</option>
              {TUNISIA_REGIONS.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.name}
                </option>
              ))}
            </select>
            {hasAttemptedSubmit && fieldErrors.governorate && (
              <p className="text-[11px] font-medium text-destructive flex items-center gap-1 mt-1">
                <AlertCircle className="size-3 shrink-0" /> {fieldErrors.governorate}
              </p>
            )}
          </div>

          {/* Ville / Délégation */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <MapPin className="size-3.5 text-muted-foreground" /> Ville / Délégation <span className="text-destructive">*</span>
            </label>
            <select
              value={delegation}
              onChange={(e) => {
                const newDel = e.target.value;
                setDelegation(newDel);
                if (hasAttemptedSubmit) {
                  setFieldErrors(validateFields({ currName: name, currPhone: phone, currGov: governorate, currDel: newDel, currBio: bio, currSkills: selectedSkillIds }));
                }
              }}
              disabled={!governorate}
              className={`w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none transition focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                hasAttemptedSubmit && fieldErrors.delegation
                  ? "border-destructive focus:ring-destructive"
                  : "border-border focus:ring-primary"
              }`}
            >
              <option value="">
                {governorate ? "Sélectionnez une délégation" : "Choisissez d'abord un gouvernorat"}
              </option>
              {delegationsForGov.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {hasAttemptedSubmit && fieldErrors.delegation && (
              <p className="text-[11px] font-medium text-destructive flex items-center gap-1 mt-1">
                <AlertCircle className="size-3 shrink-0" /> {fieldErrors.delegation}
              </p>
            )}
          </div>

          {/* Bio */}
          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-semibold text-foreground flex items-center justify-between">
              <span>Bio / Présentation professionnelle <span className="text-destructive">*</span></span>
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => {
                const newBio = e.target.value;
                setBio(newBio);
                if (hasAttemptedSubmit) {
                  setFieldErrors(validateFields({ currName: name, currPhone: phone, currGov: governorate, currDel: delegation, currBio: newBio, currSkills: selectedSkillIds }));
                }
              }}
              placeholder="Décrivez en 2 ou 3 phrases vos expériences clés sur le terrain, vos compétences ou diplômes..."
              className={`w-full resize-y rounded-xl border bg-background p-3.5 text-sm outline-none transition focus:ring-2 ${
                hasAttemptedSubmit && fieldErrors.bio
                  ? "border-destructive focus:ring-destructive"
                  : "border-border focus:ring-primary"
              }`}
            />
            <div className="mt-1 flex items-start justify-between gap-3 text-[11px]">
              {hasAttemptedSubmit && fieldErrors.bio ? (
                <p className="font-medium text-destructive flex items-center gap-1">
                  <AlertCircle className="size-3 shrink-0" /> {fieldErrors.bio}
                </p>
              ) : (
                <span className="text-muted-foreground">Au moins 20 caractères décrivant votre parcours</span>
              )}
              <span
                className={`shrink-0 whitespace-nowrap font-mono text-xs ${
                  bio.trim().length < 20 && hasAttemptedSubmit ? "text-destructive font-bold" : "text-muted-foreground"
                }`}
              >
                {bio.trim().length} / 20 min
              </span>
            </div>
          </div>
        </div>

        {/* GRILLE DE COMPÉTENCES PAR CATÉGORIES */}
        <div
          className={`space-y-4 rounded-2xl border p-3 sm:p-5 transition ${
            hasAttemptedSubmit && fieldErrors.skills
              ? "border-destructive/60 bg-destructive/5"
              : "border-border bg-card"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Grille de Compétences <span className="text-destructive">*</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Cochez vos savoir-faire pour maximiser vos opportunités de missions (au moins 1 compétence requise).
              </p>
            </div>
            <Badge tone={selectedSkillIds.size >= 1 ? "info" : "neutral"} className="shrink-0 whitespace-nowrap font-mono text-xs">
              {selectedSkillIds.size} / 30
            </Badge>
          </div>

          {hasAttemptedSubmit && fieldErrors.skills && (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
              <AlertCircle className="size-4 shrink-0" />
              <span>{fieldErrors.skills}</span>
            </div>
          )}

          <div className="space-y-5 pt-2">
            {CATEGORIES.map((category) => {
              const options = initial.skillOptions.filter((s) => s.category === category);
              if (!options.length) return null;

              return (
                <div key={category} className="space-y-2">
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {category}
                  </h3>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {options.map((skill) => {
                      const isSelected = selectedSkillIds.has(skill.id);
                      const isAutoDetected = detectedSkillIds.has(skill.id);

                      return (
                        <label
                          key={skill.id}
                          className={`flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-medium leading-snug transition ${
                            isSelected
                              ? "border-primary bg-primary/10 text-primary dark:bg-primary/20"
                              : "border-border bg-background hover:bg-muted"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSkill(skill.id)}
                            className="size-4 shrink-0 rounded border-border text-primary accent-primary"
                          />
                          <span className="min-w-0 flex-1 hyphens-auto">{skill.name}</span>
                          {isAutoDetected && (
                            <span title="Détecté sur votre CV" className="text-[10px] text-primary shrink-0">
                              ✨
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Actions Soumission */}
        <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel ?? (() => setStep("choice"))}
            disabled={isSaving}
            className="w-full text-xs sm:w-auto"
          >
            <ArrowLeft className="size-3.5 mr-1" /> {onCancel ? "Annuler" : "Revenir au choix"}
          </Button>

          <Button
            type="submit"
            disabled={isSaving}
            className="min-h-11 w-full px-6 text-sm font-semibold shadow-sm sm:w-auto"
          >
            {isSaving ? <Loader2 className="size-4 animate-spin mr-2" /> : <Check className="size-4 mr-2" />}
            {isSaving ? "Enregistrement…" : "Enregistrer mon profil"}
          </Button>
        </div>
      </form>

    </div>
  );
}
