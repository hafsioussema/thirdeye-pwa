import { getTranslations } from "next-intl/server";
import { OfflineTeam, type OfflineLabels } from "@/components/teams/offline-team";

export const metadata = { title: "Team, offline" };

/**
 * Kept by the service worker and shown instead of a Project Manager page that can't load without a network. The page
 * holds no data, so caching it is safe: everything comes from the copy kept on the phone (removed at logout). The
 * wording is set when the page is built (the PM area is English) and handed to the component, which fills it in.
 */
export default async function Page() {
  const t = await getTranslations({ locale: "en", namespace: "App.teams.offlineCopy" });
  const keys = ["present", "late", "missing", "reported", "absent", "due", "upcoming"] as const;
  const labels: OfflineLabels = {
    banner: t("banner"),
    saved: t.raw("saved") as string,
    nothing: t("nothing"),
    retry: t("retry"),
    today: t.raw("today") as string,
    nobody: t("nobody"),
    noStore: t("noStore"),
    call: t.raw("call") as string,
    team: t("team"),
    period: t.raw("period") as string,
    late: t.raw("late") as string,
    presence: Object.fromEntries(keys.map((k) => [k, t(`presence.${k}`)])),
  };
  return <OfflineTeam labels={labels} />;
}
