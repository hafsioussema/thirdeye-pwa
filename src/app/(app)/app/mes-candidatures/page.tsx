import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { MyApplications } from "@/components/recruitment/my-applications";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";

export const instant = false;

export const metadata = { title: "Mes candidatures" };

export default async function Page() {
  await requireRole([Role.SALES_PROMOTER, Role.PROJECT_MANAGER], { next: "/app/mes-candidatures" });
  const t = await getTranslations("recruitment.applications");
  
  return (
    <div className="max-w-4xl">
      <PageHeader title={t("myApplications.title")} lead={t("myApplications.lead")} />
      <MyApplications />
    </div>
  );
}
