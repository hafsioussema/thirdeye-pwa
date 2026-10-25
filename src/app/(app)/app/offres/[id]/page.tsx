import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OfferApplicationsList } from "@/components/recruitment/offer-applications-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";

export const instant = false;

export const metadata = { title: "Candidatures de l'offre" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/offres" }); // HR managers have no offers section
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "recruitment.applications" });
  const { id } = await params;
  
  return (
    <div className="max-w-6xl">
      <Link
        href="/app/offres"
        className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-pill px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("offerApplications.back")}
      </Link>
      <PageHeader title={t("offerApplications.title")} lead={t("offerApplications.lead")} />
      <OfferApplicationsList offerId={id} />
    </div>
  );
}
