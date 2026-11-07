"use client";

import { Bot, Plus, RefreshCw, Send, Sparkles, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { OwnerAiInterview } from "@/lib/ai-interviews/schemas";

const CRITERIA = ["relevance", "skills", "examples", "clarity", "motivation"] as const;

/** Next to the application's status, visible without opening the card: where the AI video interview stands. */
export function AiInterviewBadge({ interview }: { interview: OwnerAiInterview }) {
  const t = useTranslations("aiInterview.panel.badge");
  const a = interview.analysis;
  const icon = <Bot className="size-3.5" />;
  if (interview.status === "ANALYZED") {
    if (a?.incomplete) return <Badge tone="warning" icon={icon}>{t("incomplete")}</Badge>;
    return <Badge tone="success" icon={icon}>{t("done", { score: a?.overall ?? 0 })}</Badge>;
  }
  const tone = interview.status === "EXPIRED" ? "neutral" : "info";
  return <Badge tone={tone} icon={icon}>{t(interview.status)}</Badge>;
}

/**
 * On an application, for the project manager who owns the offer: prepare the video interview (the AI drafts the
 * questions, the project manager reads, edits, adds or removes them), send it, follow it, then read the analysis and
 * watch each answer. The AI helps; the project manager decides.
 */
export function AiInterviewPanel({
  applicationId,
  applicationStatus,
  interview,
  onChanged,
}: {
  applicationId: string;
  applicationStatus: string;
  interview: OwnerAiInterview | null;
  onChanged: () => void;
}) {
  const t = useTranslations("aiInterview.panel");
  const locale = useLocale();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const undecided = applicationStatus === "APPLIED" || applicationStatus === "SHORTLISTED";

  // The draft the project manager edits before sending; null while nothing is being prepared.
  const [draft, setDraft] = React.useState<string[] | null>(null);
  const [draftSource, setDraftSource] = React.useState<"AI" | "RULES">("AI");

  async function prepare() {
    setBusy(true);
    setError(null);
    const r = await api<{ questions: string[]; source: "AI" | "RULES" }>("/api/ai-interviews/questions", { method: "POST", body: { applicationId } });
    setBusy(false);
    if (!r.ok || !r.data) return setError(r.status === 409 ? t("errors.already") : t("errors.invite"));
    setDraft(r.data.questions);
    setDraftSource(r.data.source);
  }

  async function send() {
    const questions = (draft ?? []).map((q) => q.trim());
    if (questions.some((q) => q.length < 10)) return setError(t("errors.tooShort"));
    setBusy(true);
    setError(null);
    const r = await api("/api/ai-interviews", { method: "POST", body: { applicationId, questions } });
    setBusy(false);
    if (!r.ok) return setError(r.status === 409 ? t("errors.already") : t("errors.invite"));
    setDraft(null);
    onChanged();
  }

  async function reanalyze() {
    setBusy(true);
    setError(null);
    const r = await api(`/api/ai-interviews/${interview!.id}/reanalyze`, { method: "POST" });
    setBusy(false);
    if (!r.ok) return setError(t("errors.rerun"));
    onChanged();
  }

  const editQuestion = (i: number, text: string) => setDraft((d) => d && d.map((q, j) => (j === i ? text : q)));

  const date = (iso: string) => new Date(iso).toLocaleString(locale === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  if (!interview || interview.status === "EXPIRED") {
    if (!undecided) return null;
    return (
      <div className="grid gap-3 rounded-md border border-dashed border-input p-4">
        {interview && <p className="text-sm text-muted-foreground">{t("expired")}</p>}
        {!draft && <p className="text-sm text-muted-foreground">{t("inviteHint")}</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {!draft ? (
          <Button variant="outline" disabled={busy} onClick={prepare} className="justify-self-start"><Bot />{busy ? t("inviting") : t("invite")}</Button>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{t("reviewTitle")}</p>
              {draftSource === "RULES" && <Badge tone="warning">{t("bankQuestions")}</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">{t("reviewHint")}</p>
            {draft.map((q, i) => (
              <div key={i} className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={`aiq-${applicationId}-${i}`} className="text-sm font-medium">{t("question", { n: i + 1 })}</label>
                  {draft.length > 1 && (
                    <Button variant="ghost" size="icon" onClick={() => setDraft(draft.filter((_, j) => j !== i))} aria-label={t("removeQuestion", { n: i + 1 })}><Trash2 /></Button>
                  )}
                </div>
                <textarea
                  id={`aiq-${applicationId}-${i}`}
                  rows={2}
                  maxLength={300}
                  value={q}
                  onChange={(e) => editQuestion(i, e.target.value)}
                  className="w-full rounded-sm border border-input bg-card px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {draft.length < 6 && <Button variant="outline" size="sm" onClick={() => setDraft([...draft, ""])}><Plus />{t("addQuestion")}</Button>}
              <Button variant="outline" size="sm" disabled={busy} onClick={prepare}><RefreshCw />{t("rewrite")}</Button>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border pt-3">
              <Button variant="ghost" disabled={busy} onClick={() => { setDraft(null); setError(null); }}>{t("cancel")}</Button>
              <Button disabled={busy} onClick={send}><Send />{busy ? t("sending") : t("send")}</Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (interview.status !== "ANALYZED") {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-info bg-info-soft/40 p-4 text-sm">
        <Bot className="size-5 text-info" aria-hidden="true" />
        <span className="font-semibold">{t(`status.${interview.status}`)}</span>
        <span className="text-muted-foreground">{t("progress", { answered: interview.answered, total: interview.questionCount, date: date(interview.expiresAt) })}</span>
      </div>
    );
  }

  const a = interview.analysis!;
  return (
    <section className="grid gap-4 rounded-md border border-info p-4" aria-label={t("resultsTitle")}>
      <div className="flex flex-wrap items-center gap-3">
        <Sparkles className="size-5 text-info" aria-hidden="true" />
        <h4 className="font-semibold">{t("resultsTitle")}</h4>
        {a.incomplete ? (
          <Badge tone="warning">{t("incomplete")}</Badge>
        ) : (
          <>
            <span className="rounded-md bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">{a.overall}/100</span>
            {a.source === "RULES" && <Badge tone="warning">{t("rulesOnly")}</Badge>}
          </>
        )}
      </div>
      {a.summary && <p className="text-sm">{a.summary}</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {(a.incomplete || a.source === "RULES") && (
        <Button variant="outline" size="sm" disabled={busy} onClick={reanalyze} className="justify-self-start"><RefreshCw />{busy ? t("rerunning") : t("rerun")}</Button>
      )}

      {!a.incomplete && (
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {CRITERIA.map((c) => (
            <div key={c} className="rounded-md bg-muted p-2 text-center">
              <dt className="text-xs text-muted-foreground">{t(`criteria.${c}`)}</dt>
              <dd className="font-semibold">{a.criteria[c]}/5</dd>
            </div>
          ))}
        </dl>
      )}

      {[["strengths", a.strengths], ["concerns", a.concerns], ["followUps", a.followUps]].map(([key, list]) =>
        (list as string[]).length ? (
          <div key={key as string} className="grid gap-1 text-sm">
            <p className="font-semibold">{t(key as "strengths" | "concerns" | "followUps")}</p>
            <ul className="list-disc ps-5">{(list as string[]).map((s, i) => <li key={i}>{s}</li>)}</ul>
          </div>
        ) : null,
      )}

      <div className="grid gap-3">
        {interview.questions.map((q) => {
          const score = a.perQuestion.find((p) => p.index === q.index);
          return (
            <details key={q.index} className="rounded-md border border-border p-3">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
                <span>{t("question", { n: q.index + 1 })} : {q.text}</span>
                {!a.incomplete && score?.score !== undefined && <span className="shrink-0 rounded-md bg-muted px-2 py-1 font-semibold">{score.score}/5</span>}
              </summary>
              <div className="mt-3 grid gap-2 text-sm">
                {q.hasMedia &&
                  (q.mediaType?.startsWith("video/") ? (
                    <video controls playsInline preload="metadata" src={`/api/ai-interviews/${interview.id}/answers/${q.index}/media`} className="aspect-[4/3] w-full max-w-md rounded-md bg-muted" />
                  ) : (
                    <audio controls preload="none" src={`/api/ai-interviews/${interview.id}/answers/${q.index}/media`} className="w-full" />
                  ))}
                <p className="whitespace-pre-wrap rounded-md bg-muted p-3">{q.transcript?.trim() || (!q.hasMedia ? t("noAnswer") : q.transcriptSource === "FAILED" ? t("transcriptFailed") : t("noSpeech"))}</p>
                {score?.comment && <p className="text-muted-foreground">{score.comment}</p>}
              </div>
            </details>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t("disclaimer")}</p>
    </section>
  );
}
