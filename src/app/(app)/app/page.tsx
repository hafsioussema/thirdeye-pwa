import { userLocale } from "@/i18n/user-locale";
import { redirect } from "next/navigation";
import { Dashboard } from "@/components/app/dashboard";
import { BrandDashboard } from "@/components/campaigns/brand-dashboard";
import { PmDashboard } from "@/components/teams/pm-dashboard";
import { storeToday } from "@/lib/teams/attendance";
import { weekHours } from "@/lib/teams/hours";
import { teamSwaps } from "@/lib/teams/swaps";
import { shiftWeek, weekStartOf } from "@/lib/teams/week";
import { Role } from "@/lib/auth/roles";
import { getCurrentUser, requireUser } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { homeRoute } from "@/lib/nav";
import { indicators, teamOfflineCopy } from "@/lib/teams/presence";
import { TeamOfflineCopy } from "@/components/teams/team-offline-copy";
import { me } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

/** The tab says it in the reader's language (by role, or the device's for the brand and the hypermarket). */
export async function generateMetadata() {
  const user = await getCurrentUser();
  return { title: user && (await userLocale(user.role)) === "en" ? "Dashboard" : "Tableau de bord" };
}

export default async function Page() {
  const user = await requireUser({ allowRestricted: true, next: "/app" });
  if (user.mustChangePassword) redirect("/changer-mot-de-passe");
  // Roles without a business dashboard land on their own home.
  if (user.isHired && homeRoute[user.role] !== "/app") redirect(homeRoute[user.role]);
  await connectDb();
  const { name } = await me(user);
  if (user.role === Role.PROJECT_MANAGER && user.isHired) {
    // Days without a departure to set, last week and this week (the oldest first: it is the one to approve next).
    const thisMonday = weekStartOf(storeToday());
    const [data, copy, swaps, lastWeek, thisWeek] = await Promise.all([indicators(user), teamOfflineCopy(user, name), teamSwaps(user), weekHours(user, shiftWeek(thisMonday, -1)), weekHours(user, thisMonday)]);
    const toFix = (w: typeof lastWeek) => w.promoters.reduce((n, p) => n + p.toFix, 0);
    const todo = { swaps: swaps.waiting.length, hoursToFix: toFix(lastWeek) + toFix(thisWeek), hoursWeek: toFix(lastWeek) ? lastWeek.start : thisWeek.start };
    return (
      <>
        <TeamOfflineCopy copy={copy} />
        <PmDashboard name={name} data={data} todo={todo} />
      </>
    );
  }
  return user.role === Role.COMPANY ? <BrandDashboard user={user} name={name} /> : <Dashboard name={name} locale={await userLocale(user.role)} />;
}
