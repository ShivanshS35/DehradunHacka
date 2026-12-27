import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const Problem = ({ text, className }: { text: string; className?: string }) => text
  ? <p role="alert" className={cn("flex items-start gap-2.5 rounded-control border border-critical-line bg-critical-tint px-3.5 py-2.5 text-[0.9375rem] text-foreground", className)}><CircleAlert className="mt-0.5 size-[1.125rem] shrink-0 text-critical" aria-hidden />{text}</p>
  : null;

export const Notice = ({ children, className }: { children: ReactNode; className?: string }) =>
  <p role="status" className={cn("neu-in rounded-control border border-border bg-raised px-3.5 py-2.5 text-[0.9375rem] text-soft", className)}>{children}</p>;

export const Empty = ({ title, children }: { title: string; children: ReactNode }) =>
  <div className="rounded-card border border-dashed border-border-strong px-6 py-12 text-center"><h2 className="display text-2xl">{title}</h2><p className="mx-auto mt-2 max-w-[46ch] text-soft">{children}</p></div>;
