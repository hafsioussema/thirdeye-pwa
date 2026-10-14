import * as React from "react";
import { cn } from "@/lib/utils";

// Light theme: border first. Dark theme: lighter surface, no shadow. Floating layers (menus, dialogs) use --shadow-float.
function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card" className={cn("rounded-lg border border-border bg-card p-6 text-card-foreground", className)} {...props} />;
}
function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return <h3 data-slot="card-title" className={cn("text-xl font-semibold leading-7", className)} {...props} />;
}
function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="card-description" className={cn("text-base text-muted-foreground", className)} {...props} />;
}

export { Card, CardTitle, CardDescription };
