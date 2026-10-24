"use client";

import { Plus, Rocket, Save, Trash2, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import type { LogisticsItem, Stand } from "@/lib/campaigns/emna-integrations";
import type { CampaignView, CreateCampaignView } from "@/lib/campaigns/schemas";
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_TYPES,
  type CampaignType,
  dayCount,
  estimatePrice,
  needsCost,
  PROMOTER_LEVELS,
  type PromoterLevel,
  sumTnd,
} from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { formatTnd, parseTnd } from "./format";
import { View3dButton } from "./view-3d-button";

type StandRow = { key: number; standId: string; from: string; to: string };
type ItemRow = { key: number; itemId: string; quantity: string };
type Rates = Record<PromoterLevel | "any", number>;

const select = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";

function Section({ id, title, sample, children }: { id: string; title: string; sample?: string; children: React.ReactNode }) {
  return (
    <Card className="grid gap-4 p-4 sm:p-6" aria-labelledby={id}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={id} className="text-xl font-semibold">{title}</h2>
        {sample && <Badge tone="info">{sample}</Badge>}
      </div>
      {children}
    </Card>
  );
}

/**
 * The whole campaign on one page: details, budget, stands to book, team, logistics and launch, with a live cost
 * estimate. Creating sends everything at once; editing changes the campaign itself (its stands live on its page).
 */
