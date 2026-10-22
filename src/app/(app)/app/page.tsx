import { redirect } from "next/navigation";
import { Dashboard } from "@/components/app/dashboard";
import { requireUser } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { homeRoute } from "@/lib/nav";
import { me } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Tableau de bord" };

export default async function Page() {
  const user = await requireUser({ allowRestricted: true, next: "/app" });
  if (user.mustChangePassword) redirect("/changer-mot-de-passe");
  // Roles without a business dashboard land on their own home.
  if (user.isHired && homeRoute[user.role] !== "/app") redirect(homeRoute[user.role]);
  await connectDb();
  return <Dashboard name={(await me(user)).name} />;
}
