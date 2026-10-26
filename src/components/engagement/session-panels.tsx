"use client";

import { Archive, Check, ClipboardPen, Copy, Pause, Play, RefreshCw, ScanLine, Square, Trash2, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { GrantView } from "@/lib/engagement/access";
import type { BriefingView, SessionAction, SessionView } from "@/lib/engagement/sessions";
import { ExperimentResultsPanel } from "./experiment-results";
import { QrCode } from "./qr-code";
import { ErrorText, Section, Stat, StatusBadge, useApiError } from "./ui";

type Counters = { responses: number; couponsIssued: number; couponsRedeemed: number };

function CounterGrid({ c, target }: { c: Counters; target: number }) {
  const t = useTranslations("Engagement.session");
  const f = useFormatter();
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
      <Stat label={t("counters.responses")} value={`${c.responses} / ${target}`} hint={t("counters.progress", { pct: f.number(Math.min(1, c.responses / target), { style: "percent" }) })} />
      <Stat label={t("counters.issued")} value={c.couponsIssued} />
      <Stat label={t("counters.redeemed")} value={c.couponsRedeemed} hint={t("counters.notSales")} />
      <Stat label={t("counters.rate")} value={c.couponsIssued ? f.number(c.couponsRedeemed / c.couponsIssued, { style: "percent", maximumFractionDigits: 1 }) : t("notAvailable")} />
    </dl>
  );
}

const ICONS = { schedule: Check, unschedule: X, open: Play, pause: Pause, resume: Play, close: Square, archive: Archive } as const;

