import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { CaptureApp } from "@/components/engagement/capture-app";
import { localeFor } from "@/i18n/locale";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { sessionFor, validId } from "@/lib/engagement/scope";

export const instant = false;
export const metadata = { title: "Saisie assistée" };

/** Assisted capture: a promoter (or the brand) types customers' answers on this device, even with a flaky connection. */
export default async function Page({ params }: PageProps<"/app/engagement/seances/[id]/saisie">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY, Role.SALES_PROMOTER, Role.PROJECT_MANAGER], { next: `/app/engagement/seances/${id}/saisie` });
  if (!validId(id)) notFound();
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "Engagement.capture" });
  await connectDb();
  const access = await sessionFor(user, id, "operate").catch(() => null);
  if (!access) notFound();
  return (
    <div className="mx-auto grid w-full max-w-xl gap-6">
      <PageHeader className="mb-0" title={t("title")} lead={t("lead", { name: access.session.name })} />
      <CaptureApp sessionId={id} accountId={user.id} />
    </div>
  );
}
