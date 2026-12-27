import { ArrowRight, History } from "lucide-react";
import { ago, showDay, showShort, type Report } from "../../api";
import { count } from "@/lib/text";
import { Badge } from "../ui/badge";
import { Card, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { Trail, TrailItem } from "./trail";

export function ChangeLog({ r }: { r: Report }) {
  const isSample = r.id === 0;
  return <Card id="changes" aria-label="Change tracker" className="t-enter">
    <CardHeader><CardTitle><History aria-hidden />Change tracker</CardTitle>{r.changes.length > 0 && <Badge tone="mismatch">{count(r.changes.length, "change")}</Badge>}</CardHeader>
    <Trail label="Changes, newest first">
      {r.changes.map((c, i) => <TrailItem key={i} tone="mismatch" date={<time dateTime={c.at}>{showShort(c.at)}</time>}>
        <b className="font-semibold">{c.label}</b> <span className="inline-flex flex-wrap items-center gap-x-1.5 text-soft"><s className="text-muted-foreground"><span className="sr-only">was </span>{c.old}</s><ArrowRight className="size-3.5 shrink-0" aria-hidden /><span><span className="sr-only">now </span>{c.new}</span></span></TrailItem>)}
      <TrailItem date={<time dateTime={r.first_seen}>{showShort(r.first_seen)}</time>}>First checked</TrailItem>
    </Trail>
    <CardFooter>{isSample ? "Checked from saved copies." : r.saved ? "We re-check this event and alert you when it changes." : "Press Track changes to get alerts."} Last checked {isSample ? showDay(r.checked_at) : ago(r.checked_at)}.</CardFooter>
  </Card>;
}
