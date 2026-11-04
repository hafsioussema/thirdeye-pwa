"use client";

import { Check, Lock, LockOpen, Paperclip, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/lib/campaigns/types";
import { api, type ApiResult } from "@/lib/client/api";
import { errorText } from "./shared";

/** Runs one API call at a time, refreshes the page on success, keeps the error to show next to the buttons. */
function useAction() {
  const t = useTranslations("Finance");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = async (call: () => Promise<ApiResult>) => {
    setPending(true);
    setError(null);
    const r = await call();
    setPending(false);
    if (r.ok) router.refresh();
    else setError(errorText(r, (k) => t(`errors.${k}`)));
  };
  return { pending, error, setError, run };
}

function ActionError({ error }: { error: string | null }) {
  return error ? <p role="alert" className="basis-full text-sm font-medium text-danger">{error}</p> : null;
}

export function AllocationActions({ id, name, status }: { id: string; name: string; status: "active" | "closed" | "exceeded" }) {
  const t = useTranslations("Finance");
  const { pending, error, run } = useAction();
  const closed = status === "closed";

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        onClick={() => run(() => api(`/api/finance/allocations/${id}`, { method: "PUT", body: { status: closed ? "active" : "closed" } }))}
      >
        {closed ? <LockOpen /> : <Lock />}{t(closed ? "actions.reopen" : "actions.close")}<span className="sr-only">: {name}</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="text-danger hover:text-danger"
        disabled={pending}
        onClick={() => {
          if (window.confirm(t("actions.confirmDelete", { name }))) void run(() => api(`/api/finance/allocations/${id}`, { method: "DELETE" }));
        }}
      >
        <Trash2 />{t("actions.delete")}<span className="sr-only">: {name}</span>
      </Button>
      <ActionError error={error} />
    </div>
  );
}

export function TransactionActions({
  id,
  label,
  status,
  hasReceipt,
}: {
  id: string;
  label: string;
  status: "pending" | "validated" | "rejected";
  hasReceipt: boolean;
}) {
  const t = useTranslations("Finance");
  const { pending, error, setError, run } = useAction();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const setStatus = (next: "validated" | "rejected") =>
    run(() => api(`/api/finance/transactions/${id}`, { method: "PUT", body: { status: next } }));

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > RECEIPT_MAX_BYTES || !(RECEIPT_TYPES as readonly string[]).includes(file.type)) {
      setError(t("errors.receipt"));
      return;
    }
    const form = new FormData();
    form.append("file", file);
    void run(() => api(`/api/finance/transactions/${id}/receipt`, { method: "POST", body: form }));
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {hasReceipt ? (
        <Button asChild variant="ghost" size="sm">
          <a href={`/api/finance/transactions/${id}/receipt`} target="_blank" rel="noopener">
            <Paperclip />{t("actions.view")}<span className="sr-only">: {label}</span>
          </a>
        </Button>
      ) : (
        <>
          <input ref={fileInput} type="file" accept={RECEIPT_TYPES.join(",")} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} />
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => fileInput.current?.click()}>
            <Paperclip />{t("actions.attach")}<span className="sr-only">: {label}</span>
          </Button>
        </>
      )}
      {status === "pending" && (
        <>
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => setStatus("validated")}>
            <Check />{t("actions.validate")}<span className="sr-only">: {label}</span>
          </Button>
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => setStatus("rejected")}>
            <X />{t("actions.reject")}<span className="sr-only">: {label}</span>
          </Button>
        </>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="text-danger hover:text-danger"
        disabled={pending}
        onClick={() => {
          if (window.confirm(t("actions.confirmDelete", { name: label }))) void run(() => api(`/api/finance/transactions/${id}`, { method: "DELETE" }));
        }}
      >
        <Trash2 />{t("actions.delete")}<span className="sr-only">: {label}</span>
      </Button>
      <ActionError error={error} />
    </div>
  );
}
