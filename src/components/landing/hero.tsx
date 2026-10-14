import { ArrowRight, CalendarCheck } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "./site-header";
import { SpaceMap } from "./space-map";

export async function Hero() {
  const t = await getTranslations("Landing.hero");
  return (
    <section data-panel className="relative rounded-lg bg-panel p-4 text-panel-foreground sm:p-6 lg:p-8">
      <SiteHeader />
      <div className="grid items-center gap-10 pb-6 pt-10 sm:pt-14 lg:grid-cols-[1.15fr_1fr] lg:gap-12 lg:pb-12 lg:pt-16">
        <div className="grid justify-items-start gap-6">
          <h1 className="text-[clamp(2rem,4.6vw,3.5rem)] font-bold leading-[1.06]">{t("title")}</h1>
          <p className="max-w-[46ch] text-lg leading-7">{t("lead")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild variant="pop" size="lg" className="group ps-7 pe-2">
              <Link href="/inscription">
                {t("cta")}
                <span aria-hidden="true" className="ms-1 grid size-9 place-items-center rounded-pill bg-pop-foreground text-pop transition-transform duration-[var(--dur-base)] group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5"><ArrowRight className="size-5 rtl:rotate-180" /></span>
              </Link>
            </Button>
            <Button asChild variant="link" size="lg" className="text-panel-foreground hover:text-panel-foreground/80">
              <a href="#fonctionnement">{t("ctaSecondary")}</a>
            </Button>
          </div>
        </div>

        <figure className="relative pb-2 sm:pb-10">
          <div className="rounded-lg bg-card p-3 text-card-foreground sm:p-4">
            <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm text-muted-foreground">
              <li className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-[4px] border border-input bg-card" />{t("legendFree")}</li>
              <li className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-[4px] border border-input bg-muted" />{t("legendBooked")}</li>
              <li className="flex items-center gap-2"><span aria-hidden="true" className="size-3 rounded-[4px] bg-pop" />{t("legendChosen")}</li>
            </ul>
            <SpaceMap label={t("mapLabel")} />
          </div>
          <div className="settle mt-3 grid gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-float)] sm:absolute sm:-bottom-0 sm:-start-8 sm:mt-0 sm:w-72">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">{t("selected")}</p>
              <Badge tone="success" icon={<CalendarCheck />}>{t("available")}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{t("selectedMeta")}</p>
            <p className="flex items-baseline gap-2"><span className="tabular text-2xl font-bold">2 450 TND</span><span className="text-sm text-muted-foreground">{t("perWeek")}</span></p>
            <Button variant="pop" size="sm" tabIndex={-1}>{t("book")}</Button>
          </div>
          <figcaption className="mt-3 text-sm sm:absolute sm:-bottom-1 sm:end-0">{t("example")}</figcaption>
        </figure>
      </div>
    </section>
  );
}
