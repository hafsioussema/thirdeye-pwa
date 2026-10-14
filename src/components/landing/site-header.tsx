"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

const links = [
  { href: "#audiences", key: "audiences" },
  { href: "#fonctionnement", key: "how" },
  { href: "#terrain", key: "field" },
] as const;

/** Lives inside the hero panel (on `bg-primary`). Inline links from `md`, a disclosure menu below. */
export function SiteHeader() {
  const t = useTranslations("Landing.nav");
  const [open, setOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const link = "inline-flex min-h-11 items-center rounded-sm px-3 font-medium underline-offset-4 hover:underline";
  return (
    <header className="relative flex items-center justify-between gap-4">
      <Link href="/" className="rounded-pill" aria-label="ThirdEye">
        <Logo inverted />
      </Link>
      <nav aria-label={t("main")} className="hidden items-center gap-1 lg:flex">
        {links.map((l) => (
          <a key={l.key} href={l.href} className={link}>{t(l.key)}</a>
        ))}
      </nav>
      <div className="hidden items-center gap-2 lg:flex">
        <Button asChild variant="ghost" className="text-panel-foreground hover:bg-panel-foreground/15">
          <Link href="/connexion">{t("login")}</Link>
        </Button>
        <Button asChild variant="pop">
          <Link href="/inscription">{t("demo")}</Link>
        </Button>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="text-panel-foreground hover:bg-panel-foreground/15 lg:hidden"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={open ? t("close") : t("menu")}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X /> : <Menu />}
      </Button>
      {open && (
        <div id={menuId} className="absolute inset-x-0 top-full z-20 mt-3 grid gap-1 rounded-lg bg-card p-3 text-card-foreground shadow-[var(--shadow-float)] lg:hidden">
          {links.map((l) => (
            <a key={l.key} href={l.href} onClick={() => setOpen(false)} className="inline-flex min-h-12 items-center rounded-sm px-3 text-lg font-medium hover:bg-muted">
              {t(l.key)}
            </a>
          ))}
          <div className="mt-2 grid gap-2 border-t border-border pt-3">
            <Button asChild variant="outline"><Link href="/connexion">{t("login")}</Link></Button>
            <Button asChild variant="pop"><Link href="/inscription">{t("demo")}</Link></Button>
          </div>
        </div>
      )}
    </header>
  );
}
