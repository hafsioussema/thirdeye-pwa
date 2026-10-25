import { ArrowRight, FileSignature } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Principal } from "@/lib/auth/principal";
import { contractCounts } from "@/lib/campaigns/contracts";
import { spendingOf } from "@/lib/campaigns/expenses";
import { listCampaigns } from "@/lib/campaigns/service";
import { isEngaged, sumTnd } from "@/lib/campaigns/types";
import { dayString, today } from "@/lib/teams/days";
import { NewCampaignButton } from "./new-campaign-button";
import { CampaignItem } from "./campaign-item";
import { CampaignProgress } from "./campaign-progress";
import { SpendCharts } from "./spend-charts";
import { formatTnd } from "./format";

/** The brand's home: its engaged (planned and active) campaigns, their budget and progress, from real data. */
export async function BrandDashboard({ user, name }: { user: Principal; name: string }) {
  const t = await getTranslations("Campaigns.dashboard");
  const tp = await getTranslations("Campaigns.progress");
  const tc = await getTranslations("Campaigns.charts");
  const hello = (await getTranslations("App.dash"))("hello");
  const engaged = (await listCampaigns(user, {})).filter(isEngaged);
  const budget = sumTnd(engaged.map((c) => c.budget));
  const spent = sumTnd(engaged.map((c) => c.spent));
  const [spending, counts] = await Promise.all([spendingOf(user, engaged.map((c) => c.id)), contractCounts(user)]);
  const toSign = counts.to_sign + counts.hypermarket_signed;
  const todayStr = dayString(today());

  const kpis = [
    { label: t("active"), value: String(engaged.filter((c) => c.status === "active").length) },
    { label: t("engaged"), value: formatTnd(budget) },
    { label: t("spent"), value: formatTnd(spent) },
    { label: t("remaining"), value: formatTnd(sumTnd([budget, -spent])) },
  ];

  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader className="mb-0" title={`${hello} ${name.split(" ")[0]}`} lead={t("lead")} action={<NewCampaignButton />} />

      {(toSign > 0 || counts.pending > 0) && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning bg-warning-soft px-4 py-3 text-warning">
          <p className="flex items-start gap-2">
            <FileSignature className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <span className="grid gap-0.5">
              {toSign > 0 && <span className="font-semibold">{t("contractsToSign", { count: toSign })}</span>}
              {counts.pending > 0 && <span className="text-sm">{t("contractsPending", { count: counts.pending })}</span>}
            </span>
          </p>
          <Button asChild variant="outline" size="sm"><Link href="/app/contrats">{t("seeContracts")}</Link></Button>
        </div>
      )}

      <section aria-label={t("label")}>
        <dl className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4">
          {kpis.map((k) => (
            <Card key={k.label} className="grid content-between gap-1 p-3 sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">{k.label}</dt>
              <dd className="tabular text-xl font-bold sm:text-2xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
      </section>

      {engaged.length > 0 && (
        <section aria-labelledby="progress-title" className="grid gap-3">
          <h2 id="progress-title" className="text-lg font-semibold">{tp("title")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {engaged.map((c) => <li key={c.id} className="grid"><CampaignProgress campaign={c} today={todayStr} /></li>)}
          </ul>
        </section>
      )}

      {engaged.length > 0 && (
        <section aria-labelledby="charts-title" className="grid gap-3">
          <h2 id="charts-title" className="text-lg font-semibold">{tc("title")}</h2>
          <SpendCharts spending={spending} budget={budget} />
        </section>
      )}

      <section aria-labelledby="current-title" className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="current-title" className="text-lg font-semibold">{t("current")}</h2>
          <Button asChild variant="ghost" size="sm"><Link href="/app/campagnes">{t("seeAll")}<ArrowRight className="rtl:rotate-180" /></Link></Button>
        </div>
        {engaged.length === 0 ? (
          <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {engaged.map((c) => <li key={c.id} className="grid"><CampaignItem campaign={c} today={todayStr} /></li>)}
          </ul>
        )}
      </section>
    </div>
  );
}
