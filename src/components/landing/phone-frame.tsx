import { cn } from "@/lib/utils";

/** Plain CSS phone bezel around a real component. */
export function PhoneFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative mx-auto w-[17.5rem] rounded-[2.75rem] border-[10px] border-input bg-background shadow-[var(--shadow-float)]", className)}>
      <div aria-hidden="true" className="absolute inset-x-0 top-2 mx-auto h-1.5 w-16 rounded-pill bg-input" />
      <div className="overflow-hidden rounded-[2rem] bg-background px-4 pb-5 pt-8">{children}</div>
    </div>
  );
}
