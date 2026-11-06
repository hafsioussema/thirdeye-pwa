import { OfflineTeam } from "@/components/teams/offline-team";

export const metadata = { title: "Team, offline" };

/**
 * Kept by the service worker and shown instead of a Project Manager page that can't load without a network. The page
 * holds no data, so caching it is safe: everything comes from the copy kept on the phone (removed at logout).
 */
export default function Page() {
  return <OfflineTeam />;
}
