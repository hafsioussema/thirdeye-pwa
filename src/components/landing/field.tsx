import { CheckCircle2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { MissionCard } from "@/components/app/mission-card";
import { PhoneFrame } from "./phone-frame";

export async function Field() {
  const t = await getTranslations("Landing.field");
  const points = t.raw("points") as string[];
  return (
    <section id="terrain" aria-labelledby="field-title" className="scroll-mt-6 py-16 sm:py-24">
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <div className="grid content-start gap-5">
          <h2 id="field-title" className="max-w-[20ch] text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-tight">{t("title")}</h2>
          <p className="max-w-[50ch] text-lg text-muted-foreground">{t("lead")}</p>
          <ul className="mt-2 grid gap-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" /><span className="text-lg">{p}</span></li>
            ))}
          </ul>
        </div>
        <figure className="lg:order-first">
          <PhoneFrame>
            <MissionCard eyebrow={t("mission")} store={t("store")} slot={t("slot")} distance={t("distance")} accuracy={t("gps")} action={t("checkin")} />
          </PhoneFrame>
          <figcaption className="mt-4 text-center text-sm text-muted-foreground">{t("example")}</figcaption>
        </figure>
      </div>
    </section>
  );
}
