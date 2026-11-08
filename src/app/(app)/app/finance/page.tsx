import { Megaphone, PiggyBank } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { AnnualBudgetDialog } from "@/components/finance/annual-budget-dialog";
import { MoneyTabs } from "@/components/finance/money-tabs";
import { ReportDownload } from "@/components/finance/report-download";
import { AllocationActions, TransactionActions } from "@/components/finance/row-actions";
import { TransactionFormDialog } from "@/components/finance/transaction-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { syncCampaignFinance } from "@/lib/finance/campaign-sync";
import { annualBudgetHints, getFinanceSummary, listCategories, listTransactions } from "@/lib/finance/service";
import type { BudgetAllocationView, TransactionView } from "@/lib/finance/types";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Budget" };

const day = (iso: string) => formatDay(iso.slice(0, 10));
const percentText = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
/** Bar colour from the lowest configured threshold (warning) and 100 % (over). */
const level = (percent: number, thresholds: number[]) => (percent >= 100 ? "over" : percent >= (thresholds[0] ?? 80) ? "warning" : "ok");
const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;

type T = Awaited<ReturnType<typeof getTranslations>>;

/** The latest entries' filter, in the URL (?trx=all). First = default. */
const TRX_FILTERS = ["offCampaign", "all"] as const;

/**
 * The brand's budget for the year: one annual budget, what its campaigns hold of it, what was spent outside them and
 * what is left. Then where the money went (region, team, category), the latest entries and the PDF report.
 */
