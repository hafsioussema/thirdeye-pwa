import { Archive, CircleAlert, CircleCheck, CircleHelp, MapPin, Package, Truck, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AssetCondition, AssetStatus } from "@/lib/logistics/schemas";

// Status and condition always show an icon and a word, never colour alone. Labels come translated from the caller.

const STATUS = {
  depot: { tone: "neutral", Icon: Archive },
  transit: { tone: "info", Icon: Truck },
  site: { tone: "success", Icon: MapPin },
  maintenance: { tone: "warning", Icon: Wrench },
  lost: { tone: "danger", Icon: CircleHelp },
} as const satisfies Record<AssetStatus, { tone: string; Icon: unknown }>;

const CONDITION = {
  good: { tone: "success", Icon: CircleCheck },
  worn: { tone: "warning", Icon: Package },
  damaged: { tone: "danger", Icon: CircleAlert },
} as const satisfies Record<AssetCondition, { tone: string; Icon: unknown }>;

export const statusIcon = (s: AssetStatus) => STATUS[s].Icon;

export function StatusBadge({ status, label }: { status: AssetStatus; label: string }) {
  const { tone, Icon } = STATUS[status];
  return <Badge tone={tone} icon={<Icon />}>{label}</Badge>;
}

export function ConditionBadge({ condition, label }: { condition: AssetCondition; label: string }) {
  const { tone, Icon } = CONDITION[condition];
  return <Badge tone={tone} icon={<Icon />}>{label}</Badge>;
}
