import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/server";
import { connectDb } from "@/lib/db";
import { listResponses } from "@/lib/engagement/analytics";
import { sessionFor, validId } from "@/lib/engagement/scope";
import { EngagementSurvey } from "@/models/EngagementSurvey";

export const instant = false;
export const metadata = { title: "Réponses" };

/** Raw customer answers, for the brand only. Text is rendered as plain text (React escapes it). */
export default async function Page({ params }: PageProps<"/app/engagement/seances/[id]/reponses">) {
  const { id } = await params;
  const user = await requireRole([Role.COMPANY], { next: `/app/engagement/seances/${id}/reponses` });
  if (!validId(id)) notFound();
  const t = await getTranslations("Engagement.responses");
  const f = await getFormatter();
  await connectDb();
  const access = await sessionFor(user, id, "owner").catch(() => null);
  if (!access) notFound();
  const page = await listResponses(user, id, { limit: 100 });
  const survey = await EngagementSurvey.findById(access.session.surveyId).lean();
  const label = (qid: string) => survey?.questions.find((q) => q.id === qid);
  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6">
      <PageHeader className="mb-0" title={t("title", { name: access.session.name })} lead={t("lead")} />
      {page.items.length === 0 ? <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{t("empty")}</p> : (
        <ul className="grid gap-3">
          {page.items.map((r) => (
            <li key={r.id} className="grid gap-1 rounded-lg border border-border bg-card p-4 text-sm">
              <p className="text-xs text-muted-foreground tabular">{f.dateTime(new Date(r.submittedAt), { dateStyle: "medium", timeStyle: "short" })} · v{r.surveyVersion} · {t(`outcome.${r.couponOutcome}`)}</p>
              {r.answers.map((a) => {
                const q = label(a.questionId);
                const value = a.t ?? (a.n !== undefined ? String(a.n) : (a.c ?? []).map((c) => q?.options.find((o) => o.id === c)?.label ?? c).join(", "));
                return <p key={a.questionId} className="[overflow-wrap:anywhere]"><span className="text-muted-foreground">{q?.prompt ?? a.questionId} : </span>{value}</p>;
              })}
            </li>
          ))}
        </ul>
      )}
      {page.next && <p className="text-sm text-muted-foreground">{t("more")}</p>}
    </div>
  );
}
