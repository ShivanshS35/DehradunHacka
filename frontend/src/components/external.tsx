import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { safe } from "../api";
import { cn } from "@/lib/utils";

/** A link out to where something came from. Without a safe address it's just text. */
export function External({ href, children, className }: { href?: string; children: ReactNode; className?: string }) {
  const to = href && safe(href);
  if (!to) return <span className={className}>{children}</span>;
  return <a href={to} target="_blank" rel="noopener noreferrer nofollow" className={cn("group/ext inline-flex max-w-full items-baseline gap-1 rounded-md link-line hover:text-foreground", className)}>
    <span className="min-w-0 wrap-anywhere">{children}</span>
    <ArrowUpRight className="size-3.5 shrink-0 translate-y-0.5 transition-transform duration-200 group-hover/ext:translate-x-0.5 group-hover/ext:translate-y-0" aria-hidden />
    <span className="sr-only">(opens in a new tab)</span>
  </a>;
}
