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

type Initial = { name: string; phone: string; bio: string; skills: string[] };

export function ProfileForm({ initial }: { initial: Initial }) {
  const t = useTranslations("Auth.pending");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const skills = String(f.get("skills")).split(",").map((s) => s.trim()).filter(Boolean);
    setPending(true);
    setSaved(false);
    setError(null);
    const body: Record<string, unknown> = { name: String(f.get("name")).trim(), bio: String(f.get("bio")), skills: [...new Set(skills)].slice(0, 30) };
    const phone = String(f.get("phone")).trim();
    if (phone) body.phone = phone;
    const r = await api("/api/users/me/profile", { method: "PATCH", body });
    setPending(false);
    if (r.ok) setSaved(true);
    else setError(((r.data as { message?: unknown })?.message ?? "").toString());
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    clearOfflineCopy(); // the offline copy of the equipment must not outlive the session
    clearCampaignsOfflineCopy(); // nor the campaigns copy and the expenses waiting to be sent
    router.replace("/connexion");
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      <Field id="p-name" name="name" required defaultValue={initial.name} autoComplete="name" label={t("name")} />
      <Field id="p-phone" name="phone" type="tel" inputMode="tel" defaultValue={initial.phone} autoComplete="tel" label={t("phone")} />
      <div className="grid gap-1.5">
        <Label htmlFor="p-bio">{t("bio")}</Label>
        <textarea id="p-bio" name="bio" rows={4} maxLength={2000} defaultValue={initial.bio} className="w-full rounded-sm border border-input bg-card px-4 py-3 text-base" />
      </div>
      <Field id="p-skills" name="skills" defaultValue={initial.skills.join(", ")} label={t("skills")} hint={t("skillsHint")} />
      <div role="status" aria-live="polite">{saved && <p className="font-medium text-success">{t("saved")}</p>}{error && <p role="alert" className="font-medium text-danger">{error}</p>}</div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? t("saving") : t("save")}</Button>
        <Button type="button" variant="ghost" onClick={logout}><LogOut />{t("logout")}</Button>
      </div>
    </form>
  );
}
