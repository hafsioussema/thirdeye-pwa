import { CheckCircle2, Clock, FileText, XCircle } from "lucide-react";
import { notFound } from "next/navigation";
import { useTranslations } from "next-intl";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";

export const metadata = { title: "Design", robots: { index: false } };

const swatches = ["bg", "surface", "border", "border-strong", "ink", "ink-muted", "primary", "accent", "accent-strong", "muted"];

// Internal kitchen sink: lets us eyeball every primitive in both themes. 404 in production.
export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const t = useTranslations("Design");
  return (
    <main id="main" className="mx-auto grid max-w-5xl gap-10 px-4 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Logo />
        <ThemeToggle />
      </header>
      <div className="grid gap-2">
        <h1 className="text-4xl font-bold">{t("title")}</h1>
        <p className="max-w-prose text-lg text-muted-foreground">{t("intro")}</p>
      </div>

      <section aria-labelledby="s-buttons" className="grid gap-4">
        <h2 id="s-buttons" className="text-2xl font-semibold">{t("buttons")}</h2>
        <div className="flex flex-wrap gap-3">
          <Button>{t("primary")}</Button>
          <Button variant="pop">{t("pop")}</Button>
          <Button variant="outline">{t("secondary")}</Button>
          <Button variant="ghost">{t("ghost")}</Button>
          <Button variant="destructive">{t("danger")}</Button>
          <Button variant="link">{t("secondary")}</Button>
          <Button disabled>{t("disabled")}</Button>
        </div>
      </section>

      <section aria-labelledby="s-fields" className="grid gap-4">
        <h2 id="s-fields" className="text-2xl font-semibold">{t("fields")}</h2>
        <div className="grid max-w-md gap-4">
          <Field id="email" type="email" autoComplete="email" inputMode="email" label={t("emailLabel")} hint={t("emailHint")} />
          <Field id="password" type="password" autoComplete="new-password" label={t("passwordLabel")} error={t("passwordError")} defaultValue="abc" />
        </div>
      </section>

      <section aria-labelledby="s-tags" className="grid gap-4">
        <h2 id="s-tags" className="text-2xl font-semibold">{t("tags")}</h2>
        <div className="flex flex-wrap gap-3">
          <Badge tone="success" icon={<CheckCircle2 />}>{t("success")}</Badge>
          <Badge tone="warning" icon={<Clock />}>{t("warning")}</Badge>
          <Badge tone="danger" icon={<XCircle />}>{t("danger")}</Badge>
          <Badge tone="info" icon={<FileText />}>{t("info")}</Badge>
          <Badge>Hypermarché</Badge>
        </div>
      </section>

      <section aria-labelledby="s-cards" className="grid gap-4">
        <h2 id="s-cards" className="text-2xl font-semibold">{t("cards")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="grid gap-3">
            <Badge className="w-fit">Hypermarché</Badge>
            <CardTitle>{t("cardTitle")}</CardTitle>
            <CardDescription>{t("cardBody")}</CardDescription>
            <p className="text-sm text-muted-foreground">{t("price")}</p>
            <p className="tabular text-3xl font-bold">2 450,00 TND</p>
            <Button variant="pop" className="w-fit">{t("primary")}</Button>
          </Card>
          <Card className="grid content-start gap-2">
            {swatches.map((s) => (
              <div key={s} className="flex items-center gap-3 text-sm">
                <span className="size-6 rounded-sm border border-border" style={{ background: `var(--${s})` }} aria-hidden="true" />
                <code className="tabular">--{s}</code>
              </div>
            ))}
          </Card>
        </div>
      </section>
    </main>
  );
}
