import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { userLocale } from "@/i18n/user-locale";
import { PageHeader } from "@/components/app/page-header";
import { formatTnd } from "@/components/campaigns/format";
import { SimulatedPayment } from "@/components/campaigns/simulated-payment";
import { Card } from "@/components/ui/card";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { mockCheckoutView } from "@/lib/campaigns/online-payment";
import { connectDb } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/http/errors";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Paiement simulé" };

/**
 * PSP_MODE=mock only (never in production): stands in for Konnect's payment page, so the online payment can be shown
 * and tested without a Konnect account. The answer goes through the same path as a real payment.
 */
export default async function Page({ searchParams }: PageProps<"/app/paiements/simulation">) {
  const user = await requireRole([Role.COMPANY], { next: "/app/paiements" });
  if (!env().pspMock) notFound();
  const sp = await searchParams;
  const id = typeof sp.checkout === "string" ? sp.checkout : "";
  await connectDb();
  const c = await mockCheckoutView(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  const t = await getTranslations({ locale: await userLocale(user.role), namespace: "Campaigns.invoices.simulation" });

  return (
    <div className="mx-auto grid w-full max-w-md gap-4">
      <p role="note" className="flex items-start gap-2 rounded-sm border border-warning bg-warning-soft px-4 py-3 text-sm font-medium text-warning">
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t("banner")}
      </p>
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      <Card className="grid gap-4 p-4 sm:p-6">
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("invoice")}</dt><dd className="font-medium tabular-nums">{c.number}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("stand")}</dt><dd className="text-end [overflow-wrap:anywhere]">{c.standName} · {c.storeName}</dd></div>
          <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3"><dt className="text-muted-foreground">{t("amount")}</dt><dd className="text-2xl font-bold tabular-nums">{formatTnd(c.amount)}</dd></div>
        </dl>
        {c.status !== "open" || c.expired ? (
          <p className="text-sm text-muted-foreground">{c.status === "paid" ? t("alreadyPaid") : t("expired")}</p>
        ) : (
          <SimulatedPayment checkoutId={c.id} />
        )}
        <Link href="/app/paiements" className="inline-flex min-h-11 items-center justify-self-start text-sm font-medium text-primary underline underline-offset-4">{t("back")}</Link>
      </Card>
    </div>
  );
}
