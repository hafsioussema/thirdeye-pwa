import { Megaphone, PiggyBank } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { formatDay, formatTnd } from "@/components/campaigns/format";
import { AllocationFormDialog } from "@/components/finance/allocation-form-dialog";
import { ReportDownload } from "@/components/finance/report-download";
import { AllocationActions, TransactionActions } from "@/components/finance/row-actions";
import { TransactionFormDialog } from "@/components/finance/transaction-form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { restateStandCosts } from "@/lib/campaigns/ttc-restate";
import { syncCampaignFinance } from "@/lib/finance/campaign-sync";
import { getFinanceSummary, listAllocations, listCategories, listTransactions } from "@/lib/finance/service";
import type { BudgetAllocationView, TransactionView } from "@/lib/finance/types";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Finance" };

const day = (iso: string) => formatDay(iso.slice(0, 10));
const percentText = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
/** Bar colour from the lowest configured threshold (warning) and 100 % (over). */
const level = (percent: number, thresholds: number[]) =>
  percent >= 100 ? "over" : percent >= (thresholds[0] ?? 80) ? "warning" : "ok";
const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;
const allocationTone = { active: "success", closed: "neutral", exceeded: "danger" } as const;
const trxTone = { pending: "warning", validated: "success", rejected: "danger" } as const;

