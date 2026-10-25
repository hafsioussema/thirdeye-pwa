"use client";

import { Search, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";

/**
 * Searches the campaigns by name or client as you type (the query stays in the URL, ?q=). Without JavaScript it is a
 * plain GET form: Enter submits. The status filter is kept.
 */
export function CampaignSearch({ q, status }: { q?: string; status?: string }) {
  const t = useTranslations("Campaigns.filters");
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = React.useState(q ?? "");
  const [, startTransition] = React.useTransition();
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  function go(next: string) {
    const params = new URLSearchParams({ ...(status && { status }), ...(next.trim() && { q: next.trim() }) }).toString();
    startTransition(() => router.replace(params ? `${pathname}?${params}` : pathname, { scroll: false }));
  }

  function onChange(next: string) {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => go(next), 300);
  }

  React.useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <form method="get" action={pathname} role="search" className="grid w-full gap-1.5 lg:w-80" onSubmit={(e) => { e.preventDefault(); go(value); }}>
      {status && <input type="hidden" name="status" value={status} />}
      <label htmlFor="campaign-search" className="text-sm font-medium">{t("search")}</label>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          id="campaign-search"
          name="q"
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={80}
          autoComplete="off"
          placeholder={t("searchPlaceholder")}
          className="min-h-11 w-full rounded-pill border border-input bg-card ps-11 pe-11 text-base text-foreground placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            onClick={() => { clearTimeout(timer.current); setValue(""); go(""); }}
            aria-label={t("clear")}
            className="absolute end-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-pill text-muted-foreground hover:text-foreground"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>
    </form>
  );
}