export function CampaignForm({ today, campaign, stands, items, rates, sample }: {
  today: string;
  campaign?: CampaignView;
  stands: Stand[];
  items: LogisticsItem[];
  rates: Rates;
  sample: { stands: boolean; promoters: boolean; logistics: boolean };
}) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const nextKey = React.useRef(1);
  const edit = Boolean(campaign);
  const needs = campaign?.needs;

  const [type, setType] = React.useState<CampaignType>(campaign?.type ?? CAMPAIGN_TYPES[0]);
  const [startsAt, setStartsAt] = React.useState(campaign?.startsAt ?? today);
  const [endsAt, setEndsAt] = React.useState(campaign?.endsAt ?? today);
  const [budget, setBudget] = React.useState(campaign ? String(campaign.budget).replace(".", ",") : "");
  const [standRows, setStandRows] = React.useState<StandRow[]>([]);
  const [promoters, setPromoters] = React.useState(String(needs?.promoters.count ?? 0));
  const [level, setLevel] = React.useState<PromoterLevel | "">(needs?.promoters.level ?? "");
  const [itemRows, setItemRows] = React.useState<ItemRow[]>(
    () => (needs?.logistics ?? []).map((l, i) => ({ key: -1 - i, itemId: l.itemId, quantity: String(l.quantity) })), // new rows get positive keys
  );
  const [launch, setLaunch] = React.useState(false);
  const [errors, setErrors] = React.useState<string[]>([]);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();

  React.useEffect(() => { if (errors.length) summaryRef.current?.focus(); }, [errors]);

  const allowed = stands.filter((s) => s.allowedTypes.includes(type));
  const byId = new Map(stands.map((s) => [s.id, s]));
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const validPeriod = Boolean(startsAt && endsAt && endsAt >= startsAt);
  const days = validPeriod ? dayCount(startsAt, endsAt) : 0;

  // Live estimate: only what is filled in correctly counts.
  const promoterCount = /^\d+$/.test(promoters) ? Math.min(Number(promoters), 500) : 0;
  const pickedItems = itemRows.flatMap((r) => {
    const item = itemsById.get(r.itemId);
    const q = Number(r.quantity);
    return item && Number.isInteger(q) && q >= 1 ? [{ itemId: item.id, label: item.label, unitPrice: item.unitPrice, quantity: q }] : [];
  });
  const needCosts = needsCost({ promoters: { count: promoterCount, level: level || null }, logistics: pickedItems }, days, rates[level || "any"]);
  const standsCost = sumTnd(standRows.flatMap((r) => {
    const s = byId.get(r.standId);
    const p = s && r.from && r.to && r.to >= r.from ? estimatePrice(s.prices, r.from, r.to) : null;
    return p === null ? [] : [p];
  }));
  const total = sumTnd([standsCost, needCosts.promoters, needCosts.logistics]);
  const budgetValue = parseTnd(budget);

  function changeType(next: CampaignType) {
    setType(next);
    // A stand that refuses the new type is unpicked rather than silently kept.
    setStandRows((rows) => rows.map((r) => (r.standId && !byId.get(r.standId)?.allowedTypes.includes(next) ? { ...r, standId: "" } : r)));
  }
  const updateStand = (key: number, patch: Partial<StandRow>) => setStandRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const updateItem = (key: number, patch: Partial<ItemRow>) => setItemRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const name = text("name");
    const client = text("client");
    const objective = text("objective");

    const next: string[] = [];
    if (name.length < 2) next.push(t("errors.name"));
    if (!client) next.push(t("errors.client"));
    if (!objective) next.push(t("form.errorObjective"));
    if (budgetValue === null) next.push(t("errors.budget"));
    if (!validPeriod) next.push(t("errors.dates"));
    else if (startsAt < today && startsAt !== campaign?.startsAt) next.push(t("errors.pastStart"));
    if (!/^\d+$/.test(promoters) || Number(promoters) > 500) next.push(t("form.errorPromoters"));
    if (itemRows.some((r) => !r.itemId)) next.push(t("form.errorItemMissing"));
    if (pickedItems.length !== itemRows.filter((r) => r.itemId).length || pickedItems.some((i) => i.quantity > 1000)) next.push(t("form.errorQuantity"));
    if (standRows.some((r) => !r.standId)) next.push(t("form.errorStandMissing"));
    if (standRows.some((r) => !r.from || !r.to || r.to < r.from || r.from < startsAt || r.to > endsAt || r.from < today)) next.push(t("form.errorStandDates"));
    setErrors(next);
    if (next.length) return;

    setPending(true);
    const body = {
      name, client, objective, type, budget: budgetValue, startsAt, endsAt,
      needs: { promoters: { count: Number(promoters), level: level || null }, logistics: pickedItems.map(({ itemId, quantity }) => ({ itemId, quantity })) },
      ...(!edit && { stands: standRows.map(({ standId, from, to }) => ({ standId, from, to })), launch }),
    };
    const r = campaign
      ? await api(`/api/campaigns/${campaign.id}`, { method: "PATCH", body })
      : await api<CreateCampaignView>("/api/campaigns", { method: "POST", body });
    if (r.ok) {
      const created = campaign ? null : (r.data as CreateCampaignView);
      const id = campaign?.id ?? created!.campaign.id;
      const failed = created?.failedStands.length ?? 0;
      startTransition(() => router.push(`/app/campagnes/${id}${failed ? `?standsFailed=${failed}` : ""}`));
      return;
    }
    setPending(false);
    const code = (r.data as { code?: string } | null)?.code;
    setErrors([
      r.network ? t("errors.network")
        : code === "BUDGET_BELOW_SPENT" ? t("errors.budgetBelowSpent")
          : r.status === 409 ? t("errors.locked")
            : r.status === 400 ? t("errors.invalid") : t("errors.generic"),
    ]);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <p className="text-sm text-muted-foreground">{t("form.lead")}</p>
      {errors.length > 0 && (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
          <p className="font-semibold">{t("errors.summary")}</p>
          <ul className="mt-1 grid gap-0.5">{errors.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}

      <Section id="s-info" title={t("form.sectionInfo")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="c-name" name="name" required maxLength={80} autoComplete="off" label={t("form.name")} defaultValue={campaign?.name} />
          <Field id="c-client" name="client" required maxLength={80} autoComplete="organization" label={t("form.client")} hint={t("form.clientHint")} defaultValue={campaign?.client} />
          <div className="grid gap-1.5">
            <Label htmlFor="c-objective">{t("form.objective")}</Label>
            <select id="c-objective" name="objective" required defaultValue={campaign?.objective ?? ""} className={select}>
              <option value="" disabled>{t("form.objectiveChoose")}</option>
              {CAMPAIGN_OBJECTIVES.map((o) => <option key={o} value={o}>{t(`objectives.${o}`)}</option>)}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="c-type">{t("form.type")}</Label>
            <select id="c-type" name="type" value={type} onChange={(e) => changeType(e.target.value as CampaignType)} className={select}>
              {CAMPAIGN_TYPES.map((ty) => <option key={ty} value={ty}>{t(`types.${ty}`)}</option>)}
            </select>
          </div>
          <Field id="c-from" name="startsAt" type="date" required label={t("form.startsAt")} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} min={edit ? undefined : today} />
          <Field id="c-to" name="endsAt" type="date" required label={t("form.endsAt")} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} min={startsAt || today} />
        </div>
      </Section>

      <Section id="s-budget" title={t("form.sectionBudget")}>
        <Field id="c-budget" name="budget" required inputMode="decimal" autoComplete="off" label={t("form.budget")} hint={t("form.budgetHint")}
          value={budget} onChange={(e) => setBudget(e.target.value)} className="sm:max-w-xs" />
      </Section>

      <Section id="s-stands" title={t("form.sectionStands")} sample={sample.stands ? t("form.sample") : undefined}>
        {edit ? (
          <p className="text-muted-foreground">{t("form.standsEditNote")}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("form.standsLead")}</p>
            {allowed.length === 0 && <p className="text-muted-foreground">{t("form.noStandForType")}</p>}
            {standRows.length > 0 && (
              <ul className="grid gap-3">
                {standRows.map((r, i) => {
                  const s = byId.get(r.standId);
                  const estimate = s && r.from && r.to && r.to >= r.from ? estimatePrice(s.prices, r.from, r.to) : null;
                  return (
                    <li key={r.key} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
                      <div className="grid gap-1.5">
                        <Label htmlFor={`st-${r.key}`}>{t("form.stand")} {i + 1}</Label>
                        <select id={`st-${r.key}`} value={r.standId} onChange={(e) => updateStand(r.key, { standId: e.target.value })} className={select}>
                          <option value="" disabled>{t("form.standChoose")}</option>
                          {allowed.map((a) => (
                            <option key={a.id} value={a.id} disabled={standRows.some((o) => o.key !== r.key && o.standId === a.id)}>{a.name}, {a.storeName} ({a.city})</option>
                          ))}
                        </select>
                      </div>
                      <Field id={`st-${r.key}-from`} type="date" label={t("form.standFrom")} value={r.from} min={startsAt > today ? startsAt : today} max={endsAt}
                        onChange={(e) => updateStand(r.key, { from: e.target.value })} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
                      <Field id={`st-${r.key}-to`} type="date" label={t("form.standTo")} value={r.to} min={r.from || startsAt} max={endsAt}
                        onChange={(e) => updateStand(r.key, { to: e.target.value })} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
                      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
                        {s && <View3dButton url={s.view3dUrl} standName={s.name} />}
                        {estimate !== null && <span className="tabular text-sm font-medium">{t("stands.form.estimate", { price: formatTnd(estimate) })}</span>}
                        <Button type="button" variant="ghost" size="sm" className="ms-auto" onClick={() => setStandRows((rows) => rows.filter((o) => o.key !== r.key))}>
                          <Trash2 />{t("form.removeStand")}<span className="sr-only"> {i + 1}</span>
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {allowed.length > standRows.length && (
              <Button type="button" variant="outline" className="justify-self-start"
                onClick={() => setStandRows((rows) => [...rows, { key: nextKey.current++, standId: "", from: startsAt > today ? startsAt : today, to: endsAt }])}>
                <Plus />{t("form.addStand")}
              </Button>
            )}
          </>
        )}
      </Section>

      <Section id="s-team" title={t("form.sectionTeam")} sample={sample.promoters ? t("form.sample") : undefined}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="c-promoters" required type="number" min={0} max={500} step={1} inputMode="numeric" label={t("form.promoters")} hint={t("form.promotersHint")}
            value={promoters} onChange={(e) => setPromoters(e.target.value)} />
          <div className="grid gap-1.5">
            <Label htmlFor="c-level">{t("form.level")}</Label>
            <select id="c-level" value={level} onChange={(e) => setLevel(e.target.value as PromoterLevel | "")} className={select}>
              <option value="">{t("form.anyLevel")}</option>
              {PROMOTER_LEVELS.map((l) => <option key={l} value={l}>{t(`levels.${l}`)}</option>)}
            </select>
          </div>
        </div>
      </Section>

      <Section id="s-logistics" title={t("form.sectionLogistics")} sample={sample.logistics ? t("form.sample") : undefined}>
        {itemRows.length > 0 && (
          <ul className="grid gap-3">
            {itemRows.map((r, i) => {
              const item = itemsById.get(r.itemId);
              return (
                <li key={r.key} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
                  <div className="grid gap-1.5">
                    <Label htmlFor={`it-${r.key}`}>{t("form.item")} {i + 1}</Label>
                    <select id={`it-${r.key}`} value={r.itemId} onChange={(e) => updateItem(r.key, { itemId: e.target.value })} className={select}>
                      <option value="" disabled>{t("form.itemChoose")}</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id} disabled={itemRows.some((o) => o.key !== r.key && o.itemId === it.id)}>{it.label} ({formatTnd(it.unitPrice)})</option>
                      ))}
                    </select>
                    {item && <p className="text-sm text-muted-foreground">{t("form.unitPrice", { price: formatTnd(item.unitPrice) })}</p>}
                  </div>
                  <Field id={`it-${r.key}-q`} type="number" min={1} max={1000} step={1} inputMode="numeric" label={t("form.quantity")} value={r.quantity}
                    onChange={(e) => updateItem(r.key, { quantity: e.target.value })} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
                  <Button type="button" variant="ghost" size="sm" onClick={() => setItemRows((rows) => rows.filter((o) => o.key !== r.key))}>
                    <Trash2 />{t("form.removeItem")}<span className="sr-only"> {i + 1}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {items.length > itemRows.length && (
          <Button type="button" variant="outline" className="justify-self-start" onClick={() => setItemRows((rows) => [...rows, { key: nextKey.current++, itemId: "", quantity: "1" }])}>
            <Plus />{t("form.addItem")}
          </Button>
        )}
      </Section>

      {!edit && (
        <Section id="s-launch" title={t("form.sectionLaunch")}>
          <label htmlFor="c-launch" className="flex min-h-11 cursor-pointer items-start gap-3">
            <input id="c-launch" type="checkbox" checked={launch} onChange={(e) => setLaunch(e.target.checked)} aria-describedby="c-launch-hint" className="mt-0.5 size-6 shrink-0 accent-[var(--primary)]" />
            <span className="grid gap-0.5">
              <span className="font-medium">{t("form.launch")}</span>
              <span id="c-launch-hint" className="text-sm text-muted-foreground">{t("form.launchHint")}</span>
            </span>
          </label>
        </Section>
      )}

      <Card className="grid gap-3 p-4 sm:p-6" aria-labelledby="s-summary">
        <h2 id="s-summary" className="text-xl font-semibold">{t("form.summary")}</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm" aria-live="polite">
          {!edit && <><dt>{t("form.summaryStands")}</dt><dd className="tabular text-end">{formatTnd(standsCost)}</dd></>}
          <dt>{t("form.summaryPromoters", { count: promoterCount, days })}</dt><dd className="tabular text-end">{formatTnd(needCosts.promoters)}</dd>
          <dt>{t("form.summaryLogistics")}</dt><dd className="tabular text-end">{formatTnd(needCosts.logistics)}</dd>
          <dt className="border-t border-border pt-1.5 font-semibold">{t("form.summaryTotal")}</dt><dd className="tabular border-t border-border pt-1.5 text-end font-semibold">{formatTnd(total)}</dd>
          <dt className="text-muted-foreground">{t("form.summaryBudget")}</dt><dd className="tabular text-end text-muted-foreground">{budgetValue === null ? "" : formatTnd(budgetValue)}</dd>
        </dl>
        {budgetValue !== null && total > budgetValue && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-warning"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{t("form.summaryOver", { over: formatTnd(sumTnd([total, -budgetValue])) })}</p>
        )}
        <p className="text-sm text-muted-foreground">{t("form.summaryNote")}</p>
        <Button type="submit" className="justify-self-start" disabled={pending} aria-busy={pending}>
          {edit ? <Save /> : launch ? <Rocket /> : <Plus />}
          {pending ? t("form.saving") : edit ? t("form.save") : launch ? t("form.createLaunch") : t("form.create")}
        </Button>
      </Card>
    </form>
  );
}
