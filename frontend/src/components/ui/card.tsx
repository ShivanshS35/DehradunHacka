import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section data-slot="card" className={cn("flex min-w-0 flex-col neu rounded-card border bg-card p-4 min-[26rem]:p-5 text-card-foreground sm:p-6", className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2", className)} {...props} />;
}

export function CardTitle({ className, children, ...props }: ComponentProps<"h3">) {
  return <h3 data-slot="card-title" className={cn("flex items-center gap-2 text-[0.9375rem] font-semibold [&_svg]:size-[1.125rem] [&_svg]:text-muted-foreground", className)} {...props}>{children}</h3>;
}

/** Sits at the bottom of the card, whatever the height of the row. */
export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("mt-auto pt-4 text-sm text-muted-foreground", className)} {...props} />;
}
