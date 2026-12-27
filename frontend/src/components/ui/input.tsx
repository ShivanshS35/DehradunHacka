import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn("h-11 neu-in w-full min-w-0 rounded-control border border-input bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-foreground focus-visible:outline-1 focus-visible:outline-offset-0 disabled:opacity-60 aria-invalid:border-critical", className)} {...props} />;
}

/** A label above its control, with room for a hint. */
export function Field({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return <label className={cn("grid gap-1.5 text-sm font-medium text-soft", className)}>{label}{children}{hint && <span className="font-normal text-muted-foreground">{hint}</span>}</label>;
}
