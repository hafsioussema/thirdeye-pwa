import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OfferList } from "@/components/recruitment/offer-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata = { title: "Mes offres" };

export default async function Page() {
  await requireRole([Role.PROJECT_MANAGER, Role.HR_MANAGER], { next: "/app/offres" });
  const t = await getTranslations("recruitment.offers");
  return (
    <div className="max-w-6xl">
      <PageHeader title={t("title")} />
      <OfferList />
    </div>
  );
}
