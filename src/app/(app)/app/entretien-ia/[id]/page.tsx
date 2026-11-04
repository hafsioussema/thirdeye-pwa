import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { AiInterviewRoom } from "@/components/ai-interviews/ai-interview-room";
import { getMine } from "@/lib/ai-interviews/service";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { HttpError } from "@/lib/http/errors";
import { localeFor } from "@/i18n/locale";

export const instant = false; // per-user page, see layout.tsx

export const metadata = { title: "Entretien vidéo" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireRole([Role.SALES_PROMOTER], { next: `/app/entretien-ia/${id}` });
  const t = await getTranslations({ locale: localeFor(user.role), namespace: "aiInterview.room" });
  await connectDb();
  const interview = await getMine(user, id).catch((e) => {
    if (e instanceof HttpError && e.status === 404) notFound();
    throw e;
  });
  return (
    <div className="max-w-6xl">
      <PageHeader title={t("title")} lead={t("lead")} />
      <AiInterviewRoom interview={interview} />
    </div>
  );
}
