import { ArrowLeft, ExternalLink, MapPin, Ruler, Star } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { BookStandForm } from "@/components/campaigns/book-stand-form";
import { formatTnd } from "@/components/campaigns/format";
import { useStandFacts } from "@/components/campaigns/stand-card";
import { View3dButton } from "@/components/campaigns/view-3d-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import type { Stand } from "@/lib/campaigns/emna-integrations";
import { getBudget } from "@/lib/campaigns/expenses";
import { standForCampaign } from "@/lib/campaigns/spaces";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Fiche du stand" };

function Facts({ stand }: { stand: Stand }) {
  const facts = useStandFacts(stand);
  return (
    <ul className="grid gap-1.5">
      <li className="flex items-center gap-1.5"><Ruler className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{facts.surface}</li>
      <li className="flex items-center gap-1.5"><Star className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{facts.rating}</li>
    </ul>
  );
}

/** BF-14: one stand seen from the campaign, and the booking request (BF-15) when it can be booked. */
export default async function Page({ params }: PageProps<"/app/campagnes/[id]/stands/[standId]">) {
  const { id, standId: rawStandId } = await params;
  const standId = decodeURIComponent(rawStandId);
  const user = await requireRole([Role.COMPANY], { next: `/app/campagnes/${id}/stands/${rawStandId}` });
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const t = await getTranslations("Campaigns");
  await connectDb();
  const [detail, budget] = await Promise.all([standForCampaign(user, id, standId), getBudget(user, id)]).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const { stand: s, period } = detail;
  const type = t(`types.${budget.campaign.type}`);
  const price = (v: number | null) => (v === null ? t("stands.noOffer") : formatTnd(v));
  const map = `https://www.openstreetmap.org/?mlat=${s.location.lat}&mlon=${s.location.lng}#map=18/${s.location.lat}/${s.location.lng}`;

  return (
    <div className="grid max-w-4xl gap-6">
      <Link href={`/app/campagnes/${id}/stands`} className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline">
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden="true" />{t("stands.titleFor", { name: budget.campaign.name })}
      </Link>

      <PageHeader className="mb-0" title={s.name} lead={`${s.storeName} · ${s.city}`} action={<View3dButton url={s.view3dUrl} standName={s.name} />} />
      {detail.sample && <Badge tone="info" className="justify-self-start">{t("stands.sample")}</Badge>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="grid content-start gap-4 p-4 sm:p-6">
          <h2 className="text-xl font-semibold">{t("stands.detailTitle")}</h2>
          <dl className="grid gap-3 text-sm">
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t("stands.store")}</dt>
              <dd className="font-medium">{s.storeName}</dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t("stands.location")}</dt>
              <dd className="grid gap-1">
                <span className="flex items-center gap-1.5"><MapPin className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{s.city}</span>
                <a href={map} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 justify-self-start font-medium text-primary underline underline-offset-4">
                  {t("stands.map")}<ExternalLink className="size-4" aria-hidden="true" />
                </a>
              </dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t("stands.features")}</dt>
              <dd><Facts stand={s} /></dd>
            </div>
            <div className="grid gap-0.5">
              <dt className="text-muted-foreground">{t("stands.allowed")}</dt>
              <dd>{s.allowedTypes.map((a) => t(`types.${a}`)).join(", ")}</dd>
            </div>
          </dl>
          <div className="grid gap-2">
            <h3 className="font-semibold">{t("stands.prices")}</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">{t("stands.priceDay")}</dt><dd className="tabular text-end">{price(s.prices.perDay)}</dd>
              <dt className="text-muted-foreground">{t("stands.priceWeek")}</dt><dd className="tabular text-end">{price(s.prices.perWeek)}</dd>
              <dt className="text-muted-foreground">{t("stands.priceCampaign")}</dt><dd className="tabular text-end">{price(s.prices.perCampaign)}</dd>
            </dl>
          </div>
        </Card>

        <Card className="grid content-start gap-3 p-4 sm:p-6">
          {!period ? (
            <p>{t("stands.lockedNote")}</p>
          ) : !detail.typeAllowed ? (
            <p>{t("stands.typeRefused", { type })}</p>
          ) : (
            <>
              {!detail.available && <p className="rounded-sm border border-warning bg-warning-soft px-4 py-3 text-sm text-warning">{t("stands.unavailable")}</p>}
              <BookStandForm campaignId={id} stand={s} period={period} remaining={budget.remaining} />
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
