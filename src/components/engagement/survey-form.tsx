"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RATING_MAX } from "@/lib/engagement/constants";
import { imageUrl, type Question, type RawAnswers, visibleQuestionIds } from "@/lib/engagement/survey-schema";
import { cn } from "@/lib/utils";
import { ErrorText } from "./ui";

export type FormSurvey = { title: string; description: string; locale: string; questions: Question[] };

const choiceClass = "flex min-h-11 cursor-pointer items-center gap-3 rounded-sm border border-input bg-card px-4 py-2 has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";

/**
 * The survey as a customer (or the brand, in preview) sees it. The authored content (title, questions) keeps the survey's
 * own language and direction; the surrounding interface text comes from the message catalogue. Everything typed is plain
 * text: React escapes it, nothing is ever rendered as HTML.
 */
export function SurveyForm({ survey, onSubmit, preview = false, busy = false, error, resolveImage }: { survey: FormSurvey; onSubmit?: (answers: RawAnswers) => void; preview?: boolean; busy?: boolean; error?: string | null; resolveImage?: (key: string) => string | undefined }) {
  const t = useTranslations("Engagement.form");
  const [answers, setAnswers] = React.useState<RawAnswers>({});
  const [missing, setMissing] = React.useState<string[]>([]);
  const shown = React.useMemo(() => visibleQuestionIds(survey.questions, answers), [survey.questions, answers]);
  const set = (id: string, v: number | string | string[] | undefined) =>
    setAnswers((a) => {
      const next = { ...a };
      if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0)) delete next[id];
      else next[id] = v;
      // an answer to a question that just disappeared must not be sent
      const visible = visibleQuestionIds(survey.questions, next);
      for (const k of Object.keys(next)) if (!visible.has(k)) delete next[k];
      return next;
    });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const gaps = survey.questions.filter((q) => q.required && shown.has(q.id) && answers[q.id] === undefined).map((q) => q.id);
    setMissing(gaps);
    if (gaps.length) return document.getElementById(`q-${gaps[0]}`)?.focus();
    onSubmit?.(answers);
  }

  return (
    <form onSubmit={submit} noValidate lang={survey.locale} dir={survey.locale === "ar" ? "rtl" : "ltr"} className="grid min-w-0 gap-6">
      <div className="grid gap-1">
        <h2 className="text-2xl font-bold [overflow-wrap:anywhere]">{survey.title}</h2>
        {survey.description && <p className="text-muted-foreground [overflow-wrap:anywhere]">{survey.description}</p>}
      </div>

      {survey.questions.filter((q) => shown.has(q.id)).map((q) => {
        const err = missing.includes(q.id);
        const describedBy = err ? `q-${q.id}-err` : undefined;
        return (
          <fieldset key={q.id} disabled={busy} className="grid min-w-0 gap-3 border-0 p-0" aria-describedby={describedBy}>
            <legend className="mb-1 text-base font-semibold [overflow-wrap:anywhere]">
              {q.prompt}
              {!q.required && <span className="ms-2 text-sm font-normal text-muted-foreground">{t("optional")}</span>}
            </legend>

            {q.image && (
              // The picture is a question's own illustration; `alt` is mandatory in the builder. Loaded from our own public route
              // (or, on the offline capture screen, from the copy saved on the phone).
              // eslint-disable-next-line @next/next/no-img-element
              <img src={resolveImage?.(q.image.key) ?? imageUrl(q.image.key)} alt={q.image.alt} loading="lazy" decoding="async" className="max-h-72 w-full rounded-md border border-border bg-muted object-contain" />
            )}

            {q.type === "rating" && (
              <div role="radiogroup" aria-label={q.prompt} className="grid grid-cols-5 gap-1 sm:gap-2">
                {Array.from({ length: RATING_MAX }, (_, i) => i + 1).map((n) => (
                  <label key={n} className={cn(choiceClass, "justify-center px-0 text-lg font-semibold")}>
                    <input id={n === 1 ? `q-${q.id}` : undefined} type="radio" name={q.id} value={n} checked={answers[q.id] === n} onChange={() => set(q.id, n)} className="sr-only" />
                    <span aria-hidden="true">{n}</span>
                    <span className="sr-only">{t("ratingOption", { n, max: RATING_MAX })}</span>
                  </label>
                ))}
              </div>
            )}

            {q.type === "single" && (
              <div className="grid gap-2">
                {q.options.map((o, i) => (
                  <label key={o.id} className={choiceClass}>
                    <input id={i === 0 ? `q-${q.id}` : undefined} type="radio" name={q.id} value={o.id} checked={answers[q.id] === o.id} onChange={() => set(q.id, o.id)} className="size-5 accent-primary" />
                    <span className="[overflow-wrap:anywhere]">{o.label}</span>
                  </label>
                ))}
              </div>
            )}

            {q.type === "multiple" && (
              <div className="grid gap-2">
                {q.maxSelect && <p className="text-sm text-muted-foreground">{t("maxSelect", { n: q.maxSelect })}</p>}
                {q.options.map((o, i) => {
                  const chosen = (answers[q.id] as string[] | undefined) ?? [];
                  const on = chosen.includes(o.id);
                  const full = !on && q.maxSelect !== undefined && chosen.length >= q.maxSelect;
                  return (
                    <label key={o.id} className={cn(choiceClass, full && "cursor-not-allowed opacity-50")}>
                      <input id={i === 0 ? `q-${q.id}` : undefined} type="checkbox" checked={on} disabled={full} onChange={() => set(q.id, on ? chosen.filter((x) => x !== o.id) : [...chosen, o.id])} className="size-5 accent-primary" />
                      <span className="[overflow-wrap:anywhere]">{o.label}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {q.type === "text" && (
              <div className="grid gap-1">
                <Label htmlFor={`q-${q.id}`} className="sr-only">{q.prompt}</Label>
                <textarea
                  id={`q-${q.id}`}
                  rows={3}
                  maxLength={q.maxLength ?? 500}
                  value={(answers[q.id] as string | undefined) ?? ""}
                  onChange={(e) => set(q.id, e.target.value)}
                  className="min-h-24 w-full rounded-sm border border-input bg-card p-3 text-base"
                />
                <p className="text-end text-xs text-muted-foreground tabular">{((answers[q.id] as string | undefined) ?? "").length}/{q.maxLength ?? 500}</p>
              </div>
            )}
            {err && <p id={`q-${q.id}-err`} role="alert" className="text-sm font-medium text-danger">{t("required")}</p>}
          </fieldset>
        );
      })}

      <ErrorText>{error}</ErrorText>
      {onSubmit && <Button type="submit" size="lg" disabled={busy || preview} aria-busy={busy}>{busy ? t("sending") : t("submit")}</Button>}
      {preview && <p className="text-sm text-muted-foreground">{t("previewNote")}</p>}
    </form>
  );
}
