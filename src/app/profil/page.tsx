import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { MyInterviewCard } from "@/components/interviews/my-interview-card";
import { ProfileWizard } from "@/components/profile/profile-wizard";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Role } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listMyInterviews } from "@/lib/interviews/service";
import { getOwnProfile, isProfileComplete } from "@/lib/profiles/service";
import { listActiveSkills } from "@/lib/skills/service";

export const metadata = { title: "Mon profil" };
export const instant = false; // per-user page, see (app)/app/layout.tsx

async function Content() {
  const principal = await requireUser({ allowRestricted: true, next: "/profil" });
  if (principal.mustChangePassword) redirect("/changer-mot-de-passe");
  // Hired project managers manage nothing here. Field agents fill in their profile here once (onboarding),
  // then view and edit it inside their space.
  if (principal.isHired && principal.role !== Role.SALES_PROMOTER) redirect("/app");
  await connectDb();
  const complete = await isProfileComplete(principal.id);
  if (principal.role === Role.SALES_PROMOTER && complete) redirect("/app/profil");
  const isApplicantPm = principal.role === Role.PROJECT_MANAGER && !principal.isHired;
  const [profile, skillOptions, interviews] = await Promise.all([
    getOwnProfile(principal),
    listActiveSkills(),
    isApplicantPm ? listMyInterviews(principal).then((r) => r.items) : [],
  ]);
  return (
    <div className="grid w-full justify-items-center gap-6">
      {/* The online interview HR scheduled, above the file they sent: the next step to being hired. */}
      <MyInterviewCard interviews={interviews} />
      <ProfileWizard
        directAccess={principal.role === Role.SALES_PROMOTER}
        // A project manager who already sent their file sees where it stands instead of starting over.
        awaitingReview={principal.role !== Role.SALES_PROMOTER && complete}
        initial={{
          name: profile.name ?? "",
          phone: profile.phone ?? "",
          city: profile.city ?? "",
          bio: profile.bio ?? "",
          skills: profile.skills,
          skillOptions,
        }}
      />
    </div>
  );
}

export default function Page() {
  return (
    <div className="min-h-dvh p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <header className="mx-auto flex max-w-3xl items-center justify-between py-2"><Logo /><ThemeToggle /></header>
      <main id="main" className="grid place-items-center py-6">
        <Suspense fallback={null}><Content /></Suspense>
      </main>
    </div>
  );
}
