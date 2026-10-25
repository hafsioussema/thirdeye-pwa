import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import type { Principal } from "@/lib/auth/principal";
import { contractCounts } from "@/lib/campaigns/contracts";
import { spendingOf } from "@/lib/campaigns/expenses";
import { financeSummary, listInvoices } from "@/lib/campaigns/invoices";
import { offlineSnapshot } from "@/lib/campaigns/offline";
import { listCampaigns } from "@/lib/campaigns/service";
import { syncSpaces } from "@/lib/campaigns/spaces";
import { isEngaged, percentOf, sumTnd } from "@/lib/campaigns/types";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";
import { CampaignsOfflineCopy } from "./campaigns-offline-copy";
import { CampaignsOfflineSync } from "./campaigns-offline-sync";
import { DashboardCampaigns } from "./dashboard-campaigns";
import { DashboardTodo } from "./dashboard-todo";
import { formatTnd } from "./format";
import { NewCampaignButton } from "./new-campaign-button";
import { SpendCategoryCard, SpendTrendCard } from "./spend-charts";

/**
 * The brand's cockpit: four figures, then what to look at (spend against budget, the engaged campaigns) next to what
 * to do (contracts to sign, budget alerts). Real data only; engaged = planned and active campaigns.
 */
export async function BrandDashboard({ user, name }: { user: Principal; name: string }) {
  const t = await getTranslations("Campaigns.dashboard");
  const hello = (await getTranslations("App.dash"))("hello");
  await syncSpaces(user); // marketplace answers since the last visit: expenses and contracts are up to date below
  const engaged = (await listCampaigns(user, {})).filter(isEngaged);
  const budget = sumTnd(engaged.map((c) => c.budget));
  const spent = sumTnd(engaged.map((c) => c.spent));
  const remaining = sumTnd([budget, -spent]);
  const share = percentOf(spent, budget);
  const [spending, counts, invoices, offline] = await Promise.all([spendingOf(user, engaged.map((c) => c.id)), contractCounts(user), listInvoices(user), offlineSnapshot(user, name)]);
  const finance = financeSummary(invoices);
  const todayStr = dayString(today());
  const active = engaged.filter((c) => c.status === "active").length;

  const kpis = [
    { label: t("active"), value: String(active), note: t("plannedCount", { count: engaged.length - active }) },
    { label: t("engaged"), value: formatTnd(budget), note: t("campaignCount", { count: engaged.length }) },
    { label: t("spent"), value: formatTnd(spent), note: t("spentShare", { percent: share.toLocaleString("fr-FR") }), meter: share },
    { label: t("remaining"), value: formatTnd(remaining), note: remaining < 0 ? t("overBudget") : t("toSpend"), danger: remaining < 0 },
  ];

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader className="mb-0" title={`${hello} ${name.split(" ")[0]}`} lead={t("lead")} action={<NewCampaignButton />} />
      <CampaignsOfflineCopy snapshot={offline} />
      <CampaignsOfflineSync />

      <section aria-label={t("label")}>
        <dl className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <Card key={k.label} className="grid content-start gap-1.5 p-3 sm:p-5">
              <dt className="text-sm text-muted-foreground">{k.label}</dt>
              <dd className={cn("text-xl font-bold tabular-nums sm:text-2xl", k.danger && "text-danger")}>{k.value}</dd>
              {k.meter !== undefined && (
                <dd aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-muted">
                  <div className={cn("h-full rounded-pill", k.meter > 100 ? "bg-danger" : k.meter >= 80 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(k.meter, 100)}%` }} />
                </dd>
              )}
              <dd className="text-xs text-muted-foreground">{k.note}</dd>
            </Card>
          ))}
        </dl>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-4">
          <SpendTrendCard spending={spending} budget={budget} />
          <DashboardCampaigns campaigns={engaged} today={todayStr} />
        </div>
        <div className="grid min-w-0 gap-4">
          <DashboardTodo campaigns={engaged} toSign={counts.to_sign + counts.hypermarket_signed} pending={counts.pending} finance={finance} today={todayStr} />
          <SpendCategoryCard spending={spending} />
        </div>
      </div>
    </div>
  );
}
