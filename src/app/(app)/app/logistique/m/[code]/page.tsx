import { ArrowLeft, MapPin, Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ConditionBadge, StatusBadge } from "@/components/logistics/badges";
import { AddAssetsDialog } from "@/components/logistics/add-assets-dialog";
import { AssetEditDialog, RetireAssetButton } from "@/components/logistics/asset-edit";
import { PassportActions } from "@/components/logistics/passport-actions";
import { StillMap } from "@/components/logistics/still-map";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { getPassport, listPlaces } from "@/lib/logistics/assets";
import { codeFrom } from "@/lib/logistics/codes";
import type { AssetEventView } from "@/lib/logistics/schemas";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Passeport" };

// Field work happens in Tunisia: times are shown there.
const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const money = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/**
 * The passport of one piece: what the QR label opens. Anything that is not one of the caller's pieces is a 404, like the
 * API. Scanned with the phone's own camera while logged out, the login page brings the person back here.
 */
export default async function Page({ params }: PageProps<"/app/logistique/m/[code]">) {
  const { code: raw } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/logistique/m/${raw}` });
  const code = codeFrom(raw);
  if (!code) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  await connectDb();
  const [passport, places] = await Promise.all([
    getPassport(user, code).catch((e) => {
      if (e instanceof HttpError && e.status === 404) notFound();
      throw e;
    }),
    listPlaces(user),
  ]);
  const { asset, events } = passport;
  const where = (w: NonNullable<AssetEventView["to"]>) => (w.place ? (w.status === "transit" ? `${t("status.transit")} · ${w.place.name}` : w.place.name) : t(`status.${w.status}`));
  const line = (e: AssetEventView) =>
    e.type === "created" ? t("passport.created", { place: e.to ? where(e.to) : "" })
    : e.type === "moved" ? t("passport.moved", { from: e.from ? where(e.from) : "", to: e.to ? where(e.to) : "" })
    : e.type === "undone" ? t("passport.undone", { to: e.to ? where(e.to) : "" })
    : e.type === "retired" ? t("passport.retired")
    : t("passport.conditionSet", { condition: t(`condition.${e.condition ?? "good"}`) });
  // Scan positions, numbered like the history (1 = most recent): the same number on the map and next to the link.
  const scanNumber = new Map(events.filter((e) => e.gps).map((e, i) => [e.id, i + 1]));
  const scanPoints = events.flatMap((e) => (e.gps ? [{ label: String(scanNumber.get(e.id)), lat: e.gps.lat, lng: e.gps.lng, strong: scanNumber.get(e.id) === 1 }] : []));

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><Link href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("passport.back")}</Link></Button>

      <header className="grid gap-3">
        <p className="text-sm text-muted-foreground">{t("passport.title")} · {t(`category.${asset.category}`)}</p>
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{asset.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-border bg-card px-3 py-1 font-mono text-lg font-semibold tracking-[0.2em]" aria-label={`${t("passport.code")} ${asset.code.split("").join(" ")}`}>{asset.code}</span>
          <StatusBadge status={asset.status} label={t(`status.${asset.status}`)} />
          <ConditionBadge condition={asset.condition} label={t(`condition.${asset.condition}`)} />
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-6">
          <Card className="p-4">
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
              <div><dt className="text-sm text-muted-foreground">{t("passport.where")}</dt><dd className="font-medium">{asset.place?.name ?? t(`status.${asset.status}`)}</dd></div>
              <div><dt className="text-sm text-muted-foreground">{t("passport.condition")}</dt><dd className="font-medium">{t(`condition.${asset.condition}`)}</dd></div>
              {asset.valueCents !== null && <div><dt className="text-sm text-muted-foreground">{t("passport.value")}</dt><dd className="tabular font-medium">{money.format(asset.valueCents / 100)} TND</dd></div>}
            </dl>
            {asset.note && <p className="mt-3 text-sm text-muted-foreground">{asset.note}</p>}
          </Card>

          <section aria-labelledby="history-title" className="grid gap-3">
            <h2 id="history-title" className="text-lg font-semibold">{t("passport.history")}</h2>
            <StillMap points={scanPoints} label={t("passport.scansMap", { count: scanPoints.length })} />
            <ol className="grid gap-0 border-s-2 border-border ps-5">
              {events.map((e) => (
                <li key={e.id} className="relative grid gap-1 pb-5 last:pb-0">
                  <span aria-hidden="true" className="absolute -start-[1.6rem] top-1.5 size-3 rounded-pill border-2 border-background bg-primary" />
                  <p className="font-medium">{line(e)}</p>
                  <p className="text-sm text-muted-foreground">
                    <time dateTime={e.at}>{when.format(new Date(e.at))}</time>{e.by && ` · ${t("passport.by", { name: e.by })}`}
                  </p>
                  {e.note && <p className="text-sm">{e.note}</p>}
                  {e.gps && (
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${e.gps.lat}&mlon=${e.gps.lng}#map=18/${e.gps.lat}/${e.gps.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary underline underline-offset-4"
                    >
                      <MapPin className="size-4" aria-hidden="true" />{t("passport.map", { n: scanNumber.get(e.id) ?? 0 })}
                    </a>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="grid content-start gap-4">
          {asset.retiredAt ? (
            <p className="rounded-lg border border-border bg-muted p-4 text-sm">{t("passport.retiredBanner", { date: when.format(new Date(asset.retiredAt)) })}</p>
          ) : (
            <>
              <PassportActions key={`${asset.status}:${asset.condition}`} code={asset.code} status={asset.status} condition={asset.condition} places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} />
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                <AssetEditDialog asset={asset} />
                <AddAssetsDialog
                  depots={places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name }))}
                  preset={{ name: asset.name, category: asset.category, valueCents: asset.valueCents, placeId: asset.place?.id }}
                />
                <Button variant="outline" asChild><Link href={`/app/logistique/etiquettes?codes=${asset.code}`}><Printer aria-hidden="true" />{t("passport.print")}</Link></Button>
              </div>
              <RetireAssetButton code={asset.code} />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
