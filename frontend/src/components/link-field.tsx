import { Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Check } from "@/lib/hooks";
import { useLiquid } from "@/lib/liquid";
import { Button } from "./ui/button";

type Props = { check: Check; id: string; size?: "lg" | "dock" | "default"; placeholder?: string; className?: string };

/** Paste a link, check it. One capsule in three sizes: the hero, the bar that floats at the bottom, and the top bar.
 *  The first two are glass. */
export function LinkField({ check: c, id, size = "default", placeholder = "Paste a link", className }: Props) {
  const lg = size === "lg", dock = size === "dock";
  const glass = useLiquid<HTMLDivElement>(lg ? { edge: 30, bend: 90, blur: 6 } : { edge: 22, bend: 70, blur: 8 });
  const box = <>
    <label className={cn("flex min-w-0 flex-1 items-center", lg && "max-sm:h-14")}>
      <Link2 className={cn("shrink-0 text-mismatch", lg ? "ml-5 size-5" : dock ? "ml-5 size-5 max-sm:ml-4" : "ml-4 size-4")} aria-hidden />
      <span className="sr-only">Hackathon link</span>
      <input id={id} value={c.url} onChange={e => c.setUrl(e.target.value)} inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false}
        aria-invalid={!!c.error} placeholder={placeholder}
        className={cn("h-full w-full min-w-0 bg-transparent px-3 text-base text-foreground focus-visible:outline-none", lg ? "h-[3.625rem] placeholder:text-[#d5dbe7] sm:text-[1.1875rem]" : dock ? "h-12 placeholder:text-soft" : "placeholder:text-muted-foreground")} />
    </label>
    <Button disabled={c.busy} className={cn("rounded-full", lg ? "h-[3.625rem] min-w-40 px-8 text-lg" : dock ? "h-12 px-6 max-sm:px-5" : "h-9 px-4 text-sm sm:min-w-24")}>{c.busy ? "Checking…" : "Check link"}</Button>
    {c.busy && <span className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden" aria-hidden><span className="t-sweep block h-full w-2/5 bg-amber" /></span>}
  </>;
  return <form onSubmit={c.submit} noValidate className={cn("min-w-0", className)}>
    {/* The shake sits outside the glass and restarts on each failure, so the field keeps its focus and its text. */}
    <div ref={el => { if (el && c.error && el.dataset.tries !== String(c.tries)) { el.dataset.tries = String(c.tries); el.classList.remove("t-shake"); void el.offsetWidth; el.classList.add("t-shake"); } }}>
      {lg ? <div className={cn("hero-ask relative rounded-[43px]", c.error && "has-error")}><div ref={glass} className="glass relative flex min-w-0 items-center gap-3 overflow-hidden rounded-[43px] p-3.5 max-sm:flex-col max-sm:items-stretch max-sm:gap-1">{box}</div></div>
        : dock ? <div ref={glass} className="glass dock-glass relative flex min-w-0 items-center overflow-hidden rounded-full p-2">{box}</div>
          : <div className={cn("relative flex h-11 min-w-0 items-center overflow-hidden rounded-full border border-input bg-card pr-1 transition-colors duration-200 has-[input:focus]:border-amber has-[input:focus]:outline-1 has-[input:focus]:outline-amber", c.error && "border-critical")}>{box}</div>}
    </div>
  </form>;
}

const WAIT = "Reading the page and looking up the organiser.";
/** We can't see how far along a check is, so say what's happening and how long it can take. */
export const Working = ({ className }: { className?: string }) =>
  <p role="status" className={cn("text-[0.9375rem] text-soft", className)}><span className="t-shimmer" data-text={WAIT}>{WAIT}</span> This can take up to 30 seconds.</p>;