/** The state buttons a session offers right now. Only legal moves are shown; the server enforces them anyway. */
function Actions({ id, status, allowed, onDone, ownerOnly }: { id: string; status: string; allowed: SessionAction[]; onDone: (r: unknown) => void; ownerOnly?: boolean }) {
  const t = useTranslations("Engagement.session.actions");
  const apiError = useApiError();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const NEXT: Record<string, SessionAction[]> = { draft: ["schedule"], scheduled: ["open", "unschedule", "close"], live: ["pause", "close"], paused: ["resume", "close"], closed: ["archive"], archived: [] };
  const list = (NEXT[status] ?? []).filter((a) => allowed.includes(a));
  async function go(a: SessionAction) {
    if ((a === "close" || a === "archive") && !window.confirm(t(`confirm.${a}`))) return;
    setBusy(a); setError(null);
    const r = await api(`/api/engagement/sessions/${id}/status`, { method: "POST", body: { action: a } });
    setBusy(null);
    if (!r.ok) return setError(apiError(r));
    onDone(r.data);
  }
  if (list.length === 0 && !error) return ownerOnly ? null : null;
  return (
    <div className="grid gap-2" aria-live="polite">
      <div className="flex flex-wrap gap-2">
        {list.map((a) => { const Icon = ICONS[a]; return <Button key={a} variant={a === "open" || a === "schedule" || a === "resume" ? "pop" : "outline"} disabled={busy !== null} aria-busy={busy === a} onClick={() => go(a)}><Icon />{t(a)}</Button>; })}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function ShareBox({ path, canRotate, id, onRotated }: { path: string; canRotate: boolean; id: string; onRotated?: (p: string) => void }) {
  const t = useTranslations("Engagement.session.share");
  const apiError = useApiError();
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [full, setFull] = React.useState(false);
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  async function rotate() {
    if (!window.confirm(t("confirmRotate"))) return;
    const r = await api<{ participationPath: string }>(`/api/engagement/sessions/${id}/link`, { method: "POST" });
    if (!r.ok) return setError(apiError(r));
    onRotated?.(r.data.participationPath);
  }
  return (
    <Card className="grid justify-items-center gap-3 text-center sm:justify-items-start sm:text-start">
      <h3 className="font-semibold">{t("title")}</h3>
      <p className="max-w-[48ch] text-sm text-muted-foreground">{t("lead")}</p>
      <QrCode value={url} label={t("qrLabel")} size={full ? 320 : 208} />
      <p className="max-w-full text-xs text-muted-foreground [overflow-wrap:anywhere]">{t("noGuarantee")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={async () => { await navigator.clipboard?.writeText(url).catch(() => undefined); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }}><Copy />{copied ? t("copied") : t("copy")}</Button>
        <Button variant="ghost" onClick={() => setFull((v) => !v)} aria-pressed={full}>{full ? t("smaller") : t("larger")}</Button>
        {canRotate && <Button variant="ghost" onClick={rotate}><RefreshCw />{t("rotate")}</Button>}
      </div>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

export function OwnerSessionPanel({ session: initial, path: initialPath, grants: initialGrants }: { session: SessionView; path: string | null; grants: GrantView[] }) {
  const t = useTranslations("Engagement");
  const ts = useTranslations("Engagement.session");
  const f = useFormatter();
  const router = useRouter();
  const apiError = useApiError();
  const [session, setSession] = React.useState(initial);
  const [path, setPath] = React.useState(initialPath);
  const [grants, setGrants] = React.useState(initialGrants);
  const [email, setEmail] = React.useState("");
  const [perms, setPerms] = React.useState<string[]>(["operate", "redeem"]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const when = (iso: string) => f.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  async function grant(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const r = await api<GrantView>(`/api/engagement/sessions/${session.id}/access`, { method: "POST", body: { email: email.trim(), permissions: perms } });
    setBusy(false);
    if (!r.ok) return setError(apiError(r));
    setGrants((g) => [...g.filter((x) => x.id !== r.data.id), r.data]);
    setEmail("");
  }
  async function revoke(g: GrantView) {
    const r = await api(`/api/engagement/sessions/${session.id}/access/${g.id}`, { method: "DELETE" });
    if (!r.ok) return setError(apiError(r));
    setGrants((all) => all.map((x) => (x.id === g.id ? { ...x, revokedAt: new Date().toISOString() } : x)));
  }
  async function remove() {
    if (!window.confirm(ts("confirmDelete"))) return;
    const r = await api(`/api/engagement/sessions/${session.id}`, { method: "DELETE" });
    if (!r.ok) return setError(apiError(r));
    router.replace("/app/engagement/seances");
  }
  async function duplicate() {
    const r = await api<SessionView>(`/api/engagement/sessions/${session.id}/duplicate`, { method: "POST", body: {} });
    if (!r.ok) return setError(apiError(r));
    router.push(`/app/engagement/seances/${r.data.id}`);
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge kind="session" status={session.status} />
        {session.accepting && <span className="text-sm font-medium text-success">{ts("accepting")}</span>}
        {session.status === "live" && !session.accepting && <span className="text-sm font-medium text-warning">{ts("outsideDates")}</span>}
        <span className="text-sm text-muted-foreground">{when(session.startsAt)} → {when(session.endsAt)}</span>
      </div>
      <dl className="grid gap-2 rounded-lg border border-border bg-card p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">{ts("stand")}</dt><dd className="font-medium">{session.stand.storeName} · {session.stand.name} ({session.stand.city})</dd></div>
        <div><dt className="text-muted-foreground">{ts("promoter")}</dt><dd className="font-medium">{session.promoter?.name} ({session.promoter?.email})</dd></div>
        <div><dt className="text-muted-foreground">{ts("survey")}</dt><dd className="font-medium">{session.survey ? `${session.survey.title} (v${session.survey.version})` : "-"}</dd></div>
        <div><dt className="text-muted-foreground">{ts("offer")}</dt><dd className="font-medium">{session.incentive?.title ?? ts("noOffer")}</dd></div>
      </dl>

      <Actions id={session.id} status={session.status} allowed={["schedule", "unschedule", "open", "pause", "resume", "close", "archive"]} onDone={(r) => { setSession((r as { owner: SessionView }).owner); router.refresh(); }} />
      <ErrorText>{error}</ErrorText>

      <Section title={ts("countersTitle")} lead={ts("countersLead")}><CounterGrid c={session.counters} target={session.target} /></Section>

      {session.experiment && (
        <>
          <dl className="grid gap-2 rounded-lg border border-border bg-card p-4 text-sm sm:grid-cols-2">
            <div><dt className="text-muted-foreground">{ts("ab.variantA", { label: session.experiment.labelA })}</dt><dd className="font-medium">{session.survey?.title} (v{session.survey?.version}) · {session.incentive?.title ?? ts("noOffer")}</dd></div>
            <div><dt className="text-muted-foreground">{ts("ab.variantB", { label: session.experiment.labelB })}</dt><dd className="font-medium">{session.experiment.survey?.title} (v{session.experiment.survey?.version}) · {session.experiment.incentive?.title ?? ts("noOffer")}</dd></div>
          </dl>
          {session.status !== "draft" && <ExperimentResultsPanel sessionId={session.id} labels={session.experiment} />}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        {["scheduled", "live", "paused", "closed"].includes(session.status) && <Button asChild variant="outline"><Link href={`/app/engagement/seances/${session.id}/saisie`}><ClipboardPen />{ts("capture.open")}</Link></Button>}
        <Button asChild variant="outline"><Link href={`/app/engagement/analyse?sessionIds=${session.id}`}>{ts("seeAnalytics")}</Link></Button>
        <Button asChild variant="outline"><Link href={`/app/engagement/seances/${session.id}/reponses`}>{ts("seeResponses")}</Link></Button>
        <Button asChild variant="outline"><Link href="/app/engagement/valider"><ScanLine />{ts("redeem")}</Link></Button>
        {session.status !== "archived" && <Button variant="outline" onClick={duplicate}><Copy />{ts("duplicate")}</Button>}
        {session.status === "draft" && <Button asChild variant="outline"><Link href={`/app/engagement/seances/${session.id}/modifier`}>{t("common.edit")}</Link></Button>}
        {session.status === "draft" && <Button variant="destructive" onClick={remove}><Trash2 />{t("common.delete")}</Button>}
      </div>

      {path && session.status !== "draft" && session.status !== "archived" && <ShareBox path={path} id={session.id} canRotate onRotated={setPath} />}

      <Section title={ts("access.title")} lead={ts("access.lead")}>
        <ul className="grid gap-2">
          {grants.filter((g) => !g.revokedAt).map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card p-3">
              <span className="grid"><span className="font-medium">{g.name}</span><span className="text-sm text-muted-foreground">{g.email} · {g.permissions.map((p) => ts(`access.perm.${p}`)).join(", ")}</span></span>
              {g.userId !== session.promoter?.id && <Button variant="ghost" onClick={() => revoke(g)} aria-label={ts("access.revoke", { name: g.name })}><X />{ts("access.revokeShort")}</Button>}
            </li>
          ))}
        </ul>
        {session.status !== "archived" && (
          <form onSubmit={grant} className="grid gap-3 rounded-lg border border-border bg-card p-4">
            <Field id="ac-email" label={ts("access.email")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} hint={ts("access.emailHint")} required autoComplete="off" />
            <fieldset className="flex flex-wrap gap-x-6 border-0 p-0">
              <legend className="mb-1 text-sm font-medium">{ts("access.permissions")}</legend>
              {(["operate", "redeem"] as const).map((p) => (
                <label key={p} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-primary" checked={perms.includes(p)} onChange={(e) => setPerms((x) => (e.target.checked ? [...x, p] : x.filter((y) => y !== p)))} />{ts(`access.perm.${p}`)}</label>
              ))}
            </fieldset>
            <div><Button type="submit" variant="outline" disabled={busy || perms.length === 0 || !email}><UserPlus />{ts("access.add")}</Button></div>
          </form>
        )}
      </Section>
    </div>
  );
}

/** What a promoter, project manager or venue gets: the briefing, the QR to show, live counters, and only the moves they may make. */
export function OperatorSessionPanel({ briefing: initial, path }: { briefing: BriefingView; path: string | null }) {
  const t = useTranslations("Engagement.session");
  const f = useFormatter();
  const [b, setB] = React.useState(initial);
  const canOperate = b.permissions.includes("operate");
  const canRedeem = b.permissions.includes("redeem");

  // Counters refresh while the page is visible (a promoter watches them at the stand).
  React.useEffect(() => {
    const tick = async () => {
      if (document.hidden) return;
      const r = await api<{ briefing: BriefingView }>(`/api/engagement/sessions/${b.id}`);
      if (r.ok && r.data.briefing) setB(r.data.briefing);
    };
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [b.id]);

  const when = (iso: string) => f.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge kind="session" status={b.status} />
        {b.accepting && <span className="text-sm font-medium text-success">{t("accepting")}</span>}
        <span className="text-sm text-muted-foreground">{when(b.startsAt)} → {when(b.endsAt)}</span>
      </div>
      <section aria-label={t("briefing.title")} className="grid gap-2 rounded-lg border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">{t("briefing.title")}</h2>
        <p>{t("briefing.place", { store: b.stand.storeName, stand: b.stand.name, city: b.stand.city })}</p>
        {b.surveyTitle && <p>{t("briefing.survey", { title: b.surveyTitle })}</p>}
        {b.offer ? (
          <p>{t("briefing.offer", { title: b.offer.title, discount: f.number(b.offer.discount, { style: "decimal", maximumFractionDigits: 3 }), product: b.offer.productLabel || "-" })}</p>
        ) : <p>{b.abTest ? t("briefing.abTest") : t("briefing.noOffer")}</p>}
        {b.offer?.redemptionInstructions && <p className="text-sm text-muted-foreground">{b.offer.redemptionInstructions}</p>}
      </section>

      {canOperate && <Actions id={b.id} status={b.status} allowed={["open", "pause", "resume", "close"]} onDone={(r) => setB((r as { briefing: BriefingView }).briefing)} />}
      <Section title={t("countersTitle")} lead={t("operatorCountersLead")}><CounterGrid c={b.counters} target={b.target} /></Section>
      {canOperate && path && b.status !== "archived" && <ShareBox path={path} id={b.id} canRotate={false} />}
      <div className="flex flex-wrap gap-2">
        {canOperate && b.status !== "draft" && b.status !== "archived" && <Button asChild variant="outline"><Link href={`/app/engagement/seances/${b.id}/saisie`}><ClipboardPen />{t("capture.open")}</Link></Button>}
        {canRedeem && <Button asChild variant="pop"><Link href="/app/engagement/valider"><ScanLine />{t("redeem")}</Link></Button>}
      </div>
    </div>
  );
}
