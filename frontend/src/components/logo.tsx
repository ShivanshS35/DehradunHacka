import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export const Logo = ({ compact }: { compact?: boolean }) => (
  <Link to="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-control font-display text-[1.375rem] font-bold tracking-tight" aria-label="HackCheck, start page">
    <span className="grid size-8 place-items-center rounded-[10px] bg-amber text-navy"><Check className="size-[1.125rem]" strokeWidth={3} aria-hidden /></span>
    <span className={cn(compact && "max-sm:hidden")}>HackCheck</span>
  </Link>
);
