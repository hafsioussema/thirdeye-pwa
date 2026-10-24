import { ArrowLeft, Search, X } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { formatDay } from "@/components/campaigns/format";
import { StandCard } from "@/components/campaigns/stand-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { standQuery } from "@/lib/campaigns/schemas";
import { getCampaign } from "@/lib/campaigns/service";
import { standsForCampaign } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Réserver un stand" };

const FILTERS = ["city", "maxPricePerDay", "minSurfaceM2", "minRating"] as const;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/** BF-13: stands for this campaign. Filters live in the URL, so they survive a reload and work without JavaScript. */
export default async function Page({ params, searchParams }: PageProps<"/app/campagnes/[id]/stands">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/campagnes/${id}/stands` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations("Campaigns");
  const sp = await searchParams;
  const raw = Object.fromEntries(FILTERS.map((k) => [k, one(sp[k])]).filter(([, v]) => v !== undefined));
  const parsed = standQuery.safeParse(raw);
  const filters = parsed.success ? parsed.data : {};
  const hasFilters = Object.keys(raw).length > 0;

  await connectDb();
  const notFoundOn404 = (e: unknown) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  };
  const [campaign, result] = await Promise.all([getCampaign(user, id), standsForCampaign(user, id, filters)]).catch(notFoundOn404);
  const back = `/app/campagnes/${id}`;

  return (
    <div className="grid max-w-6xl gap-6">
      <Link href={back} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("stands.back")}
      </Link>

      <PageHeader
        className="mb-0"
        title={t("stands.titleFor", { name: campaign.name })}
        lead={result.period ? t("stands.lead", { type: t(`types.${campaign.type}`), from: formatDay(result.period.from), to: formatDay(result.period.to) }) : t("stands.lockedNote")}
      />

      {result.sample && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge tone="info">{t("stands.sample")}</Badge>
          <span>{t("stands.sampleNote")}</span>
        </div>
      )}

      {result.period && (
        <>
          <form method="get" action={`/app/campagnes/${id}/stands`} role="search" aria-label={t("stands.filters")} className="grid gap-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end">
            <Field id="f-city" name="city" label={t("stands.city")} defaultValue={raw.city} maxLength={60} autoComplete="address-level2" />
            <Field id="f-price" name="maxPricePerDay" label={t("stands.maxPrice")} defaultValue={raw.maxPricePerDay} type="number" min={1} step="any" inputMode="decimal" />
            <Field id="f-surface" name="minSurfaceM2" label={t("stands.minSurface")} defaultValue={raw.minSurfaceM2} type="number" min={1} step="any" inputMode="decimal" />
            <div className="grid gap-1.5">
              <Label htmlFor="f-rating">{t("stands.minRating")}</Label>
              <select id="f-rating" name="minRating" defaultValue={raw.minRating ?? ""} className="min-h-12 rounded-sm border border-input bg-card px-3 text-base">
                <option value="">{t("stands.anyRating")}</option>
                {[3, 3.5, 4, 4.5].map((r) => <option key={r} value={r}>{t("stands.ratingOption", { rating: r.toLocaleString("fr-FR") })}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1">
              <Button type="submit"><Search />{t("stands.search")}</Button>
              {hasFilters && <Button asChild variant="ghost"><Link href={`/app/campagnes/${id}/stands`}><X />{t("stands.clear")}</Link></Button>}
            </div>
          </form>

          <section aria-labelledby="results-title" className="grid gap-3">
            <h2 id="results-title" className="text-lg font-semibold" aria-live="polite">{t("stands.results", { count: result.stands.length })}</h2>
            {result.stands.length === 0 ? (
              <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("stands.noMatch")}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {result.stands.map((s) => <li key={s.id} className="grid"><StandCard stand={s} href={`/app/campagnes/${id}/stands/${encodeURIComponent(s.id)}`} /></li>)}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
