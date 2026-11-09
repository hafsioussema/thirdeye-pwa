"use client";

import { clearMissionsQueue } from "@/components/app/use-mission-queue";
import { clearCampaignsOfflineCopy } from "@/components/campaigns/use-campaigns-offline";
import { clearEngagementCaptureData } from "@/components/engagement/capture-storage";
import { clearOfflineCopy } from "@/components/logistics/use-offline";
import { clearTeamOfflineCopy } from "@/components/teams/team-offline-copy";
import { api } from "@/lib/client/api";
import { clearPlanStorage } from "@/lib/layouts/offline";
import { clearOfflineData } from "@/lib/offline/cache";

/**
 * The one logout: ends the session, removes what this user left on the device, then loads the sign-in page in full.
 * A full load, not router.replace: the router keeps visited pages and their state (this user's pages, a sign-in form
 * still filled in and "pending"), and only a new document drops them. Never rejects: the user always ends up signed out.
 */
export async function signOut() {
  await api("/api/auth/logout", { method: "POST" });
  await clearOfflineData().catch(() => {}); // saved offline pages hold this user's data
  await clearPlanStorage().catch(() => {});
  clearOfflineCopy(); // the offline copy of the equipment must not outlive the session
  clearCampaignsOfflineCopy(); // nor the campaigns copy and the expenses waiting to be sent
  clearMissionsQueue(); // nor the check-ins taken offline
  clearTeamOfflineCopy(); // nor the Project Manager's copy of their team
  await clearEngagementCaptureData().catch(() => {}); // nor the customer answers typed in assisted capture
  window.location.replace("/connexion");
}
