import { ArrowRight, CircleCheck, FileWarning, History, Sparkles, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { showShort, type Report } from "../../api";
import { sideName } from "@/lib/sources";
import { hasClosed, hiddenFee, isHard, isoKey, today } from "@/lib/verdict";
import { cn } from "@/lib/utils";
import { External } from "../external";
import { Badge } from "../ui/badge";
import { Card, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { AddDate, Places } from "./actions";
import { Diff } from "./diff";

/** The server only ever compares these, so only these can say "No mismatch". */
const COMPARED = ["deadline", "team", "fee", "venue", "dates"];
const MONO = ["deadline", "team", "fee", "dates", "prize"];

function daysLeft(iso: string) {
  const n = Math.round((Date.parse(iso) - Date.parse(today())) / 864e5);
  return n === 0 ? "Closes today" : n === 1 ? "Closes tomorrow" : n > 1 ? `${n} days left` : "";
}

type Props = { r: Report; field: string; label: string; icon: LucideIcon; i?: number; className?: string };

/** One answer: its value, where it came from, and whether anything contradicts it. */
export function FactCard({ r, field, label, icon: Icon, i = 0, className }: Props) {
  const f = r.facts[field];
  const wrong = r.mismatches.filter(m => m.field === field);
  const early = wrong.length > 0 && wrong.every(m => m.early);      // both dates are right, but the first round closes sooner
  const change = r.changes.find(c => c.field === field);
  const costs = field === "fee" && hiddenFee(r);
  const tone = costs ? "critical" as const : "mismatch" as const;
  const mono = MONO.includes(field);
  const clash = field === "dates" && r.clashes?.some(isHard);
  const closed = field === "deadline" && hasClosed(r);
  const left = field === "deadline" && r.id > 0 && !closed && isoKey(f?.key) ? daysLeft(isoKey(f.key)!) : "";
  const agrees = f && !wrong.length && !change && !clash && !closed && r.compared.length > 0 && COMPARED.includes(field);

  // Dates are saved from the timeline. These cover what it doesn't have.
  const dated = (r.timeline ?? []).filter(s => s.start || s.end);
  const save = field === "deadline" && !closed && isoKey(f?.key) && !dated.some(s => s.end && /^(?:registration|application)/i.test(s.title)) ? [null, isoKey(f!.key)!]
    : field === "dates" && !dated.length && f && f.key.split("/")[1] >= today() ? f.key.split("/") : null;

  const badges: ReactNode[] = [];
  if (closed) badges.push(<Badge key="x" tone="critical"><FileWarning aria-hidden />Closed</Badge>);
  if (wrong.length) badges.push(<Badge key="m" tone={tone}><FileWarning aria-hidden />{costs ? "Extra cost" : early ? "Check" : "Mismatch"}</Badge>);
  if (clash) badges.push(<Badge key="h" tone="critical"><FileWarning aria-hidden />Clash</Badge>);
  if (change) badges.push(<Badge key="c" tone="mismatch"><History aria-hidden />Changed</Badge>);
  if (agrees) badges.push(<span key="v" title="No mismatch" className="text-verified"><CircleCheck className="size-[1.125rem]" aria-hidden /><span className="sr-only">No mismatch</span></span>);

  const long = (f?.value.length ?? 0) > (mono ? 22 : 34);
  return <Card id={`answer-${field}`} aria-label={label} style={{ "--i": i } as CSSProperties}
    className={cn("t-enter t-card", !wrong.length ? "hover:border-border-strong" : costs ? "border-critical-line hover:border-critical" : "border-mismatch-line hover:border-mismatch", "p-4 sm:p-4", className)}>
    <CardHeader className={cn("gap-x-2 gap-y-1", wrong.length ? "mb-3" : "mb-1.5")}><CardTitle><Icon aria-hidden />{label}</CardTitle>
      {badges.length > 0 && <div className="t-pop flex flex-wrap gap-1.5">{badges}</div>}</CardHeader>
    {wrong.length > 0 ? <div className="grid gap-3">{wrong.map((m, n) => <div key={n} className="grid gap-2.5">
        <Diff a={m.a} b={m.b} first={m.early && m.a.where} name={m.early ? m.b.where : sideName(m.b.where, m.b.url, r)} tone={tone} mono={mono} />
        {m.b.quote && <p className="text-sm text-soft">“…{m.b.quote}…”</p>}
        {m.early && <p className="text-sm text-soft">You can register after this round has closed. Ask if you could still take part.</p>}
        {!m.early && <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground"><External href={m.a.url}>{m.a.where}</External><External href={m.b.url}>{m.b.where}</External></p>}
      </div>)}</div>
      : f ? <p className={cn("wrap-anywhere text-foreground", "font-display font-bold", mono && "data", long ? "text-base leading-snug" : "text-xl leading-tight")}>{f.value}</p>
        : <p className="text-lg leading-tight text-muted-foreground">Not found</p>}
    {left && <p className="mt-1 text-sm text-soft"><span className="data">{left}</span></p>}
    {field === "venue" && <Places r={r} />}
    {f && save && <AddDate r={r} title={field === "deadline" ? "Registration" : "Event"} start={save[0]} end={save[1]} listed={f.value} className="mt-2" />}
    {change && <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[0.9375rem] text-soft">
      <span className="text-muted-foreground"><time className="data" dateTime={change.at}>{showShort(change.at)}</time>:</span>
      <s className="text-muted-foreground wrap-anywhere"><span className="sr-only">was </span>{change.old}</s><ArrowRight className="size-3.5 shrink-0 text-mismatch" aria-hidden /><span className="wrap-anywhere"><span className="sr-only">now </span>{change.new}</span></p>}
    {f?.by === "ai" && <p className="mt-2 flex items-start gap-2 text-sm text-soft"><Sparkles className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden /><span>Found by AI{f.quote !== f.value && f.quote && <>: “{f.quote}”</>}</span></p>}
    {!wrong.length && <CardFooter className="pt-2">{f ? <External href={f.url}><span title={f.quote || undefined}>{f.where}</span></External> : "Ask the organiser."}</CardFooter>}
  </Card>;
}
