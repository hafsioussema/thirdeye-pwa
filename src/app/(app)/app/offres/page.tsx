import { titleIn } from "@/i18n/title";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { OfferList } from "@/components/recruitment/offer-list";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { localeFor } from "@/i18n/locale";
import { connectDb } from "@/lib/db";
import { listStores } from "@/lib/stores/service";
import { knownStores } from "@/lib/teams/map";
import { listMyTeam } from "@/lib/teams/service";

export const instant = false;

export const generateMetadata = titleIn("Mes offres d'emploi", "My job offers");

export default async function Page() {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/offres" }); // HR managers have no offers section
  const locale = localeFor(user.role);
  const t = await getTranslations({ locale, namespace: "recruitment.offers" });
  // The stores of the PM's Team map (shared catalog and their team's stores), to give an offer its store.
  await connectDb();
  const [members, catalog] = await Promise.all([listMyTeam(user), listStores(user)]);
  const stores = knownStores(members, catalog).map(({ key, name, location }) => ({ key, name, location }));

  return (
    <div className="max-w-6xl">
      <PageHeader title={t("title")} />

      {/* Project managers only: they manage their drafts and the applications to their offers. */}
      <OfferList canEditPublished={false} canManageApplications stores={stores} />
    </div>
  );
}
