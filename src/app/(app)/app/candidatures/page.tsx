import { HrCandidateDashboard } from "@/components/app/hr-candidate-dashboard";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { isGoogleMeetEnabled } from "@/lib/interviews/google-meet";
import { listInterviews } from "@/lib/interviews/service";
import { listUsers } from "@/lib/users/service";

export const instant = false; // per-user page, see layout.tsx

export const metadata = {
  title: "Espace RH — Validation & Candidatures",
  description: "Dashboard de recrutement, validation des profils et embauche des agents et chefs de projet",
};

export default async function Page() {
  const user = await requireRole([Role.HR_MANAGER], { next: "/app/candidatures" });
  await connectDb();
  
  // Charge l'ensemble des candidats et collaborateurs pour les statistiques et la validation
  const [users, { items: interviews }] = await Promise.all([listUsers(user, {}), listInterviews({})]);
  const candidates = JSON.parse(JSON.stringify(users));

  return (
    <div className="w-full">
      <HrCandidateDashboard initialCandidates={candidates} currentUserId={user.id} interviews={interviews} googleMeet={isGoogleMeetEnabled()} />
    </div>
  );
}

