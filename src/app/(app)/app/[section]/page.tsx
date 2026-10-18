import { Hourglass } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { localeFor } from "@/i18n/locale";
import { requireUser } from "@/lib/auth/server";
import { homeRoute, navFor, sectionKeys } from "@/lib/nav";

export const instant = false; // per-user page, see layout.tsx

// Destinations that exist in the navigation but have no screen yet: a clear empty state instead of a 404.
export default async function Page({ params }: PageProps<"/app/[section]">) {
  const { section } = await params;
  const key = sectionKeys[section];
  const user = await requireUser({ next: `/app/${section}` });
  if (!key || !navFor[user.role].some((i) => i.href === `/app/${section}`)) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App" });
  return (
    <div className="max-w-3xl">
      <PageHeader title={t(`nav.${key}`)} />
      <div className="grid justify-items-start gap-4 rounded-lg border border-dashed border-input bg-card p-8">
        <span className="grid size-12 place-items-center rounded-pill bg-muted"><Hourglass className="size-6" aria-hidden="true" /></span>
        <h2 className="text-xl font-semibold">{t("comingSoon.title")}</h2>
        <p className="max-w-[48ch] text-muted-foreground">{t("comingSoon.text")}</p>
        <Button asChild variant="outline"><Link href={homeRoute[user.role]}>{t("comingSoon.back")}</Link></Button>
      </div>
    </div>
  );
}
