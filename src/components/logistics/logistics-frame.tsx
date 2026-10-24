"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { OfflineNavProvider } from "./nav";
import { OfflinePages } from "./offline-logistics";
import { useOfflineData } from "./use-offline";

/**
 * Around the logistics pages. When the connection drops, the page switches in place to the same view drawn from the copy
 * on the phone (no reload, no button): links keep working and change the URL with pushState. When it comes back, the
 * real page for the current URL is fetched and replaces the offline view in one go (a transition, so no flash).
 */
export function LogisticsFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams().toString();
  const data = useOfflineData();
  const [offline, setOffline] = React.useState(false);
  const [returning, startReturn] = React.useTransition();

  React.useEffect(() => {
    const down = () => setOffline(true);
    const up = () => startReturn(() => {
      router.replace(window.location.pathname + window.location.search);
      setOffline(false);
    });
    if (!navigator.onLine) down();
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    return () => { window.removeEventListener("offline", down); window.removeEventListener("online", up); };
  }, [router]);

  const go = React.useCallback((to: string) => {
    window.history.pushState(null, "", to);
    window.scrollTo(0, 0);
  }, []);

  if (!(offline || returning) || !data) return children;
  const href = params ? `${pathname}?${params}` : pathname;
  return (
    <OfflineNavProvider value={go}>
      <OfflinePages key={href} href={href} data={data} />
    </OfflineNavProvider>
  );
}
