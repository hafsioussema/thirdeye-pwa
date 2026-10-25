import { Archive, Ban, CircleAlert, CircleCheck, CircleDashed, CircleHelp, ClipboardList, MapPin, Package, PackageCheck, PackageOpen, Route, Truck, Wrench } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { OrderStatus, TourStatus } from "@/lib/logistics/delivery-schemas";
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

const ORDER = {
  draft: { tone: "neutral", Icon: CircleDashed },
  confirmed: { tone: "info", Icon: ClipboardList },
  preparing: { tone: "warning", Icon: PackageOpen },
  ready: { tone: "success", Icon: PackageCheck },
  in_transit: { tone: "info", Icon: Truck },
  delivered: { tone: "success", Icon: CircleCheck },
  delivered_issues: { tone: "danger", Icon: CircleAlert },
  cancelled: { tone: "neutral", Icon: Ban },
} as const satisfies Record<OrderStatus, { tone: string; Icon: unknown }>;

const TOUR = {
  planned: { tone: "neutral", Icon: Route },
  started: { tone: "info", Icon: Truck },
  done: { tone: "success", Icon: CircleCheck },
} as const satisfies Record<TourStatus, { tone: string; Icon: unknown }>;

export function OrderBadge({ status, label }: { status: OrderStatus; label: string }) {
  const { tone, Icon } = ORDER[status];
  return <Badge tone={tone} icon={<Icon />}>{label}</Badge>;
}

export function TourBadge({ status, label }: { status: TourStatus; label: string }) {
  const { tone, Icon } = TOUR[status];
  return <Badge tone={tone} icon={<Icon />}>{label}</Badge>;
}
