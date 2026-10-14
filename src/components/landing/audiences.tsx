import { ArrowUpRight, Check, CircleCheck, Megaphone, Radio, Smartphone, Store } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CampaignCard } from "@/components/app/campaign-card";
import { campaigns } from "@/lib/sample";
import { cn } from "@/lib/utils";

const cards = {
  brands: { Icon: Megaphone, tone: "bg-pop text-pop-foreground border-transparent", layout: "lg:col-span-7 lg:row-span-2" },
  stores: { Icon: Store, tone: "bg-muted text-foreground border-border", layout: "lg:col-span-5" },
  field: { Icon: Smartphone, tone: "bg-panel text-panel-foreground border-transparent", layout: "lg:col-span-5" },
} as const;

type Key = keyof typeof cards;

/** Bento with three different grounds: the buyer (brands) is the one accent-filled cell. The audience name is the heading, no label above it. */
export async function Audiences() {
  const t = await getTranslations("Landing.audiences");
  const st = await getTranslations("App.dash.statuses");
  const order: Key[] = ["brands", "stores", "field"];
  const [live, done] = [campaigns[0], campaigns[2]];
  return (
    <section id="audiences" aria-labelledby="aud-title" className="scroll-mt-6 py-14 sm:py-20">
      <div className="grid gap-2">
        <h2 id="aud-title" className="max-w-[20ch] text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-tight">{t("title")}</h2>
        <p className="max-w-[48ch] text-lg text-muted-foreground">{t("lead")}</p>
      </div>
      <ul className="mt-10 grid gap-4 lg:grid-cols-12">
        {order.map((key) => {
          const { Icon, tone, layout } = cards[key];
          const items = t.raw(`${key}.items`) as string[];
          const isBrands = key === "brands";
          return (
            <li key={key} data-panel={key === "field" ? "" : undefined} className={cn("flex flex-col justify-between gap-8 rounded-lg border p-6 sm:p-8", tone, layout)}>
              <div className="grid gap-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="flex items-center gap-3 text-2xl font-bold leading-tight">
                    <Icon className="size-6 shrink-0" aria-hidden="true" />
                    {t(`${key}.tag`)}
                  </h3>
                  <Link
                    href="/inscription"
                    aria-label={`${t("go")} : ${t(`${key}.tag`)}`}
                    className="grid size-11 shrink-0 place-items-center rounded-pill border border-current transition-transform duration-[var(--dur-base)] hover:-translate-y-0.5"
                  >
                    <ArrowUpRight className="size-5 rtl:-scale-x-100" aria-hidden="true" />
                  </Link>
                </div>
                <p className={cn("max-w-[24ch] font-semibold leading-tight", isBrands ? "text-[clamp(1.5rem,3vw,2.25rem)]" : "text-xl")}>{t(`${key}.title`)}</p>
                <ul className="grid gap-3">
                  {items.map((item) => (
                    <li key={item} className="flex gap-3 leading-6">
                      <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {isBrands && (
                <div className="grid gap-3 sm:grid-cols-2" aria-label={t("brands.figureLabel")} role="group">
                  <CampaignCard name={live.name} meta={`${live.store} · ${live.from} - ${live.to}`} budget={live.budget} statusLabel={st("live")} tone="success" icon={<Radio />} />
                  <CampaignCard name={done.name} meta={`${done.store} · ${done.from} - ${done.to}`} budget={done.budget} statusLabel={st("done")} tone="neutral" icon={<CircleCheck />} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
