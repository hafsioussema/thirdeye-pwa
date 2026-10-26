import { Suspense } from "react";
import { OfflineEngagement } from "@/components/engagement/offline-engagement";

export const metadata = { title: "Engagement hors ligne" };

/**
 * Kept by the service worker and shown instead of an Engagement client page that can't load without a network. The page
 * holds no data, so caching it is safe: it opens the assisted-capture entries kept on this phone (IndexedDB).
 */
export default function Page() {
  return <Suspense><OfflineEngagement /></Suspense>;
}
