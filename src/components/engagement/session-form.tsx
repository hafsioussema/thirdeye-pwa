"use client";

import { Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import type { SessionView } from "@/lib/engagement/sessions";
import { ErrorText, useApiError } from "./ui";

const selectClass = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";
type Campaign = { id: string; name: string; client: string };
type SurveyOpt = { id: string; title: string; version: number; campaignId: string | null };
type OfferOpt = { id: string; title: string; campaignId: string; status: string };
type StandOpt = { id: string; stand: { name: string; storeName: string; city: string }; from: string; to: string };

/** `datetime-local` wants local "YYYY-MM-DDTHH:mm"; the API wants an instant. */
const toLocal = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const toIso = (local: string) => new Date(local).toISOString();

/**
 * Creates a session (or edits a draft): it is anchored on a stand the campaign actually booked and that the hypermarket
 * accepted, pins a PUBLISHED survey version, and names the promoter by e-mail (no user directory is shown).
 */
export function SessionForm({ session, campaigns, surveys, offers }: { session: SessionView | null; campaigns: Campaign[]; surveys: SurveyOpt[]; offers: OfferOpt[] }) {
  const t = useTranslations("Engagement");
  const ts = useTranslations("Engagement.session");
  const apiError = useApiError();
  const router = useRouter();
  const [campaignId, setCampaignId] = React.useState(session?.campaignId ?? campaigns[0]?.id ?? "");
  const [standsFor, setStandsFor] = React.useState<{ campaignId: string; list: StandOpt[] } | null>(null);
  const stands = standsFor?.campaignId === campaignId ? standsFor.list : null;
  const [spaceId, setSpaceId] = React.useState(session?.campaignSpaceId ?? "");
  const [surveyId, setSurveyId] = React.useState(session?.survey?.id ?? surveys.find((s) => !s.campaignId || s.campaignId === (campaigns[0]?.id ?? ""))?.id ?? "");
  const [offerId, setOfferId] = React.useState(session?.incentive?.id ?? "");
  const [name, setName] = React.useState(session?.name ?? "");
  const [email, setEmail] = React.useState(session?.promoter?.email ?? "");
  const [startsAt, setStartsAt] = React.useState(session ? toLocal(session.startsAt) : "");
  const [endsAt, setEndsAt] = React.useState(session ? toLocal(session.endsAt) : "");
  const [target, setTarget] = React.useState(String(session?.target ?? 50));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Optional A/B experiment: variant A is the survey and offer chosen above, variant B is set here.
  const [abOn, setAbOn] = React.useState(!!session?.experiment);
  const [abName, setAbName] = React.useState(session?.experiment?.name ?? "");
  const [abLabelA, setAbLabelA] = React.useState(session?.experiment?.labelA ?? "A");
  const [abLabelB, setAbLabelB] = React.useState(session?.experiment?.labelB ?? "B");
  const [abSurveyId, setAbSurveyId] = React.useState(session?.experiment?.survey?.id ?? "");
  const [abOfferId, setAbOfferId] = React.useState(session?.experiment?.incentive?.id ?? "");

  React.useEffect(() => {
    if (session || !campaignId) return;
    let live = true;
    api<{ stands: StandOpt[] }>(`/api/engagement/lookups?campaignId=${campaignId}`).then((r) => {
      if (!live) return;
      const list = r.ok ? r.data.stands : [];
      setStandsFor({ campaignId, list });
      setSpaceId(list[0]?.id ?? "");
    });
    return () => { live = false; };
  }, [campaignId, session]);

  const surveyChoices = surveys.filter((s) => !s.campaignId || s.campaignId === campaignId);
  const offerChoices = offers.filter((o) => o.campaignId === campaignId && o.status !== "archived");
  /** Changing the campaign resets what depended on it (the survey and offer must belong to the chosen campaign). */
  function chooseCampaign(id: string) {
    setCampaignId(id);
    const firstSurvey = surveys.find((s) => !s.campaignId || s.campaignId === id);
    setSurveyId(surveys.some((s) => s.id === surveyId && (!s.campaignId || s.campaignId === id)) ? surveyId : (firstSurvey?.id ?? ""));
    setOfferId("");
  }

  const tn = Number(target);
  const abSame = abOn && abSurveyId === surveyId && (abOfferId || "") === (offerId || "");
  const abValid = !abOn || (abName.trim().length >= 2 && !!abSurveyId && !abSame);
  const valid = name.trim().length >= 2 && campaignId && (session || spaceId) && surveyId && startsAt && endsAt && endsAt > startsAt && Number.isInteger(tn) && tn >= 1 && (session || /.+@.+\..+/.test(email)) && abValid;
  const experiment = abOn ? { name: abName.trim(), labelA: abLabelA.trim() || "A", labelB: abLabelB.trim() || "B", surveyId: abSurveyId, incentiveId: abOfferId || null } : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const common = { name: name.trim(), surveyId, incentiveId: offerId || null, startsAt: toIso(startsAt), endsAt: toIso(endsAt), target: tn, experiment };
    const r = session
      ? await api<SessionView>(`/api/engagement/sessions/${session.id}`, { method: "PATCH", body: common })
      : await api<SessionView>("/api/engagement/sessions", { method: "POST", body: { ...common, campaignId, campaignSpaceId: spaceId, promoterEmail: email.trim() } });
    setBusy(false);
    if (!r.ok) return setError(apiError(r));
    router.push(`/app/engagement/seances/${r.data.id}`);
    router.refresh();
  }

  if (campaigns.length === 0) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{ts("needCampaign")}</p>;

  return (
    <form onSubmit={save} className="grid gap-4">
      <Card className="grid gap-4">
        <Field id="ss-name" label={ts("name")} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} required />
        {!session && (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="ss-campaign">{ts("campaign")}</Label>
              <select id="ss-campaign" value={campaignId} onChange={(e) => chooseCampaign(e.target.value)} className={selectClass}>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ss-stand">{ts("stand")}</Label>
              <select id="ss-stand" value={spaceId} onChange={(e) => setSpaceId(e.target.value)} disabled={!stands?.length} className={selectClass}>
                {stands === null && <option>{t("common.loading")}</option>}
                {stands?.map((s) => <option key={s.id} value={s.id}>{s.stand.storeName} · {s.stand.name} ({s.from} → {s.to})</option>)}
              </select>
              <p className={stands && stands.length === 0 ? "text-sm font-medium text-danger" : "text-sm text-muted-foreground"}>{stands && stands.length === 0 ? ts("noStand") : ts("standHint")}</p>
            </div>
            <Field id="ss-promoter" label={ts("promoter")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} hint={ts("promoterHint")} autoComplete="off" required />
          </>
        )}
        {session && <p className="text-sm text-muted-foreground">{ts("fixedNote", { store: session.stand.storeName, stand: session.stand.name })}</p>}
      </Card>

      <Card className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="ss-survey">{ts("survey")}</Label>
          <select id="ss-survey" value={surveyId} onChange={(e) => setSurveyId(e.target.value)} className={selectClass} required>
            {surveyChoices.length === 0 && <option value="">{ts("noSurvey")}</option>}
            {surveyChoices.map((s) => <option key={s.id} value={s.id}>{s.title} (v{s.version})</option>)}
          </select>
          <p className="text-sm text-muted-foreground">{ts("surveyHint")}</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ss-offer">{ts("offer")}</Label>
          <select id="ss-offer" value={offerId} onChange={(e) => setOfferId(e.target.value)} className={selectClass}>
            <option value="">{ts("noOffer")}</option>
            {offerChoices.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
          <p className="text-sm text-muted-foreground">{ts("offerHint")}</p>
        </div>
        <Field id="ss-start" label={ts("startsAt")} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
        <Field id="ss-end" label={ts("endsAt")} type="datetime-local" min={startsAt} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} error={startsAt && endsAt && endsAt <= startsAt ? ts("rangeError") : undefined} required />
        <Field id="ss-target" label={ts("target")} type="number" min={1} value={target} onChange={(e) => setTarget(e.target.value)} hint={ts("targetHint")} required />
      </Card>

      <Card className="grid gap-4">
        <label className="flex min-h-11 items-center gap-2 font-medium"><input type="checkbox" className="size-5 accent-primary" checked={abOn} onChange={(e) => setAbOn(e.target.checked)} />{ts("ab.enable")}</label>
        <p className="text-sm text-muted-foreground">{ts("ab.lead")}</p>
        {abOn && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="ab-name" label={ts("ab.name")} value={abName} maxLength={80} onChange={(e) => setAbName(e.target.value)} required />
            <div />
            <Field id="ab-la" label={ts("ab.labelA")} value={abLabelA} maxLength={40} onChange={(e) => setAbLabelA(e.target.value)} hint={ts("ab.labelAHint")} />
            <Field id="ab-lb" label={ts("ab.labelB")} value={abLabelB} maxLength={40} onChange={(e) => setAbLabelB(e.target.value)} />
            <div className="grid gap-1.5">
              <Label htmlFor="ab-survey">{ts("ab.surveyB")}</Label>
              <select id="ab-survey" value={abSurveyId} onChange={(e) => setAbSurveyId(e.target.value)} className={selectClass} required>
                <option value="">{ts("ab.choose")}</option>
                {surveyChoices.map((s) => <option key={s.id} value={s.id}>{s.title} (v{s.version})</option>)}
              </select>
              <p className="text-sm text-muted-foreground">{ts("ab.surveyHint")}</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ab-offer">{ts("ab.offerB")}</Label>
              <select id="ab-offer" value={abOfferId} onChange={(e) => setAbOfferId(e.target.value)} className={selectClass}>
                <option value="">{ts("noOffer")}</option>
                {offerChoices.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
              </select>
            </div>
            {abSame && <p role="alert" className="text-sm font-medium text-danger sm:col-span-2">{ts("ab.same")}</p>}
          </div>
        )}
      </Card>

      <ErrorText>{error}</ErrorText>
      <div><Button type="submit" variant="pop" disabled={busy || !valid} aria-busy={busy}><Save />{busy ? t("common.saving") : t("common.save")}</Button></div>
    </form>
  );
}
