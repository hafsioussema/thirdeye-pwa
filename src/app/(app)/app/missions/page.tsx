import { getTranslations } from "next-intl/server";
import { MissionCheckIn } from "@/components/app/mission-check-in";
import { PageHeader } from "@/components/app/page-header";
import { requireRole } from "@/lib/auth/server";
import { Role } from "@/lib/auth/roles";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Missions" };

export default async function Page() {
  await requireRole([Role.SALES_PROMOTER, Role.PROJECT_MANAGER], { next: "/app/missions" });
  const t = await getTranslations("App");
  return (
    <div className="max-w-md lg:max-w-3xl">
      <PageHeader title={t("missions.title")} lead={t("sample")} />
      <MissionCheckIn store="Hypermarché Nord" slot="09:00-13:00" />
    </div>
  );
}
