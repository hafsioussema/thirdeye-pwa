import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { SpaceMap } from "@/components/landing/space-map";
import { ThemeToggle } from "@/components/theme/theme-toggle";

/** Split layout: brand panel (large screens) + the form card. The panel is decoration, so it is hidden from assistive tech. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("Auth");
  return (
    <div className="grid min-h-dvh gap-3 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:grid-cols-[1.05fr_1fr] lg:p-4">
      <aside data-panel aria-hidden="true" className="relative hidden flex-col justify-between gap-10 overflow-hidden rounded-lg bg-panel p-10 text-panel-foreground lg:sticky lg:top-4 lg:flex lg:h-[calc(100dvh-2rem)]">
        <Logo inverted />
        <div className="grid gap-6">
          <p className="max-w-[18ch] text-[clamp(2rem,3.4vw,3rem)] font-bold leading-[1.08]">{t("brandTitle")}</p>
          <p className="max-w-[40ch] text-lg">{t("brandLead")}</p>
        </div>
        <div className="max-w-md rounded-lg bg-card p-3 text-card-foreground">
          <SpaceMap label="" />
        </div>
      </aside>
      <div className="flex flex-col">
        <header className="flex items-center justify-between gap-3 px-1 py-2">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-pill pe-3 font-medium underline-offset-4 hover:underline">
            <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true" />
            {t("back")}
          </Link>
          <ThemeToggle />
        </header>
        <main id="main" className="grid flex-1 content-center justify-items-center gap-6 py-6">
          <Logo className="lg:hidden" />
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 text-card-foreground sm:p-9">{children}</div>
        </main>
      </div>
    </div>
  );
}
