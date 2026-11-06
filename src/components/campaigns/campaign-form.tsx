"use client";

import { Plus, Rocket, Save, Trash2, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { CHAINS, type ChainKey } from "@/lib/campaigns/chains";
import type { LogisticsItem, Stand } from "@/lib/campaigns/emna-integrations";
import type { IdeaView } from "@/lib/campaigns/ideas-schema";
import type { CampaignView, CreateCampaignView } from "@/lib/campaigns/schemas";
import {
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_TYPES,
  type CampaignObjective,
  type CampaignType,
  dayCount,
  estimatePrice,
  needsCost,
  percentOf,
  PRODUCT_CATEGORIES,
  type ProductCategory,
  PROMOTER_LEVELS,
  type PromoterLevel,
  sumTnd,
} from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatTnd, parseTnd } from "./format";
import { IdeasPanel } from "./ideas-panel";
import { View3dButton } from "./view-3d-button";

type StandRow = { key: number; standId: string; from: string; to: string };
type ItemRow = { key: number; itemId: string; quantity: string };
type Rates = Record<PromoterLevel | "any", number>;

const select = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";
/** Same limits as the API (src/lib/campaigns/schemas.ts, `products`). */
const MAX_PRODUCT_CATEGORIES = 5;
const MAX_PRODUCT_NAMES = 10;

