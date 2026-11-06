import { titleIn } from "@/i18n/title";
import { AgentProfile } from "@/components/profile/agent-profile";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { getOwnProfile } from "@/lib/profiles/service";
import { listActiveSkills } from "@/lib/skills/service";

export const instant = false; // per-user page, see layout.tsx

export const generateMetadata = titleIn("Mon profil", "My profile");

/** The agent's profile, once onboarding is done (the layout sends an incomplete profile to /profil first). */
export default async function Page() {
  const user = await requireRole([Role.SALES_PROMOTER], { next: "/app/profil" });
  await connectDb();
  const [profile, skillOptions] = await Promise.all([getOwnProfile(user), listActiveSkills()]);
  return (
    <div className="max-w-6xl">
      <AgentProfile
        skillOptions={skillOptions}
        profile={{
          name: profile.name ?? "",
          email: profile.email ?? "",
          phone: profile.phone ?? "",
          city: profile.city ?? "",
          bio: profile.bio ?? "",
          careerLevel: profile.careerLevel,
          skills: profile.skills,
          stats: profile.stats,
        }}
      />
    </div>
  );
}
