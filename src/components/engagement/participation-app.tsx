"use client";

import { CircleCheck, Gift, Hourglass, Info, PauseCircle, TicketX } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import type { PublicParticipationView, SubmissionResult } from "@/lib/engagement/participation";
import type { RawAnswers } from "@/lib/engagement/survey-schema";
import { QrCode } from "./qr-code";
import { SurveyForm } from "./survey-form";
import { ErrorText, useApiError } from "./ui";

const stored = (token: string) => `engagement.result.${token.slice(0, 24)}`;

/**
 * The page a customer opens from the session's QR: no account, no e-mail, no phone, no location. It asks the server what
 * the session accepts right now, shows the survey, and sends the answers once. The random `submissionKey` is created when
 * the page opens and reused for every retry of that submission, so a bad connection can never create a second coupon.
 */
export function ParticipationApp() {
  const t = useTranslations("Engagement.public");
  const apiError = useApiError();
  const { token } = useParams<{ token: string }>();
  const [view, setView] = React.useState<PublicParticipationView | null>(null);
  const [gone, setGone] = React.useState(false);
  const [result, setResult] = React.useState<SubmissionResult | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const key = React.useRef<string>("");
  /** A/B assignment key: random, kept in this browser so the same phone keeps seeing the same variant. Not an identifier of a person. */
  const assignment = React.useRef<string>("");

  React.useEffect(() => {
    key.current = crypto.randomUUID();
    const storeKey = `engagement.k.${token.slice(0, 24)}`;
    try {
      assignment.current = localStorage.getItem(storeKey) ?? "";
      if (!assignment.current) localStorage.setItem(storeKey, (assignment.current = crypto.randomUUID()));
    } catch {
      assignment.current ||= crypto.randomUUID(); // storage blocked: stable for this visit only
    }
    api<PublicParticipationView>(`/api/engagement/public/participation/${token}?k=${assignment.current}`).then((r) => {
      try {
        // Back on this page after answering: show the coupon again instead of the form.
        const prev = localStorage.getItem(stored(token));
        if (prev) setResult(JSON.parse(prev) as SubmissionResult);
      } catch { /* private mode: nothing remembered */ }
      if (r.ok) setView(r.data);
      else if (r.status === 404) setGone(true);
      else setError(apiError(r));
    });
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(answers: RawAnswers) {
    setBusy(true); setError(null);
    const r = await api<SubmissionResult>(`/api/engagement/public/participation/${token}/responses`, { method: "POST", body: { submissionKey: key.current, assignmentKey: assignment.current, answers } });
    setBusy(false);
    if (r.ok) {
      setResult(r.data);
      try { localStorage.setItem(stored(token), JSON.stringify(r.data)); } catch { /* ignore */ }
      return;
    }
    const code = (r.data as { code?: string } | null)?.code;
    if (code?.startsWith("PARTICIPATION_")) return setView({ state: code.slice(14).toLowerCase() as PublicParticipationView["state"], survey: null, offer: null });
    setError(code === "ANSWERS_INVALID" ? t("invalid") : r.network ? t("network") : apiError(r));
  }

  return (
    <div className="min-h-dvh">
      <header className="flex items-center border-b border-border bg-background px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"><Logo /></header>
      <main id="main" className="mx-auto grid w-full max-w-xl gap-5 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
        {gone ? <Notice icon={<TicketX />} title={t("gone.title")} text={t("gone.text")} />
          : result ? <Done result={result} />
          : !view ? (error ? <ErrorText>{error}</ErrorText> : <p role="status" className="text-muted-foreground">{t("loading")}</p>)
          : view.state !== "open" || !view.survey ? <Notice icon={view.state === "paused" ? <PauseCircle /> : <Hourglass />} title={t(`state.${view.state}.title`)} text={t(`state.${view.state}.text`)} />
          : (
            <>
              <section aria-label={t("intro.title")} className="grid gap-2 rounded-lg bg-muted p-4 text-sm">
                <p className="flex items-start gap-2"><Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("intro.text")}</p>
                {view.offer && <p className="flex items-start gap-2 font-medium"><Gift className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{view.offer.available ? t("intro.offer", { title: view.offer.title }) : t("intro.offerGone")}</p>}
              </section>
              <SurveyForm survey={view.survey} onSubmit={submit} busy={busy} error={error} />
              <p className="text-xs text-muted-foreground">{t("privacy")}</p>
            </>
          )}
      </main>
    </div>
  );
}

function Notice({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <Card className="grid justify-items-start gap-3">
      <span className="grid size-12 place-items-center rounded-pill bg-muted [&_svg]:size-6" aria-hidden="true">{icon}</span>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
    </Card>
  );
}

function Done({ result }: { result: SubmissionResult }) {
  const t = useTranslations("Engagement.public.done");
  const f = useFormatter();
  const c = result.coupon;
  return (
    <div className="grid gap-4" role="status">
      <Card className="grid justify-items-start gap-2">
        <span className="inline-flex items-center gap-2 text-xl font-semibold text-success"><CircleCheck aria-hidden="true" />{t("thanks")}</span>
        <p className="text-muted-foreground">{t("saved")}</p>
      </Card>
      {c ? (
        <Card className="grid justify-items-center gap-3 text-center">
          <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{c.title}</h2>
          <p className="tabular text-4xl font-bold">{f.number(c.discount, { maximumFractionDigits: 3 })} TND</p>
          {c.productLabel && <p className="text-muted-foreground">{c.productLabel}</p>}
          <QrCode value={c.code} label={t("qrLabel")} size={208} />
          <p className="font-mono text-2xl font-bold tracking-wider">{c.code}</p>
          <p className="text-sm text-muted-foreground">{t("until", { date: f.dateTime(new Date(c.expiresAt), { dateStyle: "long" }) })}</p>
          {c.redemptionInstructions && <p className="text-sm">{c.redemptionInstructions}</p>}
          <p className="text-sm text-muted-foreground">{t("keep")}</p>
          <Button asChild variant="outline"><Link href={`/coupon/${c.code}`}>{t("open")}</Link></Button>
        </Card>
      ) : (
        <Card className="grid gap-1">
          <h2 className="font-semibold">{t("noCoupon")}</h2>
          <p className="text-muted-foreground">{t(`outcome.${result.outcome}`)}</p>
        </Card>
      )}
    </div>
  );
}
