"use client";

import { Building2, HardHat, Megaphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api, homeFor, type SessionBody } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { PasswordField } from "./password-field";

const roles = [
  { value: "COMPANY", Icon: Building2 },
  { value: "PROJECT_MANAGER", Icon: HardHat },
  { value: "SALES_PROMOTER", Icon: Megaphone },
] as const;

type Errors = Partial<Record<"role" | "name" | "email" | "password", string>>;

export function RegisterForm() {
  const t = useTranslations("Auth.register");
  const router = useRouter();
  const [role, setRole] = React.useState<string>("");
  const [errors, setErrors] = React.useState<Errors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const hasErrors = Object.keys(errors).length > 0 || formError;

  React.useEffect(() => { if (hasErrors) summaryRef.current?.focus(); }, [hasErrors, errors, formError]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim();
    const email = String(f.get("email")).trim();
    const password = String(f.get("password"));
    const next: Errors = {};
    if (!role) next.role = t("roleRequired");
    if (!name) next.name = t("nameRequired");
    if (!/^\S+@\S+\.\S+$/.test(email)) next.email = t("emailInvalid");
    if (password.length < 12) next.password = t("tooShort");
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    setPending(true);
    const r = await api<SessionBody>("/api/auth/register", { method: "POST", body: { email, name, password, role } });
    if (r.ok) return router.replace(homeFor(r.data.user));
    setPending(false);
    if (r.status === 409) setErrors({ email: t("exists") });
    else setFormError(t("invalid"));
  }

  const messages = [...Object.entries(errors), ...(formError ? [["form", formError]] : [])] as [string, string][];
  const fieldId: Record<string, string> = { role: "role-company", name: "name", email: "email", password: "password" };

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </div>

      {messages.length > 0 && (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
          <p className="font-semibold">{t("summary")}</p>
          <ul className="mt-1 grid gap-0.5">
            {messages.map(([k, m]) => (
              <li key={k}>{fieldId[k] ? <a href={`#${fieldId[k]}`} className="underline underline-offset-2">{m}</a> : m}</li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("role")}</legend>
        <div className="grid gap-2" role="radiogroup" aria-required="true">
          {roles.map(({ value, Icon }) => {
            const active = role === value;
            return (
              <label
                key={value}
                className={cn(
                  "flex min-h-16 cursor-pointer items-start gap-3 rounded-md border px-4 py-3 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                  active ? "border-primary bg-muted ring-1 ring-primary" : "border-input bg-card hover:bg-muted",
                )}
              >
                <input id={value === "COMPANY" ? "role-company" : undefined} type="radio" name="role" value={value} checked={active} onChange={() => setRole(value)} className="sr-only" />
                <Icon className={cn("mt-0.5 size-6 shrink-0", active ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                <span className="grid">
                  <span className="font-semibold">{t(`roles.${value}.title`)}</span>
                  <span className="text-sm text-muted-foreground">{t(`roles.${value}.text`)}</span>
                </span>
              </label>
            );
          })}
        </div>
        {errors.role && <p className="text-sm font-medium text-danger">{errors.role}</p>}
      </fieldset>

      <Field id="name" name="name" autoComplete="name" required label={t("name")} error={errors.name} />
      <Field id="email" name="email" type="email" inputMode="email" autoComplete="username" required label={t("email")} error={errors.email} />
      <PasswordField id="password" name="password" autoComplete="new-password" required label={t("password")} hint={t("passwordHint")} error={errors.password} />

      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>{pending ? t("submitting") : t("submit")}</Button>
      <p className="text-center text-sm text-muted-foreground">{t("terms")}</p>
      <p className="text-center text-sm">
        {t("haveAccount")}{" "}
        <Link href="/connexion" className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">{t("login")}</Link>
      </p>
    </form>
  );
}
