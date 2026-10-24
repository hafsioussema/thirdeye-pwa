import { ArrowRight, MapPin, Ruler, Star } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Stand } from "@/lib/campaigns/emna-integrations";
import { formatTnd } from "./format";

/** The stand's ratings and prices as short lines; shared by the card and the stand page. */
export function useStandFacts(stand: Stand) {
  const t = useTranslations("Campaigns.stands");
  const rating = stand.rating === null ? t("notRated") : t("rating", { rating: stand.rating.toLocaleString("fr-FR") });
  const prices = [
    stand.prices.perDay !== null && t("perDay", { price: formatTnd(stand.prices.perDay) }),
    stand.prices.perWeek !== null && t("perWeek", { price: formatTnd(stand.prices.perWeek) }),
    stand.prices.perCampaign !== null && t("perCampaign", { price: formatTnd(stand.prices.perCampaign) }),
  ].filter((p): p is string => Boolean(p));
  return { rating, prices, surface: t("surface", { surface: stand.surfaceM2.toLocaleString("fr-FR") }) };
}

/** One stand in the search results. */
export function StandCard({ stand: s, href }: { stand: Stand & { estimate: number | null }; href: string }) {
  const t = useTranslations("Campaigns.stands");
  const facts = useStandFacts(s);
  return (
    <Card className="grid content-between gap-3 p-4">
      <div className="grid gap-1">
        <h3 className="font-semibold [overflow-wrap:anywhere]">{s.name}</h3>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" />{s.storeName} · {s.city}</p>
      </div>
      <ul className="grid gap-1 text-sm">
        <li className="flex items-center gap-1.5"><Ruler className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{facts.surface}</li>
        <li className="flex items-center gap-1.5"><Star className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{facts.rating}</li>
        {facts.prices.map((p) => <li key={p} className="tabular">{p}</li>)}
      </ul>
      {s.estimate !== null && <p className="tabular font-semibold">{t("estimate", { price: formatTnd(s.estimate) })}</p>}
      <Button asChild variant="outline" size="sm" className="justify-self-start">
        <Link href={href}>{t("see")}<span className="sr-only">: {s.name}</span><ArrowRight className="rtl:rotate-180" /></Link>
      </Button>
    </Card>
  );
}
