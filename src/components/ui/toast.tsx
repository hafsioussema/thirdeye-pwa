"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

type ToastInput = { text: string; tone?: "ok" | "error"; action?: { label: string; run: () => void } };
type Toast = ToastInput & { id: number };

const ToastContext = React.createContext<(t: ToastInput) => void>(() => {});

/** Show a short message ("3 pièces déplacées") with an optional action ("Annuler"). */
export const useToast = () => React.useContext(ToastContext);

const LIFETIME = 6000;

/**
 * Short-lived messages at the bottom of the screen, above the phone's bottom bar. Read out politely by screen readers,
 * they stay while hovered or focused (time to reach "Annuler"), and can be closed. One at a time is plenty: a new one
 * replaces the previous.
 */
export function ToastProvider({ children, closeLabel }: { children: React.ReactNode; closeLabel: string }) {
  const [toast, setToast] = React.useState<Toast | null>(null);
  const [held, setHeld] = React.useState(false);
  const push = React.useCallback((t: ToastInput) => setToast({ ...t, id: Date.now() }), []);

  React.useEffect(() => {
    if (!toast || held) return;
    const timer = window.setTimeout(() => setToast(null), LIFETIME);
    return () => window.clearTimeout(timer);
  }, [toast, held]);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 lg:bottom-6 print:hidden">
        {toast && (
          <div
            key={toast.id}
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocus={() => setHeld(true)}
            onBlur={() => setHeld(false)}
            className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg border border-border bg-card py-2 pe-2 ps-4 text-card-foreground shadow-lg animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none"
          >
            {toast.tone === "error" ? <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden="true" /> : <CircleCheck className="size-5 shrink-0 text-success" aria-hidden="true" />}
            <p className={cn("flex-1 text-sm font-medium", toast.tone === "error" && "text-danger")}>{toast.text}</p>
            {toast.action && (
              <button
                type="button"
                onClick={() => { const run = toast.action!.run; setToast(null); setHeld(false); run(); }}
                className="min-h-11 rounded-md px-3 text-sm font-semibold text-primary hover:bg-muted"
              >
                {toast.action.label}
              </button>
            )}
            <button type="button" aria-label={closeLabel} onClick={() => { setToast(null); setHeld(false); }} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
