import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const fmt = new Intl.NumberFormat("fr-FR");

/** One campaign as a compact card. Shared by the dashboard (phones) and the landing page (real component, sample data). */
export function CampaignCard({ name, meta, budget, statusLabel, tone, icon, className }: {
  name: string; meta: string; budget: number; statusLabel: string;
  tone: "success" | "warning" | "neutral"; icon: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("grid gap-2 rounded-lg border border-border bg-card p-4 text-card-foreground", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">{name}</p>
        <Badge tone={tone} icon={icon}>{statusLabel}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">{meta}</p>
      <p className="tabular text-lg font-bold">{fmt.format(budget)} TND</p>
    </div>
  );
}
