import { getTranslations } from "next-intl/server";

/** A real sequence, so numbers are meaningful: a connected timeline (vertical rail on phones, horizontal from `lg`). */
export async function HowItWorks() {
  const t = await getTranslations("Landing.how");
  const steps = t.raw("steps") as { title: string; text: string }[];
  return (
    <section id="fonctionnement" aria-labelledby="how-title" className="scroll-mt-6 rounded-lg bg-card px-5 py-14 sm:px-10 sm:py-20">
      <h2 id="how-title" className="max-w-[24ch] text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-tight">{t("title")}</h2>
      <ol className="mt-12 grid lg:grid-cols-4 lg:gap-6">
        {steps.map((s, i) => (
          <li key={s.title} className="relative grid content-start gap-1 pb-10 ps-16 last:pb-0 lg:pb-0 lg:ps-0 lg:pt-16">
            <span aria-hidden="true" className="tabular absolute start-0 top-0 grid size-11 place-items-center rounded-pill bg-primary text-lg font-bold text-primary-foreground">{i + 1}</span>
            {i < steps.length - 1 && (
              <span aria-hidden="true" className="absolute start-[1.3rem] top-12 bottom-1 w-0.5 bg-input lg:bottom-auto lg:start-14 lg:end-0 lg:top-[1.3rem] lg:h-0.5 lg:w-auto" />
            )}
            <h3 className="text-xl font-semibold">{s.title}</h3>
            <p className="max-w-[30ch] text-muted-foreground">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
