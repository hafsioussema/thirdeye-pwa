import { titleIn } from "@/i18n/title";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OfferList } from "@/components/recruitment/offer-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";

export const instant = false;

export const generateMetadata = titleIn("Mes offres d'emploi", "My job offers");

export default async function Page() {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/offres" }); // HR managers have no offers section
  const locale = localeFor(user.role);
  const t = await getTranslations({ locale, namespace: "recruitment.offers" });

  return (
    <div className="max-w-6xl">
      <PageHeader title={t("title")} />

      {/* Project managers only: they manage their drafts and the applications to their offers. */}
      <OfferList canEditPublished={false} canManageApplications />
    </div>
  );
}
