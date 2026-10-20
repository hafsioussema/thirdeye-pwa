"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api, homeFor, refreshSession, safeNext, type SessionBody } from "@/lib/client/api";
import { PasswordField } from "./password-field";

export function LoginForm() {
  const t = useTranslations("Auth.login");
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [pending, setPending] = React.useState(false);
  const [restoring, setRestoring] = React.useState(Boolean(next));
  const [error, setError] = React.useState<string | null>(null);
  const alertRef = React.useRef<HTMLDivElement>(null);

  // Arriving from a protected page with an expired access cookie: try the refresh cookie once before asking for a password.
  React.useEffect(() => {
    if (!next) return;
    let cancelled = false;
    // The one shared refresh (refreshSession): a second, parallel refresh with the same cookie would end the session.
    refreshSession().then((ok) => {
      if (cancelled) return;
      if (ok) router.replace(next);
      else setRestoring(false);
    });
    return () => { cancelled = true; };
  }, [next, router]);

  React.useEffect(() => { if (error) alertRef.current?.focus(); }, [error]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const r = await api<SessionBody>("/api/auth/login", { method: "POST", body: { email: String(form.get("email")).trim(), password: String(form.get("password")) } });
    if (r.ok) return router.replace(next && !r.data.user.mustChangePassword ? next : homeFor(r.data.user));
    setPending(false);
    setError(r.network ? t("network") : r.status === 429 ? t("tooMany") : t("invalid"));
  }

  if (restoring) return <p role="status" className="py-10 text-center text-muted-foreground">{t("restoring")}</p>;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </div>
      {error && (
        <div ref={alertRef} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</div>
      )}
      <Field id="email" name="email" type="email" inputMode="email" autoComplete="username" required label={t("email")} />
      <PasswordField id="password" name="password" autoComplete="current-password" required label={t("password")} />
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>{pending ? t("submitting") : t("submit")}</Button>
      <p className="text-center text-sm">
        {t("noAccount")}{" "}
        <Link href="/inscription" className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">{t("create")}</Link>
      </p>
    </form>
  );
}
