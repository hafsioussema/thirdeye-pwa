import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { ProfileWizard } from "@/components/profile/profile-wizard";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { requireUser } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { getOwnProfile } from "@/lib/profiles/service";
import { listActiveSkills } from "@/lib/skills/service";

export const metadata = { title: "Mon profil" };
export const instant = false; // per-user page, see (app)/app/layout.tsx

async function Content() {
  const principal = await requireUser({ allowRestricted: true, next: "/profil" });
  if (principal.mustChangePassword) redirect("/changer-mot-de-passe");
  if (principal.isHired) redirect("/app");
  await connectDb();
  const [profile, skillOptions] = await Promise.all([getOwnProfile(principal), listActiveSkills()]);
  return (
    <ProfileWizard
      initial={{
        name: profile.name ?? "",
        phone: profile.phone ?? "",
        city: profile.city ?? "",
        bio: profile.bio ?? "",
        skills: profile.skills,
        skillOptions,
      }}
    />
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
