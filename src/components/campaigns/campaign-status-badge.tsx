import { Archive, CalendarClock, CircleCheck, History, PencilLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { CampaignStatus } from "@/lib/campaigns/types";

const tone = { draft: "neutral", planned: "info", active: "success", finished: "neutral", archived: "neutral" } as const;
const icon = { draft: <PencilLine />, planned: <CalendarClock />, active: <CircleCheck />, finished: <History />, archived: <Archive /> };

/** A campaign's status as a badge: an icon and a word, never colour alone. */
export function CampaignStatusBadge({ status, className }: { status: CampaignStatus; className?: string }) {
  const t = useTranslations("Campaigns");
  return <Badge tone={tone[status]} icon={icon[status]} className={className}>{t(`status.${status}`)}</Badge>;
}
