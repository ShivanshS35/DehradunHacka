import { CalendarX2, CircleCheck, TriangleAlert } from "lucide-react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { showRange, showShort, type Report } from "../../api";
import { count } from "@/lib/text";
import { timeline, type Lane, type Timeline } from "@/lib/timeline";
import { isHard } from "@/lib/verdict";
import { cn } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Card, CardHeader, CardTitle } from "../ui/card";

const pct = (n: number, days: number) => `${(n / days) * 100}%`;
const BAR: Record<Lane["kind"], string> = {
  event: "bg-foreground", deadline: "bg-muted-foreground",
  hard: "border border-critical bg-critical", soft: "border border-mismatch bg-mismatch",
};
const DOT: Record<Lane["kind"], string> = { event: "text-foreground", deadline: "text-soft", hard: "text-critical", soft: "text-mismatch" };

/** Day labels for a phone. A label with a month needs two spaces, so the next one is left out. */
function phoneLabels(ticks: Timeline["ticks"]) {
  let next = 0, month = "";
  return ticks.map((k, i) => {
    if (i < next) return "";
    const named = k.iso.slice(0, 7) !== month;
    next = i + (named ? 2 : 1); month = k.iso.slice(0, 7);
    return named ? showShort(k.iso) : String(Number(k.iso.slice(8)));
  });
}

/** One row of days. The event sits on top, whatever it runs into sits below, and the shared days are hatched. */
function Strip({ t }: { t: Timeline }) {
  const rail = "sm:ml-52";
  const narrow = phoneLabels(t.ticks);
  return <div>
    <div className="relative">
      {/* The overlap runs through every lane, so you can see what meets what. */}
      <div className={cn("pointer-events-none absolute inset-y-0 right-0 left-0", rail)} aria-hidden>
        {t.ticks.map(k => <span key={k.at} className="absolute inset-y-0 w-px bg-border" style={{ left: pct(k.at, t.days) }} />)}
        {t.overlaps.map((o, i) => <span key={i} className="hatch absolute inset-y-0 border-x border-critical-line bg-critical-tint/70" style={{ left: pct(o.from, t.days), width: pct(o.to - o.from, t.days) }} />)}
      </div>
      <ul className="relative grid">{t.lanes.map((lane, i) => <li key={lane.kind + lane.name} className="grid gap-1.5 py-3 sm:grid-cols-[12rem_1fr] sm:items-center sm:gap-4">
        <div className="min-w-0 max-sm:w-fit max-sm:max-w-full max-sm:rounded-md max-sm:bg-card max-sm:pr-2">
          <p className={cn("text-[0.9375rem] leading-snug font-medium wrap-anywhere", DOT[lane.kind])}>{lane.name}</p>
          <p className="data text-sm text-muted-foreground">{lane.bars.map(b => showRange(b.start, b.end)).join(", ")}</p>
        </div>
        <div className="relative h-7">{lane.bars.map((b, n) => <span key={n} aria-hidden
          className={cn("t-draw absolute inset-y-0 min-w-2 rounded-[3px]", BAR[lane.kind])} style={{ left: pct(b.from, t.days), width: `calc(${pct(b.to - b.from, t.days)} - 1px)`, "--i": i } as CSSProperties} />)}</div>
      </li>)}</ul>
    </div>
    <div className={cn("data relative mt-1 h-6 text-[0.8125rem] text-muted-foreground", rail)} aria-hidden>
      {t.ticks.map((k, i) => <span key={k.at} className="absolute top-1 whitespace-nowrap" style={{ left: pct(k.at, t.days) }}>
        <span className="max-sm:hidden">{k.month ? showShort(k.iso) : Number(k.iso.slice(8))}</span><span className="sm:hidden">{narrow[i]}</span></span>)}
    </div>
  </div>;
}

export function ClashTimeline({ r, bare }: { r: Report; bare?: boolean }) {
  const t = timeline(r);
  const clashes = r.clashes ?? [];
  const hard = clashes.filter(isHard).length;
  return <Card data-cursor={hard ? "clash" : undefined} id="clashes" aria-label="Clash checker" className="t-enter">
    <CardHeader className={cn(!t && "mb-2")}><CardTitle><CalendarX2 aria-hidden />Clash checker</CardTitle>
      {clashes.length > 0 ? <Badge tone={hard ? "critical" : "mismatch"}><TriangleAlert aria-hidden />{count(clashes.length, "clash", "clashes")}</Badge>
        : r.clashes && !!r.exam_count && !!t && <Badge tone="verified"><CircleCheck aria-hidden />No clashes</Badge>}</CardHeader>
    {t && <Strip t={t} />}
    <div className={cn("text-[0.9375rem] text-soft", t && "mt-5 border-t pt-4")}>
      {clashes.length > 0 ? <ul className="grid gap-1">{clashes.map((c, i) => <li key={i} className="wrap-anywhere"><b className="font-semibold text-foreground">{c.with}</b> {c.kind === "deadline" ? "is on the day registration closes," : `overlaps ${c.round} on`} <span className="data whitespace-nowrap">{showRange(c.start, c.end)}</span></li>)}</ul>
        : r.clashes === null ? <p><Link className="link-line text-foreground" to="/signin" state={{ from: `/report/${r.id}` }}>Sign in</Link> and add your exams to see clashes.</p>
          : <p>{r.exam_count ? "No clashes with your exams or saved events." : <>You haven’t added any exams yet. <Link className="link-line text-foreground" to="/exams">Add exams</Link></>}</p>}
      {!r.facts.dates && !bare && <p className="mt-1">We couldn’t find the event dates, so check them yourself.</p>}
    </div>
  </Card>;
}
