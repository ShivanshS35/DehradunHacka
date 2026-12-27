import { ListOrdered, Medal } from "lucide-react";
import type { Prize, Report, Step } from "../../api";
import { cn } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Card, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { AddDate } from "./actions";

/** A date with no time, or midnight, lasts to the end of that day. */
const endOf = (iso: string) => { const t = +new Date(iso); return /T00:00/.test(iso) || iso.length === 10 ? t + 864e5 : t; };

function stage(s: Step, isSample: boolean): "over" | "now" | "next" {
  const last = s.end ?? s.start, first = s.start ?? s.end;
  if (isSample || !last || !first) return "next";
  return endOf(last) < Date.now() ? "over" : +new Date(first) <= Date.now() && s.start ? "now" : "next";
}
const DOT = { over: "border-border-strong bg-border-strong", now: "border-amber bg-amber ring-4 ring-mismatch-tint", next: "border-foreground bg-card" };

function Steps({ r, steps, isSample }: { r: Report; steps: Step[]; isSample: boolean }) {
  return <Card id="timeline" aria-label="Timeline" className="t-enter">
    <CardHeader><CardTitle><ListOrdered aria-hidden />Timeline</CardTitle></CardHeader>
    <ol className="grid">{steps.map((s, i) => { const at = stage(s, isSample); return <li key={i} className="group/step relative pb-5 pl-8 last:pb-0">
      <span aria-hidden className="absolute top-5 bottom-0 left-[7px] w-0.5 bg-border group-last/step:hidden" />
      <span aria-hidden className={cn("absolute top-1.5 left-0.5 size-3 rounded-full border-[3px]", DOT[at])} />
      <h4 className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-lg leading-snug font-bold wrap-anywhere", at === "over" && "text-muted-foreground")}>{s.title}
        {at !== "next" && <Badge tone={at === "now" ? "verified" : "neutral"} className="font-sans">{at === "now" ? "Open now" : "Ended"}</Badge>}</h4>
      <p className="data mt-0.5 font-semibold text-soft">{s.when || "Dates not given"}</p>
      {s.note && <p className="mt-1 text-[0.9375rem] text-soft wrap-anywhere">{s.note}</p>}
      {s.by === "ai" && <p className="mt-1 text-sm text-muted-foreground">Found by AI</p>}
      {at !== "over" && <AddDate r={r} title={s.title} start={s.start} end={s.end} listed={s.when} className="mt-2" />}</li>; })}</ol>
  </Card>;
}

const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
const Warning = ({ children }: { children: React.ReactNode }) => <p className="mt-3 rounded-control bg-mismatch-tint px-3.5 py-2.5 text-[0.9375rem] font-semibold text-mismatch">{children}</p>;

/** Who gets what, and whether the total is really cash. */
function Prizes({ prizes, total, pool }: { prizes: Prize[]; total?: string; pool: number }) {
  const credit = prizes.reduce((sum, p) => sum + p.credit, 0), all = prizes.reduce((sum, p) => sum + (p.amount ?? 0), 0);
  return <Card id="prizes" aria-label="Prize breakdown" className="t-enter">
    <CardHeader><CardTitle><Medal aria-hidden />Prize breakdown</CardTitle></CardHeader>
    <ul className="divide-y">{prizes.map((p, i) => <li key={i} className="flex justify-between gap-4 py-2.5 first:pt-0">
      <div className="min-w-0 wrap-anywhere"><p className="font-semibold">{p.rank}</p>{p.detail && <p className="text-sm text-soft">{p.detail}</p>}</div>
      {!!p.amount && <div className="shrink-0 text-right"><p className="data font-display text-xl leading-snug font-bold">{rupees(p.amount)}</p>
        {p.credit > 0 && <p className="text-sm text-soft">{p.credit < p.amount ? `${rupees(p.amount - p.credit)} in cash` : "Not cash"}</p>}</div>}</li>)}</ul>
    {credit > 0 && <Warning>Only {rupees(all - credit)} of the {rupees(all)} is cash. The rest is credits or support.</Warning>}
    {all > 0 && all < pool * 0.9 && <Warning>These add up to {rupees(all)}, but the page says {rupees(pool)} in total. Ask what makes up the rest.</Warning>}
    <CardFooter>{total && `Total: ${total.replace(/ \(.*/, "")}. `}{prizes.some(p => p.by === "ai") && "Found by AI. "}As listed by the organiser.</CardFooter>
  </Card>;
}

/** What happens when, and who wins what. Shown only when the page says. */
export function Plan({ r }: { r: Report }) {
  const steps = r.timeline ?? [], prizes = r.prizes ?? [];
  if (!steps.length && !prizes.length) return null;
  return <div className={cn("grid gap-3", steps.length > 0 && prizes.length > 0 && "lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]")}>
    {steps.length > 0 && <Steps r={r} steps={steps} isSample={r.id === 0} />}
    {prizes.length > 0 && <Prizes prizes={prizes} total={r.facts.prize?.value} pool={Number(r.facts.prize?.key) || 0} />}
  </div>;
}
