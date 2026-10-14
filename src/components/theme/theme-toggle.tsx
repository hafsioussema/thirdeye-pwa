"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const options = [
  { value: "light", Icon: Sun },
  { value: "system", Icon: Monitor },
  { value: "dark", Icon: Moon },
] as const;

const subscribe = () => () => {};

/** Three-way segmented control. A radiogroup, 44px targets, current choice also marked by a filled surface (not colour alone). */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useTranslations("Common.theme");
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false); // theme is unknown on the server
  return (
    <div role="radiogroup" aria-label={t("label")} className={cn("inline-flex rounded-pill border border-input bg-card p-1", className)}>
      {options.map(({ value, Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={t(value)}
            onClick={() => setTheme(value)}
            className={cn("inline-flex size-11 items-center justify-center rounded-pill transition-colors", active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted")}
          >
            <Icon className="size-5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
