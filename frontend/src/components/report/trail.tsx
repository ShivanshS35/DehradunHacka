import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A dated line of entries, newest first. The dot is filled when the entry is a finding. */
export const Trail = ({ children, label }: { children: ReactNode; label?: string }) => <ol aria-label={label} className="grid">{children}</ol>;

export function TrailItem({ tone, date, children, className }: { tone?: "mismatch"; date: ReactNode; children: ReactNode; className?: string }) {
  return <li className={cn("group/item relative grid grid-cols-[0.75rem_1fr] gap-x-3 pb-4 last:pb-0", className)}>
    <span aria-hidden className="absolute top-3 bottom-0 left-[0.3125rem] w-px bg-border-strong group-last/item:hidden" />
    <span aria-hidden className={cn("relative mt-[0.4375rem] size-2.5 rounded-full border-2", tone ? "border-mismatch bg-mismatch" : "border-muted-foreground bg-card")} />
    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4"><div className="min-w-0 text-[0.9375rem] wrap-anywhere">{children}</div><div className="data shrink-0 text-sm text-muted-foreground">{date}</div></div>
  </li>;
}
