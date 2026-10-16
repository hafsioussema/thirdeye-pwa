import { Hourglass } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { ProfileForm } from "@/components/app/profile-form";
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
  const t = await getTranslations("Auth.pending");
  return (
    <div className="grid w-full max-w-xl gap-6 rounded-lg border border-border bg-card p-6 sm:p-9">
      <span className="grid size-12 place-items-center rounded-pill bg-warning-soft text-warning"><Hourglass className="size-6" aria-hidden="true" /></span>
      <div className="grid gap-2">
        <h1 className="text-3xl font-bold leading-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </div>
      <ProfileForm initial={{ name: profile.name ?? "", phone: profile.phone ?? "", bio: profile.bio ?? "", skills: profile.skills, skillOptions }} />
    </div>
  );
}

export default function Page() {
  return (
    <div className="min-h-dvh p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <header className="mx-auto flex max-w-xl items-center justify-between py-2"><Logo /><ThemeToggle /></header>
      <main id="main" className="grid place-items-center py-6">
        <Suspense fallback={null}><Content /></Suspense>
      </main>
    </div>
  );
}
