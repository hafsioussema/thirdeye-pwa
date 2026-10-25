import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OfferApplicationsList } from "@/components/recruitment/offer-applications-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";

export const instant = false;

export const metadata = { title: "Candidatures de l'offre" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/offres" }) // HR managers have no offers section;
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "recruitment.applications" });
  const { id } = await params;
  
  return (
    <div className="max-w-6xl">
      <PageHeader title={t("offerApplications.title")} lead={t("offerApplications.lead")} />
      <OfferApplicationsList offerId={id} />
    </div>
  );
}
