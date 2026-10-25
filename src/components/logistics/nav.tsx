"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

/**
 * The logistics pages are drawn by the same views online (server data) and offline (the copy on the phone). Online a link
 * is a normal Next link; on the offline page it switches view in place (/offline/logistique?from=<page>), since the real
 * page cannot load. Views use LLink and useLogisticsNav, never next/link or router.push directly.
 */
const OfflineNav = React.createContext<((href: string) => void) | null>(null);
export const OfflineNavProvider = OfflineNav.Provider;

export const offlineHref = (href: string) => `/offline/logistique?from=${encodeURIComponent(href)}`;

export function LLink({ href, onClick, ...rest }: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string }) {
  const go = React.useContext(OfflineNav);
  if (!go) return <Link href={href} onClick={onClick} {...rest} />;
  return (
    <a
      href={href} // the real page: opened in a new tab offline, the service worker shows its offline view
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(href);
      }}
      {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
    />
  );
}

export function useLogisticsNav() {
  const go = React.useContext(OfflineNav);
  const router = useRouter();
  return React.useCallback((href: string) => (go ? go(href) : router.push(href)), [go, router]);
}

/** Writes a filter in the address bar without loading anything (filters run on the list already on the phone). */
export function keepInUrl(href: string) {
  window.history.replaceState(null, "", window.location.pathname.startsWith("/offline/") ? offlineHref(href) : href);
}

/** True on the offline page: the views hide what needs the network (maps, adding pieces or places). */
export const useOfflinePage = () => React.useContext(OfflineNav) !== null;
