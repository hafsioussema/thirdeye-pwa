"use client";

import { PencilLine, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { CAMPAIGN_TYPES } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";

type Errors = Partial<Record<"name" | "client" | "budget" | "dates", string>>;

/** At most 3 decimals: the API refuses more (millimes). Accepts "1250,5" as typed on a French keyboard. */
const parseBudget = (raw: string) => {
  const v = Number(raw.trim().replace(",", "."));
  return Number.isFinite(v) && v > 0 && Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6 ? v : null;
};

/**
 * Create a draft, or edit a campaign: a full-screen sheet on phones, a centred dialog from 640px (native <dialog>:
 * focus trap and Esc for free). Checked here first, so most mistakes show under their field before any request.
 */
export function CampaignFormDialog({ today, campaign }: { today: string; campaign?: CampaignView }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const summary = React.useRef<HTMLDivElement>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [errors, setErrors] = React.useState<Errors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const edit = Boolean(campaign);
  const prefix = campaign ? `c-${campaign.id}` : "c-new";
  const titleId = `${prefix}-title`;
  const messages = [...Object.values(errors), ...(serverError ? [serverError] : [])];

  React.useEffect(() => { if (messages.length) summary.current?.focus(); }, [messages.length]);

  function reset() {
    setFormKey((k) => k + 1); // fresh inputs next time it opens
    setErrors({});
    setServerError(null);
    setPending(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const name = text("name");
    const client = text("client");
    const objective = text("objective");
    const budget = parseBudget(text("budget"));
    const startsAt = text("startsAt");
    const endsAt = text("endsAt");

    const next: Errors = {};
    if (name.length < 2) next.name = t("errors.name");
    if (!client) next.client = t("errors.client");
    if (budget === null) next.budget = t("errors.budget");
    if (!startsAt || !endsAt || endsAt < startsAt) next.dates = t("errors.dates");
    else if (startsAt < today && startsAt !== campaign?.startsAt) next.dates = t("errors.pastStart");
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;

    setPending(true);
    const body = { name, client, type: text("type"), budget, startsAt, endsAt, ...(objective ? { objective } : edit && { objective: null }) };
    const r = campaign
      ? await api(`/api/campaigns/${campaign.id}`, { method: "PATCH", body })
      : await api("/api/campaigns", { method: "POST", body });
    if (r.ok) {
      // Close and refresh in one transition, so the list updates as the sheet goes away.
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    setServerError(r.network ? t("errors.network") : r.status === 409 ? t("errors.locked") : r.status === 400 ? t("errors.invalid") : t("errors.generic"));
  }

  return (
    <>
      {campaign ? (
        <Button variant="outline" size="sm" onClick={() => dialog.current?.showModal()}>
          <PencilLine />{t("actions.edit")}<span className="sr-only">: {campaign.name}</span>
        </Button>
      ) : (
        <Button variant="pop" onClick={() => dialog.current?.showModal()}><Plus />{t("new")}</Button>
      )}
      <dialog
        ref={dialog}
        onClose={reset}
        aria-labelledby={titleId}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-lg sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form key={formKey} onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={titleId} className="text-xl font-bold">{t(edit ? "form.editTitle" : "form.createTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("form.lead")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("form.close")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {messages.length > 0 && (
              <div ref={summary} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
                <p className="font-semibold">{t("errors.summary")}</p>
                <ul className="mt-1 grid gap-0.5">{messages.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}

            <Field id={`${prefix}-name`} name="name" required maxLength={80} autoComplete="off" label={t("form.name")} defaultValue={campaign?.name} error={errors.name} />
            <Field id={`${prefix}-client`} name="client" required maxLength={80} autoComplete="organization" label={t("form.client")} hint={t("form.clientHint")} defaultValue={campaign?.client} error={errors.client} />

            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-objective`}>{t("form.objective")}</Label>
              <textarea
                id={`${prefix}-objective`}
                name="objective"
                rows={3}
                maxLength={500}
                defaultValue={campaign?.objective ?? ""}
                aria-describedby={`${prefix}-objective-hint`}
                className="min-h-24 rounded-sm border border-input bg-card px-3 py-2.5 text-base"
              />
              <p id={`${prefix}-objective-hint`} className="text-sm text-muted-foreground">{t("form.objectiveHint")}</p>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-type`}>{t("form.type")}</Label>
              <select id={`${prefix}-type`} name="type" defaultValue={campaign?.type ?? CAMPAIGN_TYPES[0]} className="min-h-12 rounded-sm border border-input bg-card px-3 text-base">
                {CAMPAIGN_TYPES.map((type) => <option key={type} value={type}>{t(`types.${type}`)}</option>)}
              </select>
            </div>

            <Field
              id={`${prefix}-budget`}
              name="budget"
              required
              inputMode="decimal"
              autoComplete="off"
              label={t("form.budget")}
              hint={t("form.budgetHint")}
              defaultValue={campaign ? String(campaign.budget).replace(".", ",") : undefined}
              error={errors.budget}
            />

            <div className="grid grid-cols-2 gap-3">
              <Field id={`${prefix}-from`} name="startsAt" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required label={t("form.startsAt")}
                defaultValue={campaign?.startsAt ?? today} min={edit ? undefined : today} error={errors.dates} />
              <Field id={`${prefix}-to`} name="endsAt" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required label={t("form.endsAt")}
                defaultValue={campaign?.endsAt ?? today} min={edit ? undefined : today} />
            </div>
          </div>

          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>
              {pending ? t("form.saving") : t(edit ? "form.save" : "form.create")}
            </Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
