import { ArrowLeft, CircleAlert, PencilLine, Store, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { BudgetMeter } from "@/components/campaigns/budget-meter";
import { CampaignActions } from "@/components/campaigns/campaign-actions";
import { ExpenseFormDialog } from "@/components/campaigns/expense-form-dialog";
import { ExpenseItem } from "@/components/campaigns/expense-item";
import { ForecastCard } from "@/components/campaigns/forecast-card";
import { InsightPanel } from "@/components/campaigns/insight-panel";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { ContractCard } from "@/components/campaigns/contract-card";
import { InvoiceCard } from "@/components/campaigns/invoice-card";
import { SpaceItem } from "@/components/campaigns/space-item";
import { SplitDialog } from "@/components/campaigns/split-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { contractsConfigured } from "@/lib/campaigns/chain";
import { getBudget } from "@/lib/campaigns/expenses";
import { listContracts } from "@/lib/campaigns/contracts";
import { listInvoices } from "@/lib/campaigns/invoices";
import { listSpaces } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/http/errors";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Budget de campagne" };

/** One campaign's budget: tiles, alert, its needs, split per category, the booked stands and the expenses. */
export default async function Page({ params, searchParams }: PageProps<"/app/campagnes/[id]">) {
  const { id } = await params;
  // Set by the creation page when some chosen stands could not be requested.
  const standsFailed = Math.min(Number((await searchParams).standsFailed) || 0, 10);
  const user = await requireRole([Role.COMPANY], { next: `/app/campagnes/${id}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations("Campaigns");
  await connectDb();
  const budget = await getBudget(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const { campaign: c } = budget;
  const archived = c.status === "archived";
  // Not archived nor over: the budget can be split and stands booked.
  const open = c.status === "draft" || c.status === "planned" || c.status === "active";
  const spaces = await listSpaces(user, id); // syncs the marketplace answers first
  const contracts = await listContracts(user, "all", id);
  const invoices = await listInvoices(user, "all", id);
  const todayStr = dayString(today());
  const aiEnabled = Boolean(env().groqApiKey);
  const contractsEnabled = contractsConfigured();
  const pct = (v: number) => `${v.toLocaleString("fr-FR")} %`;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-6">
      <Link href="/app/campagnes" className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" />{t("budgetView.back")}
      </Link>

      <PageHeader
        className="mb-0"
        title={c.name}
        lead={`${t("client", { client: c.client })} · ${t(`types.${c.type}`)} · ${t("period", { from: formatDay(c.startsAt), to: formatDay(c.endsAt) })} · ${t(`status.${c.status}`)}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <CampaignActions campaign={c} today={todayStr} />
            {!archived && <ExpenseFormDialog campaignId={c.id} today={todayStr} />}
          </div>
        }
      />

      {archived && <p className="rounded-md border border-border bg-muted px-4 py-3 text-sm">{t("budgetView.archivedNote")}</p>}

      {standsFailed > 0 && (
        <p role="status" className="flex items-start gap-3 rounded-md border border-warning bg-warning-soft px-4 py-3 text-sm text-warning">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />{t("spaces.failedNotice", { count: standsFailed })}
        </p>
      )}

      {c.needs && (
        <Card className="grid gap-3 p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{t("needs.title")}</h2>
            {open && (
              <Button asChild variant="outline" size="sm"><Link href={`/app/campagnes/${c.id}/modifier`}><PencilLine />{t("needs.edit")}</Link></Button>
            )}
          </div>
          <p className="flex flex-wrap items-center gap-1.5">
            <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t("needs.promoters", { count: c.needs.promoters.count })}
            {c.needs.promoters.level && <span className="text-muted-foreground">· {t("needs.level", { level: t(`levels.${c.needs.promoters.level}`) })}</span>}
          </p>
          <div className="grid gap-1">
            <h3 className="font-medium">{t("needs.logistics")}</h3>
            {c.needs.logistics.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("needs.noLogistics")}</p>
            ) : (
              <ul className="grid gap-0.5 text-sm">
                {c.needs.logistics.map((l) => <li key={l.itemId}>{t("needs.item", { label: l.label, quantity: l.quantity })}</li>)}
              </ul>
            )}
          </div>
        </Card>
      )}

      {budget.alert !== "ok" && (
        <div role="status" className={cn("flex items-start gap-3 rounded-md border px-4 py-3", budget.alert === "over" ? "border-danger bg-danger-soft text-danger" : "border-warning bg-warning-soft text-warning")}>
          {budget.alert === "over" ? <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />}
          <div className="grid gap-0.5">
            <p className="font-semibold">
              {budget.alert === "over"
                ? t("budgetView.overTitle", { over: formatTnd(-budget.remaining) })
                : t("budgetView.warningTitle", { percent: budget.percent.toLocaleString("fr-FR") })}
            </p>
            <p className="text-sm">{budget.alert === "over" ? t("budgetView.overText") : t("budgetView.warningText", { remaining: formatTnd(budget.remaining) })}</p>
          </div>
        </div>
      )}

      <section aria-label={t("budgetView.label")} className="grid gap-3">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {[
            { label: t("budgetView.planned"), value: formatTnd(budget.planned) },
            { label: t("budgetView.spent"), value: formatTnd(budget.spent) },
            { label: t("budgetView.remaining"), value: formatTnd(budget.remaining) },
            { label: t("budgetView.used"), value: pct(budget.percent) },
          ].map((k) => (
            <Card key={k.label} className="grid content-between gap-1 p-3 sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">{k.label}</dt>
              <dd className="tabular text-xl font-bold sm:text-2xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
        <BudgetMeter spent={budget.spent} budget={budget.planned} percent={budget.percent} alert={budget.alert} />
      </section>

      <ForecastCard forecast={budget.forecast}>
        {aiEnabled && budget.expenses.length > 0 && <InsightPanel campaignId={c.id} />}
      </ForecastCard>

      <Card className="grid gap-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{t("split.title")}</h2>
          {open && <SplitDialog campaign={c} />}
        </div>
        <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-border text-start text-muted-foreground">
                <th scope="col" className="py-2 pe-3 text-start font-medium">{t("split.category")}</th>
                <th scope="col" className="py-2 pe-3 text-end font-medium">{t("split.allocated")}</th>
                <th scope="col" className="py-2 pe-3 text-end font-medium">{t("split.spent")}</th>
                <th scope="col" className="py-2 text-end font-medium">{t("split.remaining")}</th>
              </tr>
            </thead>
            <tbody>
              {budget.categories.map((row) => {
                const over = row.remaining !== null && row.remaining < 0;
                return (
                  <tr key={row.category} className="border-b border-border last:border-0">
                    <th scope="row" className="py-2.5 pe-3 text-start font-medium">{t(`categories.${row.category}`)}</th>
                    <td className="tabular py-2.5 pe-3 text-end">{row.allocated === null ? <span className="text-muted-foreground">{t("split.notSplit")}</span> : formatTnd(row.allocated)}</td>
                    <td className="tabular py-2.5 pe-3 text-end">{formatTnd(row.spent)}</td>
                    <td className={cn("tabular py-2.5 text-end", over && "font-semibold text-danger")}>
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
            {contracts.map((ct) => <li key={ct.id} className="grid"><ContractCard contract={ct} enabled={contractsEnabled} readOnly={archived} /></li>)}
          </ul>
        )}
      </section>

      {invoices.length > 0 && (
        <section aria-labelledby="invoices-title" className="grid gap-3">
          <div className="grid gap-0.5">
            <h2 id="invoices-title" className="text-xl font-semibold">{t("invoices.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("invoices.lead")}</p>
          </div>
          <ul className="grid gap-3 lg:grid-cols-2">
            {invoices.map((inv) => <li key={inv.id} className="grid"><InvoiceCard invoice={inv} today={todayStr} /></li>)}
          </ul>
        </section>
      )}

      <Card className="grid gap-2 p-4 sm:p-6">
        <h2 className="text-xl font-semibold">{t("expenses.title")}</h2>
        {budget.expenses.length === 0 ? (
          <p className="text-muted-foreground">{t("expenses.empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {budget.expenses.map((e) => <ExpenseItem key={e.id} campaignId={c.id} expense={e} today={todayStr} readOnly={archived} />)}
          </ul>
        )}
      </Card>
    </div>
  );
}
