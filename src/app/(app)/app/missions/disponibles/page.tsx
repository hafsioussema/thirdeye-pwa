import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { AvailableOffers } from "@/components/recruitment/available-offers";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata = { title: "Offres disponibles" };

export default async function Page() {
  await requireRole([Role.SALES_PROMOTER, Role.PROJECT_MANAGER], { next: "/app/missions/disponibles" });
  const t = await getTranslations("recruitment.offers");
  return (
    <div className="max-w-6xl">
      <PageHeader title={t("titleAvailable")} />
      <AvailableOffers />
    </div>
  );
}
