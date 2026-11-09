import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { RedeemScreen } from "@/components/engagement/redeem-screen";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";

export const instant = false;
export const metadata = { title: "Valider un coupon" };

export default async function Page() {
  const user = await requireRole([Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER, Role.HYPERMARKET], { next: "/app/engagement/valider" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "Engagement.redeem" });
  return (
    <div className="mx-auto grid w-full max-w-xl gap-6">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      <RedeemScreen />
    </div>
  );
}
