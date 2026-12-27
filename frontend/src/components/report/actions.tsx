import { ArrowUpRight, CalendarPlus, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import type { Report } from "../../api";
import { calendarLink } from "@/lib/addDate";
import { cn } from "@/lib/utils";

const Out = ({ href, icon, children, label, className }: { href: string; icon: ReactNode; children: ReactNode; label: string; className?: string }) =>
  <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label} (opens in a new tab)`}
    className={cn("t-press inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 text-sm font-semibold hover:border-foreground hover:bg-raised [&_svg]:size-4 [&_svg]:shrink-0", className)}>{icon}{children}</a>;

/** One date, ready to save in the student's own calendar. */
export function AddDate({ r, title, start, end, listed, className }: { r: Report; title: string; start: string | null; end: string | null; listed: string; className?: string }) {
  const href = r.id > 0 ? calendarLink(r, title, { start, end }, listed, location.origin) : null;
  return href && <Out href={href} label={`Add ${title} to Google Calendar`} className={className} icon={<CalendarPlus aria-hidden />}>Add to calendar</Out>;
}

/** The venue by name, with a map search. It's a search, so it never claims to be the confirmed spot. */
export function Places({ r }: { r: Report }) {
  const places = r.places ?? [], exact = places.filter(p => p.exact);
  if (!places.length) return null;
  if (!exact.length) return <p className="mt-1 text-sm text-soft">Exact venue not given. Ask the organiser.</p>;
  return <div className="mt-1 grid gap-2">{exact.map(p => <div key={p.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <div className="min-w-0 flex-[1_1_11rem]">{places.length > 1 && <p className="text-sm text-muted-foreground">{p.where} says</p>}
      <p className="text-[0.9375rem] leading-snug wrap-anywhere">{p.name}</p></div>
    <Out className="whitespace-nowrap" href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.name)} label={`Search Google Maps for ${p.name}`} icon={<MapPin aria-hidden />}>Open in Google Maps<ArrowUpRight aria-hidden /></Out></div>)}
    <p className="text-sm text-muted-foreground">This searches for the name, so check it’s the right place.</p></div>;
}
