import Link from "next/link";
import { Briefcase, FileCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OfferList } from "@/components/recruitment/offer-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";

export const instant = false;

export const metadata = { title: "Mes offres" };

export default async function Page() {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/offres" }) // HR managers have no offers section;
  const locale = localeFor(user.role);
  const t = await getTranslations({ locale, namespace: "recruitment.offers" });
  const tNav = await getTranslations({ locale, namespace: "App.nav" });

  return (
    <div className="max-w-6xl">
      <PageHeader title={t("title")} />

      {user.role === Role.PROJECT_MANAGER && (
        <div className="mb-6">
          <p className="mb-2 text-sm text-muted-foreground">{t("opportunitiesHeading")}</p>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/missions/disponibles"
              className="flex min-h-11 items-center gap-2 rounded-pill border border-input px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Briefcase className="size-4" aria-hidden="true" />
              {tNav("available")}
            </Link>
            <Link
              href="/app/mes-candidatures"
              className="flex min-h-11 items-center gap-2 rounded-pill border border-input px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileCheck className="size-4" aria-hidden="true" />
              {tNav("myApplications")}
            </Link>
          </div>
        </div>
      )}

      <OfferList canEditPublished={user.role === Role.HR_MANAGER} canManageApplications={user.role === Role.PROJECT_MANAGER} />
    </div>
  );
}
