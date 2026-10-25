import { Suspense } from "react";
import { OfflineCampaigns } from "@/components/campaigns/offline-campaigns";

export const metadata = { title: "Campagnes hors ligne" };

/**
 * Kept by the service worker and shown instead of a campaign page that can't load without a network. The page holds
 * no data, so caching it is safe: everything comes from the copy kept on the phone (removed at logout).
 */
export default function Page() {
  return <Suspense><OfflineCampaigns /></Suspense>;
}
