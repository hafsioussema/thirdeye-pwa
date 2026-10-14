import * as React from "react";
import { cn } from "@/lib/utils";

// 3:1 control border (`input` = border-strong), 44px+ tall, 16px text so iOS never zooms on focus.
function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "min-h-12 w-full rounded-sm border border-input bg-card px-4 text-base text-foreground placeholder:text-muted-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger aria-[invalid=true]:bg-danger-soft/40",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
