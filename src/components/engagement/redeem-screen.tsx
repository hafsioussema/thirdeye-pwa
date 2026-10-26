"use client";

import { Camera, CameraOff, CircleAlert, CircleCheck, ScanLine } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { makeDetector } from "@/components/logistics/qr-camera";
import { api } from "@/lib/client/api";
import { formatCode, normalizeCode } from "@/lib/engagement/code-format";
import type { RedemptionPreview, RedemptionResult } from "@/lib/engagement/redemption";
import { ErrorText, useApiError } from "./ui";

/**
 * Coupon validation at the till. Three explicit steps: the code is read (typed or scanned), the server PREVIEWS it
 * (nothing changes), then a person presses "Confirm". The confirmation carries an idempotency key that stays the same
 * until it succeeds, so a double tap or a retry after a bad connection cannot redeem twice.
 */
export function RedeemScreen() {
  const t = useTranslations("Engagement.redeem");
  const f = useFormatter();
  const apiError = useApiError();
  const [input, setInput] = React.useState("");
  const [preview, setPreview] = React.useState<RedemptionPreview | null>(null);
  const [result, setResult] = React.useState<RedemptionResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<"preview" | "redeem" | null>(null);
  const key = React.useRef<string | null>(null);
  const [camera, setCamera] = React.useState<"off" | "on" | "denied">("off");
  const video = React.useRef<HTMLVideoElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const timer = React.useRef<number | null>(null);

  const stop = React.useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((x) => x.stop());
    stream.current = null;
    setCamera((c) => (c === "on" ? "off" : c));
  }, []);
  React.useEffect(() => stop, [stop]);

  const look = React.useCallback(async (raw: string) => {
    const code = normalizeCode(raw);
    if (!code) { setError(t("badCode")); setPreview(null); return; }
    setBusy("preview"); setError(null); setResult(null);
    const r = await api<RedemptionPreview>("/api/engagement/redemptions/preview", { method: "POST", body: { code: formatCode(code) } });
    setBusy(null);
    if (!r.ok) { setPreview(null); setError(r.status === 404 ? t("notFound") : apiError(r)); return; }
    key.current = crypto.randomUUID(); // one key per looked-up coupon
    setInput(formatCode(code));
    setPreview(r.data);
  }, [apiError, t]);

  async function startCamera() {
    setError(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setCamera("denied");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      const v = video.current!;
      v.srcObject = stream.current;
      await v.play();
      const detector = await makeDetector();
      setCamera("on");
      timer.current = window.setInterval(async () => {
        if (v.readyState < 2) return;
        for (const { rawValue } of await detector.detect(v).catch(() => [])) {
          if (normalizeCode(rawValue)) { stop(); navigator.vibrate?.(40); void look(rawValue); return; }
        }
      }, 300);
    } catch {
      stop();
      setCamera("denied");
    }
  }

  async function confirm() {
    if (!preview || !key.current) return;
    setBusy("redeem"); setError(null);
    const r = await api<RedemptionResult>("/api/engagement/redemptions", { method: "POST", body: { code: preview.coupon.code, idempotencyKey: key.current } });
    setBusy(null);
    if (r.ok) { setResult(r.data); setPreview(null); return; }
    setError(apiError(r));
    void look(preview.coupon.code); // show the state it is really in now
  }

  const reset = () => { setInput(""); setPreview(null); setResult(null); setError(null); key.current = null; };
  const BLOCK = { ALREADY_REDEEMED: t("blocked.ALREADY_REDEEMED"), EXPIRED: t("blocked.EXPIRED"), OFFER_SUSPENDED: t("blocked.OFFER_SUSPENDED") } as const;

  return (
    <div className="mx-auto grid w-full max-w-xl gap-5">
      <p className="rounded-md bg-muted p-3 text-sm">{t("notSales")}</p>

      {!result && (
        <Card className="grid gap-4">
          <form onSubmit={(e) => { e.preventDefault(); void look(input); }} className="grid gap-3">
            <Field id="rd-code" label={t("code")} hint={t("codeHint")} value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="font-mono" />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant={preview ? "outline" : "pop"} disabled={busy !== null || !input.trim()} aria-busy={busy === "preview"}><ScanLine />{busy === "preview" ? t("checking") : t("check")}</Button>
              {camera === "on" ? <Button type="button" variant="outline" onClick={stop}><CameraOff />{t("cameraOff")}</Button> : <Button type="button" variant="outline" onClick={startCamera}><Camera />{t("cameraOn")}</Button>}
            </div>
          </form>
          <div className={camera === "on" ? "overflow-hidden rounded-md bg-black" : "hidden"}><video ref={video} playsInline muted className="aspect-video w-full object-cover" aria-label={t("cameraLabel")} /></div>
          {camera === "denied" && <p role="status" className="text-sm text-muted-foreground">{t("cameraDenied")}</p>}
          <ErrorText>{error}</ErrorText>
        </Card>
      )}

      {preview && (
        <Card className="grid gap-3" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{preview.coupon.title}</h2>
            <span className={preview.canRedeem ? "inline-flex items-center gap-1 text-sm font-semibold text-success" : "inline-flex items-center gap-1 text-sm font-semibold text-danger"}>
              {preview.canRedeem ? <CircleCheck className="size-4" aria-hidden="true" /> : <CircleAlert className="size-4" aria-hidden="true" />}
              {preview.canRedeem ? t("valid") : BLOCK[preview.blockedBy!]}
            </span>
          </div>
          <p className="tabular text-3xl font-bold">{f.number(preview.coupon.discount, { maximumFractionDigits: 3 })} TND</p>
          <dl className="grid gap-1 text-sm">
            {preview.coupon.productLabel && <div className="flex gap-2"><dt className="text-muted-foreground">{t("product")}</dt><dd>{preview.coupon.productLabel}</dd></div>}
            <div className="flex gap-2"><dt className="text-muted-foreground">{t("session")}</dt><dd>{preview.session.name} · {preview.session.storeName}</dd></div>
            <div className="flex gap-2"><dt className="text-muted-foreground">{t("expires")}</dt><dd>{f.dateTime(new Date(preview.coupon.expiresAt), { dateStyle: "medium", timeStyle: "short" })}</dd></div>
            {preview.coupon.redeemedAt && <div className="flex gap-2"><dt className="text-muted-foreground">{t("redeemedAt")}</dt><dd>{f.dateTime(new Date(preview.coupon.redeemedAt), { dateStyle: "medium", timeStyle: "short" })}</dd></div>}
          </dl>
          {preview.coupon.redemptionInstructions && <p className="text-sm text-muted-foreground">{preview.coupon.redemptionInstructions}</p>}
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap gap-2">
            {preview.canRedeem && <Button variant="pop" size="lg" onClick={confirm} disabled={busy !== null} aria-busy={busy === "redeem"}>{busy === "redeem" ? t("redeeming") : t("confirm")}</Button>}
            <Button variant="outline" onClick={reset}>{t("another")}</Button>
          </div>
        </Card>
      )}

      {result && (
        <Card className="grid justify-items-start gap-3" role="status">
          <span className="inline-flex items-center gap-2 text-lg font-semibold text-success"><CircleCheck aria-hidden="true" />{result.replay ? t("doneAgain") : t("done")}</span>
          <p>{t("doneDetail", { title: result.coupon.title, amount: f.number(result.coupon.discount, { maximumFractionDigits: 3 }) })}</p>
          <Button variant="pop" onClick={reset}>{t("another")}</Button>
        </Card>
      )}
    </div>
  );
}
