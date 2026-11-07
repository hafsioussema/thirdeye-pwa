import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { CampaignForm } from "@/components/campaigns/campaign-form";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { campaignFormOptions } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { campaignAiEnabled } from "@/lib/campaigns/ai";
import { dayString, today } from "@/lib/teams/days";
import { me } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Nouvelle campagne" };

/** A new campaign with everything it needs, on one page. */
export default async function Page() {
  const user = await requireRole([Role.COMPANY], { next: "/app/campagnes/nouvelle" });
  const t = await getTranslations("Campaigns");
  await connectDb();
  const [options, profile] = await Promise.all([campaignFormOptions(user), me(user)]);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6">
      <Link href="/app/campagnes" className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("form.back")}
      </Link>
      <PageHeader className="mb-0" title={t("form.createTitle")} />
      <CampaignForm today={dayString(today())} defaultClient={profile.name} aiEnabled={campaignAiEnabled()} {...options} />
    </div>
  );
}
