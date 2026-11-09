import { ArrowLeft, CircleAlert, PencilLine, Store, TriangleAlert, Truck, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { BudgetMeter } from "@/components/campaigns/budget-meter";
import { CampaignActions } from "@/components/campaigns/campaign-actions";
import { CampaignStatusBadge } from "@/components/campaigns/campaign-status-badge";
import { CampaignsOfflineSync } from "@/components/campaigns/campaigns-offline-sync";
import { ContractCard } from "@/components/campaigns/contract-card";
import { ExpenseFormDialog } from "@/components/campaigns/expense-form-dialog";
import { ExpenseItem } from "@/components/campaigns/expense-item";
import { ForecastCard } from "@/components/campaigns/forecast-card";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { InsightPanel } from "@/components/campaigns/insight-panel";
import { InvoiceCard } from "@/components/campaigns/invoice-card";
import { RoiCard } from "@/components/campaigns/roi-card";
import { SpaceItem } from "@/components/campaigns/space-item";
import { SplitDialog } from "@/components/campaigns/split-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { campaignAiEnabled } from "@/lib/campaigns/ai";
import { chainConfigured } from "@/lib/campaigns/chain";
import { listContracts } from "@/lib/campaigns/contracts";
import { getBudget } from "@/lib/campaigns/expenses";
import { countInvoices, listInvoices } from "@/lib/campaigns/invoices";
import { pspProvider } from "@/lib/campaigns/psp";
import { logisticsOrders, promoterStaffing, SALES_REPORTS_IS_SAMPLE, salesReports } from "@/lib/campaigns/providers";
import { campaignRoi } from "@/lib/campaigns/roi";
import type { ContractView, InvoiceView, SpaceView } from "@/lib/campaigns/schemas";
import { countSpaces, listSpaces, syncSpaces } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/http/errors";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Campagne" };

const TABS = ["overview", "stands", "expenses", "invoices"] as const;
type Tab = (typeof TABS)[number];

/**
 * One campaign: a header that sums it up (status, dates, budget, actions), then four tabs kept in the URL (?tab=):
 * overview (forecast, needs, split per category), stands and contracts, expenses, invoices.
 */
