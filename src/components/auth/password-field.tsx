"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Password input with a visible label, show/hide toggle and hint/error wired with aria. Pasting and password managers stay enabled. */
export function PasswordField({
  id,
  label,
  hint,
  error,
  autoComplete,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & { id: string; label: string; hint?: string; error?: string }) {
  const t = useTranslations("Auth.login");
  const [shown, setShown] = React.useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
          className="pe-14"
          {...props}
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-pressed={shown}
          aria-label={shown ? t("hide") : t("show")}
          className="absolute inset-y-0 end-0 grid w-12 place-items-center rounded-e-sm text-muted-foreground hover:text-foreground"
        >
          {shown ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
        </button>
      </div>
      {hint && !error && <p id={hintId} className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={errorId} className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
