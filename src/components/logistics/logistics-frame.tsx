"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { OfflineNavProvider } from "./nav";
import { OfflinePages } from "./offline-logistics";
import { BACK_ONLINE } from "./offline-sync";
import { useHeldOnReconnect, useOfflineData } from "./use-offline";

/**
 * Around the logistics pages. When the connection drops, the page switches in place to the same view drawn from the copy
 * on the phone (no reload, no button): links keep working and change the URL with pushState. When it is back and the
 * waiting changes are sent, the real page for the current URL replaces the offline view in one go: a soft navigation in
 * a transition, keeping the scroll position, so nothing reloads or flashes.
 */
export function LogisticsFrame({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams().toString();
  const data = useHeldOnReconnect(useOfflineData());
  const [offline, setOffline] = React.useState(false);
  const [returning, startReturn] = React.useTransition();

  React.useEffect(() => {
    const down = () => setOffline(true);
    const up = () => startReturn(() => {
      router.replace(window.location.pathname + window.location.search, { scroll: false });
      setOffline(false);
    });
    if (!navigator.onLine) down();
    window.addEventListener("offline", down);
    window.addEventListener(BACK_ONLINE, up);
    return () => { window.removeEventListener("offline", down); window.removeEventListener(BACK_ONLINE, up); };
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
