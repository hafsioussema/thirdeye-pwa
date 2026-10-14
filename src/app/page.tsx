import { Audiences } from "@/components/landing/audiences";
import { FinalCta, SiteFooter } from "@/components/landing/cta-footer";
import { Field } from "@/components/landing/field";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Roi } from "@/components/landing/roi";

// Inset rounded panels on the page ground (see docs/design/01-direction.md, "Landing page").
export default function Home() {
  return (
    <div className="mx-auto grid w-full max-w-[1280px] gap-4 px-3 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5 sm:pt-5">
      <main id="main" className="grid gap-4">
        <Hero />
        <Audiences />
        <HowItWorks />
        <Roi />
        <Field />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}
