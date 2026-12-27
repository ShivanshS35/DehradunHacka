import { Equal, EqualNot } from "lucide-react";
import type { CSSProperties } from "react";
import type { Side } from "../../api";
import { cn } from "@/lib/utils";

type Tone = "mismatch" | "critical";
const EDGE = { mismatch: "border-mismatch-line bg-mismatch-tint", critical: "border-critical-line bg-critical-tint" };
const INK = { mismatch: "text-mismatch", critical: "text-critical" };

/** The mark between two sources: they agree, or they don't. */
export function Joint({ same, tone = "mismatch", className }: { same?: boolean; tone?: Tone; className?: string }) {
  const Mark = same ? Equal : EqualNot;
  return <span className={cn("grid size-7 shrink-0 place-items-center rounded-full border", same ? "border-verified-line bg-verified-tint text-verified" : cn(EDGE[tone], INK[tone]), className)}>
    <Mark className="size-4" strokeWidth={2.25} aria-hidden /><span className="sr-only">{same ? "matches" : "doesn’t match"}</span></span>;
}

/** Listed against official, side by side. */
export function Diff({ a, b, first = "Listed", name, tone = "mismatch", mono }: { a: Side; b: Side; first?: string; name: string; tone?: Tone; mono?: boolean }) {
  // One size for both sides, set by the longer one, so neither looks more important.
  const long = Math.max(a.value.length, b.value.length) > 16;
  const half = (label: string, side: Side, second?: boolean) => {
    return <div className={cn("t-part min-w-0 rounded-control border p-3.5", second ? cn(EDGE[tone], "pl-6") : "neu-in bg-background pr-6")} style={{ "--from": second ? "-10px" : "10px" } as CSSProperties}>
      <dt className="text-sm text-soft">{label}</dt>
      <dd className={cn("mt-0.5 font-display leading-snug font-bold wrap-anywhere", mono && "data", long ? "text-base" : "text-xl", second && INK[tone])}>{side.value}</dd>
    </div>;
  };
  return <dl data-cursor={tone === "critical" ? "clash" : "mismatch"} className="relative grid grid-cols-2 gap-1.5">
    {half(first, a)}{half(name, b, true)}
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden><Joint tone={tone} className="bg-card" /></div>
  </dl>;
}
