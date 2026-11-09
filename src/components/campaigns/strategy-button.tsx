import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Opens the AI strategy planner. */
export function StrategyButton() {
  const t = useTranslations("Campaigns.strategy");
  return <Button asChild variant="outline"><Link href="/app/campagnes/strategie"><Sparkles />{t("open")}</Link></Button>;
}
