import { Archive, ArrowLeft, MapPin, Printer, ScanLine } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AssetList } from "@/components/logistics/asset-list";
import { PlaceDialog } from "@/components/logistics/place-dialog";
import { ArchivePlaceButton } from "@/components/logistics/place-form";
import { StillMap } from "@/components/logistics/still-map";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listAssets, listPlaces } from "@/lib/logistics/assets";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Lieu" };

/** One depot or site: where it is, what is there, and shortcuts to edit it, print its labels or scan pieces into it. */
export default async function Page({ params }: PageProps<"/app/logistique/lieux/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/lieux/${id}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  await connectDb();
  const all = await listPlaces(user, { includeArchived: true });
  const place = all.find((p) => p.id === id);
  if (!place) notFound();
  const assets = await listAssets(user, { placeId: id });
  const options = all.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  const Icon = place.kind === "depot" ? Archive : MapPin;

  return (
    <div className="grid max-w-6xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><Link href="/app/logistique/lieux"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("places.title")}</Link></Button>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <header className="grid content-start gap-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4" aria-hidden="true" />{t(`kind.${place.kind}`)}{place.archived && ` · ${t("places.archived")}`}</p>
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{place.name}</h1>
          {(place.address || place.city) && <p className="text-muted-foreground">{[place.address, place.city].filter(Boolean).join(", ")}</p>}
          {!place.archived && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button asChild><Link href={`/app/logistique/scan?to=${place.id}`}><ScanLine aria-hidden="true" />{t("place.scanTo")}</Link></Button>
              {place.assets > 0 && <Button variant="outline" asChild><Link href={`/app/logistique/etiquettes?placeId=${place.id}`}><Printer aria-hidden="true" />{t("place.labels")}</Link></Button>}
              <PlaceDialog place={place} />
              {place.assets === 0 && <ArchivePlaceButton id={place.id} name={place.name} wide />}
            </div>
          )}
        </header>
        {place.location ? (
          <StillMap className="h-56" points={[{ label: place.kind === "depot" ? "▣" : "●", lat: place.location.lat, lng: place.location.lng, strong: place.kind === "site" }]} label={t("place.mapLabel", { name: place.name })} />
        ) : (
          !place.archived && <p className="rounded-lg border border-dashed border-input p-4 text-sm text-muted-foreground">{t("place.noPin")}</p>
        )}
      </div>

      {assets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("place.empty")}</p>
      ) : (
        <AssetList assets={assets} places={options} title={t("place.here")} />
      )}
    </div>
  );
}
