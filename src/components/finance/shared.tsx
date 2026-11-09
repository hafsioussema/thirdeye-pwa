"use client";

import { X } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { ApiResult } from "@/lib/client/api";

export const selectClass = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";

/** "2026-03-31" -> ISO at UTC midnight (start) or end of day (end), as the finance API expects datetimes. */
export const dayToIso = (day: string, end = false) => `${day}T${end ? "23:59:59.999" : "00:00:00.000"}Z`;

/**
 * What to tell the user about a failed call. The finance API already answers in French with a sentence fit for
 * the user (e.g. "Cette allocation budgétaire est clôturée"), except for schema errors, which stay generic.
 */
export function errorText(r: ApiResult, t: (key: "network" | "generic") => string): string {
  if (r.network) return t("network");
  const body = r.data as { message?: unknown; code?: unknown } | null;
  if (r.status >= 400 && r.status < 500 && body?.code !== "VALIDATION_ERROR" && typeof body?.message === "string") {
    return body.message;
  }
  return t("generic");
}

/** Modal form layout shared by the finance dialogs: full screen on phones, centered card from `sm`. */
export function DialogShell({
  dialogRef,
  titleId,
  title,
  lead,
  closeLabel,
  errorsTitle,
  messages,
  pending,
  submitLabel,
  onSubmit,
  onClose,
  children,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  titleId: string;
  title: string;
  lead: string;
  closeLabel: string;
  errorsTitle: string;
  messages: string[];
  pending: boolean;
  submitLabel: string;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const summary = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (messages.length) summary.current?.focus();
  }, [messages.length]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-lg sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
    >
      <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
          <div className="grid gap-1">
            <h2 id={titleId} className="text-xl font-bold">{title}</h2>
            <p className="text-sm text-muted-foreground">{lead}</p>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={() => dialogRef.current?.close()} aria-label={closeLabel}>
            <X />
          </Button>
        </header>

        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-5 sm:px-6">
          {messages.length > 0 && (
            <div ref={summary} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
              <p className="font-semibold">{errorsTitle}</p>
              <ul className="mt-1 grid gap-0.5">
                {messages.map((m) => <li key={m}>{m}</li>)}
              </ul>
            </div>
          )}
          {children}
        </div>

        <footer className="flex justify-end gap-2 border-t border-border px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 sm:pb-5">
          <Button type="button" variant="ghost" onClick={() => dialogRef.current?.close()}>{closeLabel}</Button>
          <Button type="submit" disabled={pending} aria-busy={pending || undefined}>{submitLabel}</Button>
        </footer>
      </form>
    </dialog>
  );
}
