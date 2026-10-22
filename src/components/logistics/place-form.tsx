"use client";

import { Archive, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { PLACE_KINDS } from "@/lib/logistics/schemas";

/** Add a depot or a site. */
export function PlaceForm() {
  const t = useTranslations("App.logistics");
  const router = useRouter();
  const form = React.useRef<HTMLFormElement>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const opt = (k: string) => String(f.get(k) ?? "").trim() || undefined;
    setPending(true);
    setError(false);
    const r = await api("/api/logistics/places", { method: "POST", body: { kind: String(f.get("kind")), name: String(f.get("name") ?? ""), address: opt("address"), city: opt("city") } });
    setPending(false);
    if (!r.ok) return setError(true);
    form.current?.reset();
    router.refresh();
  }

  return (
    <form ref={form} onSubmit={submit} className="grid gap-4" aria-labelledby="place-form-title">
      <h2 id="place-form-title" className="text-base font-semibold">{t("places.add")}</h2>
      <fieldset className="grid min-w-0 gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t("places.kind")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {PLACE_KINDS.map((k, i) => (
            <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-card px-3 has-[:checked]:border-primary has-[:checked]:bg-muted">
              <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="size-4 accent-[var(--color-primary)]" />
              {t(`kind.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="place-name" name="name" label={t("places.name")} required maxLength={80} />
      <Field id="place-address" name="address" label={t("places.address")} maxLength={160} />
      <Field id="place-city" name="city" label={t("places.city")} maxLength={60} />
      {error && <p role="alert" className="text-sm font-medium text-danger">{t("places.error")}</p>}
      <Button type="submit" disabled={pending}><Plus aria-hidden="true" />{t("places.submit")}</Button>
    </form>
  );
}

/** Archive an empty place (the API refuses one that still holds equipment). */
export function ArchivePlaceButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("App.logistics.places");
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  async function archive() {
    const r = await api<{ code?: string }>(`/api/logistics/places/${id}`, { method: "PATCH", body: { archived: true } });
    if (r.ok) return router.refresh();
    setError(r.data?.code === "PLACE_NOT_EMPTY" ? t("notEmpty") : t("error"));
  }
  return (
    <div className="grid justify-items-end gap-1">
      <Button variant="ghost" size="icon" aria-label={t("archive", { name })} onClick={archive}><Archive /></Button>
      {error && <p role="alert" className="max-w-[20ch] text-end text-sm text-danger">{error}</p>}
    </div>
  );
}
