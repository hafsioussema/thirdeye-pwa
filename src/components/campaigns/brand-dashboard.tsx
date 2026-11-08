import { PiggyBank } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import type { Principal } from "@/lib/auth/principal";
import { contractCounts } from "@/lib/campaigns/contracts";
import { financeSummary, listInvoices } from "@/lib/campaigns/invoices";
import { offlineSnapshot } from "@/lib/campaigns/offline";
import { listCampaigns } from "@/lib/campaigns/service";
import { syncSpaces } from "@/lib/campaigns/spaces";
import { isEngaged } from "@/lib/campaigns/types";
import { dayString, today } from "@/lib/teams/days";
import { CampaignsOfflineCopy } from "./campaigns-offline-copy";
import { CampaignsOfflineSync } from "./campaigns-offline-sync";
import { DashboardCampaigns } from "./dashboard-campaigns";
import { DashboardTodo } from "./dashboard-todo";
import { NewCampaignButton } from "./new-campaign-button";

/**
 * The brand's home answers "what do I do now?": what needs it (invoices, contracts, budget alerts) next to the
 * campaigns running or planned. The money in figures lives in one place, Finance ("Argent"), linked from here.
 */
export async function BrandDashboard({ user, name }: { user: Principal; name: string }) {
  const locale = await userLocale(user.role);
  const t = await getTranslations({ locale, namespace: "Campaigns.dashboard" });
  const hello = (await getTranslations({ locale, namespace: "App.dash" }))("hello");
  await syncSpaces(user); // marketplace answers since the last visit: expenses and contracts are up to date below
  const engaged = (await listCampaigns(user, {})).filter(isEngaged);
  const [counts, invoices, offline] = await Promise.all([contractCounts(user), listInvoices(user), offlineSnapshot(user, name)]);
  const finance = financeSummary(invoices);
  const todayStr = dayString(today());

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <PageHeader
        className="mb-0"
        title={`${hello} ${name.split(" ")[0]}`}
        lead={t("lead")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/app/finance"><PiggyBank />{t("openFinance")}</Link></Button>
            <NewCampaignButton />
          </div>
        }
      />
      <CampaignsOfflineCopy snapshot={offline} />
      <CampaignsOfflineSync />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="grid min-w-0 gap-4">
          <DashboardCampaigns campaigns={engaged} today={todayStr} />
        </div>
        <div className="grid min-w-0 gap-4">
          <DashboardTodo campaigns={engaged} toSign={counts.to_sign + counts.hypermarket_signed} pending={counts.pending} finance={finance} today={todayStr} />
        </div>
      </div>
    </div>
  );
}
