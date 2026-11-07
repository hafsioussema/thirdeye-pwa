import { titleIn } from "@/i18n/title";
import Link from "next/link";
import { Briefcase } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { MyAiInterviews } from "@/components/ai-interviews/my-ai-interviews";
import { MyApplications } from "@/components/recruitment/my-applications";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";

export const instant = false;

export const generateMetadata = titleIn("Mes candidatures", "My applications");

export default async function Page() {
  const user = await requireRole([Role.SALES_PROMOTER, Role.PROJECT_MANAGER], { allowRestricted: true, next: "/app/mes-candidatures" });
  const locale = localeFor(user.role);
  const t = await getTranslations({ locale, namespace: "recruitment.applications" });
  const tNav = user.role === Role.PROJECT_MANAGER
    ? await getTranslations({ locale, namespace: "App.nav" })
    : null;

  const backLink = tNav ? (
    <Link
      href="/app/offres"
      className="flex min-h-11 items-center gap-2 rounded-pill border border-input px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Briefcase className="size-4" aria-hidden="true" />
      {tNav("offers")}
    </Link>
  ) : undefined;

  return (
    <div className="max-w-4xl">
      <PageHeader title={t("myApplications.title")} lead={t("myApplications.lead")} action={backLink} />
      {/* Recorded interviews a project manager asked for: field agents only. */}
      {user.role === Role.SALES_PROMOTER && <MyAiInterviews />}
      <MyApplications />
    </div>
  );
}