/** One numbered step of the form; the number is decorative, the heading carries the meaning. */
function Section({ id, step, title, lead, sample, children }: {
  id: string; step: number; title: string; lead?: string; sample?: string; children: React.ReactNode;
}) {
  return (
    <Card className="grid gap-5 p-4 sm:p-6" aria-labelledby={id}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="tabular grid size-8 shrink-0 place-items-center rounded-pill bg-primary text-sm font-bold text-primary-foreground">{step}</span>
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={id} className="text-xl font-semibold leading-8">{title}</h2>
            {sample && <Badge tone="info">{sample}</Badge>}
          </div>
          {lead && <p className="text-sm text-muted-foreground">{lead}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}

/**
 * The whole campaign on one page: details, budget, stands to book, team, logistics and launch, with a live cost
 * estimate. Creating sends everything at once; editing changes the campaign itself (its stands live on its page).
 */
export function CampaignForm({ today, campaign, defaultClient = "", stands, items, rates, chains, sample, aiEnabled }: {
  today: string;
  campaign?: CampaignView;
  /** Prefills the client on creation: most brands run campaigns for themselves. */
  defaultClient?: string;
  stands: Stand[];
  items: LogisticsItem[];
  rates: Rates;
  /** Testnets configured on the server, for the stand contracts; picked at creation, fixed afterwards. */
  chains: ChainKey[];
  sample: { promoters: boolean; logistics: boolean };
  /** Shows the AI ideas on creation (a Groq key is configured). */
  aiEnabled: boolean;
}) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const nextKey = React.useRef(1);
  const edit = Boolean(campaign);
  const needs = campaign?.needs;
  const isLaunched = Boolean(campaign?.launchedAt);

  const [name, setName] = React.useState(campaign?.name ?? "");
  const [objective, setObjective] = React.useState<CampaignObjective | "">(campaign?.objective ?? "");
  const [type, setType] = React.useState<CampaignType>(campaign?.type ?? CAMPAIGN_TYPES[0]);
  const [productCategories, setProductCategories] = React.useState<ProductCategory[]>(campaign?.products?.categories ?? []);
  const [productNames, setProductNames] = React.useState<string[]>(campaign?.products?.names ?? []);
  const [productDraft, setProductDraft] = React.useState("");
  const [chain, setChain] = React.useState<ChainKey | undefined>(campaign?.chain ?? chains[0]);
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
  const share = budgetValue === null ? 0 : percentOf(total, budgetValue);
  const over = budgetValue !== null && total > budgetValue;

  function changeType(next: CampaignType) {
    setType(next);
    // A stand that refuses the new type is unpicked rather than silently kept.
    setStandRows((rows) => rows.map((r) => (r.standId && !byId.get(r.standId)?.allowedTypes.includes(next) ? { ...r, standId: "" } : r)));
  }
  const updateStand = (key: number, patch: Partial<StandRow>) => setStandRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const updateItem = (key: number, patch: Partial<ItemRow>) => setItemRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  function toggleCategory(c: ProductCategory) {
    setProductCategories((all) => (all.includes(c) ? all.filter((x) => x !== c) : all.length < MAX_PRODUCT_CATEGORIES ? [...all, c] : all));
  }

  /** Adds the typed product name (2 to 80 characters, each name once, case ignored). */
  function addProductName() {
    const n = productDraft.trim().replace(/\s+/g, " ");
    if (n.length < 2 || productNames.length >= MAX_PRODUCT_NAMES) return;
    if (!productNames.some((x) => x.toLowerCase() === n.toLowerCase())) setProductNames((all) => [...all, n]);
    setProductDraft("");
  }

  /** What the campaign promotes, as the API takes it; null until a category is picked. */
  const products = productCategories.length ? { categories: productCategories, names: productNames } : null;

  /** Fills the form from an AI idea; stands, dates, budget and client stay as the brand set them. */
  function applyIdea(idea: IdeaView) {
    setName(idea.title.slice(0, 80));
    changeType(idea.type);
    setPromoters(String(idea.promoters));
    setLevel("");
    setItemRows(idea.logistics.map((l) => ({ key: nextKey.current++, itemId: l.itemId, quantity: String(l.quantity) })));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const client = text("client");

    const next: string[] = [];
    if (name.trim().length < 2) next.push(t("errors.name"));
    if (!client) next.push(t("errors.client"));
    if (!objective) next.push(t("form.errorObjective"));
    if (!products) next.push(t("form.errorProducts"));
    if (budgetValue === null) next.push(t("errors.budget"));
    if (!validPeriod) next.push(t("errors.dates"));
    else if (startsAt < today && startsAt !== campaign?.startsAt) next.push(t("errors.pastStart"));
    if (!/^\d+$/.test(promoters) || Number(promoters) > 500) next.push(t("form.errorPromoters"));
    if (itemRows.some((r) => !r.itemId)) next.push(t("form.errorItemMissing"));
    if (pickedItems.length !== itemRows.filter((r) => r.itemId).length || pickedItems.some((i) => i.quantity > 1000)) next.push(t("form.errorQuantity"));
    for (const p of pickedItems) {
      const max = itemsById.get(p.itemId)?.available;
      if (max !== undefined && p.quantity > max) next.push(t("form.errorStock", { label: p.label, count: max }));
    }
    if (standRows.some((r) => !r.standId)) next.push(t("form.errorStandMissing"));
    if (standRows.some((r) => !r.from || !r.to || r.to < r.from || r.from < startsAt || r.to > endsAt || r.from < today)) next.push(t("form.errorStandDates"));
    setErrors(next);
    if (next.length) return;

    setPending(true);
    const body = {
      name: name.trim(), client, objective, type, products, budget: budgetValue, startsAt, endsAt,
      needs: { promoters: { count: Number(promoters), level: level || null }, logistics: pickedItems.map(({ itemId, quantity }) => ({ itemId, quantity })) },
      ...(!edit && { stands: standRows.map(({ standId, from, to }) => ({ standId, from, to })), launch, ...(chain && { chain }) }),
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
        : code === "CAMPAIGN_TYPE_LOCKED" ? t("errors.typeLocked")
        : code === "CAMPAIGN_DATES_LOCKED" ? t("errors.datesLocked")
          : r.status === 409 ? t("errors.locked")
            : r.status === 400 ? t("errors.invalid") : t("errors.generic"),
    ]);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="grid min-w-0 gap-4">
        <p className="text-sm text-muted-foreground">{t("form.lead")}</p>
        {errors.length > 0 && (
          <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
            <p className="font-semibold">{t("errors.summary")}</p>
            <ul className="mt-1 grid gap-0.5">{errors.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}

        <Section id="s-info" step={1} title={t("form.sectionInfo")}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {isLaunched && (
              <p className="rounded-md border border-input bg-muted/60 px-3 py-2 text-sm text-muted-foreground sm:col-span-2">
                {t("form.launchedLockedHint")}
              </p>
            )}
            <Field id="c-name" name="name" required maxLength={80} autoComplete="off" label={t("form.name")} value={name} onChange={(e) => setName(e.target.value)} />
            <Field id="c-client" name="client" required maxLength={80} autoComplete="organization" label={t("form.client")} hint={t("form.clientHint")} defaultValue={campaign?.client ?? defaultClient} />
            <div className="grid gap-1.5">
              <Label htmlFor="c-objective">{t("form.objective")}</Label>
              <select id="c-objective" name="objective" required value={objective} onChange={(e) => setObjective(e.target.value as CampaignObjective)}
                aria-describedby="c-objective-hint" className={select}>
                <option value="" disabled>{t("form.objectiveChoose")}</option>
                {CAMPAIGN_OBJECTIVES.map((o) => <option key={o} value={o}>{t(`objectives.${o}`)}</option>)}
              </select>
              <p id="c-objective-hint" className="text-sm text-muted-foreground">{t("form.objectiveHint")}</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="c-type">{t("form.type")}</Label>
              <select id="c-type" name="type" value={type} disabled={isLaunched} onChange={(e) => changeType(e.target.value as CampaignType)} aria-describedby="c-type-hint" className={cn(select, isLaunched && "cursor-not-allowed opacity-60")}>
                {CAMPAIGN_TYPES.map((ty) => <option key={ty} value={ty}>{t(`types.${ty}`)}</option>)}
              </select>
              <p id="c-type-hint" className="text-sm text-muted-foreground">{t("form.typeHint")}</p>
            </div>
            <fieldset className="grid gap-2 sm:col-span-2" aria-describedby="c-products-hint">
              <legend className="mb-1.5 text-sm font-medium">{t("form.products")}</legend>
              <p id="c-products-hint" className="-mt-1 text-sm text-muted-foreground">{t("form.productsHint", { max: MAX_PRODUCT_CATEGORIES })}</p>
              <div className="flex flex-wrap gap-2">
                {PRODUCT_CATEGORIES.map((c) => {
                  const checked = productCategories.includes(c);
                  const full = !checked && productCategories.length >= MAX_PRODUCT_CATEGORIES;
                  return (
                    <label key={c} className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-input bg-card px-3 text-sm", checked && "border-primary font-medium", full && "cursor-not-allowed opacity-60")}>
                      <input type="checkbox" checked={checked} disabled={full} onChange={() => toggleCategory(c)} className="size-5 accent-[var(--primary)]" />
                      {t(`productCategories.${c}`)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="c-product-name">{t("form.productNames")}</Label>
              <div className="flex flex-wrap gap-2">
                <input id="c-product-name" value={productDraft} maxLength={80} autoComplete="off" disabled={productNames.length >= MAX_PRODUCT_NAMES}
                  onChange={(e) => setProductDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addProductName(); } }}
                  aria-describedby="c-product-name-hint" placeholder={t("form.productNamePlaceholder")}
                  className="min-h-12 min-w-0 flex-1 rounded-sm border border-input bg-card px-3 text-base" />
                <Button type="button" variant="outline" onClick={addProductName} disabled={productDraft.trim().length < 2 || productNames.length >= MAX_PRODUCT_NAMES}>
                  <Plus />{t("form.productAdd")}
                </Button>
              </div>
              <p id="c-product-name-hint" className="text-sm text-muted-foreground">{t("form.productNamesHint", { max: MAX_PRODUCT_NAMES })}</p>
              {productNames.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {productNames.map((n) => (
                    <li key={n} className="inline-flex items-center gap-1 rounded-pill border border-border bg-muted/60 ps-3 text-sm">
                      {n}
                      <Button type="button" variant="ghost" size="sm" onClick={() => setProductNames((all) => all.filter((x) => x !== n))} className="min-h-11 min-w-11 rounded-pill">
                        <X /><span className="sr-only">{t("form.productRemove", { name: n })}</span>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {/* The contracts' network: a choice only when several are configured; fixed once the campaign exists. */}
            {chain && (edit || chains.length > 1) && (
              <div className="grid gap-1.5">
                <Label htmlFor="c-chain">{t("form.chain")}</Label>
                <select id="c-chain" name="chain" value={chain} disabled={edit} onChange={(e) => setChain(e.target.value as ChainKey)} aria-describedby="c-chain-hint" className={cn(select, edit && "cursor-not-allowed opacity-60")}>
                  {(edit ? [chain] : chains).map((k) => <option key={k} value={k}>{CHAINS[k].label}</option>)}
                </select>
                <p id="c-chain-hint" className="text-sm text-muted-foreground">{edit ? t("form.chainLocked") : t("form.chainHint")}</p>
              </div>
            )}
            <Field id="c-from" name="startsAt" type="date" required label={t("form.startsAt")} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} min={edit ? undefined : today} disabled={isLaunched} />
            <Field id="c-to" name="endsAt" type="date" required label={t("form.endsAt")} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} min={startsAt || today} disabled={isLaunched} />
          </div>
        </Section>

        <Section id="s-budget" step={2} title={t("form.sectionBudget")}>
          <Field id="c-budget" name="budget" required inputMode="decimal" autoComplete="off" label={t("form.budget")} hint={t("form.budgetHint")}
            value={budget} onChange={(e) => setBudget(e.target.value)} className="sm:max-w-xs" />
          {aiEnabled && !edit && (
            <IdeasPanel objective={objective || null} type={type} products={products} budget={budgetValue} startsAt={startsAt} endsAt={endsAt} onUse={applyIdea} />
          )}
        </Section>

        <Section id="s-stands" step={3} title={t("form.sectionStands")} lead={edit ? undefined : t("form.standsLead")}>
          {edit ? (
            <p className="text-muted-foreground">{t("form.standsEditNote")}</p>
          ) : (
            <>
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

        <Section id="s-team" step={4} title={t("form.sectionTeam")} lead={t("form.teamLead")} sample={sample.promoters ? t("form.sample") : undefined}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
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

        <Section id="s-logistics" step={5} title={t("form.sectionLogistics")} lead={t("form.logisticsLead")} sample={sample.logistics ? t("form.sample") : undefined}>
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
                          <option key={it.id} value={it.id} disabled={itemRows.some((o) => o.key !== r.key && o.itemId === it.id)}>
                            {it.label} ({it.available !== undefined ? t("form.inFleet", { count: it.available }) : formatTnd(it.unitPrice)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <Field id={`it-${r.key}-q`} type="number" min={1} max={item?.available ?? 1000} step={1} inputMode="numeric" label={t("form.quantity")} value={r.quantity}
                      onChange={(e) => updateItem(r.key, { quantity: e.target.value })} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
                    <Button type="button" variant="ghost" size="sm" className="justify-self-start sm:justify-self-auto" onClick={() => setItemRows((rows) => rows.filter((o) => o.key !== r.key))}>
                      <Trash2 />{t("form.removeItem")}<span className="sr-only"> {i + 1}</span>
                    </Button>
                    {item && (
                      <p className="-mt-1.5 text-sm text-muted-foreground sm:col-span-full">
                        {item.available !== undefined ? t("form.ownedHint", { count: item.available }) : t("form.unitPrice", { price: formatTnd(item.unitPrice) })}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {items.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t("form.logisticsEmpty")}{" "}
              <Link href="/app/logistique" className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4">{t("form.logisticsOpen")}</Link>
            </p>
          )}
          {items.length > itemRows.length && (
            <Button type="button" variant="outline" className="justify-self-start" onClick={() => setItemRows((rows) => [...rows, { key: nextKey.current++, itemId: "", quantity: "1" }])}>
              <Plus />{t("form.addItem")}
            </Button>
          )}
        </Section>

        {!edit && (
          <Section id="s-launch" step={6} title={t("form.sectionLaunch")}>
            <label htmlFor="c-launch" className="flex min-h-11 cursor-pointer items-start gap-3">
              <input id="c-launch" type="checkbox" checked={launch} onChange={(e) => setLaunch(e.target.checked)} aria-describedby="c-launch-hint" className="mt-0.5 size-6 shrink-0 accent-[var(--primary)]" />
              <span className="grid gap-0.5">
                <span className="font-medium">{t("form.launch")}</span>
                <span id="c-launch-hint" className="text-sm text-muted-foreground">{t("form.launchHint")}</span>
              </span>
            </label>
          </Section>
        )}
      </div>

      <Card className="grid gap-3 p-4 sm:p-6 lg:sticky lg:top-28" aria-labelledby="s-summary">
        <h2 id="s-summary" className="text-xl font-semibold">{t("form.summary")}</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm" aria-live="polite">
          {!edit && <><dt>{t("form.summaryStands")}</dt><dd className="tabular text-end">{formatTnd(standsCost)}</dd></>}
          <dt>{t("form.summaryPromoters", { count: promoterCount, days })}</dt><dd className="tabular text-end">{formatTnd(needCosts.promoters)}</dd>
          <dt>{t("form.summaryLogistics")}</dt><dd className="tabular text-end">{formatTnd(needCosts.logistics)}</dd>
          <dt className="border-t border-border pt-1.5 font-semibold">{t("form.summaryTotal")}</dt><dd className="tabular border-t border-border pt-1.5 text-end font-semibold">{formatTnd(total)}</dd>
          <dt className="text-muted-foreground">{t("form.summaryBudget")}</dt><dd className="tabular text-end text-muted-foreground">{budgetValue === null ? "" : formatTnd(budgetValue)}</dd>
        </dl>
        {budgetValue !== null && (
          <div
            role="meter"
            aria-label={t("form.summaryShare")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(share, 100)}
            aria-valuetext={t("form.summaryShareValue", { percent: share.toLocaleString("fr-FR") })}
            className="grid gap-1"
          >
            <div className="h-2.5 overflow-hidden rounded-pill bg-muted">
              <div className={over ? "h-full rounded-pill bg-warning" : "h-full rounded-pill bg-primary"} style={{ width: `${Math.min(share, 100)}%` }} />
            </div>
            <p className="tabular text-sm text-muted-foreground">{t("form.summaryShareValue", { percent: share.toLocaleString("fr-FR") })}</p>
          </div>
        )}
        {over && budgetValue !== null && (
          <p className="flex items-center gap-1.5 text-sm font-medium text-warning"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{t("form.summaryOver", { over: formatTnd(sumTnd([total, -budgetValue])) })}</p>
        )}
        <p className="text-sm text-muted-foreground">{t("form.summaryNote")}</p>
        <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>
          {edit ? <Save /> : launch ? <Rocket /> : <Plus />}
          {pending ? t("form.saving") : edit ? t("form.save") : launch ? t("form.createLaunch") : t("form.create")}
        </Button>
      </Card>
    </form>
  );
}
