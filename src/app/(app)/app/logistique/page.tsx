import { Boxes, ChevronRight, MapPinned, QrCode, ScanLine } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { AddAssetsDialog } from "@/components/logistics/add-assets-dialog";
import { ConditionBadge, StatusBadge, statusIcon } from "@/components/logistics/badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { countByStatus, listAssets, listPlaces } from "@/lib/logistics/assets";
import { ASSET_CATEGORIES, ASSET_STATUSES, listAssetsQuery } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Logistique" };

/** Module 5, lot 1: the brand's equipment, where each piece is, and the way to its passport, labels and scanner. */
export default async function Page({ searchParams }: PageProps<"/app/logistique">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  // Bad filters from a hand-edited URL are simply ignored.
  const parsed = listAssetsQuery.safeParse({ status: one(sp.status), category: one(sp.category), q: one(sp.q) });
  const filters = parsed.success ? parsed.data : {};
  await connectDb();
  const [assets, counts, places] = await Promise.all([listAssets(user, filters), countByStatus(user), listPlaces(user)]);
  const total = Object.values(counts).reduce((s, n) => s + (n ?? 0), 0);
  const filtered = Boolean(filters.status || filters.category || filters.q);

  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader
        className="mb-0"
        title={t("title")}
        lead={t("lead")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href="/app/logistique/scan"><ScanLine aria-hidden="true" />{t("nav.scan")}</Link></Button>
            <AddAssetsDialog depots={places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name }))} />
          </div>
        }
      />

      <nav aria-label={t("title")} className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild><Link href="/app/logistique/lieux"><MapPinned aria-hidden="true" />{t("nav.places")}</Link></Button>
        <Button variant="outline" size="sm" asChild><Link href="/app/logistique/etiquettes"><QrCode aria-hidden="true" />{t("nav.labels")}</Link></Button>
      </nav>

      <section aria-label={t("summary")}>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
          {ASSET_STATUSES.map((s) => {
            const Icon = statusIcon(s);
            const active = filters.status === s;
            return (
              <li key={s}>
                <Link
                  href={active ? "/app/logistique" : `/app/logistique?status=${s}`}
                  aria-current={active ? "true" : undefined}
                  className={cn("grid min-h-11 gap-1 rounded-lg border bg-card p-3 transition-colors hover:bg-muted sm:p-4", active ? "border-primary" : "border-border")}
                >
                  <span className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4" aria-hidden="true" />{t(`status.${s}`)}</span>
                  <span className="tabular text-2xl font-bold">{counts[s] ?? 0}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <form role="search" aria-label={t("filters.label")} className="flex flex-wrap items-end gap-2" action="/app/logistique">
        {filters.status && <input type="hidden" name="status" value={filters.status} />}
        <label className="grid gap-1.5 text-sm font-medium">
          {t("filters.search")}
          <input name="q" defaultValue={filters.q ?? ""} maxLength={80} className="h-11 w-56 rounded-md border border-input bg-card px-3 text-base" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          {t("filters.category")}
          <select name="category" defaultValue={filters.category ?? ""} className="h-11 rounded-md border border-input bg-card px-3 text-base">
            <option value="">{t("filters.all")}</option>
            {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
          </select>
        </label>
        <Button type="submit" variant="outline">{t("filters.apply")}</Button>
        {filtered && <Button variant="ghost" asChild><Link href="/app/logistique">{t("filters.clear")}</Link></Button>}
      </form>

      {assets.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><Boxes className="size-6" aria-hidden="true" /></span>
          <h2 className="text-xl font-semibold">{filtered ? t("empty.filtered") : t("empty.title")}</h2>
          {!filtered && <p className="max-w-[56ch] text-muted-foreground">{t("empty.text")}</p>}
        </div>
      ) : (
        <section aria-labelledby="assets-title" className="grid gap-3">
          <h2 id="assets-title" className="flex items-baseline gap-2 text-lg font-semibold">
            {t("list.title")}<span className="tabular text-sm font-medium text-muted-foreground">{filtered ? assets.length : total}</span>
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {assets.map((a) => (
              <li key={a.id}>
                <Card className="relative grid gap-2 p-4 transition-colors hover:bg-muted/40">
                  <div className="flex items-start justify-between gap-3 pe-6">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">
                        <Link href={`/app/logistique/m/${a.code}`} className="rounded-sm after:absolute after:inset-0 after:content-['']" aria-label={t("list.open", { name: a.name, code: a.code })}>
                          {a.name}
                        </Link>
                      </h3>
                      <p className="text-sm text-muted-foreground">{t(`category.${a.category}`)} · <span className="font-mono tracking-wider">{a.code}</span></p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={a.status} label={t(`status.${a.status}`)} />
                    {a.condition !== "good" && <ConditionBadge condition={a.condition} label={t(`condition.${a.condition}`)} />}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">{a.place?.name ?? t("list.nowhere")}</p>
                  <ChevronRight className="absolute end-3 top-4 size-5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
