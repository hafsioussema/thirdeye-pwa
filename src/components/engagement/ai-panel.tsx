"use client";

import { Check, ChevronDown, Lightbulb, Sparkles, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import type { AiRunView, AiStatus } from "@/lib/engagement/ai/analyst";
import type { ProposalView } from "@/lib/engagement/ai/proposals";
import { ErrorText, Section, useApiError } from "./ui";

type Scope = { campaignId?: string; sessionIds?: string[]; from?: string; to?: string };

function Report({ run, names }: { run: AiRunView; names: Record<string, string> }) {
  const t = useTranslations("Engagement.ai");
  if (run.status === "failed") return <p role="alert" className="flex items-start gap-2 text-sm font-medium text-danger"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t(`failed.${run.errorCode ?? "AI_FAILED"}`)}</p>;
  const r = run.report;
  if (!r) return null;
  const cite = (ids: string[]) => ids.map((i) => names[i] ?? i.slice(-6)).join(", ");
  return (
    <article className="grid gap-4" aria-label={t("report")}>
      <p className="[overflow-wrap:anywhere]">{r.summary}</p>
      {r.findings.length > 0 && (
        <ul className="grid gap-2">
          {r.findings.map((f, i) => (
            <li key={i} className="grid gap-1 rounded-md bg-muted p-3 text-sm">
              <span><Badge tone={f.kind === "observed" ? "info" : "warning"}>{t(`kind.${f.kind}`)}</Badge></span>
              <span className="[overflow-wrap:anywhere]">{f.text}</span>
              {f.figures.length > 0 && <span className="tabular text-muted-foreground">{f.figures.join(" · ")}</span>}
              {f.sessionIds.length > 0 && <span className="text-xs text-muted-foreground">{t("cites", { sessions: cite(f.sessionIds) })}</span>}
            </li>
          ))}
        </ul>
      )}
      {r.recommendations.length > 0 && (
        <div className="grid gap-2">
          <h4 className="flex items-center gap-2 font-semibold"><Lightbulb className="size-4" aria-hidden="true" />{t("recommendations")}</h4>
          <ul className="grid gap-2">{r.recommendations.map((x, i) => <li key={i} className="rounded-md border border-border p-3 text-sm"><span className="font-medium">{x.title}</span><span className="block text-muted-foreground [overflow-wrap:anywhere]">{x.detail}</span></li>)}</ul>
        </div>
      )}
      {r.limits.length > 0 && <ul className="grid list-disc gap-1 ps-5 text-sm text-muted-foreground">{r.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>}
      <details className="text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 font-medium"><ChevronDown className="size-4" aria-hidden="true" />{t("activity", { n: run.toolCalls.length })}</summary>
        <ol className="mt-2 grid gap-1">{run.toolCalls.map((c, i) => <li key={i} className="tabular text-muted-foreground"><span className="font-mono">{c.name}</span> · {c.input} → {c.ok ? c.output : t("toolError")} ({c.ms} ms)</li>)}</ol>
      </details>
      <p className="text-xs text-muted-foreground">{t("disclaimer", { model: run.model })}{run.reused ? ` ${t("reused")}` : ""}</p>
    </article>
  );
}

/**
 * The AI analyst. It is called only on click, can only read this brand's data through a short list of tools, and writes
 * suggestions that wait here for a person. Without a key the panel says so and everything else keeps working.
 */
export function AiPanel({ status, scope, sessionNames, initialRuns, initialProposals }: { status: AiStatus; scope: Scope; sessionNames: Record<string, string>; initialRuns: AiRunView[]; initialProposals: ProposalView[] }) {
  const t = useTranslations("Engagement.ai");
  const apiError = useApiError();
  const [question, setQuestion] = React.useState("");
  const [run, setRun] = React.useState<AiRunView | null>(initialRuns[0] ?? null);
  const [proposals, setProposals] = React.useState(initialProposals);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [decision, setDecision] = React.useState<{ id: string; href?: string } | null>(null);
  const samples = [t("samples.first"), t("samples.second"), t("samples.third")];

  async function ask(fresh = false) {
    setBusy(true); setError(null);
    const r = await api<{ run: AiRunView; cached: boolean }>("/api/engagement/ai/runs", { method: "POST", body: { question: question.trim(), ...scope, fresh } });
    setBusy(false);
    if (!r.ok) return setError((r.data as { code?: string } | null)?.code === "AI_BUSY" ? t("busy") : apiError(r));
    setRun(r.data.run);
    const p = await api<ProposalView[]>("/api/engagement/ai/proposals?status=proposed");
    if (p.ok) setProposals(p.data);
  }

  async function decide(p: ProposalView, how: "approve" | "dismiss") {
    setError(null);
    const r = await api<ProposalView>(`/api/engagement/ai/proposals/${p.id}/${how}`, { method: "POST" });
    if (!r.ok) {
      setError(apiError(r));
      if ((r.data as { code?: string } | null)?.code === "PROPOSAL_STALE") setProposals((all) => all.filter((x) => x.id !== p.id));
      return;
    }
    setProposals((all) => all.filter((x) => x.id !== p.id));
    if (how === "approve" && r.data.createdRef) setDecision({ id: p.id, href: r.data.createdRef.kind === "survey" ? `/app/engagement/enquetes/${r.data.createdRef.id}` : `/app/engagement/offres/${r.data.createdRef.id}` });
  }

  return (
    <Section id="ai" title={t("title")} lead={t("lead")}>
      {!status.available ? (
        <Card className="grid gap-2"><p className="flex items-start gap-2 font-medium"><Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("disabled.title")}</p><p className="text-sm text-muted-foreground">{t("disabled.text")}</p></Card>
      ) : (
        <Card className="grid gap-4">
          <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="grid gap-3">
            <Label htmlFor="ai-q">{t("question")}</Label>
            <textarea id="ai-q" rows={3} minLength={8} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} className="w-full rounded-sm border border-input bg-card p-3 text-base" placeholder={t("placeholder")} />
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("samplesLabel")}>{samples.map((s) => <button key={s} type="button" onClick={() => setQuestion(s)} className="min-h-11 rounded-pill border border-input px-3 text-sm hover:bg-muted">{s}</button>)}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="pop" disabled={busy || question.trim().length < 8} aria-busy={busy}><Sparkles />{busy ? t("running") : t("ask")}</Button>
              {run && !busy && <Button type="button" variant="ghost" onClick={() => ask(true)} disabled={question.trim().length < 8}>{t("again")}</Button>}
              <span className="text-xs text-muted-foreground">{t("privacy")}</span>
            </div>
          </form>
          <div aria-live="polite" className="grid gap-3">
            <ErrorText>{error}</ErrorText>
            {busy && <p role="status" className="text-sm text-muted-foreground">{t("runningNote")}</p>}
            {run && !busy && <Report run={run} names={sessionNames} />}
          </div>
        </Card>
      )}

      {decision?.href && <p role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-success-soft p-3 text-sm text-success"><Check className="size-4" aria-hidden="true" />{t("approved")} <Link className="underline" href={decision.href}>{t("openDraft")}</Link></p>}

      {proposals.length > 0 && (
        <div className="grid gap-3">
          <h3 className="font-semibold">{t("proposals.title")}</h3>
          <p className="text-sm text-muted-foreground">{t("proposals.lead")}</p>
          <ul className="grid gap-3">
            {proposals.map((p) => (
              <li key={p.id}>
                <Card className="grid gap-2">
                  <div className="flex flex-wrap items-center gap-2"><Badge>{t(`proposals.kind.${p.kind}`)}</Badge><h4 className="font-semibold [overflow-wrap:anywhere]">{p.title}</h4></div>
                  <p className="text-sm [overflow-wrap:anywhere]">{p.rationale}</p>
                  {p.question && <p className="rounded-md bg-muted p-2 text-sm">{t("proposals.question", { prompt: p.question.prompt })}</p>}
                  {p.variant && <p className="rounded-md bg-muted p-2 text-sm">{t("proposals.variant", { discount: p.variant.discount ?? "-", qty: p.variant.maxQuantity ?? "-" })}</p>}
                  <p className="text-xs text-muted-foreground">{p.kind === "note" ? t("proposals.noteOnly") : t("proposals.draftOnly")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => decide(p, "approve")}><Check />{p.kind === "note" ? t("proposals.ack") : t("proposals.approve")}</Button>
                    <Button variant="ghost" onClick={() => decide(p, "dismiss")}><X />{t("proposals.dismiss")}</Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}
