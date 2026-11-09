"use client";

import { Archive, ArrowLeft, ClipboardCheck, MapPin, Printer, QrCode, ScanLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import type { Order } from "@/lib/logistics/delivery-schemas";
import type { Asset, Place } from "@/lib/logistics/schemas";
import type { Supply, SupplyMove } from "@/lib/logistics/supply-schemas";
import { AssetList } from "../asset-list";
import { LLink } from "../nav";
import { PlaceDialog } from "../place-dialog";
import { ArchivePlaceButton } from "../place-form";
import { PlacesView } from "../places-view";
import { StillMap } from "../still-map";
import { PlaceSupplies } from "./supplies-views";

export type PlaceStock = { supplies: Supply[]; moves: SupplyMove[]; orders: Order[]; today: string };

/** Depots (where equipment is stored) and sites (where it is sent), as a list or on a map. */
export function PlacesPageView({ places }: { places: Place[] }) {
  const t = useTranslations("App.logistics");
  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("places.back")}</LLink></Button>
      <PageHeader className="mb-0" title={t("places.title")} lead={t("places.lead")} action={<PlaceDialog />} />
      <PlacesView places={places.filter((p) => !p.archived)} />
    </div>
  );
}

/**
 * One depot or site: where it is, what is there (pieces and consumables), and shortcuts to scan pieces into it, print its
 * labels, count its consumables (a site's count QR) or edit it.
 */
export function PlaceView({ place, assets, places, pending, stock }: { place: Place; assets: Asset[]; places: Place[]; pending?: Set<string>; stock?: PlaceStock }) {
  const t = useTranslations("App.logistics");
  const options = places.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  const Icon = place.kind === "depot" ? Archive : MapPin;

  return (
    <div className="grid max-w-6xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique/lieux"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("places.title")}</LLink></Button>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <header className="grid content-start gap-2">
          <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{place.name}</h1>
          <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Icon className="size-4" aria-hidden="true" />{t(`kind.${place.kind}`)}{place.archived && ` · ${t("places.archived")}`}</span>
            {(place.address || place.city) && <span>· {[place.address, place.city].filter(Boolean).join(", ")}</span>}
          </p>
          {!place.archived && (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button asChild><LLink href={`/app/logistique/scan?to=${place.id}`}><ScanLine aria-hidden="true" />{t("place.scanTo")}</LLink></Button>
              {place.assets > 0 && <Button variant="outline" asChild><LLink href={`/app/logistique/etiquettes?placeId=${place.id}`}><Printer aria-hidden="true" />{t("place.labels")}</LLink></Button>}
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
        <AssetList assets={assets} places={options} pending={pending} title={t("place.here")} />
      )}

      {stock && (
        <section aria-labelledby="place-supplies" className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="place-supplies" className="text-xl font-semibold">{t("place.supplies")}</h2>
            {place.countPath && !place.archived && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild><LLink href={`/app/logistique/lieux/${place.id}/comptage`}><QrCode aria-hidden="true" />{t("place.countQr")}</LLink></Button>
                <Button variant="outline" asChild><a href={place.countPath}><ClipboardCheck aria-hidden="true" />{t("place.countOpen")}</a></Button>
              </div>
            )}
          </div>
          <PlaceSupplies placeId={place.id} {...stock} />
        </section>
      )}
    </div>
  );
}
