import { Building2 } from "lucide-react";
import { useState } from "react";
import { showDay, type Report } from "../../api";
import { count } from "@/lib/text";
import { External } from "../external";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardFooter, CardHeader, CardTitle } from "../ui/card";
import { Trail, TrailItem } from "./trail";

export function TrackRecord({ r }: { r: Report }) {
  const h = r.history;
  const n = h.found ?? h.events.length;
  // On a phone the latest few are enough to start with.
  const [all, setAll] = useState(false);
  const more = h.events.length - 3;
  return <Card id="track-record" aria-label="Organiser track record" className="t-enter">
    <CardHeader><CardTitle><Building2 aria-hidden />Organiser track record</CardTitle>
      {h.status === "ok" && <Badge tone={n ? "verified" : "neutral"}>{count(n, "past event")} found</Badge>}</CardHeader>
    {h.events.length > 0 && <Trail label="Past events">{h.events.map((e, i) => <TrailItem key={e.url + e.title} className={i > 2 && !all ? "max-sm:hidden" : ""} date={<time dateTime={e.ended}>{showDay(e.ended)}</time>}>
      <External href={r.id ? e.url : undefined}>{e.title}</External></TrailItem>)}</Trail>}
    {more > 0 && !all && <Button variant="outline" className="mt-3 sm:hidden" onClick={() => setAll(true)}>Show {more} more</Button>}
    {h.events.length ? <CardFooter>{n > h.events.length && `Showing the latest ${h.events.length}. `}Dates are when each event ended. {h.note}</CardFooter> : <p className="text-[0.9375rem] text-soft">{h.note}</p>}
  </Card>;
}
