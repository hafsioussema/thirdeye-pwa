import { cn } from "@/lib/utils";

export function PageHeader({ title, lead, action, className }: { title: string; lead?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="grid gap-1">
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{title}</h1>
        {lead && <p className="max-w-[56ch] text-muted-foreground">{lead}</p>}
      </div>
      {action}
    </div>
  );
}
