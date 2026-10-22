import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Scanner } from "@/components/logistics/scanner";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listPlaces } from "@/lib/logistics/assets";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Scanner" };

/** `?to=<placeId>` (from a place's page) preselects where the scanned pieces go. */
export default async function Page({ searchParams }: PageProps<"/app/logistique/scan">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/logistique/scan" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.logistics" });
  await connectDb();
  const places = await listPlaces(user);
  const to = (await searchParams).to;
  return (
    <div className="grid max-w-5xl gap-4">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><Link href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("scan.back")}</Link></Button>
      <PageHeader className="mb-0" title={t("scan.title")} lead={t("scan.lead")} />
      <Scanner places={places.map((p) => ({ id: p.id, name: p.name, kind: p.kind }))} initialPlaceId={typeof to === "string" ? to : undefined} />
    </div>
  );
}
