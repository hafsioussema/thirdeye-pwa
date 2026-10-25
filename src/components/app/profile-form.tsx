"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { clearCampaignsOfflineCopy } from "@/components/campaigns/use-campaigns-offline";
import { clearOfflineCopy } from "@/components/logistics/use-offline";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { clearOfflineData } from "@/lib/offline/cache";

type SkillOption = { id: string; name: string; category: string };
type Initial = { name: string; phone: string; bio: string; skills: SkillOption[]; skillOptions: SkillOption[] };

const categories = ["TERRAIN", "VENTE", "ANIMATION", "GESTION", "LOGISTIQUE", "LANGUES"] as const;

type ErrorPayload = { code?: string; fields?: string[] };
type FormError = { summary: string; fields: Record<string, string> };

function errorFor(result: { status: number; data: unknown }, t: (key: string) => string): FormError {
  const payload = typeof result.data === "object" && result.data !== null ? result.data as ErrorPayload : {};
  if (result.status === 0) return { summary: t("errors.network"), fields: {} };
  if (result.status === 401) return { summary: t("errors.session"), fields: {} };
  if (payload.code === "UNKNOWN_SKILLS") return { summary: t("errors.unknownSkills"), fields: { skills: t("errors.unknownSkills") } };
  if (payload.code === "VALIDATION_ERROR") {
    if (payload.fields?.includes("phone")) return { summary: t("errors.phone"), fields: { phone: t("errors.phone") } };
    if (payload.fields?.includes("name")) return { summary: t("errors.name"), fields: { name: t("errors.name") } };
    if (payload.fields?.includes("bio")) return { summary: t("errors.bio"), fields: { bio: t("errors.bio") } };
    return { summary: t("errors.validation"), fields: {} };
  }
  return { summary: t("errors.generic"), fields: {} };
}

export function ProfileForm({ initial }: { initial: Initial }) {
  const t = useTranslations("Auth.pending");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [selectedSkillIds, setSelectedSkillIds] = React.useState(() => new Set(initial.skills.map((skill) => skill.id)));
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [summaryError, setSummaryError] = React.useState<string | null>(null);
  const summaryRef = React.useRef<HTMLDivElement>(null);

  function showError(summary: string, fields: Record<string, string> = {}) {
    setSaved(false);
    setSummaryError(summary);
    setFieldErrors(fields);
    requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function toggleSkill(skillId: string, checked: boolean) {
    if (checked && !selectedSkillIds.has(skillId) && selectedSkillIds.size >= 30) {
      setFieldErrors((errors) => ({ ...errors, skills: t("errors.skillsLimit") }));
      return;
    }
    setFieldErrors((current) => ({ ...current, skills: "" }));
    setSelectedSkillIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(skillId);
      } else {
        next.delete(skillId);
      }
      return next;
    });
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setSaved(false);
    setSummaryError(null);
    setFieldErrors({});

    const legacy = await api("/api/users/me/profile", {
      method: "PATCH",
      body: { name: String(f.get("name")).trim() },
    });
    if (!legacy.ok) {
      const error = errorFor(legacy, t);
      showError(error.summary, error.fields);
      setPending(false);
      return;
    }

    const profile = await api("/api/profiles/me", {
      method: "PATCH",
      body: { bio: String(f.get("bio")), phone: String(f.get("phone")).trim(), skillIds: [...selectedSkillIds] },
    });
    setPending(false);
    if (profile.ok) setSaved(true);
    else {
      const error = errorFor(profile, t);
      showError(error.summary, error.fields);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    await clearOfflineData(); // saved offline pages hold this user's data
    clearOfflineCopy(); // the offline copy of the equipment must not outlive the session
    clearCampaignsOfflineCopy(); // nor the campaigns copy and the expenses waiting to be sent
    router.replace("/connexion");
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      {summaryError && <div ref={summaryRef} tabIndex={-1} role="alert" aria-live="assertive" className="rounded-sm border border-danger bg-danger-soft p-3 text-sm font-medium text-danger">{summaryError}</div>}
      <Field id="p-name" name="name" required defaultValue={initial.name} autoComplete="name" label={t("name")} error={fieldErrors.name} />
      <Field id="p-phone" name="phone" type="tel" inputMode="tel" defaultValue={initial.phone} autoComplete="tel" label={t("phone")} error={fieldErrors.phone} />
      <div className="grid gap-1.5">
        <Label htmlFor="p-bio">{t("bio")}</Label>
        <textarea id="p-bio" name="bio" rows={4} maxLength={2000} defaultValue={initial.bio} aria-invalid={fieldErrors.bio ? true : undefined} aria-describedby={fieldErrors.bio ? "p-bio-error" : undefined} className="w-full rounded-sm border border-input bg-card px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        {fieldErrors.bio && <p id="p-bio-error" role="alert" className="text-sm font-medium text-danger">{fieldErrors.bio}</p>}
      </div>
      <fieldset aria-describedby={fieldErrors.skills ? "p-skills-error" : undefined} className="grid gap-3 rounded-md border border-input p-4">
        <legend className="px-1 font-semibold">{t("skills")}</legend>
        <p className="text-sm text-muted-foreground">{t("skillsHint")}</p>
        <p className="text-sm font-medium" aria-live="polite">{t("skillsCount", { count: selectedSkillIds.size })}</p>
        {categories.map((category) => {
          const options = initial.skillOptions.filter((skill) => skill.category === category);
          if (!options.length) return null;
          return (
            <fieldset key={category} className="grid gap-1 border-t border-border pt-3">
              <legend className="text-sm font-semibold">{t(`categories.${category}`)}</legend>
              {options.map((skill) => (
                <div key={skill.id} className="flex min-h-11 items-center gap-3 rounded-sm px-2 py-1 outline-none hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
                  <input id={`p-skill-${skill.id}`} type="checkbox" name="skillIds" value={skill.id} checked={selectedSkillIds.has(skill.id)} onChange={(event) => toggleSkill(skill.id, event.currentTarget.checked)} className="size-5 accent-primary" />
                  <label htmlFor={`p-skill-${skill.id}`} className="flex min-h-11 flex-1 cursor-pointer items-center">{skill.name}</label>
                </div>
              ))}
            </fieldset>
          );
        })}
        {!initial.skillOptions.length && <p className="text-sm text-muted-foreground">{t("noSkills")}</p>}
        {fieldErrors.skills && <p id="p-skills-error" role="alert" className="text-sm font-medium text-danger">{fieldErrors.skills}</p>}
      </fieldset>
      <div role="status" aria-live="polite">{saved && <p className="font-medium text-success">{t("saved")}</p>}</div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? t("saving") : t("save")}</Button>
        <Button type="button" variant="ghost" onClick={logout}><LogOut />{t("logout")}</Button>
      </div>
    </form>
  );
}
