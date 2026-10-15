import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { TeamMapView } from "@/components/teams/map/team-map-view";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { dayString, today } from "@/lib/teams/days";
import { listMyTeam } from "@/lib/teams/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Team map" };

/** `?focus=<assignment id>` opens the map on that promoter's store (link from "My team"). */
export default async function Page({ searchParams }: PageProps<"/app/map">) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/map" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams.map" });
  const { focus } = await searchParams;
  await connectDb();
  const members = await listMyTeam(user);
  return (
    <div className="grid max-w-7xl gap-4">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      <TeamMapView members={members} today={dayString(today())} focus={typeof focus === "string" ? focus : null} />
    </div>
  );
}
