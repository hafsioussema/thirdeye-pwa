import { Archive, ArrowLeft, MapPin } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { ArchivePlaceButton, PlaceForm } from "@/components/logistics/place-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";
import { PLACE_KINDS } from "@/lib/logistics/schemas";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Lieux" };

/** Depots (where equipment is stored) and sites (where it is sent). */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/lieux" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  await connectDb();
  const places = await listPlaces(user);

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><Link href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("places.back")}</Link></Button>
      <PageHeader className="mb-0" title={t("places.title")} lead={t("places.lead")} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-6">
          {PLACE_KINDS.map((kind) => {
            const list = places.filter((p) => p.kind === kind);
            return (
              <section key={kind} aria-labelledby={`places-${kind}`} className="grid gap-3">
                <h2 id={`places-${kind}`} className="flex items-baseline gap-2 text-lg font-semibold">
                  {t(kind === "depot" ? "places.depots" : "places.sites")}<span className="tabular text-sm font-medium text-muted-foreground">{list.length}</span>
                </h2>
                {list.length === 0 ? (
                  <p className="text-muted-foreground">{t("places.none")}</p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {list.map((p) => (
                      <li key={p.id}>
                        <Card className="flex items-start justify-between gap-3 p-4">
                          <div className="grid min-w-0 gap-1">
                            <p className="flex items-center gap-2 font-semibold">
                              {kind === "depot" ? <Archive className="size-4 shrink-0" aria-hidden="true" /> : <MapPin className="size-4 shrink-0" aria-hidden="true" />}
                              <span className="truncate">{p.name}</span>
                            </p>
                            {(p.address || p.city) && <p className="text-sm text-muted-foreground">{[p.address, p.city].filter(Boolean).join(", ")}</p>}
                            <p className="tabular text-sm">{t("places.count", { count: p.assets })}</p>
                          </div>
                          {p.assets === 0 && <ArchivePlaceButton id={p.id} name={p.name} />}
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
        <Card className="content-start p-4"><PlaceForm /></Card>
      </div>
    </div>
  );
}
