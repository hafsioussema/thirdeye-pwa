"use client";

import { NotificationMenu } from './notification-menu';
import { clearPlanStorage } from '@/lib/layouts/offline';
import { Bell, LogOut, MoreHorizontal, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { EyeMark, Logo } from "@/components/brand/logo";
import { clearCampaignsOfflineCopy } from "@/components/campaigns/use-campaigns-offline";
import { clearOfflineCopy } from "@/components/logistics/use-offline";
import { clearMissionsQueue } from "@/components/app/use-mission-queue";
import { clearTeamOfflineCopy } from "@/components/teams/team-offline-copy";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { OfflineBanner } from "@/components/pwa/offline-banner";
import { WalletHeaderButton } from "@/components/app/wallet-header-button";
import type { NavItem } from "@/lib/nav";
import { api } from "@/lib/client/api";
import { clearOfflineData, saveOfflinePages } from "@/lib/offline/cache";
import { cn } from "@/lib/utils";
import { StudioHeaderContext } from "./studio-header-slot";


/**
 * Adaptive shell: sidebar from 1024px, top bar + bottom nav (max 5 destinations, icon AND label) below.
 * Icons come in as components through `icons` so the shell stays a plain client component.
 * `currentPath` stands in for the URL on a page shown in place of another (the offline logistics page).
 */
export function AppShell({ items, user, currentPath, walletConnectProjectId = null, children }: { items: (Pick<NavItem, "key" | "href"> & { icon: React.ReactNode })[]; user: { id?: string; name: string; role: string; walletAddress?: string | null }; currentPath?: string; walletConnectProjectId?: string | null; children: React.ReactNode }) {
  const t = useTranslations("App");
  const urlPath = usePathname();
  const pathname = currentPath ?? urlPath;
  const router = useRouter();
  // The longest matching destination is the active one (/app/campagnes/nouvelle is not also /app/campagnes' sibling).
  const matches = (href: string) => (href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`));
  const activeHref = items.map((i) => i.href).filter(matches).sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === activeHref;
  const [headerTarget, setHeaderTarget] = React.useState<HTMLDivElement | null>(null);
  // Cached routes remain in the DOM under Activity. Only the current route may change the shell.
  const spacesRoute = pathname === "/app/espaces" ? "spaces" : pathname === "/app/espaces/atelier" ? "atelier" : undefined;
  // Two notification sources: the app-wide ones (/api/notifications: budget alerts, interviews...) for every role but
  // the hypermarket, and the marketplace's booking events (/api/notifications/bookings). One bell per user: the
  // hypermarket keeps the marketplace's own menu (NotificationMenu); the brand gets its booking events merged into the
  // app-wide bell, read through the same API, so it doesn't see two bells.
  const generalNotifications = user.role !== "HYPERMARKET";
  const bookingNotifications = user.role === "HYPERMARKET";
  const mergeBookings = user.role === "COMPANY";
  const tb = useTranslations("Phase2");
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const [notifications, setNotifications] = React.useState<Array<{ id: string; title: string; message: string; read: boolean; createdAt: string; offerId: string | null; link: string | null }>>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  // Phones: with more than 5 destinations, the bottom nav shows 4 and a "More" menu with the rest.
  // The menu belongs to the page it was opened on: it closes by itself once a link is followed.
  const [moreOpenOn, setMoreOpenOn] = React.useState<string | null>(null);
  const moreOpen = moreOpenOn === pathname;
  const setMoreOpen = (open: boolean | ((was: boolean) => boolean)) => setMoreOpenOn((typeof open === "function" ? open(moreOpen) : open) ? pathname : null);
  const bottom = items.length > 5 ? items.slice(0, 4) : items;
  const more = items.length > 5 ? items.slice(4) : [];

  const loadNotifications = React.useCallback(async () => {
    const [result, booked] = await Promise.all([
      api<{ items: typeof notifications; unreadCount: number }>("/api/notifications"),
      mergeBookings ? api<{ eventId: string; bookingId: string; kind: string; createdAt: string; readAt: string | null }[]>("/api/notifications/bookings") : Promise.resolve(null),
    ]);
    if (!result.ok || !result.data) return;
    // Booking events as app notifications: ids prefixed "booking:" so markAsRead knows where to send them.
    const bookingItems = booked?.ok && Array.isArray(booked.data)
      ? booked.data.map((n) => ({
          id: `booking:${n.eventId}`,
          title: tb.has(`events.${n.kind}`) ? tb(`events.${n.kind}`) : tb("events.created"),
          message: `#${n.bookingId.slice(-6)} · ${new Date(n.createdAt).toLocaleString("fr-FR")}`,
          read: Boolean(n.readAt),
          createdAt: n.createdAt,
          offerId: null,
          link: `/app/reservations?booking=${n.bookingId}`,
        }))
      : [];
    setNotifications([...result.data.items, ...bookingItems].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setUnreadCount(result.data.unreadCount + bookingItems.filter((n) => !n.read).length);
  }, [mergeBookings, tb]);

  async function markAsRead(id: string) {
    const result = id.startsWith("booking:")
      ? await api("/api/notifications/bookings", { method: "PATCH", body: { eventId: id.slice("booking:".length) } })
      : await api(`/api/notifications/${id}/read`, { method: "PATCH" });
    if (result.ok) {
      setNotifications((current) => current.map((notification) => notification.id === id ? { ...notification, read: true } : notification));
      setUnreadCount((count) => Math.max(0, count - 1));
    }
  }

  React.useEffect(() => {
    if (!generalNotifications) return; // the hypermarket has its booking events only (NotificationMenu)
    const timer = window.setTimeout(() => void loadNotifications(), 0);
    const interval = window.setInterval(() => void loadNotifications(), 15000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
    };
  }, [loadNotifications, generalNotifications]);

  // A field agent may lose the network on the road: keep their offers, applications and profile readable offline.
  React.useEffect(() => {
    if (user.role === "SALES_PROMOTER") saveOfflinePages();
  }, [user.role, pathname]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    await clearOfflineData(); // saved offline pages hold this user's data
    await clearPlanStorage().catch(() => {});
    clearOfflineCopy(); // the offline copy of the equipment must not outlive the session
    clearCampaignsOfflineCopy(); // nor the campaigns copy and the expenses waiting to be sent
    clearMissionsQueue(); // nor the check-ins taken offline
    clearTeamOfflineCopy(); // nor the Project Manager's copy of their team
    router.replace("/connexion");
  }

  const link = (item: (typeof items)[number], layout: "side" | "bottom") => {
    const active = isActive(item.href);
    return (
      <Link
        key={item.key}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "transition-colors",
          layout === "side"
            ? cn("flex min-h-11 items-center gap-3 rounded-pill px-4 font-medium", active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")
            : cn("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-xs font-medium", active ? "text-primary" : "text-muted-foreground"),
        )}
      >
        <span aria-hidden="true" className={cn("relative inline-flex [&_svg]:size-5", layout === "bottom" && active && "[&_svg]:stroke-[2.5]")}>
          {item.icon}
          {layout === "side" && active && <span className="absolute -start-3 top-1/2 size-1.5 -translate-y-1/2 rounded-pill bg-pop" />}
        </span>
        <span>{layout === "bottom" && t.has(`navShort.${item.key}`) ? t(`navShort.${item.key}`) : t(`nav.${item.key}`)}</span>
      </Link>
    );
  };

  return (
    <StudioHeaderContext.Provider value={{ target: headerTarget, route: spacesRoute }}>
    <div data-spaces-route={spacesRoute} className="app-shell min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] print:block">
      <aside className="sticky top-0 hidden h-dvh print:!hidden flex-col gap-6 border-e border-border bg-card p-4 lg:flex">
        <Link href="/app" className="px-3 pt-2" aria-label="ThirdEye"><Logo /></Link>
        <nav aria-label={t("navLabel")} className="grid gap-1">{items.map((i) => link(i, "side"))}</nav>
        <div className="mt-auto grid gap-3">
          <ThemeToggle className="justify-self-start" />
          <div className="flex items-center gap-3 rounded-md border border-border p-3">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-pill bg-primary text-sm font-bold text-primary-foreground">{initials}</span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-muted-foreground">{t(`roles.${user.role}`)}</p>
            </div>
          </div>
          <Button variant="ghost" onClick={logout} className="justify-start"><LogOut />{t("logout")}</Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <OfflineBanner />
        <header className="sticky top-0 z-20 flex print:hidden items-center justify-between gap-3 border-b border-border bg-background px-4 pb-3 pt-[env(safe-area-inset-top)] lg:px-8">
          <Link href="/app" className="lg:hidden inline-flex min-h-11 min-w-11 items-center justify-center" aria-label="ThirdEye"><Logo markOnly /></Link>
          <div ref={setHeaderTarget} data-active-route={spacesRoute} className="app-header-slot min-w-0 flex-1" />
          <div className="app-header-actions ms-auto flex shrink-0 items-center gap-1 py-2">
            <Button variant="ghost" size="icon" aria-label={t("search")}><Search /></Button>
            <WalletHeaderButton initialWallet={user.walletAddress} walletConnectProjectId={walletConnectProjectId} />
            {bookingNotifications && <NotificationMenu key={user.id ?? `${user.role}:${user.name}`} />}
            {generalNotifications && (
            <div className="relative">
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("notifications")}
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((open) => !open);
                  if (!notificationsOpen) void loadNotifications();
                }}
              >
                <Bell />
                {unreadCount > 0 && <span className="absolute -end-0.5 -top-0.5 min-w-5 rounded-pill bg-danger px-1 text-center text-[10px] font-bold leading-5 text-danger-foreground">{unreadCount > 99 ? "99+" : unreadCount}</span>}
              </Button>
              {notificationsOpen && (
                // Phones: full width under the header (anchored to the bell, it ran off the left edge); larger screens: under the bell.
                <div className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+4rem)] z-30 max-h-[70dvh] overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-lg sm:absolute sm:inset-x-auto sm:end-0 sm:top-12 sm:w-80">
                  <p className="mb-2 font-semibold">{t("notifications")}</p>
                  {notifications.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("notificationsEmpty")}</p>
                  ) : (
                    <ul className="grid max-h-80 gap-2 overflow-y-auto">
                      {notifications.map((notification) => (
                        <li key={notification.id} className={cn("rounded-md border border-border p-3 text-sm", !notification.read && "bg-muted")}>
                          {notification.offerId || notification.link ? (
                            <Link href={notification.link ?? `/app/offres/${notification.offerId}`} onClick={() => { if (!notification.read) void markAsRead(notification.id); setNotificationsOpen(false); }} className="block">
                              <p className="font-semibold">{notification.title}</p>
                              <p className="mt-1 text-muted-foreground">{notification.message}</p>
                            </Link>
                          ) : (
                            <>
                              <p className="font-semibold">{notification.title}</p>
                              <p className="mt-1 text-muted-foreground">{notification.message}</p>
                            </>
                          )}
                          {!notification.read && <Button variant="ghost" size="sm" className="mt-1 px-0 text-primary" onClick={() => void markAsRead(notification.id)}>{t("markAsRead")}</Button>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            )}
            <Button variant="ghost" size="icon" aria-label={t("logout")} onClick={logout} className="lg:hidden"><LogOut /></Button>
          </div>
        </header>
        <main id="main" className="flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10 lg:pt-8 print:p-0">{children}</main>
      </div>

      <nav aria-label={t("bottomLabel")} className="fixed inset-x-0 bottom-0 z-20 flex print:hidden gap-1 border-t border-border bg-card px-2 pb-[env(safe-area-inset-bottom)] pt-1 lg:hidden">
        {bottom.map((i) => link(i, "bottom"))}
        {more.length > 0 && (
          <div className="relative flex flex-1" onKeyDown={(e) => { if (e.key === "Escape") setMoreOpen(false); }}>
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls="nav-more"
              onClick={() => setMoreOpen((open) => !open)}
              className={cn("flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-xs font-medium", more.some((i) => isActive(i.href)) ? "text-primary" : "text-muted-foreground")}
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />{t("menuMore")}
            </button>
            {moreOpen && (
              <div id="nav-more" className="absolute bottom-full end-0 mb-2 grid min-w-48 gap-1 rounded-lg border border-border bg-card p-2 shadow-lg">
                {more.map((i) => link(i, "side"))}
              </div>
            )}
          </div>
        )}
      </nav>
    </div>
    </StudioHeaderContext.Provider>
  );
}
