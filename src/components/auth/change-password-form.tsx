"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api, type SessionBody } from "@/lib/client/api";
import { PasswordField } from "./password-field";

export function ChangePasswordForm() {
  const t = useTranslations("Auth.change");
  const tr = useTranslations("Auth.register");
  const router = useRouter();
  const [errors, setErrors] = React.useState<{ current?: string; next?: string }>({});
  const [pending, setPending] = React.useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const currentPassword = String(f.get("current"));
    const newPassword = String(f.get("next"));
    if (newPassword.length < 12) return setErrors({ next: tr("tooShort") });
    setErrors({});
    setPending(true);
    const r = await api("/api/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });
    if (!r.ok) {
      setPending(false);
      return setErrors(r.status === 400 ? { current: t("wrong") } : { next: tr("invalid") });
    }
    const me = await api<SessionBody["user"]>("/api/users/me");
    const staffPending = me.ok && ["PROJECT_MANAGER", "SALES_PROMOTER"].includes(me.data.role) && !me.data.hiredAt;
    router.replace(staffPending ? "/profil" : "/app");
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </div>
      <PasswordField id="current" name="current" autoComplete="current-password" required label={t("current")} error={errors.current} />
      <PasswordField id="next" name="next" autoComplete="new-password" required label={t("new")} hint={t("hint")} error={errors.next} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>{pending ? t("submitting") : t("submit")}</Button>
    </form>
  );
}
