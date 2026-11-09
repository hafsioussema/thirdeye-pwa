"use client";

import { ArrowDown, ArrowUp, Copy, Eye, Pencil, Plus, Save, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { LIMITS, QUESTION_TYPES, RATING_MAX, type QuestionType, type SurveyLocale, SURVEY_LOCALES } from "@/lib/engagement/constants";
import { type Question, surveyIssues } from "@/lib/engagement/survey-schema";
import type { SurveyView } from "@/lib/engagement/surveys";
import { QuestionImage } from "./question-image";
import { SurveyForm } from "./survey-form";
import { ErrorText, StatusBadge, useApiError } from "./ui";

const selectClass = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";
const uid = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

/** A new, empty question (the prompt is filled in by the user; publishing refuses an empty one). */
const blank = (type: QuestionType): Question => ({
  id: uid("q"),
  type,
  prompt: "",
  required: false,
  options: type === "single" || type === "multiple" ? [{ id: uid("o"), label: "" }, { id: uid("o"), label: "" }] : [],
});

type Campaign = { id: string; name: string };

/**
 * Builds a survey. A draft is edited and saved in place; a published version is shown read-only (preview) and the only
 * way to change it is "new version", which creates the next draft. The structure is checked live with the same function
 * the server runs before publishing.
 */
export function SurveyBuilder({ survey, campaigns, versions }: { survey: SurveyView | null; campaigns: Campaign[]; versions?: { id: string; version: number; status: string }[] }) {
  const t = useTranslations("Engagement");
  const tb = useTranslations("Engagement.builder");
  const apiError = useApiError();
  const router = useRouter();
  const locked = survey !== null && survey.status !== "draft";
  const [title, setTitle] = React.useState(survey?.title ?? "");
  const [description, setDescription] = React.useState(survey?.description ?? "");
  const [locale, setLocale] = React.useState<SurveyLocale>(survey?.locale ?? "fr");
  const [campaignId, setCampaignId] = React.useState(survey?.campaignId ?? "");
  const [questions, setQuestions] = React.useState<Question[]>(survey?.questions ?? [blank("rating")]);
  const [tab, setTab] = React.useState<"edit" | "preview">(locked ? "preview" : "edit");
  const [busy, setBusy] = React.useState<null | "save" | "publish" | "revise">(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [pendingImages, setPendingImages] = React.useState(0);
  const uploading = pendingImages > 0;
  const imageBusyChanged = (pending: boolean) => setPendingImages((n) => n + (pending ? 1 : -1));

  const issues = React.useMemo(() => surveyIssues(questions), [questions]);
  const emptyPrompts = questions.some((q) => !q.prompt.trim() || q.options.some((o) => !o.label.trim()) || (q.image && !q.image.alt.trim()));
  const update = (i: number, patch: Partial<Question>) => { setSaved(false); setQuestions((qs) => qs.map((q, k) => (k === i ? { ...q, ...patch } : q))); };
  const move = (i: number, d: -1 | 1) => { setSaved(false); setQuestions((qs) => { const n = [...qs]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; }); };
  const remove = (i: number) => { setSaved(false); setQuestions((qs) => qs.filter((q, k) => k !== i).map((q) => (q.showIf?.questionId === qs[i].id ? { ...q, showIf: undefined } : q))); };

  const payload = () => ({ title: title.trim(), description: description.trim(), locale, campaignId: campaignId || null, questions });

  async function save(): Promise<string | null> {
    if (uploading) return null;
    setBusy("save"); setError(null);
    const r = survey ? await api<SurveyView>(`/api/engagement/surveys/${survey.id}`, { method: "PATCH", body: payload() }) : await api<SurveyView>("/api/engagement/surveys", { method: "POST", body: payload() });
    setBusy(null);
    if (!r.ok) { setError(apiError(r)); return null; }
    setSaved(true);
    if (!survey) router.replace(`/app/engagement/enquetes/${r.data.id}`);
    else router.refresh();
    return r.data.id;
  }

  async function publish() {
    const id = await save();
    if (!id) return;
    setBusy("publish");
    const r = await api(`/api/engagement/surveys/${id}/publish`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return setError(apiError(r));
    router.replace(`/app/engagement/enquetes/${id}`);
    router.refresh();
  }

  async function act(path: string, then: (data: { id: string }) => void, key: "revise" | "save" = "revise") {
    setBusy(key); setError(null);
    const r = await api<{ id: string }>(`/api/engagement/surveys/${survey!.id}/${path}`, { method: "POST" });
    setBusy(null);
    if (!r.ok) return setError(apiError(r));
    then(r.data);
  }

  const previewSurvey = { title: title || tb("untitled"), description, locale, questions };

  return (
    <div className="grid gap-6">
      {survey && (
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge kind="survey" status={survey.status} />
          <span className="text-sm text-muted-foreground">{tb("version", { n: survey.version })}</span>
          {versions && versions.length > 1 && (
            <nav aria-label={tb("versions")} className="flex flex-wrap gap-2">
              {versions.map((v) => (
                <a key={v.id} href={`/app/engagement/enquetes/${v.id}`} aria-current={v.id === survey.id ? "page" : undefined} className="inline-flex min-h-11 items-center rounded-pill border border-input px-3 text-sm aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">v{v.version}</a>
              ))}
            </nav>
          )}
        </div>
      )}
      {locked && <p role="note" className="rounded-md bg-muted p-3 text-sm">{tb("lockedNote")}</p>}

      <div role="tablist" aria-label={tb("tabs")} className="flex gap-2">
        {([["edit", Pencil], ["preview", Eye]] as const).map(([k, Icon]) => (
          <button key={k} role="tab" type="button" disabled={uploading} aria-selected={tab === k} onClick={() => setTab(k)} className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-input px-4 text-sm font-medium aria-selected:border-primary aria-selected:bg-primary aria-selected:text-primary-foreground disabled:opacity-50">
            <Icon className="size-4" aria-hidden="true" />{tb(`tab.${k}`)}
          </button>
        ))}
      </div>

      {tab === "preview" ? (
        <Card className="mx-auto w-full max-w-xl p-4 sm:p-6"><SurveyForm survey={previewSurvey} preview /></Card>
      ) : (
        <div className="grid gap-6">
          <Card className="grid gap-4">
            <Field id="sv-title" label={tb("title")} value={title} maxLength={LIMITS.title} disabled={locked} onChange={(e) => { setTitle(e.target.value); setSaved(false); }} />
            <div className="grid gap-1.5">
              <Label htmlFor="sv-desc">{tb("description")}</Label>
              <textarea id="sv-desc" rows={2} maxLength={LIMITS.description} value={description} disabled={locked} onChange={(e) => { setDescription(e.target.value); setSaved(false); }} className="w-full rounded-sm border border-input bg-card p-3 text-base" />
              <p className="text-sm text-muted-foreground">{tb("descriptionHint")}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="sv-locale">{tb("locale")}</Label>
                <select id="sv-locale" value={locale} disabled={locked} onChange={(e) => setLocale(e.target.value as SurveyLocale)} className={selectClass}>
                  {SURVEY_LOCALES.map((l) => <option key={l} value={l}>{tb(`locales.${l}`)}</option>)}
                </select>
                <p className="text-sm text-muted-foreground">{tb("localeHint")}</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="sv-campaign">{tb("campaign")}</Label>
                <select id="sv-campaign" value={campaignId} disabled={locked} onChange={(e) => setCampaignId(e.target.value)} className={selectClass}>
                  <option value="">{tb("noCampaign")}</option>
                  {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
          </Card>

          <ol className="grid gap-4">
            {questions.map((q, i) => {
              const earlier = questions.slice(0, i).filter((x) => x.type !== "text");
              const ref = earlier.find((x) => x.id === q.showIf?.questionId);
              const ops = ref?.type === "rating" ? ["eq", "neq", "lte", "gte"] : ref?.type === "single" ? ["eq", "neq"] : ["includes"];
              const qIssues = issues.filter((x) => x.path.startsWith(`questions.${i}.`));
              return (
                <li key={q.id}>
                  <Card className="grid gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">{tb("questionN", { n: i + 1 })}</h3>
                      {!locked && (
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={uploading || i === 0} aria-label={tb("moveUp", { n: i + 1 })}><ArrowUp /></Button>
                          <Button variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={uploading || i === questions.length - 1} aria-label={tb("moveDown", { n: i + 1 })}><ArrowDown /></Button>
                          <Button variant="ghost" size="icon" onClick={() => remove(i)} disabled={uploading} aria-label={tb("remove", { n: i + 1 })}><Trash2 /></Button>
                        </div>
                      )}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
                      <Field id={`${q.id}-prompt`} label={tb("prompt")} value={q.prompt} maxLength={LIMITS.prompt} disabled={locked} onChange={(e) => update(i, { prompt: e.target.value })} />
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${q.id}-type`}>{tb("type")}</Label>
                        <select id={`${q.id}-type`} value={q.type} disabled={locked} onChange={(e) => { const nt = blank(e.target.value as QuestionType); update(i, { type: nt.type, options: nt.options, maxSelect: undefined, maxLength: undefined, metric: undefined }); }} className={selectClass}>
                          {QUESTION_TYPES.map((x) => <option key={x} value={x}>{tb(`types.${x}`)}</option>)}
                        </select>
                      </div>
                    </div>
                    <QuestionImage id={q.id} image={q.image} disabled={locked || busy !== null} onChange={(image) => update(i, { image })} onBusyChange={imageBusyChanged} />

                    {(q.type === "single" || q.type === "multiple") && (
                      <fieldset className="grid gap-2 border-0 p-0">
                        <legend className="mb-1 text-sm font-medium">{tb("options")}</legend>
                        {q.options.map((o, k) => (
                          <div key={o.id} className="flex items-end gap-2">
                            <Field className="flex-1" id={o.id} label={tb("optionN", { n: k + 1 })} value={o.label} maxLength={LIMITS.optionLabel} disabled={locked} onChange={(e) => update(i, { options: q.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })} />
                            {!locked && <Button variant="ghost" size="icon" disabled={q.options.length <= 2} onClick={() => update(i, { options: q.options.filter((x) => x.id !== o.id) })} aria-label={tb("removeOption", { n: k + 1 })}><Trash2 /></Button>}
                          </div>
                        ))}
                        {!locked && q.options.length < LIMITS.options && <Button variant="outline" className="justify-self-start" onClick={() => update(i, { options: [...q.options, { id: uid("o"), label: "" }] })}><Plus />{tb("addOption")}</Button>}
                      </fieldset>
                    )}

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-primary" checked={q.required} disabled={locked} onChange={(e) => update(i, { required: e.target.checked })} />{tb("required")}</label>
                      {q.type === "rating" && (
                        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-primary" checked={q.metric === "overall_rating"} disabled={locked} onChange={(e) => setQuestions((qs) => qs.map((x, k) => ({ ...x, metric: k === i && e.target.checked ? "overall_rating" : k === i ? undefined : x.metric === "overall_rating" && e.target.checked ? undefined : x.metric })))} />{tb("metric", { max: RATING_MAX })}</label>
                      )}
                      {q.type === "multiple" && <Field id={`${q.id}-max`} label={tb("maxSelect")} type="number" min={1} max={q.options.length} className="w-40" value={q.maxSelect ?? ""} disabled={locked} onChange={(e) => update(i, { maxSelect: e.target.value ? Number(e.target.value) : undefined })} />}
                      {q.type === "text" && <Field id={`${q.id}-len`} label={tb("maxLength")} type="number" min={1} max={LIMITS.textMax} className="w-40" value={q.maxLength ?? ""} disabled={locked} onChange={(e) => update(i, { maxLength: e.target.value ? Number(e.target.value) : undefined })} />}
                    </div>

                    {earlier.length > 0 && (
                      <fieldset className="grid gap-2 border-0 p-0">
                        <legend className="mb-1 text-sm font-medium">{tb("condition")}</legend>
                        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-primary" disabled={locked} checked={!!q.showIf} onChange={(e) => update(i, { showIf: e.target.checked ? { questionId: earlier[0].id, op: earlier[0].type === "rating" ? "lte" : earlier[0].type === "multiple" ? "includes" : "eq", value: earlier[0].type === "rating" ? 3 : earlier[0].options[0]?.id ?? "" } : undefined })} />{tb("conditional")}</label>
                        {q.showIf && (
                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="grid gap-1.5">
                              <Label htmlFor={`${q.id}-cq`}>{tb("ifQuestion")}</Label>
                              <select id={`${q.id}-cq`} className={selectClass} disabled={locked} value={q.showIf.questionId} onChange={(e) => { const r = earlier.find((x) => x.id === e.target.value)!; update(i, { showIf: { questionId: r.id, op: r.type === "rating" ? "lte" : r.type === "multiple" ? "includes" : "eq", value: r.type === "rating" ? 3 : r.options[0]?.id ?? "" } }); }}>
                                {earlier.map((x) => <option key={x.id} value={x.id}>{x.prompt || tb("untitled")}</option>)}
                              </select>
                            </div>
                            <div className="grid gap-1.5">
                              <Label htmlFor={`${q.id}-op`}>{tb("ifOp")}</Label>
                              <select id={`${q.id}-op`} className={selectClass} disabled={locked} value={q.showIf.op} onChange={(e) => update(i, { showIf: { ...q.showIf!, op: e.target.value as never } })}>
                                {ops.map((o) => <option key={o} value={o}>{tb(`ops.${o}`)}</option>)}
                              </select>
                            </div>
                            <div className="grid gap-1.5">
                              <Label htmlFor={`${q.id}-val`}>{tb("ifValue")}</Label>
                              {ref?.type === "rating" ? (
                                <select id={`${q.id}-val`} className={selectClass} disabled={locked} value={String(q.showIf.value)} onChange={(e) => update(i, { showIf: { ...q.showIf!, value: Number(e.target.value) } })}>
                                  {Array.from({ length: RATING_MAX }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                                </select>
                              ) : (
                                <select id={`${q.id}-val`} className={selectClass} disabled={locked} value={String(q.showIf.value)} onChange={(e) => update(i, { showIf: { ...q.showIf!, value: e.target.value } })}>
                                  {(ref?.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.label || tb("untitled")}</option>)}
                                </select>
                              )}
                            </div>
                          </div>
                        )}
                      </fieldset>
                    )}
                    {qIssues.map((x) => <ErrorText key={x.path + x.message}>{x.message}</ErrorText>)}
                  </Card>
                </li>
              );
            })}
          </ol>
          {!locked && questions.length < LIMITS.questions && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={tb("addQuestion")}>
              {QUESTION_TYPES.map((x) => <Button key={x} variant="outline" onClick={() => { setSaved(false); setQuestions((qs) => [...qs, blank(x)]); }}><Plus />{tb(`add.${x}`)}</Button>)}
            </div>
          )}
        </div>
      )}

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 grid gap-2 rounded-lg border border-border bg-card p-3 lg:bottom-4">
        <ErrorText>{error}</ErrorText>
        {issues.filter((x) => !x.path.startsWith("questions.")).map((x) => <ErrorText key={x.message}>{x.message}</ErrorText>)}
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          {!locked ? (
            <>
              <Button variant="outline" onClick={save} disabled={busy !== null || uploading || !title.trim() || questions.some((q) => q.image && !q.image.alt.trim())} aria-busy={busy === "save"}><Save />{busy === "save" ? t("common.saving") : tb("save")}</Button>
              <Button variant="pop" onClick={publish} disabled={busy !== null || uploading || !title.trim() || issues.length > 0 || emptyPrompts} aria-busy={busy === "publish"}><Send />{tb("publish")}</Button>
              {saved && <span className="text-sm text-success">{t("common.saved")}</span>}
              {emptyPrompts && <span className="text-sm text-muted-foreground">{tb("fillAll")}</span>}
            </>
          ) : (
            <>
              <Button variant="pop" disabled={busy !== null} onClick={() => act("revise", (d) => { router.replace(`/app/engagement/enquetes/${d.id}`); router.refresh(); })}><Pencil />{tb("revise")}</Button>
              <Button variant="outline" disabled={busy !== null} onClick={() => act("duplicate", (d) => router.push(`/app/engagement/enquetes/${d.id}`))}><Copy />{tb("duplicate")}</Button>
              {survey?.status === "published" && <Button variant="ghost" disabled={busy !== null} onClick={() => act("archive", () => router.refresh())}>{tb("archive")}</Button>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