export default async function Page({ params, searchParams }: PageProps<"/app/campagnes/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  // Set by the creation page when some chosen stands could not be requested.
  const standsFailed = Math.min(Number(sp.standsFailed) || 0, 10);
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "overview";
  const user = await requireRole([Role.COMPANY], { next: `/app/campagnes/${id}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns" });
  await connectDb();
  await syncSpaces(user, id); // marketplace answers first (at most every few seconds): the budget below includes them
  const budget = await getBudget(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const { campaign: c } = budget;
  const archived = c.status === "archived";
  // Not archived nor over: the budget can be split and stands booked.
  const open = c.status === "draft" || c.status === "planned" || c.status === "active";
  // Only what the open tab shows is read; the other tabs show their count.
  const [spaces, contracts, invoices, orders, roi, staffing, standsCount, invoicesCount] = await Promise.all([
    tab === "stands" ? listSpaces(user, id) : Promise.resolve<SpaceView[]>([]),
    tab === "stands" ? listContracts(user, "all", id) : Promise.resolve<ContractView[]>([]),
    tab === "invoices" ? listInvoices(user, "all", id) : Promise.resolve<InvoiceView[]>([]),
    // The logistics module plans the equipment; if it can't be read, the page still shows (orders: null).
    tab === "overview"
      ? logisticsOrders.forCampaign(user, id).catch((e: unknown) => {
          console.error("Logistics orders could not be read", e instanceof Error ? e.name : "unknown");
          return null;
        })
      : Promise.resolve(null),
    // BF-29: if the field results cannot be read, the card says there are none yet.
    tab === "overview" ? salesReports.forCampaign(user, id).catch(() => null).then((r) => campaignRoi(user, id, budget.spent, r)) : Promise.resolve(null),
    // The team module's missions on this campaign; if they can't be read, the needs card says so ("error").
    tab === "overview"
      ? promoterStaffing.forCampaign(user, id).catch((e: unknown) => {
          console.error("Promoter staffing could not be read", e instanceof Error ? e.name : "unknown");
          return "error" as const;
        })
      : Promise.resolve(null),
    countSpaces(user, id),
    countInvoices(user, id),
  ]);
  const tApp = await getTranslations({ locale: await userLocale(user.role), namespace: "App" });
  const todayStr = dayString(today());
  const aiEnabled = campaignAiEnabled();
  const onlinePay = pspProvider();
  const walletConnectProjectId = env().walletConnectProjectId ?? null;
  const counts: Record<Tab, number | null> = { overview: null, stands: standsCount, expenses: budget.expenses.length, invoices: invoicesCount };

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <Link href="/app/campagnes" className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("budgetView.back")}
      </Link>

      <header className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[clamp(1.5rem,3vw,2rem)] font-bold leading-tight [overflow-wrap:anywhere]">{c.name}</h1>
              <CampaignStatusBadge status={c.status} />
            </div>
            <p className="text-muted-foreground">
              {c.client} · {c.missionLabel ?? t(`types.${c.type}`)} · {t("period", { from: formatDay(c.startsAt), to: formatDay(c.endsAt) })}
            </p>
            {(c.objectiveLabel || c.objective) && <p className="text-sm">{t("objectiveLabel", { objective: c.objectiveLabel ?? t(`objectives.${c.objective!}`) })}</p>}
          </div>
          <CampaignActions campaign={c} today={todayStr} />
        </div>
        <dl className="grid grid-cols-3 gap-3 border-t border-border pt-4">
          {[
            { label: t("budgetView.planned"), value: formatTnd(budget.planned) },
            { label: t("budgetView.spent"), value: formatTnd(budget.spent), note: `${budget.percent.toLocaleString("fr-FR")} %` },
            { label: t("budgetView.remaining"), value: formatTnd(budget.remaining), danger: budget.remaining < 0 },
          ].map((k) => (
            <div key={k.label} className="grid content-start gap-0.5">
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className={cn("text-lg font-bold tabular-nums sm:text-xl", k.danger && "text-danger")}>{k.value}</dd>
              {k.note && <dd className="text-xs tabular-nums text-muted-foreground">{k.note}</dd>}
            </div>
          ))}
        </dl>
        <BudgetMeter spent={budget.spent} budget={budget.planned} percent={budget.percent} alert={budget.alert} />
      </header>

      <CampaignsOfflineSync />
      {archived && <p className="rounded-md border border-border bg-muted px-4 py-3 text-sm">{t("budgetView.archivedNote")}</p>}
      {standsFailed > 0 && (
        <p role="status" className="flex items-start gap-3 rounded-md border border-warning bg-warning-soft px-4 py-3 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />{t("spaces.failedNotice", { count: standsFailed })}
        </p>
      )}
      {budget.alert !== "ok" && (
        <div role="status" className={cn("flex items-start gap-3 rounded-md border px-4 py-3", budget.alert === "over" ? "border-danger bg-danger-soft text-danger" : "border-warning bg-warning-soft text-warning")}>
          {budget.alert === "over" ? <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />}
          <div className="grid gap-0.5">
            <p className="font-semibold">
              {budget.alert === "over" ? t("budgetView.overTitle", { over: formatTnd(-budget.remaining) }) : t("budgetView.warningTitle", { percent: budget.percent.toLocaleString("fr-FR") })}
            </p>
            <p className="text-sm">{budget.alert === "over" ? t("budgetView.overText") : t("budgetView.warningText", { remaining: formatTnd(budget.remaining) })}</p>
          </div>
        </div>
      )}

      {/* A campaign without any stand (typically one adopted from an AI plan): say so and lead to the booking page. */}
      {open && standsCount === 0 && tab !== "stands" && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary/40 bg-primary/5 px-4 py-3">
          <p className="flex items-start gap-3 text-sm">
            <Store className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <span><span className="font-semibold">{t("spaces.noneTitle")}</span> {t("spaces.noneText")}</span>
          </p>
          <Button asChild size="sm"><Link href={`/app/campagnes/${c.id}/stands`}><Store />{t("spaces.book")}</Link></Button>
        </div>
      )}

      <nav aria-label={t("detail.tabs.label")} className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-1 border-b border-border">
          {TABS.map((k) => (
            <li key={k}>
              <Link
                href={k === "overview" ? `/app/campagnes/${c.id}` : `/app/campagnes/${c.id}?tab=${k}`}
                aria-current={k === tab ? "page" : undefined}
                scroll={false}
                className={cn(
                  "-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors",
                  k === tab ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {t(`detail.tabs.${k}`)}
                {counts[k] !== null && <span className="tabular-nums rounded-pill bg-muted px-2 text-xs">{counts[k]}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "overview" && (
        <div className="grid gap-5">
          <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
            <ForecastCard forecast={budget.forecast}>
              {aiEnabled && budget.expenses.length > 0 && <InsightPanel campaignId={c.id} />}
            </ForecastCard>
            <Card className="grid content-start gap-3 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">{t("needs.title")}</h2>
                {open && <Button asChild variant="outline" size="sm"><Link href={`/app/campagnes/${c.id}/modifier`}><PencilLine />{t("needs.edit")}</Link></Button>}
              </div>
              {c.needs ? (
                <>
                  <p className="flex flex-wrap items-center gap-1.5">
                    <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {t("needs.promoters", { count: c.needs.promoters.count })}
                    {c.needs.promoters.level && <span className="text-muted-foreground">· {t("needs.level", { level: t(`levels.${c.needs.promoters.level}`) })}</span>}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t("needs.none")}</p>
              )}
              {/* Who the PM has actually put on it (team module), against what the campaign planned. */}
              {staffing === "error" ? (
                <p className="text-sm text-muted-foreground">{t("needs.staffingUnavailable")}</p>
              ) : (
                staffing &&
                (staffing.needed || staffing.staffed > 0) && (
                  <div className="grid gap-0.5">
                    <p
                      className={cn(
                        "text-sm font-medium",
                        staffing.needed && staffing.staffed < staffing.needed ? "text-warning" : "text-muted-foreground",
                      )}
                    >
                      {t("needs.staffed", { staffed: staffing.staffed, needed: staffing.needed ? String(staffing.needed) : "none" })}
                    </p>
                    {staffing.staffed === 0 && <p className="text-xs text-muted-foreground">{t("needs.staffedHint")}</p>}
                  </div>
                )
              )}

              {/* Equipment is planned in the logistics module: its orders for this campaign, and where to add one. */}
              <div className="grid gap-2 border-t border-border pt-3">
                <h3 className="flex items-center gap-1.5 font-medium"><Truck className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t("logistics.title")}</h3>
                {orders === null ? (
                  <p className="text-sm text-muted-foreground">{t("logistics.unavailable")}</p>
                ) : orders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("logistics.empty")}</p>
                ) : (
                  <ul className="grid gap-1">
                    {orders.map((o) => (
                      <li key={o.id}>
                        <Link href={o.path} className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-sm px-1 text-sm hover:bg-muted">
                          <span className="font-medium">{o.kind === "return" ? t("logistics.return", { number: o.number }) : t("logistics.delivery", { number: o.number })}</span>
                          <span className="text-muted-foreground">{o.site} · {t("period", { from: formatDay(o.from), to: formatDay(o.to) })}</span>
                          <span className="rounded-pill bg-muted px-2 text-xs">{tApp(`logistics.orders.status.${o.status}`)}</span>
                          {o.cost !== null && <span className="tabular ms-auto">{formatTnd(o.cost)}</span>}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                {open && (
                  <Button asChild variant="outline" size="sm" className="justify-self-start">
                    <Link href={logisticsOrders.newOrderPath(c.id)}><Truck />{t("logistics.prepare")}</Link>
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">{t("logistics.hint")}</p>
              </div>
            </Card>
          </div>

          {roi && <RoiCard campaignId={c.id} roi={roi} sample={SALES_REPORTS_IS_SAMPLE} />}

          <Card className="grid gap-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">{t("split.title")}</h2>
              {open && <SplitDialog campaign={c} />}
            </div>
            <p className="text-sm text-muted-foreground">{t("split.lead")}</p>
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[36rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-start text-muted-foreground">
                    <th scope="col" className="py-2 pe-3 text-start font-medium">{t("split.category")}</th>
                    <th scope="col" className="py-2 pe-3 text-end font-medium">{t("split.estimated")}</th>
                    <th scope="col" className="py-2 pe-3 text-end font-medium">{t("split.allocated")}</th>
                    <th scope="col" className="py-2 pe-3 text-end font-medium">{t("split.spent")}</th>
                    <th scope="col" className="py-2 text-end font-medium">{t("split.remaining")}</th>
                  </tr>
                </thead>
                <tbody>
                  {budget.categories.map((row) => {
                    const over = row.remaining !== null && row.remaining < 0;
                    // Spent more than planned: flagged with words, not only colour.
                    const aboveEstimate = row.estimated !== null && row.spent > row.estimated;
                    return (
                      <tr key={row.category} className="border-b border-border last:border-0">
                        <th scope="row" className="py-2.5 pe-3 text-start font-medium">{t(`categories.${row.category}`)}</th>
                        <td className="tabular-nums py-2.5 pe-3 text-end">{row.estimated === null ? <span className="text-muted-foreground">{t("split.notEstimated")}</span> : formatTnd(row.estimated)}</td>
                        <td className="tabular-nums py-2.5 pe-3 text-end">{row.allocated === null ? <span className="text-muted-foreground">{t("split.notSplit")}</span> : formatTnd(row.allocated)}</td>
                        <td className="py-2.5 pe-3 text-end">
                          <span className={cn("tabular-nums", aboveEstimate && "font-semibold text-warning")}>{formatTnd(row.spent)}</span>
                          {aboveEstimate && <span className="block text-xs font-medium text-warning">{t("split.aboveEstimate", { over: formatTnd(row.spent - row.estimated!) })}</span>}
                          {row.reported > 0 && <span className="block text-xs text-muted-foreground">{t("split.reported", { amount: formatTnd(row.reported) })}</span>}
                        </td>
                        <td className={cn("tabular-nums py-2.5 text-end", over && "font-semibold text-danger")}>
                          {row.remaining === null ? "" : formatTnd(row.remaining)}
                          {over && <span className="sr-only"> ({t("meter.over")})</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === "stands" && (
        <div className="grid gap-5">
          <Card className="grid gap-2 p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">{t("spaces.title")}</h2>
              {open && <Button asChild variant="outline"><Link href={`/app/campagnes/${c.id}/stands`}><Store />{t("spaces.book")}</Link></Button>}
            </div>
            {!open && !archived && <p className="text-sm text-muted-foreground">{t("spaces.lockedNote")}</p>}
            {spaces.length === 0 ? (
              <p className="text-muted-foreground">{t("spaces.empty")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {spaces.map((s) => <SpaceItem key={s.id} campaignId={c.id} space={s} readOnly={archived} />)}
              </ul>
            )}
          </Card>

          <section aria-labelledby="contracts-title" className="grid gap-3">
            <div className="grid gap-0.5">
              <h2 id="contracts-title" className="text-xl font-semibold">{t("contract.title")}</h2>
              <p className="text-sm text-muted-foreground">{t("contract.lead")}</p>
            </div>
            {contracts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-input bg-card p-4 text-muted-foreground">{t("contract.empty")}</p>
            ) : (
              <ul className="grid gap-3 lg:grid-cols-2">
                {contracts.map((ct) => <li key={ct.id} className="grid"><ContractCard contract={ct} enabled={chainConfigured(ct.chain)} readOnly={archived} walletConnectProjectId={walletConnectProjectId} /></li>)}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === "expenses" && (
        <Card className="grid gap-2 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{t("expenses.title")}</h2>
            {!archived && <ExpenseFormDialog campaignId={c.id} today={todayStr} />}
          </div>
          {budget.expenses.length === 0 ? (
            <p className="text-muted-foreground">{t("expenses.empty")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {budget.expenses.map((e) => <ExpenseItem key={e.id} campaignId={c.id} expense={e} today={todayStr} readOnly={archived} />)}
            </ul>
          )}
        </Card>
      )}

      {tab === "invoices" && (
        <section aria-labelledby="invoices-title" className="grid gap-3">
          <div className="grid gap-0.5">
            <h2 id="invoices-title" className="text-xl font-semibold">{t("invoices.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("invoices.lead")}</p>
          </div>
          {invoices.length === 0 ? (
            <p className="rounded-lg border border-dashed border-input bg-card p-4 text-muted-foreground">{t("invoices.empty")}</p>
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {invoices.map((inv) => <li key={inv.id} className="grid"><InvoiceCard invoice={inv} today={todayStr} onlinePay={onlinePay} /></li>)}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
