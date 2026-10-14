import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// A pill that classifies content. Status badges always carry an icon or word, never colour alone: pass `icon`.
const badgeVariants = cva("inline-flex items-center gap-1.5 rounded-pill px-3 py-1 text-sm font-medium [&_svg]:size-4", {
  variants: {
    tone: {
      neutral: "bg-muted text-foreground",
      success: "bg-success-soft text-success",
      warning: "bg-warning-soft text-warning",
      danger: "bg-danger-soft text-danger",
      info: "bg-info-soft text-info",
    },
  },
  defaultVariants: { tone: "neutral" },
});

function Badge({ className, tone, icon, children, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { icon?: React.ReactNode }) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props}>
      {icon && <span aria-hidden="true" className="inline-flex">{icon}</span>}
      {children}
    </span>
  );
}

export { Badge };