/** Module finance: KPIs, budget envelopes with their alerts, breakdowns, transactions with receipts, PDF export. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/finance" });
  const t = await getTranslations("Finance");
  await connectDb();
  await restateStandCosts(user.id); // stand costs recorded HT, from before budgets were TTC (resyncs what it changes)
  await syncCampaignFinance(user.id); // every campaign's budget and expenses, before reading the totals

  const [summary, allocations, transactions, categories] = await Promise.all([
    getFinanceSummary(user),
    listAllocations(user),
    listTransactions(user, { limit: 50 }),
    listCategories(user),
  ]);
  const todayStr = dayString(today());
  const categoryOptions = categories.map((c) => ({ code: c.code, name: c.name }));
  const categoryName = new Map(categories.map((c) => [c.code, c.name]));
  // Campaign envelopes take their spend from the campaign, not from this form.
  const openAllocations = allocations.filter((a) => a.status !== "closed" && a.type !== "campaign").map((a) => ({ id: a.id, name: a.name }));

  const kpis = [
    { label: t("kpis.allocated"), value: formatTnd(summary.totalAllocated) },
    { label: t("kpis.spent"), value: formatTnd(summary.totalExpenses) },
    {
      label: t("kpis.remaining"),
      value: formatTnd(summary.remainingBalance),
      note: summary.totalIncome > 0 ? t("kpis.income", { amount: formatTnd(summary.totalIncome) }) : undefined,
      danger: summary.remainingBalance < 0,
    },
    {
      label: t("kpis.consumption"),
      value: percentText(summary.globalConsumptionPercent),
      danger: summary.globalConsumptionPercent >= 100,
    },
    { label: t("kpis.alerts"), value: String(summary.alertCount), danger: summary.alertCount > 0 },
  ];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8">
      <PageHeader
        className="mb-0"
        title={t("title")}
        lead={t("lead")}
        action={
          <div className="flex flex-wrap gap-2">
            <TransactionFormDialog allocations={openAllocations} categories={categoryOptions} today={todayStr} />
            <AllocationFormDialog categories={categoryOptions} today={todayStr} />
          </div>
        }
      />

      <section aria-label={t("kpis.label")}>
        <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
          {kpis.map((k) => (
            <Card key={k.label} className="grid content-start gap-1 p-3 sm:p-5">
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className={cn("text-xl font-bold tabular-nums sm:text-2xl", k.danger && "text-danger")}>{k.value}</dd>
              {k.note && <dd className="text-xs text-muted-foreground">{k.note}</dd>}
            </Card>
          ))}
        </dl>
      </section>

      <section aria-labelledby="fin-allocations" className="grid gap-3">
        <h2 id="fin-allocations" className="text-xl font-bold">{t("sections.allocations")}</h2>
        {allocations.length === 0 ? (
          <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
            <span className="grid size-12 place-items-center rounded-pill bg-muted"><PiggyBank className="size-6" aria-hidden="true" /></span>
            <p className="max-w-[52ch] text-muted-foreground">{t("empty.allocations")}</p>
          </div>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {allocations.map((a) => <li key={a.id} className="grid"><AllocationCard a={a} t={t} /></li>)}
          </ul>
        )}
      </section>

      <section aria-labelledby="fin-breakdown" className="grid gap-3">
        <h2 id="fin-breakdown" className="text-xl font-bold">{t("sections.breakdown")}</h2>
        <div className="grid gap-3 lg:grid-cols-3">
          <BreakdownCard
            title={t("sections.regions")}
            empty={t("empty.breakdown")}
            rows={summary.regions.map((r) => ({ key: r.region, name: r.region, value: `${formatTnd(r.spent)} / ${formatTnd(r.allocated)}`, percent: r.percent }))}
          />
          <BreakdownCard
            title={t("sections.teams")}
            empty={t("empty.breakdown")}
            rows={summary.teams.map((r) => ({ key: r.teamName, name: r.teamName, value: `${formatTnd(r.spent)} / ${formatTnd(r.allocated)}`, percent: r.percent }))}
          />
          <BreakdownCard
            title={t("sections.categories")}
            empty={t("empty.breakdown")}
            share
            rows={summary.categories.map((c) => ({ key: c.category, name: c.categoryName, value: formatTnd(c.totalSpent), percent: c.percentageOfTotal }))}
          />
        </div>
      </section>

      <section aria-labelledby="fin-transactions" className="grid gap-3">
        <h2 id="fin-transactions" className="text-xl font-bold">{t("sections.transactions")}</h2>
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
                  <th scope="col" className="px-4 py-3 text-start font-medium">{t("cols.status")}</th>
                  <th scope="col" className="px-4 py-3 text-start font-medium"><span className="sr-only">{t("cols.actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((x) => (
                  <tr key={x.id} className="border-t border-border align-top">
                    <td className="whitespace-nowrap px-4 py-3">{day(x.date)}</td>
                    <th scope="row" className="px-4 py-3 text-start font-medium">
                      <span className="[overflow-wrap:anywhere]">{x.label}</span>
                      <TrxMeta x={x} />
                    </th>
                    <td className="px-4 py-3">{categoryName.get(x.category) ?? x.category}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-end"><Amount x={x} t={t} /></td>
                    <td className="px-4 py-3"><Badge tone={trxTone[x.status]}>{t(`trxStatuses.${x.status}`)}</Badge></td>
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
                  <TrxMeta x={x} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={trxTone[x.status]}>{t(`trxStatuses.${x.status}`)}</Badge>
                  </div>
                  <TrxActions x={x} t={t} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>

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

type T = Awaited<ReturnType<typeof getTranslations>>;

function AllocationCard({ a, t }: { a: BudgetAllocationView; t: T }) {
  const target = a.region ?? a.teamName ?? a.categoryCode;
  const lvl = level(a.consumptionPercent, a.alertThresholds);
  const shown = Math.min(a.consumptionPercent, 100);
  const meterText = t("allocation.meter", { spent: formatTnd(a.spentAmount), allocated: formatTnd(a.allocatedAmount) });
  const highest = a.triggeredThresholds.length > 0 ? Math.max(...a.triggeredThresholds) : null;

  return (
    <Card className="grid content-start gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-semibold [overflow-wrap:anywhere]">{a.name}</h3>
          <p className="text-sm text-muted-foreground">
            {t(`types.${a.type}`)}{target ? ` · ${target}` : ""} · {t("allocation.period", { start: day(a.startDate), end: day(a.endDate) })}
          </p>
        </div>
        <Badge tone={allocationTone[a.status]}>{t(`statuses.${a.status}`)}</Badge>
      </div>

      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="tabular-nums">{meterText}</span>
          <span className="font-semibold tabular-nums">{percentText(a.consumptionPercent)}</span>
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
          {highest !== null && (
            <span className={cn("font-medium", highest >= 100 ? "text-danger" : "text-warning")}>
              {t("allocation.reached", { threshold: highest })}
            </span>
          )}
        </p>
      </div>

      {a.type === "campaign" && a.campaignId ? (
        <div className="grid justify-items-start gap-1">
          <p className="text-xs text-muted-foreground">{t("allocation.fromCampaign")}</p>
          <CampaignLink href={`/app/campagnes/${a.campaignId}`} label={t("actions.openCampaign")} name={a.name} />
        </div>
      ) : (
        <AllocationActions id={a.id} name={a.name} status={a.status} />
      )}
    </Card>
  );
}

/** Campaign envelopes and expenses are changed on the campaign: Finance links there instead of offering edits. */
function CampaignLink({ href, label, name }: { href: string; label: string; name: string }) {
  return (
    <Button asChild variant="ghost" size="sm">
      <Link href={href}><Megaphone />{label}<span className="sr-only">: {name}</span></Link>
    </Button>
  );
}

function TrxActions({ x, t }: { x: TransactionView; t: T }) {
  if (x.fromCampaign && x.campaignId) {
    return <CampaignLink href={`/app/campagnes/${x.campaignId}?tab=expenses`} label={t("actions.openCampaign")} name={x.label} />;
  }
  return <TransactionActions id={x.id} label={x.label} status={x.status} hasReceipt={!!x.receipt} />;
}

function BreakdownCard({ title, empty, rows, share = false }: {
  title: string;
  empty: string;
  rows: { key: string; name: string; value: string; percent: number }[];
  /** Percent is a share of total spend, not a consumption rate: no warning colour. */
  share?: boolean;
}) {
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
                <span className={cn("shrink-0 font-semibold tabular-nums", !share && r.percent >= 100 && "text-danger", !share && r.percent >= 80 && r.percent < 100 && "text-warning")}>
                  {percentText(r.percent)}
                </span>
              </div>
              <span className="tabular-nums text-muted-foreground">{r.value}</span>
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

function TrxMeta({ x }: { x: TransactionView }) {
  const parts = [x.allocationName, x.region, x.teamName, x.reference].filter(Boolean);
  return parts.length > 0 ? <span className="block text-xs font-normal text-muted-foreground">{parts.join(" · ")}</span> : null;
}
