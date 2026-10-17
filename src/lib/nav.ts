import { BarChart3, Briefcase, CalendarCheck, ClipboardList, FileSignature, Files, Gauge, LayoutGrid, MapPinCheck, Megaphone, UserCheck, Users, Wallet, FileCheck, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/auth/roles";

export type NavItem = { key: string; href: string; Icon: LucideIcon };

const dashboard: NavItem = { key: "dashboard", href: "/app", Icon: Gauge };

/** Navigation per role. Keys map to `App.nav.*` in messages. Sections without a page yet render a "coming soon" screen. */
export const navFor: Record<Role, NavItem[]> = {
  ADMIN: [{ key: "users", href: "/app/utilisateurs", Icon: Users }],
  HR_MANAGER: [
    { key: "applicants", href: "/app/candidatures", Icon: UserCheck },
    { key: "offers", href: "/app/offres", Icon: Briefcase },
    { key: "staff", href: "/app/personnel", Icon: Users },
  ],
  HYPERMARKET: [
    dashboard,
    { key: "spaces", href: "/app/espaces", Icon: LayoutGrid },
    { key: "bookings", href: "/app/reservations", Icon: CalendarCheck },
    { key: "payments", href: "/app/paiements", Icon: Wallet },
  ],
  COMPANY: [
    dashboard,
    { key: "campaigns", href: "/app/campagnes", Icon: Megaphone },
    { key: "bookings", href: "/app/reservations", Icon: CalendarCheck },
    { key: "contracts", href: "/app/contrats", Icon: FileSignature },
    { key: "payments", href: "/app/paiements", Icon: Wallet },
  ],
  PROJECT_MANAGER: [
    dashboard,
    { key: "offers", href: "/app/offres", Icon: Briefcase },
    { key: "available", href: "/app/missions/disponibles", Icon: ClipboardList },
    { key: "myApplications", href: "/app/mes-candidatures", Icon: FileCheck },
    { key: "teams", href: "/app/equipes", Icon: Users },
    { key: "missions", href: "/app/missions", Icon: MapPinCheck },
    { key: "reports", href: "/app/rapports", Icon: BarChart3 },
  ],
  SALES_PROMOTER: [
    { key: "available", href: "/app/missions/disponibles", Icon: Briefcase },
    { key: "myApplications", href: "/app/mes-candidatures", Icon: FileCheck },
    { key: "missions", href: "/app/missions", Icon: MapPinCheck },
    { key: "reports", href: "/app/rapports", Icon: Files },
  ],
};

export const homeRoute: Record<Role, string> = {
  ADMIN: "/app/utilisateurs",
  HR_MANAGER: "/app/candidatures",
  HYPERMARKET: "/app",
  COMPANY: "/app",
  PROJECT_MANAGER: "/app",
  SALES_PROMOTER: "/app/missions",
};

export const sectionKeys = Object.fromEntries(Object.values(navFor).flat().map((i) => [i.href.replace("/app/", ""), i.key]));
