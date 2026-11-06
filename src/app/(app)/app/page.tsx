import { redirect } from "next/navigation";
import { Dashboard } from "@/components/app/dashboard";
import { BrandDashboard } from "@/components/campaigns/brand-dashboard";
import { PmDashboard } from "@/components/teams/pm-dashboard";
import { Role } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { homeRoute } from "@/lib/nav";
import { indicators } from "@/lib/teams/presence";
import { me } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Tableau de bord" };

export default async function Page() {
  const user = await requireUser({ allowRestricted: true, next: "/app" });
  if (user.mustChangePassword) redirect("/changer-mot-de-passe");
  // Roles without a business dashboard land on their own home.
  if (user.isHired && homeRoute[user.role] !== "/app") redirect(homeRoute[user.role]);
  await connectDb();
  const { name } = await me(user);
  if (user.role === Role.PROJECT_MANAGER && user.isHired) return <PmDashboard name={name} data={await indicators(user)} />;
  return user.role === Role.COMPANY ? <BrandDashboard user={user} name={name} /> : <Dashboard name={name} />;
}
