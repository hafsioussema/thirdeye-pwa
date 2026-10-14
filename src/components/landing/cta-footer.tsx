import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";

export async function FinalCta() {
  const t = await getTranslations("Landing.cta");
  return (
    <section aria-labelledby="cta-title" data-panel className="rounded-lg bg-panel px-5 py-14 text-panel-foreground sm:px-10 sm:py-20">
      <div className="mx-auto grid max-w-2xl justify-items-center gap-5 text-center">
        <h2 id="cta-title" className="text-[clamp(1.75rem,4.5vw,3rem)] font-bold leading-tight">{t("title")}</h2>
        <p className="max-w-[48ch] text-lg">{t("lead")}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <Button asChild variant="pop" size="lg" className="ps-7 pe-2">
            <Link href="/inscription">{t("primary")}<span aria-hidden="true" className="ms-1 grid size-9 place-items-center rounded-pill bg-pop-foreground text-pop"><ArrowRight className="size-5 rtl:rotate-180" /></span></Link>
          </Button>
          <Button asChild variant="link" size="lg" className="text-panel-foreground hover:text-panel-foreground/80">
            <Link href="/connexion">{t("secondary")}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

async function Year() {
  "use cache"; // a value that changes once a year: prerender it instead of reading the clock per request
  return <>{new Date().getFullYear()}</>;
}

export async function SiteFooter() {
  const t = await getTranslations("Landing.footer");
  const b = await getTranslations("Brand");
  const link = "inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline";
  return (
    <footer className="grid gap-x-8 gap-y-6 px-2 pb-6 pt-10 sm:grid-cols-[1fr_auto] sm:items-end">
      <div className="grid gap-2">
        <Logo />
        <p className="max-w-[34ch] text-muted-foreground">{b("tagline")}</p>
      </div>
      <div className="grid gap-3 sm:justify-items-end">
        <nav aria-label={t("account")} className="flex flex-wrap gap-x-6">
          <Link className={link} href="/connexion">{t("login")}</Link>
          <Link className={link} href="/inscription">{t("register")}</Link>
        </nav>
        <ThemeToggle />
      </div>
      <p className="border-t border-border pt-5 text-sm text-muted-foreground sm:col-span-2">© <Year /> ThirdEye. {t("rights")}</p>
    </footer>
  );
}
