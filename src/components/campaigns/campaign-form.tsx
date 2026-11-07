"use client";

import { Check, Circle, CircleCheck, CircleDashed, Plus, Rocket, Save, Trash2, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { CHAINS, type ChainKey } from "@/lib/campaigns/chains";
import type { Stand } from "@/lib/campaigns/emna-integrations";
import type { IdeaView } from "@/lib/campaigns/ideas-schema";
import type { CampaignView, CreateCampaignView, PresetListView, PresetView } from "@/lib/campaigns/schemas";
import {
  CAMPAIGN_TYPES,
  dayCount,
  estimateWithTaxes,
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
import { type MissionChoice, MissionField, type ObjectiveChoice, ObjectiveField } from "./goal-fields";
import { IdeasPanel } from "./ideas-panel";
import { View3dButton } from "./view-3d-button";

type StandRow = { key: number; standId: string; from: string; to: string };
type Rates = Record<PromoterLevel | "any", number>;
/** A problem to fix before sending: `target` is the id of the field it is about (the summary links to it). */
type Issue = { target: string; message: string };
type StepState = "done" | "todo" | "optional";

const select = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";
/** Same limits as the API (src/lib/campaigns/schemas.ts, `products`). */
const MAX_PRODUCT_CATEGORIES = 5;
const MAX_PRODUCT_NAMES = 10;
/** The first categories of PRODUCT_CATEGORIES, shown right away; the others behind "Voir les autres". */
const FEATURED_CATEGORIES = 6;

/** One numbered step of the form; the number is decorative, the heading carries the meaning. */
function Section({ id, step, title, lead, sample, children }: {
  id: string; step: number; title: string; lead?: string; sample?: string; children: React.ReactNode;
}) {
  return (
    <Card className="grid scroll-mt-28 gap-5 p-4 sm:p-6" aria-labelledby={id}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="tabular grid size-8 shrink-0 place-items-center rounded-pill bg-primary text-sm font-bold text-primary-foreground">{step}</span>
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={id} tabIndex={-1} className="scroll-mt-28 text-xl font-semibold leading-8">{title}</h2>
            {sample && <Badge tone="info">{sample}</Badge>}
          </div>
          {lead && <p className="text-sm text-muted-foreground">{lead}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}

/** Moves to a field (or a step heading) and puts the keyboard focus on it. */
function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  el.focus({ preventScroll: true });
}

/**
 * The whole campaign on one page: details, objective and mission, budget, stands to book, team and launch, with a live
 * cost estimate and the steps still to do. Creating sends everything at once; editing changes the campaign itself (its
 * stands live on its page). Equipment isn't asked here: it is planned in the logistics module, from the campaign page.
 * Problems are shown once the brand tries to send, then follow its edits.
 */
export function CampaignForm({ today, campaign, template, defaultClient = "", stands, rates, presets, chains, sample, aiEnabled }: {
  today: string;
  campaign?: CampaignView;
  /**
   * Creation only ("Dupliquer"): prefills the form from a past campaign (its dates already moved by the page). It
   * stays a creation: stands, expenses and contracts are never copied, they belong to the dates of the original.
   */
  template?: CampaignView;
  /** Prefills the client on creation: most brands run campaigns for themselves. */
  defaultClient?: string;
  stands: Stand[];
  rates: Rates;
  /** The brand's own objectives and missions, offered next to the standard ones. */
  presets: PresetListView;
  /** Testnets configured on the server, for the stand contracts; picked at creation, fixed afterwards. */
  chains: ChainKey[];
  sample: { promoters: boolean };
  /** Shows the AI ideas on creation (a Gemini key is configured). */
  aiEnabled: boolean;
}) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const summaryRef = React.useRef<HTMLDivElement>(null);
  const nextKey = React.useRef(1);
  const edit = Boolean(campaign);
  /** Where the fields start from: the campaign edited, else the one duplicated, else nothing. */
  const src = campaign ?? template;
  const needs = src?.needs;
  const isLaunched = Boolean(campaign?.launchedAt);

  const [name, setName] = React.useState(src?.name ?? "");
  const [client, setClient] = React.useState(src?.client ?? defaultClient);
  const [objective, setObjective] = React.useState<ObjectiveChoice>(
    src?.objectiveLabel ? { own: src.objectiveLabel } : src?.objective ? { standard: src.objective } : null,
  );
  const [mission, setMission] = React.useState<MissionChoice>({ type: src?.type ?? CAMPAIGN_TYPES[0], label: src?.missionLabel ?? null });
  const [ownObjectives, setOwnObjectives] = React.useState<PresetView[]>(presets.objectives);
  const [ownMissions, setOwnMissions] = React.useState<PresetView[]>(presets.missions);
  const [productCategories, setProductCategories] = React.useState<ProductCategory[]>(src?.products?.categories ?? []);
  const [productNames, setProductNames] = React.useState<string[]>(src?.products?.names ?? []);
  const [productDraft, setProductDraft] = React.useState("");
  const [allCategories, setAllCategories] = React.useState(false);
  // A duplicate keeps its original's testnet only while the server still offers it.
  const [chain, setChain] = React.useState<ChainKey | undefined>(campaign?.chain ?? (template && chains.includes(template.chain) ? template.chain : chains[0]));
  const [startsAt, setStartsAt] = React.useState(src?.startsAt ?? today);
  const [endsAt, setEndsAt] = React.useState(src?.endsAt ?? today);
  const [budget, setBudget] = React.useState(src ? String(src.budget).replace(".", ",") : "");
  const [standRows, setStandRows] = React.useState<StandRow[]>([]);
  const [promoters, setPromoters] = React.useState(String(needs?.promoters.count ?? 0));
  const [level, setLevel] = React.useState<PromoterLevel | "">(needs?.promoters.level ?? "");
  const [launch, setLaunch] = React.useState(false);
  /** Counts the sending attempts: problems are only shown from the first one on. */
  const [attempts, setAttempts] = React.useState(0);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();

  const type = mission.type;
  const allowed = stands.filter((s) => s.allowedTypes.includes(type));
  const byId = new Map(stands.map((s) => [s.id, s]));
  const validPeriod = Boolean(startsAt && endsAt && endsAt >= startsAt);
  const days = validPeriod ? dayCount(startsAt, endsAt) : 0;

  // Live estimate: only what is filled in correctly counts.
  const promoterCount = /^\d+$/.test(promoters) ? Math.min(Number(promoters), 500) : 0;
  const needCosts = needsCost({ promoters: { count: promoterCount, level: level || null }, logistics: [] }, days, rates[level || "any"]);
  const standsCost = sumTnd(standRows.flatMap((r) => {
    const s = byId.get(r.standId);
    const p = s && r.from && r.to && r.to >= r.from ? estimateWithTaxes(s.prices, r.from, r.to) : null;
    return p === null ? [] : [p];
  }));
  const total = sumTnd([standsCost, needCosts.promoters]);
  const budgetValue = parseTnd(budget);
  const share = budgetValue === null ? 0 : percentOf(total, budgetValue);
  const over = budgetValue !== null && total > budgetValue;

  /** The duplicated campaign's budget split, when it has one and it fits the budget typed; else null (not sent). */
  const copiedSplit = template?.allocations.length && budgetValue !== null && sumTnd(template.allocations.map((a) => a.amount)) <= budgetValue
    ? template.allocations.map(({ category, amount }) => ({ category, amount }))
    : null;

  /** What the campaign promotes, as the API takes it; null until a category is picked. */
  const products = productCategories.length ? { categories: productCategories, names: productNames } : null;

  function changeMission(next: MissionChoice) {
    setMission(next);
    // A stand that refuses the new type is unpicked rather than silently kept.
    setStandRows((rows) => rows.map((r) => (r.standId && !byId.get(r.standId)?.allowedTypes.includes(next.type) ? { ...r, standId: "" } : r)));
  }
  const updateStand = (key: number, patch: Partial<StandRow>) => setStandRows((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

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

  /**
   * Fills the form from an AI idea: its name and promoters. Mission, stands, dates, budget and client stay as the brand
   * set them; the equipment it advises is prepared later in the logistics module.
   */
  function applyIdea(idea: IdeaView) {
    setName(idea.title.slice(0, 80));
    setPromoters(String(idea.promoters));
    setLevel("");
  }

  // ---- What is still wrong, each tied to its field ----
  const firstStand = standRows[0] ? `st-${standRows[0].key}` : "s-stands";
  const issues: Issue[] = [];
  if (name.trim().length < 2) issues.push({ target: "c-name", message: t("errors.name") });
  if (!client.trim()) issues.push({ target: "c-client", message: t("errors.client") });
  if (!validPeriod) issues.push({ target: "c-to", message: t("errors.dates") });
  else if (startsAt < today && startsAt !== campaign?.startsAt) issues.push({ target: "c-from", message: t("errors.pastStart") });
  if (!objective) issues.push({ target: "c-objective", message: t("form.errorObjective") });
  if (!products) issues.push({ target: "c-product-0", message: t("form.errorProducts") });
  if (budgetValue === null) issues.push({ target: "c-budget", message: t("errors.budget") });
  if (standRows.some((r) => !r.standId)) issues.push({ target: firstStand, message: t("form.errorStandMissing") });
  if (standRows.some((r) => !r.from || !r.to || r.to < r.from || r.from < startsAt || r.to > endsAt || r.from < today)) issues.push({ target: firstStand, message: t("form.errorStandDates") });
  if (!/^\d+$/.test(promoters) || Number(promoters) > 500) issues.push({ target: "c-promoters", message: t("form.errorPromoters") });
  const shown = attempts > 0 ? issues : [];
  /** The message under a field, once the brand has tried to send. */
  const errorOf = (target: string) => shown.find((i) => i.target === target)?.message;

  // ---- The steps, for the checklist next to the estimate ----
  const standsOk = standRows.length > 0 && !issues.some((i) => i.target === firstStand);
  const steps: { id: string; label: string; state: StepState }[] = [
    { id: "s-info", label: t("form.sectionInfo"), state: name.trim().length >= 2 && client.trim() && validPeriod ? "done" : "todo" },
    { id: "s-mission", label: t("form.sectionMission"), state: objective && products ? "done" : "todo" },
    { id: "s-budget", label: t("form.sectionBudget"), state: budgetValue !== null ? "done" : "todo" },
    ...(edit ? [] : [{ id: "s-stands", label: t("form.sectionStands"), state: (standsOk ? "done" : "optional") as StepState }]),
    { id: "s-team", label: t("form.sectionTeam"), state: promoterCount > 0 ? "done" : "optional" },
  ];
  /** Info, objective and budget must be done; the other steps can stay empty. */
  const required = steps.filter((s) => ["s-info", "s-mission", "s-budget"].includes(s.id));
  const requiredDone = required.filter((s) => s.state === "done").length;

  React.useEffect(() => { if (attempts > 0) summaryRef.current?.focus(); }, [attempts]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setServerError(null);
    if (issues.length) {
      setAttempts((n) => n + 1);
      return;
    }

    setPending(true);
    const body = {
      name: name.trim(), client: client.trim(), type, products, budget: budgetValue, startsAt, endsAt,
      ...(objective && ("standard" in objective ? { objective: objective.standard } : { objectiveLabel: objective.own })),
      ...(mission.label ? { missionLabel: mission.label } : edit ? { missionLabel: null } : {}),
      needs: { promoters: { count: Number(promoters), level: level || null } },
      ...(!edit && { stands: standRows.map(({ standId, from, to }) => ({ standId, from, to })), launch, ...(chain && { chain }) }),
      // A duplicate keeps its original's split per category, while it still fits the budget typed here.
      ...(!edit && copiedSplit && { allocations: copiedSplit }),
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
    setServerError(
      r.network ? t("errors.network")
        : code === "BUDGET_BELOW_SPENT" ? t("errors.budgetBelowSpent")
        : code === "CAMPAIGN_TYPE_LOCKED" ? t("errors.typeLocked")
        : code === "CAMPAIGN_DATES_LOCKED" ? t("errors.datesLocked")
          : r.status === 409 ? t("errors.locked")
            : r.status === 400 ? t("errors.invalid") : t("errors.generic"),
    );
    setAttempts((n) => n + 1);
  }

  /** A stand's price as the list shows it: per day, else per week, else for the campaign. */
  const standPrice = (s: Stand) =>
    s.prices.perDay !== null ? t("form.standPerDay", { price: formatTnd(s.prices.perDay) })
      : s.prices.perWeek !== null ? t("form.standPerWeek", { price: formatTnd(s.prices.perWeek) })
        : s.prices.perCampaign !== null ? t("form.standPerCampaign", { price: formatTnd(s.prices.perCampaign) }) : "";

  const stepIcon = { done: CircleCheck, todo: Circle, optional: CircleDashed } as const;

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="grid min-w-0 gap-4">
        <p className="text-sm text-muted-foreground">{t("form.lead")}</p>
        {(shown.length > 0 || serverError) && (
          <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
            <p className="font-semibold">{t("errors.summary")}</p>
            <ul className="mt-1 grid gap-0.5">
              {serverError && <li>{serverError}</li>}
              {shown.map((i) => (
                <li key={`${i.target}-${i.message}`}>
                  <a href={`#${i.target}`} onClick={(e) => { e.preventDefault(); goTo(i.target); }} className="inline-flex min-h-11 items-center underline underline-offset-4">
                    {i.message}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <Section id="s-info" step={1} title={t("form.sectionInfo")}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {isLaunched && (
              <p className="rounded-md border border-input bg-muted/60 px-3 py-2 text-sm text-muted-foreground sm:col-span-2">
                {t("form.launchedLockedHint")}
              </p>
            )}
            <Field id="c-name" name="name" required maxLength={80} autoComplete="off" label={t("form.name")} value={name} onChange={(e) => setName(e.target.value)} error={errorOf("c-name")} />
            <Field id="c-client" name="client" required maxLength={80} autoComplete="organization" label={t("form.client")} hint={t("form.clientHint")}
              value={client} onChange={(e) => setClient(e.target.value)} error={errorOf("c-client")} />
            <Field id="c-from" name="startsAt" type="date" required label={t("form.startsAt")} value={startsAt} onChange={(e) => setStartsAt(e.target.value)}
              min={edit ? undefined : today} disabled={isLaunched} error={errorOf("c-from")} />
            <Field id="c-to" name="endsAt" type="date" required label={t("form.endsAt")} value={endsAt} onChange={(e) => setEndsAt(e.target.value)}
              min={startsAt || today} disabled={isLaunched} error={errorOf("c-to")} />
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
          </div>
        </Section>

        <Section id="s-mission" step={2} title={t("form.sectionMission")} lead={t("form.missionLead")}>
          {/* What → why → how: the products first, then the objective, then the mission. */}
          <div className="grid gap-4">
            <h3 className="text-base font-semibold">{t("form.whatTitle")}</h3>
            <fieldset className="grid gap-2" aria-describedby={errorOf("c-product-0") ? "c-products-error" : "c-products-hint"}>
              <legend className="mb-1.5 flex w-full flex-wrap items-center justify-between gap-2 text-sm font-medium">
                <span>{t("form.products")}</span>
                <span className="tabular rounded-pill bg-muted px-2.5 py-0.5 text-xs font-medium" aria-live="polite">
                  {t("form.productsCount", { count: productCategories.length, max: MAX_PRODUCT_CATEGORIES })}
                </span>
              </legend>
              {errorOf("c-product-0")
                ? <p id="c-products-error" className="-mt-1 text-sm font-medium text-danger">{errorOf("c-product-0")}</p>
                : <p id="c-products-hint" className="-mt-1 text-sm text-muted-foreground">{t("form.productsHint", { max: MAX_PRODUCT_CATEGORIES })}</p>}
              <div id="c-products-list" className="flex flex-wrap gap-2">
                {PRODUCT_CATEGORIES.map((c, i) => {
                  const checked = productCategories.includes(c);
                  // The common ones first; the others on demand, a picked one always stays in view.
                  if (!allCategories && i >= FEATURED_CATEGORIES && !checked) return null;
                  const full = !checked && productCategories.length >= MAX_PRODUCT_CATEGORIES;
                  return (
                    <label key={c} className={cn(
                      "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-pill border px-3.5 text-sm transition-colors motion-reduce:transition-none",
                      "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
                      checked ? "border-primary bg-primary font-medium text-primary-foreground" : "border-input bg-card hover:bg-muted",
                      full && "cursor-not-allowed opacity-60 hover:bg-card",
                    )}>
                      <input id={`c-product-${i}`} type="checkbox" checked={checked} disabled={full} onChange={() => toggleCategory(c)} className="sr-only" />
                      {checked ? <Check className="size-4 shrink-0" aria-hidden="true" /> : <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                      {t(`productCategories.${c}`)}
                    </label>
                  );
                })}
              </div>
              <Button type="button" variant="link" size="sm" className="justify-self-start px-0" aria-expanded={allCategories} aria-controls="c-products-list"
                onClick={() => setAllCategories((v) => !v)}>
                {allCategories ? t("form.productsFewer") : t("form.productsMore", { count: PRODUCT_CATEGORIES.length - FEATURED_CATEGORIES })}
              </Button>
            </fieldset>

            <div className="grid gap-2">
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
          </div>

          <div className="grid items-start gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <div className="grid gap-2">
              <h3 className="text-base font-semibold">{t("form.whyTitle")}</h3>
              <ObjectiveField value={objective} onChange={setObjective} own={ownObjectives} setOwn={setOwnObjectives} error={errorOf("c-objective")} />
            </div>
            <div className="grid gap-2">
              <h3 className="text-base font-semibold">{t("form.howTitle")}</h3>
              <MissionField value={mission} onChange={changeMission} own={ownMissions} setOwn={setOwnMissions} locked={isLaunched} />
            </div>
          </div>
        </Section>

        <Section id="s-budget" step={3} title={t("form.sectionBudget")}>
          <Field id="c-budget" name="budget" required inputMode="decimal" autoComplete="off" label={t("form.budget")} hint={t("form.budgetHint")}
            value={budget} onChange={(e) => setBudget(e.target.value)} error={errorOf("c-budget")} className="sm:max-w-xs" />
          {aiEnabled && !edit && (
            <IdeasPanel
              objective={objective && "standard" in objective ? objective.standard : null}
              objectiveLabel={objective && "own" in objective ? objective.own : null}
              type={type} missionLabel={mission.label} products={products} budget={budgetValue} startsAt={startsAt} endsAt={endsAt} onUse={applyIdea} />
          )}
        </Section>

        <Section id="s-stands" step={4} title={t("form.sectionStands")} lead={edit ? undefined : t("form.standsLead")}>
          {edit ? (
            <p className="text-muted-foreground">{t("form.standsEditNote")}</p>
          ) : (
            <>
              {allowed.length === 0 && <p className="text-muted-foreground">{t("form.noStandForType")}</p>}
              {standRows.length > 0 && (
                <ul className="grid gap-3">
                  {standRows.map((r, i) => {
                    const s = byId.get(r.standId);
                    const estimate = s && r.from && r.to && r.to >= r.from ? estimateWithTaxes(s.prices, r.from, r.to) : null;
                    const rowError = i === 0 ? errorOf(`st-${r.key}`) : undefined;
                    return (
                      <li key={r.key} className={cn("grid gap-3 rounded-md border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-end", rowError ? "border-danger" : "border-border")}>
                        <div className="grid gap-1.5">
                          <Label htmlFor={`st-${r.key}`}>{t("form.stand")} {i + 1}</Label>
                          <select id={`st-${r.key}`} value={r.standId} onChange={(e) => updateStand(r.key, { standId: e.target.value })} aria-invalid={rowError ? true : undefined} className={select}>
                            <option value="" disabled>{t("form.standChoose")}</option>
                            {allowed.map((a) => {
                              const price = standPrice(a);
                              return (
                                <option key={a.id} value={a.id} disabled={standRows.some((o) => o.key !== r.key && o.standId === a.id)}>
                                  {a.name}, {a.storeName} ({a.city}){price ? `, ${price}` : ""}
                                </option>
                              );
                            })}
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
                        {rowError && <p className="text-sm font-medium text-danger sm:col-span-3">{rowError}</p>}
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

        <Section id="s-team" step={5} title={t("form.sectionTeam")} lead={t("form.teamLead")} sample={sample.promoters ? t("form.sample") : undefined}>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field id="c-promoters" required type="number" min={0} max={500} step={1} inputMode="numeric" label={t("form.promoters")} hint={t("form.promotersHint")}
              value={promoters} onChange={(e) => setPromoters(e.target.value)} error={errorOf("c-promoters")} />
            <div className="grid gap-1.5">
              <Label htmlFor="c-level">{t("form.level")}</Label>
              <select id="c-level" value={level} onChange={(e) => setLevel(e.target.value as PromoterLevel | "")} className={select}>
                <option value="">{t("form.anyLevel")}</option>
                {PROMOTER_LEVELS.map((l) => <option key={l} value={l}>{t(`levels.${l}`)}</option>)}
              </select>
            </div>
          </div>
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
        <nav aria-labelledby="s-progress" className="grid gap-2">
          <h2 id="s-progress" className="text-xl font-semibold">{t("form.progress")}</h2>
          <p className="tabular text-sm text-muted-foreground">{t("form.progressCount", { done: requiredDone, total: required.length })}</p>
          <ol className="grid gap-0.5">
            {steps.map((s) => {
              const Icon = stepIcon[s.state];
              return (
                <li key={s.id}>
                  <a href={`#${s.id}`} onClick={(e) => { e.preventDefault(); goTo(s.id); }}
                    className="flex min-h-11 items-center gap-2 rounded-sm px-1 text-sm hover:bg-muted">
                    <Icon className={cn("size-5 shrink-0", s.state === "done" ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                    <span className={cn("min-w-0 flex-1", s.state === "done" && "font-medium")}>{s.label}</span>
                    <span className="text-xs text-muted-foreground">{t(`form.progressState.${s.state}`)}</span>
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>

        <h2 id="s-summary" className="border-t border-border pt-3 text-xl font-semibold">{t("form.summary")}</h2>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm" aria-live="polite">
          {!edit && <><dt>{t("form.summaryStands")}</dt><dd className="tabular text-end">{formatTnd(standsCost)}</dd></>}
          <dt>{t("form.summaryPromoters", { count: promoterCount, days })}</dt><dd className="tabular text-end">{formatTnd(needCosts.promoters)}</dd>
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
