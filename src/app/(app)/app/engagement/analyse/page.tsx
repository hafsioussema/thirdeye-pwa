import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { AiPanel } from "@/components/engagement/ai-panel";
import { AnalyticsView } from "@/components/engagement/analytics-view";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { campaignOptions } from "@/lib/engagement/adapters";
import { aiStatus, listRuns } from "@/lib/engagement/ai/analyst";
import { listProposals } from "@/lib/engagement/ai/proposals";
import { computeAnalytics } from "@/lib/engagement/analytics";
import { isRealDay } from "@/lib/teams/days";

export const instant = false;
export const metadata = { title: "Analyse" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const OID = /^[a-f\d]{24}$/i;

export default async function Page({ searchParams }: PageProps<"/app/engagement/analyse">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/engagement/analyse" });
  const t = await getTranslations("Engagement.analytics");
  const sp = await searchParams;
  const campaignId = one(sp.campaignId) && OID.test(one(sp.campaignId)!) ? one(sp.campaignId) : undefined;
  const sessionIds = one(sp.sessionIds)?.split(",").filter((x) => OID.test(x)).slice(0, 20);
  const from = one(sp.from) && isRealDay(one(sp.from)!) ? one(sp.from) : undefined;
  const to = one(sp.to) && isRealDay(one(sp.to)!) ? one(sp.to) : undefined;
  await connectDb();
  const filter = { campaignId, sessionIds: sessionIds?.length ? sessionIds : undefined, from, to };
  const [data, campaigns, runs, proposals] = await Promise.all([computeAnalytics(user, filter), campaignOptions(user), listRuns(user), listProposals(user, { status: "proposed" })]);
  const query = new URLSearchParams(Object.entries({ campaignId, sessionIds: filter.sessionIds?.join(","), from, to }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-8">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      <form method="get" className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" aria-label={t("filters.label")}>
        <div className="grid gap-1.5">
          <label htmlFor="f-campaign" className="text-sm font-medium">{t("filters.campaign")}</label>
          <select id="f-campaign" name="campaignId" defaultValue={campaignId ?? ""} className="min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base">
            <option value="">{t("filters.all")}</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <Field id="f-from" name="from" type="date" label={t("filters.from")} defaultValue={from} />
        <Field id="f-to" name="to" type="date" label={t("filters.to")} defaultValue={to} />
        {filter.sessionIds && <input type="hidden" name="sessionIds" value={filter.sessionIds.join(",")} />}
        <Button type="submit" variant="outline">{t("filters.apply")}</Button>
        <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-5">{from || to ? t("filters.periodNote") : t("filters.totalsNote")}</p>
      </form>
      <AnalyticsView data={data} query={query} />
      <AiPanel status={aiStatus()} scope={{ campaignId, sessionIds: filter.sessionIds, from, to }} sessionNames={Object.fromEntries(data.sessions.map((s) => [s.id, s.name]))} initialRuns={runs} initialProposals={proposals} />
    </div>
  );
}