export default async function Page({ searchParams }: PageProps<"/app/finance">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/finance" });
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Finance" });
  // Latest entries: what was spent outside campaigns by default (campaign expenses are on their campaign page).
  const trx: (typeof TRX_FILTERS)[number] = (await searchParams).trx === "all" ? "all" : "offCampaign";
  await connectDb();
  await syncCampaignFinance(user.id); // every campaign's budget and expenses, before reading the totals

  const [summary, transactions, categories] = await Promise.all([
    getFinanceSummary(user),
    listTransactions(user, { limit: 50, offCampaign: trx === "offCampaign" }),
    listCategories(user),
  ]);
  const o = summary.overview!;
  const lastYear = await annualBudgetHints(user, o.year);
  const annual = o.annual;
  const todayStr = dayString(today());
  const categoryOptions = categories.map((c) => ({ code: c.code, name: c.name }));
  const categoryName = new Map(categories.map((c) => [c.code, c.name]));

  const kpis = [
    { label: t("kpis.annual", { year: o.year }), value: annual ? formatTnd(annual.allocatedAmount) : t("kpis.notSet") },
    { label: t("kpis.committed"), value: formatTnd(o.committed), note: t("kpis.campaignsCount", { count: o.campaigns.length }) },
    { label: t("kpis.offCampaign"), value: formatTnd(o.offCampaignSpent) },
    {
      label: t("kpis.available"),
      value: o.available === null ? t("kpis.notSet") : formatTnd(o.available),
      danger: o.available !== null && o.available < 0,
      note: o.available !== null && o.available < 0 ? t("kpis.overCommitted") : undefined,
    },
    {
      label: t("kpis.spent", { year: o.year }),
      value: formatTnd(summary.totalExpenses),
      note: annual ? t("kpis.ofAnnual", { percent: percentText(summary.globalConsumptionPercent) }) : undefined,
      danger: Boolean(annual) && summary.globalConsumptionPercent >= 100,
    },
  ];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8">
      <div className="grid gap-4">
        <PageHeader
          className="mb-0"
          title={t("title")}
          lead={t("lead")}
          action={
            <div className="flex flex-wrap gap-2">
              <TransactionFormDialog categories={categoryOptions} today={todayStr} />
              <AnnualBudgetDialog year={o.year} current={annual ? { amount: annual.allocatedAmount, thresholds: annual.alertThresholds } : null} hints={{ engaged: o.committed + o.offCampaignSpent, ...lastYear }} />
            </div>
          }
        />
        <MoneyTabs current="budget" />
      </div>

      {!annual && (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><PiggyBank className="size-6" aria-hidden="true" /></span>
          <h2 className="text-lg font-semibold">{t("annual.emptyTitle", { year: o.year })}</h2>
          <p className="max-w-[60ch] text-muted-foreground">{t("annual.emptyText")}</p>
        </div>
      )}

      <section aria-label={t("kpis.label")} className="grid gap-3">
        <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
          {kpis.map((k) => (
            <Card key={k.label} className="grid content-start gap-1 p-3 sm:p-5">
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className={cn("text-xl font-bold tabular-nums sm:text-2xl", k.danger && "text-danger")}>{k.value}</dd>
              {k.note && <dd className={cn("text-xs", k.danger ? "font-medium text-danger" : "text-muted-foreground")}>{k.note}</dd>}
            </Card>
          ))}
        </dl>
        {annual && <AnnualMeter a={annual} t={t} />}
      </section>

      <section aria-labelledby="fin-campaigns" className="grid gap-3">
        <div className="grid gap-0.5">
          <h2 id="fin-campaigns" className="text-xl font-bold">{t("sections.campaigns", { year: o.year })}</h2>
          <p className="text-sm text-muted-foreground">{t("campaigns.lead")}</p>
        </div>
        {o.campaigns.length === 0 ? (
          <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("empty.campaigns")}</p>
        ) : (
          <Card className="p-0">
            <ul className="divide-y divide-border">
              {o.campaigns.map((c) => (
                <li key={c.allocationId} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                  <div className="grid min-w-0 gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/app/campagnes/${c.campaignId}`} className="inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline [overflow-wrap:anywhere]">{c.name}</Link>
                      {c.closed && <Badge tone="neutral">{t("campaigns.closed")}</Badge>}
                      {c.region && <span className="text-sm text-muted-foreground">{c.region}</span>}
                    </div>
                    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-muted">
                      <div className={cn("h-full rounded-pill", fill[level(c.percent, [80])])} style={{ width: `${Math.min(c.percent, 100)}%` }} />
                    </div>
                    <p className="text-sm tabular-nums text-muted-foreground">
                      {t("campaigns.spentOf", { spent: formatTnd(c.spent), budget: formatTnd(c.allocated), percent: percentText(c.percent) })}
                    </p>
                  </div>
                  <p className="grid text-sm sm:text-end">
                    <span className="text-muted-foreground">{t(c.closed ? "campaigns.tookFinal" : "campaigns.holds")}</span>
                    <span className="font-semibold tabular-nums">{formatTnd(c.committed)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      <section aria-labelledby="fin-breakdown" className="grid gap-3">
        <h2 id="fin-breakdown" className="text-xl font-bold">{t("sections.breakdown")}</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <BreakdownCard
            title={t("sections.regions")}
            empty={t("empty.breakdown")}
            rows={summary.regions.map((r) => ({ key: r.region, name: r.region, amount: r.spent, note: r.allocated > 0 ? t("breakdown.committed", { amount: formatTnd(r.allocated) }) : null }))}
            total={summary.totalExpenses}
          />
          <BreakdownCard
            title={t("sections.teams")}
            empty={t("empty.teams")}
            rows={summary.teams.map((r) => ({ key: r.teamName, name: r.teamName, amount: r.spent, note: r.allocated > 0 ? t("breakdown.committed", { amount: formatTnd(r.allocated) }) : null }))}
            total={summary.totalExpenses}
          />
          <BreakdownCard
            title={t("sections.categories")}
            empty={t("empty.breakdown")}
            rows={summary.categories.map((c) => ({ key: c.category, name: c.categoryName, amount: c.totalSpent, note: null }))}
            total={summary.totalExpenses}
          />
        </div>
      </section>

      <section aria-labelledby="fin-transactions" className="grid gap-3">
        <div className="grid gap-0.5">
          <h2 id="fin-transactions" className="text-xl font-bold">{t("sections.transactions")}</h2>
          <p className="text-sm text-muted-foreground">{t("trxFilter.lead")}</p>
        </div>
        <nav aria-label={t("trxFilter.label")}>
          <ul className="flex flex-wrap gap-2">
            {TRX_FILTERS.map((f) => (
              <li key={f}>
                <Link
                  href={f === "all" ? "/app/finance?trx=all#fin-transactions" : "/app/finance#fin-transactions"}
                  aria-current={f === trx ? "page" : undefined}
                  scroll={false}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-medium transition-colors",
                    f === trx ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
                  )}
                >
                  {t(`trxFilter.${f}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {transactions.length === 0 ? (
          <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("empty.transactions")}</p>
        ) : (
          <Card className="p-0">
            {/* >= md: a table; below: a list (no horizontal scroll on phones) */}
            <table className="hidden w-full text-sm md:table">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  {[t("cols.date"), t("cols.label"), t("cols.category")].map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-medium">{h}</th>)}
                  <th scope="col" className="px-4 py-3 text-end font-medium">{t("cols.amount")}</th>
                  <th scope="col" className="px-4 py-3 text-start font-medium"><span className="sr-only">{t("cols.actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((x) => (
                  <tr key={x.id} className="border-t border-border align-top">
                    <td className="whitespace-nowrap px-4 py-3">{day(x.date)}</td>
                    <th scope="row" className="px-4 py-3 text-start font-medium">
                      <span className="[overflow-wrap:anywhere]">{x.label}</span>
                      <TrxMeta x={x} t={t} />
                    </th>
                    <td className="px-4 py-3">{categoryName.get(x.category) ?? x.category}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-end"><Amount x={x} t={t} /></td>
                    <td className="px-2 py-1.5"><TrxActions x={x} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-border md:hidden">
              {transactions.map((x) => (
                <li key={x.id} className="grid gap-1 px-4 py-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="font-medium [overflow-wrap:anywhere]">{x.label}</span>
                    <Amount x={x} t={t} />
                  </div>
                  <span className="text-muted-foreground">{day(x.date)} · {categoryName.get(x.category) ?? x.category}</span>
                  <TrxMeta x={x} t={t} />
                  <TrxActions x={x} t={t} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

      {o.legacyEnvelopes.length > 0 && (
        <section aria-labelledby="fin-legacy">
          <details className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <summary id="fin-legacy" className="inline-flex min-h-11 cursor-pointer items-center font-semibold">{t("legacy.title", { count: o.legacyEnvelopes.length })}</summary>
            <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">{t("legacy.lead")}</p>
            <ul className="mt-3 grid gap-2">
              {o.legacyEnvelopes.map((a) => (
                <li key={a.id} className="grid gap-1 border-t border-border pt-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium [overflow-wrap:anywhere]">{a.name}</span>
                    <span className="tabular-nums">{t("allocation.meter", { spent: formatTnd(a.spentAmount), allocated: formatTnd(a.allocatedAmount) })}</span>
                  </div>
                  <AllocationActions id={a.id} name={a.name} status={a.status} />
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      <section aria-labelledby="fin-report">
        <Card className="grid gap-3 p-4 sm:p-6">
          <h2 id="fin-report" className="text-xl font-bold">{t("sections.report")}</h2>
          <p className="max-w-[60ch] text-sm text-muted-foreground">{t("report.lead")}</p>
          <ReportDownload />
        </Card>
      </section>
    </div>
  );
}

/** The annual budget's consumption: every expense of the year against it, with its alert thresholds. */
function AnnualMeter({ a, t }: { a: BudgetAllocationView; t: T }) {
  const lvl = level(a.consumptionPercent, a.alertThresholds);
  const shown = Math.min(a.consumptionPercent, 100);
  const meterText = t("allocation.meter", { spent: formatTnd(a.spentAmount), allocated: formatTnd(a.allocatedAmount) });
  const highest = a.triggeredThresholds.length > 0 ? Math.max(...a.triggeredThresholds) : null;
  return (
    <Card className="grid gap-1.5 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium">{a.name}</span>
        <span className="tabular-nums">{meterText} · <span className="font-semibold">{percentText(a.consumptionPercent)}</span></span>
      </div>
      <div
        role="meter"
        aria-label={a.name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`${meterText}, ${percentText(a.consumptionPercent)}`}
        className="h-2.5 overflow-hidden rounded-pill bg-muted"
      >
        <div className={cn("h-full rounded-pill", fill[lvl])} style={{ width: `${shown}%` }} />
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>{t("allocation.thresholds", { list: a.alertThresholds.map((n) => `${n} %`).join(", ") })}</span>
        {highest !== null && <span className={cn("font-medium", highest >= 100 ? "text-danger" : "text-warning")}>{t("allocation.reached", { threshold: highest })}</span>}
      </p>
    </Card>
  );
}

/** Campaign expenses are changed on the campaign: Finance links there instead of offering edits. */
function TrxActions({ x, t }: { x: TransactionView; t: T }) {
  if (x.fromCampaign && x.campaignId) {
    return (
      <Button asChild variant="ghost" size="sm">
        <Link href={`/app/campagnes/${x.campaignId}?tab=expenses`}><Megaphone />{t("actions.openCampaign")}<span className="sr-only">: {x.label}</span></Link>
      </Button>
    );
  }
  return <TransactionActions id={x.id} label={x.label} status={x.status} hasReceipt={!!x.receipt} />;
}

/** Where the money went: amount and share of all spending, plus what the campaigns there hold. */
function BreakdownCard({ title, empty, rows, total }: { title: string; empty: string; rows: { key: string; name: string; amount: number; note: string | null }[]; total: number }) {
  return (
    <Card className="grid content-start gap-3 p-4 sm:p-5">
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-2 text-sm">
          {rows.map((r) => (
            <li key={r.key} className="grid gap-0.5">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{r.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatTnd(r.amount)}</span>
              </div>
              <span className="tabular-nums text-muted-foreground">
                {percentText(total > 0 ? Math.round((r.amount / total) * 1000) / 10 : 0)}{r.note ? ` · ${r.note}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Amount({ x, t }: { x: TransactionView; t: T }) {
  const income = x.type === "income";
  return (
    <span className={cn("font-semibold tabular-nums", income ? "text-success" : "text-foreground")}>
      <span className="sr-only">{t(`trxTypes.${x.type}`)} </span>
      {income ? "+ " : "- "}{formatTnd(x.amount)}
    </span>
  );
}

/** Where an entry comes from and, for an entry left from before, that it doesn't count yet. */
function TrxMeta({ x, t }: { x: TransactionView; t: T }) {
  const parts = [x.fromCampaign ? t("trx.fromCampaign") : t("trx.offCampaign"), x.region, x.teamName, x.reference].filter(Boolean);
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal text-muted-foreground">
      <span>{parts.join(" · ")}</span>
      {x.status !== "validated" && <Badge tone={x.status === "pending" ? "warning" : "danger"}>{t(`trxStatuses.${x.status}`)}</Badge>}
    </span>
  );
}
