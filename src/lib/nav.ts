import { BarChart3, Boxes, Briefcase, CalendarCheck, ClipboardList, FileCheck, FileSignature, Files, Gauge, LayoutGrid, MapIcon, MapPinCheck, Megaphone, PiggyBank, UserCheck, UserRound, Users, Wallet, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/auth/roles";

export type NavItem = { key: string; href: string; Icon: LucideIcon };

const dashboard: NavItem = { key: "dashboard", href: "/app", Icon: Gauge };

/** Navigation per role. Keys map to `App.nav.*` in messages. Sections without a page yet render a "coming soon" screen. */
export const navFor: Record<Role, NavItem[]> = {
  ADMIN: [
    { key: "users", href: "/app/utilisateurs", Icon: Users },
    { key: "bookings", href: "/app/reservations", Icon: CalendarCheck },
  ],
  HR_MANAGER: [
    { key: "applicants", href: "/app/candidatures", Icon: UserCheck },
    { key: "staff", href: "/app/personnel", Icon: Users },
  ],
  HYPERMARKET: [
    dashboard,
    { key: "spaces", href: "/app/espaces", Icon: LayoutGrid },
    { key: "bookings", href: "/app/reservations", Icon: CalendarCheck },
    { key: "contracts", href: "/app/contrats", Icon: FileSignature }, // the hypermarket signs its stand contracts too
    { key: "payments", href: "/app/paiements", Icon: Wallet },
  ],
  COMPANY: [
    dashboard,
    { key: "explore", href: "/app/explorer", Icon: LayoutGrid },
    { key: "campaigns", href: "/app/campagnes", Icon: Megaphone },
    { key: "logistics", href: "/app/logistique", Icon: Boxes }, // module 5: equipment passport + QR
    { key: "bookings", href: "/app/reservations", Icon: CalendarCheck },
    { key: "contracts", href: "/app/contrats", Icon: FileSignature },
    { key: "payments", href: "/app/paiements", Icon: Wallet },
    { key: "finance", href: "/app/finance", Icon: PiggyBank }, // module finance: budgets, transactions, alerts, PDF
  ],
  // English area. Home is "My team"; a PM dashboard with team data replaces the company sample dashboard later (Sprint 4).
  PROJECT_MANAGER: [
    { key: "teams", href: "/app/teams", Icon: Users },
    { key: "map", href: "/app/map", Icon: MapIcon },
    { key: "offers", href: "/app/offres", Icon: Briefcase },
    { key: "missions", href: "/app/missions", Icon: ClipboardList },
    { key: "reports", href: "/app/rapports", Icon: BarChart3 },
  ],
  SALES_PROMOTER: [
    { key: "available", href: "/app/missions/disponibles", Icon: Briefcase },
    { key: "myApplications", href: "/app/mes-candidatures", Icon: FileCheck },
    { key: "missions", href: "/app/missions", Icon: MapPinCheck },
    { key: "reports", href: "/app/rapports", Icon: Files },
    { key: "profile", href: "/app/profil", Icon: UserRound },
  ],
};

export const homeRoute: Record<Role, string> = {
  ADMIN: "/app/utilisateurs",
  HR_MANAGER: "/app/candidatures",
  HYPERMARKET: "/app",
  COMPANY: "/app",
  PROJECT_MANAGER: "/app/teams",
  SALES_PROMOTER: "/app/missions/disponibles", // agents land on the open offers
};

export const sectionKeys = Object.fromEntries(Object.values(navFor).flat().map((i) => [i.href.replace("/app/", ""), i.key]));
