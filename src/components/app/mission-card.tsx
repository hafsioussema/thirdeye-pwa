import { MapPin, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type MissionCardProps = {
  eyebrow: string;
  store: string;
  slot: string;
  distance: string;
  accuracy: string;
  action: string;
  onAction?: () => void;
  disabled?: boolean;
  status?: React.ReactNode;
  className?: string;
  /** Heading level of the store name: 2 on a page whose h1 is the page title, 3 inside a section (landing). */
  headingLevel?: 2 | 3;
};

/** One field mission with its check-in action. Used by the real app screen and, with static props, by the landing phone mock. */
export function MissionCard({ eyebrow, store, slot, distance, accuracy, action, onAction, disabled, status, className, headingLevel = 3 }: MissionCardProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cn("grid gap-3", className)}>
      <div>
        <p className="text-sm font-medium text-muted-foreground">{eyebrow}</p>
        <Heading className="text-xl font-bold leading-7">{store}</Heading>
        <p className="tabular text-sm text-muted-foreground">{slot}</p>
      </div>
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-md border border-border bg-muted" aria-hidden="true">
        <svg viewBox="0 0 200 150" className="absolute inset-0 size-full">
          <path d="M0 110 L200 70 M60 0 L90 150 M150 0 L120 150" stroke="var(--border-strong)" strokeWidth="6" fill="none" strokeLinecap="round" opacity=".5" />
          <circle cx="100" cy="75" r="34" fill="var(--primary)" opacity=".14" />
        </svg>
        <span className="relative grid size-11 place-items-center rounded-pill bg-pop text-pop-foreground"><MapPin className="size-6" /></span>
      </div>
      <p className="flex items-center gap-2 text-sm"><Navigation className="size-4 text-primary" aria-hidden="true" />{distance}</p>
      {accuracy && <p className="-mt-2 text-sm text-muted-foreground">{accuracy}</p>}
      {status}
      <Button variant="pop" className="w-full" onClick={onAction} disabled={disabled} tabIndex={onAction ? undefined : -1}>{action}</Button>
    </div>
  );
}
