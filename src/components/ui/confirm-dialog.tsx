'use client';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { Button } from './button';

export interface ConfirmOptions { title: string; body: string; confirmLabel: string; destructive?: boolean }

/** Themed replacement for window.confirm: `if (await confirm({...})) ...`. Render the returned element once. */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [request, setRequest] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>(resolve => setRequest(old => { old?.resolve(false); return { options, resolve }; })), []);
  const element = request ? <ConfirmDialog {...request.options} onClose={ok => { request.resolve(ok); setRequest(null); }} /> : null;
  return [confirm, element];
}

function ConfirmDialog({ title, body, confirmLabel, destructive = false, onClose }: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const t = useTranslations('Confirm');
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog?.open) dialog?.showModal();
    // Destructive choices start on the safe answer.
    (destructive ? cancelRef.current : dialog?.querySelector<HTMLButtonElement>('[data-confirm]'))?.focus();
    return () => dialog?.close();
  }, [destructive]);
  const Icon = destructive ? AlertTriangle : HelpCircle;
  return <dialog ref={ref} role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} className="confirm-dialog m-auto w-[min(92vw,440px)] rounded-lg border border-input bg-card p-0 text-card-foreground backdrop:bg-background/80"
    onCancel={e => { e.preventDefault(); onClose(false); }}
    // Keys stay in the dialog: Escape or Delete must not reach page shortcuts underneath.
    onKeyDown={e => e.stopPropagation()}
    onClick={e => { if (e.target === e.currentTarget) onClose(false); }}>
    <div className="p-5">
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${destructive ? 'bg-danger-soft text-danger' : 'bg-info-soft text-info'}`}><Icon className="size-5" /></span>
      <div className="grid gap-1.5">
        <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
        <p id={`${id}-body`} className="text-sm text-muted-foreground">{body}</p>
      </div>
    </div>
    <div className="mt-5 flex flex-wrap justify-end gap-2">
      <Button ref={cancelRef} variant="outline" onClick={() => onClose(false)}>{t('cancel')}</Button>
      <Button data-confirm variant={destructive ? 'destructive' : 'default'} onClick={() => onClose(true)}>{confirmLabel}</Button>
    </div>
    </div>
  </dialog>;
}
