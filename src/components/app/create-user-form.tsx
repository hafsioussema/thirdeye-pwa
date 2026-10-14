"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PasswordField } from "@/components/auth/password-field";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";

const roles = ["HYPERMARKET", "HR_MANAGER", "ADMIN"] as const;

export function CreateUserForm() {
  const t = useTranslations("App.admin");
  const tr = useTranslations("App.roles");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [msg, setMsg] = React.useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [emailError, setEmailError] = React.useState<string>();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setPending(true);
    setMsg(null);
    setEmailError(undefined);
    const r = await api("/api/users", { method: "POST", body: { name: String(f.get("name")).trim(), email: String(f.get("email")).trim(), password: String(f.get("password")), role: String(f.get("role")) } });
    setPending(false);
    if (r.ok) {
      form.reset();
      setMsg({ tone: "ok", text: t("created") });
      return router.refresh();
    }
    if (r.status === 409) return setEmailError(t("exists"));
    setMsg({ tone: "error", text: ((r.data as { message?: string[] | string })?.message ?? "").toString() });
  }

  return (
    <details className="group rounded-lg border border-border bg-card">
      <summary className="flex min-h-14 cursor-pointer items-center px-5 font-semibold">{t("add")}</summary>
      <div className="border-t border-border p-5">
      <form onSubmit={onSubmit} className="grid gap-4 sm:max-w-md">
        <p className="text-sm text-muted-foreground">{t("addLead")}</p>
        <Field id="u-name" name="name" required label={t("name")} />
        <Field id="u-email" name="email" type="email" inputMode="email" required label={t("email")} error={emailError} />
        <PasswordField id="u-password" name="password" autoComplete="new-password" required minLength={12} label={t("password")} />
        <div className="grid gap-1.5">
          <Label htmlFor="u-role">{t("role")}</Label>
          <select id="u-role" name="role" defaultValue="HYPERMARKET" className="min-h-12 rounded-sm border border-input bg-card px-3 text-base">
            {roles.map((r) => <option key={r} value={r}>{tr(r)}</option>)}
          </select>
        </div>
        {msg && <p role={msg.tone === "error" ? "alert" : "status"} className={msg.tone === "ok" ? "font-medium text-success" : "font-medium text-danger"}>{msg.text}</p>}
        <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? t("creating") : t("create")}</Button>
      </form>
      </div>
    </details>
  );
}
