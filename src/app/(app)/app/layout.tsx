import { PlanAccount } from '@/components/layouts/offline-account';
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { AppShell } from "@/components/app/app-shell";
import { CaptureAccount } from "@/components/engagement/capture-account";
import { userLocale } from "@/i18n/user-locale";
import { Role } from "@/lib/auth/roles";
import { requireUser } from "@/lib/auth/server";
import { navFor } from "@/lib/nav";
import { createElement } from "react";
import { me } from "@/lib/users/service";
import { connectDb } from "@/lib/db";
import { env } from "@/lib/env";
import { isProfileComplete } from "@/lib/profiles/service";

async function Shell({ children }: { children: React.ReactNode }) {
  const principal = await requireUser({ allowRestricted: true, next: "/app" });
  if (principal.mustChangePassword) redirect("/changer-mot-de-passe");
  // Project managers stay out of the app until an HR manager hires them: /profil shows them where their file stands.
  if (!principal.isHired) redirect("/profil");
  await connectDb();
  // Field agents get in without HR, but only once their profile is filled in (CV import or by hand).
  if (principal.role === Role.SALES_PROMOTER && !(await isProfileComplete(principal.id))) redirect("/profil");
  const profile = await me(principal);
  const items = navFor[principal.role].map(({ key, href, Icon }) => ({ key, href, icon: createElement(Icon) }));
  // By role (Project Manager area: English), or the device's language for the brand and the hypermarket.
  const locale = await userLocale(principal.role);
  const loading = locale === "fr" ? undefined : (await getTranslations({ locale, namespace: "App" }))("loading");
  const shell = (
    <CaptureAccount accountId={principal.id}><PlanAccount accountId={principal.id}><AppShell items={items} user={{ id: principal.id, name: profile.name, role: principal.role, walletAddress: profile.walletAddress }} walletConnectProjectId={env().walletConnectProjectId ?? null}>
      <Suspense fallback={<PageSkeleton label={loading} />}>{children}</Suspense>
    </AppShell></PlanAccount></CaptureAccount>
  );
  if (locale === "fr") return shell;
  // English area (Project Manager, or a brand/hypermarket on an English device): its own catalogue for client
  // components, and `lang` so screen readers switch voice.
  // Server pages under it pass the same locale to getTranslations.
  return (
    <NextIntlClientProvider locale={locale} messages={await getMessages({ locale })}>
      <div lang={locale} className="contents">{shell}</div>
    </NextIntlClientProvider>
  );
}

// Everything under /app depends on the signed-in user, so it cannot be part of a static shell. `instant = false` marks the
// segment as allowed to block (Next docs: instant-navigation, "opting out"); Suspense boundaries still stream the page.
export const instant = false;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="min-h-dvh" aria-hidden="true" />}><Shell>{children}</Shell></Suspense>;
}
