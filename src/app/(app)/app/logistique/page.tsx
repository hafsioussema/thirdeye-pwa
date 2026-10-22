import { Boxes, MapPinned, QrCode, ScanLine } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { AddAssetsDialog } from "@/components/logistics/add-assets-dialog";
import { AssetList } from "@/components/logistics/asset-list";
import { statusIcon } from "@/components/logistics/badges";
import { Onboarding } from "@/components/logistics/onboarding";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { countByStatus, findCode, listAssets, listPlaces, progress } from "@/lib/logistics/assets";
import { codeFrom } from "@/lib/logistics/codes";
import { ASSET_CATEGORIES, ASSET_STATUSES, listAssetsQuery } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Logistique" };

/** Module 5: the brand's equipment, where each piece is, and the way to its passport, labels and scanner. */
export default async function Page({ searchParams }: PageProps<"/app/logistique">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  await connectDb();

  // A code typed or pasted in the search box (or sent by a USB barcode scanner, which types it + Enter) opens its passport.
  const typed = one(sp.q);
  const exact = typed ? codeFrom(typed) : null;
  if (exact && (await findCode(user, exact))) redirect(`/app/logistique/m/${exact}`);

  // Bad filters from a hand-edited URL are simply ignored.
  const parsed = listAssetsQuery.safeParse({ retired: one(sp.retired), status: one(sp.status), category: one(sp.category), q: typed });
  const filters = parsed.success ? parsed.data : {};
  const [assets, counts, places, done] = await Promise.all([listAssets(user, filters), countByStatus(user), listPlaces(user), progress(user)]);
  const filtered = Boolean(filters.status || filters.category || filters.q || filters.retired);
  const depots = places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name }));

  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader
        className="mb-0"
        title={t("title")}
        lead={t("lead")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href="/app/logistique/scan"><ScanLine aria-hidden="true" />{t("nav.scan")}</Link></Button>
            <AddAssetsDialog depots={depots} />
          </div>
        }
      />

      <nav aria-label={t("title")} className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild><Link href="/app/logistique/lieux"><MapPinned aria-hidden="true" />{t("nav.places")}</Link></Button>
        <Button variant="outline" size="sm" asChild><Link href="/app/logistique/etiquettes"><QrCode aria-hidden="true" />{t("nav.labels")}</Link></Button>
      </nav>

      <Onboarding done={done} />

      <section aria-label={t("summary")}>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
          {ASSET_STATUSES.map((s) => {
            const Icon = statusIcon(s);
            const active = filters.status === s && !filters.retired;
            return (
              <li key={s}>
                <Link
                  href={active ? "/app/logistique" : `/app/logistique?status=${s}`}
                  aria-current={active ? "true" : undefined}
                  className={cn("grid min-h-11 gap-1 rounded-lg border bg-card p-3 transition-colors hover:bg-muted sm:p-4", active ? "border-primary" : "border-border")}
                >
                  <span className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4 shrink-0" aria-hidden="true" />{t(`status.${s}`)}</span>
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
          <input name="q" defaultValue={filters.q ?? ""} maxLength={80} aria-describedby="search-hint" className="h-11 w-56 rounded-md border border-input bg-card px-3 text-base" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          {t("filters.category")}
          <select name="category" defaultValue={filters.category ?? ""} className="h-11 rounded-md border border-input bg-card px-3 text-base">
            <option value="">{t("filters.all")}</option>
            {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="retired" value="1" defaultChecked={Boolean(filters.retired)} className="size-5 accent-[var(--color-primary)]" />
          {t("filters.retired")}
        </label>
        <Button type="submit" variant="outline">{t("filters.apply")}</Button>
        {filtered && <Button variant="ghost" asChild><Link href="/app/logistique">{t("filters.clear")}</Link></Button>}
        <p id="search-hint" className="w-full text-sm text-muted-foreground">{t("filters.searchHint")}</p>
      </form>

      {assets.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><Boxes className="size-6" aria-hidden="true" /></span>
          <h2 className="text-xl font-semibold">{filtered ? t("empty.filtered") : t("empty.title")}</h2>
          {!filtered && <p className="max-w-[56ch] text-muted-foreground">{t("empty.text")}</p>}
        </div>
      ) : (
        <AssetList assets={assets} places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} title={filters.retired ? t("list.retiredTitle") : t("list.title")} />
      )}
    </div>
  );
}
