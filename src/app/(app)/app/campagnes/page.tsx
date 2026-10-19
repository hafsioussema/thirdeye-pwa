import { Megaphone, Search, X } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { CampaignFormDialog } from "@/components/campaigns/campaign-form-dialog";
import { CampaignItem } from "@/components/campaigns/campaign-item";
import { formatTnd } from "@/components/campaigns/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { listCampaigns } from "@/lib/campaigns/service";
import { CAMPAIGN_STATUSES, type CampaignStatus } from "@/lib/campaigns/types";
import { connectDb } from "@/lib/db";
import { dayString, today } from "@/lib/teams/days";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Campagnes" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The brand's campaigns. Filters live in the URL, so they survive a reload and work without JavaScript. */
export default async function Page({ searchParams }: PageProps<"/app/campagnes">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/campagnes" });
  const t = await getTranslations("Campaigns");
  const sp = await searchParams;
  const rawStatus = one(sp.status);
  const status = CAMPAIGN_STATUSES.includes(rawStatus as CampaignStatus) ? (rawStatus as CampaignStatus) : undefined;
  const q = one(sp.q)?.trim().slice(0, 80) || undefined;

  await connectDb();
  const all = await listCampaigns(user, {}); // read straight from the service, no API round trip
  const needle = q?.toLowerCase();
  const shown = all.filter((c) => (!status || c.status === status) && (!needle || `${c.name} ${c.client}`.toLowerCase().includes(needle)));
  const count = (s: CampaignStatus) => all.filter((c) => c.status === s).length;
  const engaged = all.filter((c) => c.status === "planned" || c.status === "active").reduce((sum, c) => sum + c.budget, 0);
  const todayStr = dayString(today());

  const href = (s?: CampaignStatus) => {
    const p = new URLSearchParams({ ...(s && { status: s }), ...(q && { q }) }).toString();
    return p ? `/app/campagnes?${p}` : "/app/campagnes";
  };

  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} action={<CampaignFormDialog today={todayStr} />} />

      <section aria-label={t("summary.label")}>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {[
            { label: t("summary.active"), value: String(count("active")) },
            { label: t("summary.planned"), value: String(count("planned")) },
            { label: t("summary.draft"), value: String(count("draft")) },
            { label: t("summary.engaged"), value: formatTnd(engaged) },
          ].map((k) => (
            <Card key={k.label} className="grid content-between gap-1 p-3 sm:p-5">
              <dt className="text-sm leading-5 text-muted-foreground">{k.label}</dt>
              <dd className="tabular text-xl font-bold sm:text-2xl">{k.value}</dd>
            </Card>
          ))}
        </dl>
      </section>

      {all.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><Megaphone className="size-6" aria-hidden="true" /></span>
          <h2 className="text-xl font-semibold">{t("empty.title")}</h2>
          <p className="max-w-[48ch] text-muted-foreground">{t("empty.text")}</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3">
            <nav aria-label={t("filters.label")}>
              <ul className="flex flex-wrap gap-2">
                {[undefined, ...CAMPAIGN_STATUSES].map((s) => {
                  const current = s === status;
                  return (
                    <li key={s ?? "all"}>
                      <Link
                        href={href(s)}
                        aria-current={current ? "page" : undefined}
                        className={cn(
                          "inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-medium transition-colors",
                          current ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
                        )}
                      >
                        {s ? t(`status.${s}`) : t("filters.all")}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <form method="get" action="/app/campagnes" role="search" className="flex flex-wrap items-end gap-2">
              {status && <input type="hidden" name="status" value={status} />}
              <div className="grid min-w-0 flex-1 basis-64 gap-1.5">
                <label htmlFor="campaign-search" className="text-sm font-medium">{t("filters.search")}</label>
                <Input id="campaign-search" name="q" type="search" defaultValue={q} maxLength={80} autoComplete="off" />
              </div>
              <Button type="submit" variant="outline"><Search />{t("filters.searchButton")}</Button>
              {q && (
                <Button asChild variant="ghost"><Link href={href(status)}><X />{t("filters.clear")}</Link></Button>
              )}
            </form>
          </div>

          {shown.length === 0 ? (
            <div className="grid gap-1 rounded-lg border border-dashed border-input bg-card p-6">
              <h2 className="text-lg font-semibold">{t("noMatch.title")}</h2>
              <p className="text-muted-foreground">{t("noMatch.text")}</p>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {shown.map((c) => <li key={c.id} className="grid"><CampaignItem campaign={c} today={todayStr} /></li>)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
