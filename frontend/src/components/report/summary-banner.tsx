import { CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { Report } from "../../api";
import { jumpTo } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { verdict, type Level } from "@/lib/verdict";
import type { Tone } from "../ui/badge";

const LOOK: Record<Tone, string> = {
  critical: "border-critical-line bg-critical-tint",
  mismatch: "border-mismatch-line bg-mismatch-tint",
  verified: "border-verified-line bg-verified-tint",
  neutral: "border-border-strong bg-card",
};
const INK: Record<Tone, string> = { critical: "text-critical", mismatch: "text-mismatch", verified: "text-verified", neutral: "text-soft" };
const LIT: Record<Level, number> = { high: 3, medium: 2, low: 1, clear: 1, unknown: 0 };
const SHOWN = 6;

/** Three bars, so the rating reads without its colour. */
const Gauge = ({ lit }: { lit: number }) => <span aria-hidden className="flex h-5 items-end gap-[3px]">{["h-2", "h-3.5", "h-5"].map((h, i) =>
  <span key={h} className={cn("w-[5px] rounded-[1.5px]", h, i < lit ? "bg-current" : "bg-border-strong")} />)}</span>;

/** The verdict first, then a pill for each reason that takes you to it. */
export function SummaryBanner({ r }: { r: Report }) {
  const v = verdict(r);
  const [all, setAll] = useState(false);
  const Mark = v.level === "clear" ? CircleCheck : v.level === "unknown" ? CircleHelp : TriangleAlert;
  const pills = all ? v.findings : v.findings.slice(0, SHOWN);
  const rest = v.findings.length - pills.length;
  const pill = "t-press neu-key inline-flex min-h-11 max-w-full items-center gap-2 rounded-control border bg-background px-3 py-1.5 text-left text-[0.9375rem] hover:border-foreground";
  return <section aria-label="Summary" className={cn("t-enter neu rounded-card border p-5 sm:p-6", LOOK[v.tone])}>
    <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-[1.375rem] font-bold sm:text-[1.75rem]", INK[v.tone])}>
      <span className="inline-flex items-center gap-2.5"><Mark className="size-6 shrink-0" aria-hidden />{v.headline}</span>
      <span aria-hidden className="max-sm:hidden">•</span>
      <span className="inline-flex items-center gap-2"><Gauge lit={LIT[v.level]} />{v.risk}</span>
    </p>
    <p className="mt-1.5 max-w-[65ch] text-soft">{v.reason}</p>
    {v.findings.length > 0 && <ul className="mt-5 flex flex-wrap gap-2" aria-label="Jump to">
      {pills.map(f => <li key={f.id} className="max-w-full"><button className={pill} onClick={() => jumpTo(f.target)}>
        <span className="min-w-0 truncate font-medium">{f.label}</span><span className={cn("shrink-0", INK[f.tone])}>{f.state}</span></button></li>)}
      {rest > 0 && <li><button className={cn(pill, "text-soft")} onClick={() => setAll(true)}>{rest} more</button></li>}
    </ul>}
  </section>;
}
