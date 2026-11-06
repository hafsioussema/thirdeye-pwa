import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import type { PhotoAccess } from "@/components/teams/map/google-3d";
import { TeamMapView } from "@/components/teams/map/team-map-view";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { env } from "@/lib/env";
import { dayString, today } from "@/lib/teams/days";
import { listStores } from "@/lib/stores/service";
import { listMyTeam } from "@/lib/teams/service";
import { storeTime, storeToday } from "@/lib/teams/attendance";
import { dayAttendance } from "@/lib/teams/presence";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Team map" };

/** `?focus=<assignment id>` opens the map on that promoter's store (link from "My team"). */
export default async function Page({ searchParams }: PageProps<"/app/map">) {
  const user = await requireRole([Role.PROJECT_MANAGER], { next: "/app/map" });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "App.teams.map" });
  const { focus } = await searchParams;
  await connectDb();
  const [team, catalog, attendance] = await Promise.all([listMyTeam(user), listStores(user), dayAttendance(user, storeToday())]);
  // Today's check-ins on the map: who is there, late, not checked in or reported absent, store by store.
  const todayOf = new Map(attendance.rows.map((r) => [r.member.id, { presence: r.presence, time: r.checkIn ? storeTime(r.checkIn.at) : null, lateMin: r.lateMin }]));
  const members = team.map((m) => (todayOf.has(m.id) ? { ...m, today: todayOf.get(m.id) } : m));
  const { googleMapsKey, cesiumIonToken } = env();
  // "3D photo" access: a Google key if there is one, otherwise a Cesium ion token, otherwise the option is hidden.
  const photo: PhotoAccess | null = googleMapsKey ? { provider: "google", key: googleMapsKey } : cesiumIonToken ? { provider: "ion", token: cesiumIonToken } : null;
  return (
    <div className="grid max-w-7xl gap-4">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      <TeamMapView members={members} catalog={catalog} today={dayString(today())} focus={typeof focus === "string" ? focus : null} photo={photo} />
    </div>
  );
}
