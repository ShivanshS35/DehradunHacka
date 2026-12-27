import { CalendarClock, CalendarDays, Coins, GraduationCap, MapPin, Plane, Trophy, Users } from "lucide-react";
import type { Report } from "../../api";
import { cn } from "@/lib/utils";
import { ContactCard } from "./contact-card";
import { FactCard } from "./fact-card";

/** The six answers. Each row pairs a wide card with a narrow one, so a side-by-side always has room. */
export function AnswerGrid({ r }: { r: Report }) {
  return <div id="answer-grid" className="grid gap-3 md:grid-cols-2 lg:grid-cols-12">
    <FactCard r={r} i={0} field="deadline" label="Deadline" icon={CalendarClock} className="lg:col-span-5" />
    <FactCard r={r} i={1} field="team" label="Team size" icon={Users} className="lg:col-span-7" />
    <FactCard r={r} i={2} field="venue" label="Venue" icon={MapPin} className="lg:col-span-7" />
    <FactCard r={r} i={3} field="prize" label="Prizes" icon={Trophy} className="lg:col-span-5" />
    <FactCard r={r} i={4} field="eligibility" label="Eligibility" icon={GraduationCap} className="lg:col-span-5" />
    <ContactCard r={r} i={5} className="lg:col-span-7" />
  </div>;
}

/** What else can catch you out: a fee, the days you must attend, and who pays for travel. */
export function MoreFacts({ r }: { r: Report }) {
  const wide = (field: string) => r.mismatches.some(m => m.field === field);
  const odd = ["fee", "dates", "travel"].filter(wide).length % 2 === 0;      // three singles leave a gap at two columns
  const size = (field: string) => (wide(field) ? "md:col-span-2 lg:flex-[2_1_0]" : cn("lg:flex-[1_1_0]", odd && field === "travel" && "md:col-span-2"));
  return <div className="mt-3 grid grid-flow-dense gap-3 md:grid-cols-2 lg:flex">
    <FactCard small r={r} i={6} field="fee" label="Entry fee" icon={Coins} className={size("fee")} />
    <FactCard small r={r} i={6} field="dates" label="Event dates" icon={CalendarDays} className={size("dates")} />
    <FactCard small r={r} i={6} field="travel" label="Travel and stay" icon={Plane} className={size("travel")} />
  </div>;
}
