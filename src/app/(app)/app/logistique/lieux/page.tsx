import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { PlaceDialog } from "@/components/logistics/place-dialog";
import { PlacesView } from "@/components/logistics/places-view";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Lieux" };

/** Depots (where equipment is stored) and sites (where it is sent), as a list or on a map. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/lieux" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  await connectDb();
  const places = await listPlaces(user);

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><Link href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("places.back")}</Link></Button>
      <PageHeader className="mb-0" title={t("places.title")} lead={t("places.lead")} action={<PlaceDialog />} />
      <PlacesView places={places} />
    </div>
  );
}
