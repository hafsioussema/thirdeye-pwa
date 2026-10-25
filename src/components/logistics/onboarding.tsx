"use client";

import { CircleCheck, Circle, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useStored } from "./use-stored";

const SHOWN = ["shown", "hidden"] as const;

/**
 * Getting started, in four steps ticked from real data: a depot, equipment, labels printed (ticked once a piece has been
 * scanned somewhere, since printing leaves no trace), a first scan. Gone once all are done, or when dismissed.
 */
export function Onboarding({ done }: { done: { depot: boolean; assets: boolean; moved: boolean } }) {
  const t = useTranslations("App.logistics.start");
  const [shown, setShown] = useStored("logistics.onboarding", "shown", SHOWN);
  const steps = [
    { key: "depot", ok: done.depot, href: "/app/logistique/lieux" },
    { key: "assets", ok: done.assets, href: null },
    { key: "labels", ok: done.moved, href: "/app/logistique/etiquettes" },
    { key: "scan", ok: done.moved, href: "/app/logistique/scan" },
  ] as const;
  const left = steps.filter((s) => !s.ok).length;
  if (left === 0 || shown === "hidden") return null;
  const next = steps.find((s) => !s.ok)!.key;

  return (
    <Card className="relative grid gap-3 p-4 sm:p-5">
      <div className="pe-12">
        <h2 className="text-lg font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("left", { count: left })}</p>
      </div>
      <Button variant="ghost" size="icon" className="absolute end-2 top-2" aria-label={t("hide")} onClick={() => setShown("hidden")}><X /></Button>
      <ol className="grid gap-2 sm:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.key} className={`flex items-start gap-3 rounded-md border p-3 ${s.key === next ? "border-primary" : "border-border"}`}>
            {s.ok ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" /> : <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <div className="grid gap-0.5">
              <p className={`font-medium ${s.ok ? "text-muted-foreground line-through" : ""}`}>
                <span className="sr-only">{s.ok ? t("done") : t("todo")} </span>{i + 1}. {t(`steps.${s.key}.title`)}
              </p>
              {!s.ok && (
                <p className="text-sm text-muted-foreground">
                  {t(`steps.${s.key}.text`)}
                  {s.href && s.key === next && <> <Link href={s.href} className="font-medium text-primary underline underline-offset-4">{t(`steps.${s.key}.link`)}</Link></>}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
