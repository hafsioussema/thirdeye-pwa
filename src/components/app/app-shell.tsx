"use client";

import { NotificationMenu } from './notification-menu';
import { clearPlanStorage } from '@/lib/layouts/offline';
import { Bell, LogOut, MoreHorizontal, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Logo } from "@/components/brand/logo";
import { clearOfflineCopy } from "@/components/logistics/use-offline";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import type { NavItem } from "@/lib/nav";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { StudioHeaderContext } from "./studio-header-slot";


/**
 * Adaptive shell: sidebar from 1024px, top bar + bottom nav (max 5 destinations, icon AND label) below.
 * Icons come in as components through `icons` so the shell stays a plain client component.
 * `currentPath` stands in for the URL on a page shown in place of another (the offline logistics page).
 */
export function AppShell({ items, user, currentPath, children }: { items: (Pick<NavItem, "key" | "href"> & { icon: React.ReactNode })[]; user: { id?: string; name: string; role: string }; currentPath?: string; children: React.ReactNode }) {
  const t = useTranslations("App");
  const urlPath = usePathname();
  const pathname = currentPath ?? urlPath;
  const router = useRouter();
  const [headerTarget, setHeaderTarget] = React.useState<HTMLDivElement | null>(null);
  // Cached routes remain in the DOM under Activity. Only the current route may change the shell.
  const spacesRoute = pathname === "/app/espaces" ? "spaces" : pathname === "/app/espaces/atelier" ? "atelier" : undefined;
  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    await clearPlanStorage().catch(() => {});
    clearOfflineCopy(); // the offline copy of the equipment must not outlive the session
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
        <header className="sticky top-0 z-20 flex print:hidden items-center justify-between gap-3 border-b border-border bg-background px-4 pb-3 pt-[env(safe-area-inset-top)] lg:px-8">
          <Link href="/app" className="lg:hidden inline-flex min-h-11 min-w-11 items-center justify-center" aria-label="ThirdEye"><Logo markOnly /></Link>
          <div ref={setHeaderTarget} data-active-route={spacesRoute} className="app-header-slot min-w-0 flex-1" />
          <div className="app-header-actions ms-auto flex shrink-0 items-center gap-1 py-2">
            <Button variant="ghost" size="icon" aria-label={t("search")}><Search /></Button>
            {['HYPERMARKET','COMPANY'].includes(user.role)?<NotificationMenu key={user.id??`${user.role}:${user.name}`}/>:<Button variant="ghost" size="icon" aria-label={t('notifications')}><Bell/></Button>}
            <Button variant="ghost" size="icon" aria-label={t("logout")} onClick={logout} className="lg:hidden"><LogOut /></Button>
          </div>
        </header>
        <main id="main" className="flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10 lg:pt-8 print:p-0">{children}</main>
      </div>

      <nav aria-label={t("bottomLabel")} className="fixed inset-x-0 bottom-0 z-20 flex print:hidden gap-1 border-t border-border bg-card px-2 pb-[env(safe-area-inset-bottom)] pt-1 lg:hidden">
        {items.slice(0, 5).map((i) => link(i, "bottom"))}
        {items.length > 5 && <span className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground"><MoreHorizontal className="size-5" aria-hidden="true" />{t("menuMore")}</span>}
      </nav>
    </div>
    </StudioHeaderContext.Provider>
  );
}
