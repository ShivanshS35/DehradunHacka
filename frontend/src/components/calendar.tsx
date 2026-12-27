import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LOOK = { exam: "bg-mismatch-tint text-mismatch", event: "bg-[#e3e8f3] text-navy-raised", clash: "bg-critical-tint text-critical" };
const SWATCH = { exam: "bg-amber", event: "bg-navy-raised" };
export type Mark = { title: string; start: string; end: string; kind: "exam" | "event" };

/** A month of exams and hackathon days. Pressing one day, then a later one, picks a range. */
export function Calendar({ marks, start, end, pick, month, setMonth }: {
  marks: Mark[]; start: string; end: string; pick: (day: string) => void; month: string; setMonth: (m: string) => void;
}) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, count = new Date(y, m, 0).getDate();
  const today = iso(new Date());
  const [open, setOpen] = useState("");
  const on = (day: string) => marks.filter(k => k.start <= day && day <= k.end);
  const move = (by: number) => { setOpen(""); setMonth(iso(new Date(y, m - 1 + by, 1)).slice(0, 7)); };
  const shown = open.startsWith(month) ? on(open) : [];
  const nav = "t-press grid h-11 min-w-11 place-items-center rounded-control border border-border-strong bg-card text-foreground hover:bg-raised";
  const cell = "min-h-14 border-t border-r nth-[7n]:border-r-0 sm:min-h-22";
  return <section aria-label="Exam calendar" className="neu overflow-hidden rounded-card border bg-card">
    <div className="on-navy flex items-center gap-2 border-b-4 border-b-amber bg-navy p-3 sm:px-4.5 sm:py-4">
      <button type="button" className={nav} onClick={() => move(-1)} aria-label="Previous month"><ChevronLeft className="size-5" aria-hidden /></button>
      <h2 aria-live="polite" className="font-display text-xl font-bold max-sm:flex-1 max-sm:text-center sm:min-w-48 sm:text-center sm:text-2xl">{first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
      <button type="button" className={nav} onClick={() => move(1)} aria-label="Next month"><ChevronRight className="size-5" aria-hidden /></button>
      <button type="button" className={cn(nav, "px-3.5 text-[0.9375rem] font-bold sm:ml-auto")} onClick={() => { setOpen(""); setMonth(today.slice(0, 7)); }}>Today</button>
    </div>
    <div className="grid grid-cols-7 bg-background py-2.5 text-center text-[0.8125rem] font-semibold text-muted-foreground" aria-hidden>{DAYS.map(d => <span key={d}>{d}</span>)}</div>
    <div className="grid grid-cols-7">{Array.from({ length: lead }, (_, i) => <span key={"x" + i} aria-hidden className={cn(cell, "bg-background/50")} />)}
      {Array.from({ length: count }, (_, i) => {
        const day = `${month}-${pad(i + 1)}`, here = on(day);
        const clash = here.some(k => k.kind === "exam") && here.some(k => k.kind === "event");
        const chosen = !!start && day >= start && day <= (end || start);
        const label = new Date(y, m - 1, i + 1).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
        return <button type="button" key={day} aria-pressed={chosen} aria-current={day === today ? "date" : undefined}
          aria-label={[label, ...here.map(k => k.title), clash ? "Clash" : ""].filter(Boolean).join(", ")} onClick={() => { setOpen(day); pick(day); }}
          className={cn(cell, "flex min-w-0 flex-col gap-0.5 p-1 text-left transition-colors duration-200 focus-visible:-outline-offset-2 max-sm:items-center sm:p-1.5",
            chosen ? "bg-mismatch-tint inset-ring-2 inset-ring-amber" : clash ? "bg-critical-tint" : "hover:bg-background")}>
          <b className={cn("data grid size-7 shrink-0 place-items-center rounded-full font-display text-base leading-none font-bold",
            clash ? "bg-critical text-white" : chosen ? "bg-amber text-navy" : day === today && "inset-ring-2 inset-ring-navy")}>{i + 1}</b>
          {here.slice(0, 2).map((k, n) => <span key={n} className="block w-full max-w-full">
            <span className={cn("block h-1.5 rounded-sm sm:hidden", SWATCH[k.kind])} /><span className={cn("block truncate rounded-md px-1.5 py-0.5 text-xs font-semibold max-sm:hidden", LOOK[k.kind])}>{k.title}</span></span>)}
          {here.length > 2 && <span className="px-1.5 text-xs font-semibold text-soft max-sm:hidden">+{here.length - 2} more</span>}</button>;
      })}</div>
    {shown.length > 0 && <ul className="grid gap-1.5 border-t px-4.5 py-3 font-semibold">{shown.map((k, n) => <li key={n} className="flex items-baseline gap-2.5 wrap-anywhere"><span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", SWATCH[k.kind])} />{k.title}</li>)}</ul>}
    <p className="flex flex-wrap gap-2 border-t px-4.5 py-3 text-[0.8125rem] font-semibold">{([["exam", "Exam"], ["event", "Hackathon you track"], ["clash", "Clash"]] as const).map(([k, text]) => <span key={k} className={cn("rounded-full px-2.5 py-0.5", LOOK[k])}>{text}</span>)}</p>
  </section>;
}
