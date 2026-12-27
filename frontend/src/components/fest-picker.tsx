import { ChevronRight } from "lucide-react";
import { showDay, type Fest } from "../api";

/** A college fest holds many events, so ask which one to check. */
export function FestPicker({ fest, pick }: { fest: Fest; pick: (link: string) => void }) {
  const n = fest.events.length;
  return <div role="status" className="t-enter neu rounded-card border border-border-strong bg-card p-5">
    <h2 className="text-lg font-semibold">{fest.title} is a college fest</h2>
    <p className="mt-1 text-soft">{n === 1 ? "It has one event." : `It has ${n} events. Pick the one you want to check.`}{!fest.events.some(e => e.open) && " Registration has closed for all of them."}</p>
    <ul className="mt-4 max-h-80 divide-y overflow-y-auto rounded-control border">{fest.events.map(e => <li key={e.url}>
      <button onClick={() => pick(e.url)} className="group flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-200 hover:bg-raised focus-visible:-outline-offset-2">
        <span className="min-w-0 flex-1"><b className="block font-semibold wrap-anywhere">{e.title}</b>
          <span className="text-sm text-muted-foreground">{e.closes ? <>{e.open ? "Closes" : "Closed"} <span className="data">{showDay(e.closes)}</span></> : "Closing date not stated"}</span></span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
      </button></li>)}</ul></div>;
}
