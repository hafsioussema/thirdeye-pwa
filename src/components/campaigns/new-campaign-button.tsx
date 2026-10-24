import { Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Opens the campaign creation page. */
export function NewCampaignButton() {
  const t = useTranslations("Campaigns");
  return <Button asChild variant="pop"><Link href="/app/campagnes/nouvelle"><Plus />{t("new")}</Link></Button>;
}
