import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { StrategyPlan } from "@/components/campaigns/strategy-plan";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { getStrategy } from "@/lib/campaigns/strategy";
import { connectDb } from "@/lib/db";
import { dayString, today } from "@/lib/teams/days";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Plan de campagnes" };

/** One saved AI strategy: the brand reviews the whole plan and picks the campaigns to create. */
export default async function Page({ params }: PageProps<"/app/campagnes/strategie/[id]">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/campagnes/strategie/${id}` });
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns.strategy" });
  await connectDb();
  const strategy = await getStrategy(user, id).catch(() => null); // 404 for anything that is not the caller's
  if (!strategy) notFound();

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <Link href="/app/campagnes/strategie" className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("view.back")}
      </Link>
      <PageHeader className="mb-0" title={t("view.title")} lead={t("view.lead")} />
      <StrategyPlan initial={strategy} today={dayString(today())} />
    </div>
  );
}
