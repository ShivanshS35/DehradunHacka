import { CalendarClock, CalendarDays, Coins, GraduationCap, MapPin, Plane, Trophy, Users } from "lucide-react";
import type { Report } from "../../api";
import { cn } from "@/lib/utils";
import { ContactCard } from "./contact-card";
import { FactCard } from "./fact-card";

/** On a phone, two short answers share a row. One left without a partner takes the whole row. */
function pairs(r: Report, fields: string[]) {
  const short = fields.filter(f => { const v = r.facts[f]; return (v ? v.value.length <= 16 && v.by !== "ai" : f !== "travel") && !r.mismatches.some(m => m.field === f) && !r.changes.some(c => c.field === f); });
  if (short.length % 2) short.pop();
  return (f: string) => (short.includes(f) ? "" : "max-md:col-span-2");
}

/** The six answers. Each row pairs a wide card with a narrow one, so a side-by-side always has room. */
export function AnswerGrid({ r }: { r: Report }) {
  const row = pairs(r, ["deadline", "team", "venue", "prize", "eligibility"]);
  return <div id="answer-grid" className="grid grid-flow-dense grid-cols-2 gap-3 lg:grid-cols-12">
    <FactCard r={r} i={0} field="deadline" label="Deadline" icon={CalendarClock} className={cn("lg:col-span-5", row("deadline"))} />
    <FactCard r={r} i={1} field="team" label="Team size" icon={Users} className={cn("lg:col-span-7", row("team"))} />
    <FactCard r={r} i={2} field="venue" label="Venue" icon={MapPin} className={cn("lg:col-span-7", row("venue"))} />
    <FactCard r={r} i={3} field="prize" label="Prizes" icon={Trophy} className={cn("lg:col-span-5", row("prize"))} />
    <FactCard r={r} i={4} field="eligibility" label="Eligibility" icon={GraduationCap} className={cn("lg:col-span-5", row("eligibility"))} />
    <ContactCard r={r} i={5} className="max-md:col-span-2 lg:col-span-7" />
  </div>;
}

/** What else can catch you out: a fee, the days you must attend, and who pays for travel. */
export function MoreFacts({ r }: { r: Report }) {
  const wide = (field: string) => r.mismatches.some(m => m.field === field);
  const row = pairs(r, ["fee", "dates", "travel"]);
  const odd = ["fee", "dates", "travel"].filter(wide).length % 2 === 0;      // three singles leave a gap at two columns
  const size = (field: string) => cn(row(field), wide(field) ? "md:col-span-2 lg:flex-[2_1_0]" : cn("lg:flex-[1_1_0]", odd && field === "travel" && "md:col-span-2"));
  return <div className="mt-3 grid grid-flow-dense grid-cols-2 gap-3 lg:flex">
    <FactCard small r={r} i={6} field="fee" label="Entry fee" icon={Coins} className={size("fee")} />
    <FactCard small r={r} i={6} field="dates" label="Event dates" icon={CalendarDays} className={size("dates")} />
    <FactCard small r={r} i={6} field="travel" label="Travel and stay" icon={Plane} className={size("travel")} />
  </div>;
}
