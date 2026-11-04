"use client";

import { Download, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { sessionFetch } from "@/lib/client/api";

/** Period picker + download. Fetches the PDF (refreshing the session if needed) and saves it as a file. */
export function ReportDownload() {
  const t = useTranslations("Finance");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function download(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (from && to && from > to) {
      setError(t("errors.dates"));
      return;
    }
    setPending(true);
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    try {
      const res = await sessionFetch(`/api/finance/report/pdf${params.size ? `?${params}` : ""}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(res.status < 500 && body?.message ? body.message : t("errors.generic"));
        return;
      }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "rapport-financier.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError(t("errors.network"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={download} noValidate className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field id="report-from" type="date" label={t("report.from")} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        <Field id="report-to" type="date" label={t("report.to")} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <Button type="submit" variant="outline" disabled={pending} aria-busy={pending || undefined} className="justify-self-start">
        {pending ? <Loader2 className="animate-spin" /> : <Download />}
        {t(pending ? "report.downloading" : "report.download")}
      </Button>
    </form>
  );
}
