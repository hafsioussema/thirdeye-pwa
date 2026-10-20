import { Hourglass } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import type { Principal } from "@/lib/auth/principal";
import { homeRoute } from "@/lib/nav";

/** A destination that exists in the navigation but has no screen yet for this role: a clear empty state, not a 404. */
export async function ComingSoon({ user, navKey }: { user: Principal; navKey: string }) {
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App" });
  return (
    <div className="max-w-3xl">
      <PageHeader title={t(`nav.${navKey}`)} />
      <div className="grid justify-items-start gap-4 rounded-lg border border-dashed border-input bg-card p-8">
        <span className="grid size-12 place-items-center rounded-pill bg-muted"><Hourglass className="size-6" aria-hidden="true" /></span>
        <h2 className="text-xl font-semibold">{t("comingSoon.title")}</h2>
        <p className="max-w-[48ch] text-muted-foreground">{t("comingSoon.text")}</p>
        <Button asChild variant="outline"><Link href={homeRoute[user.role]}>{t("comingSoon.back")}</Link></Button>
      </div>
    </div>
  );
}
