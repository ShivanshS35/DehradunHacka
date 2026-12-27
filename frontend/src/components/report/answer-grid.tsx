import { CalendarClock, CalendarDays, Coins, GraduationCap, MapPin, Plane, Trophy, Users, type LucideIcon } from "lucide-react";
import type { Report } from "../../api";
import { ContactCard } from "./contact-card";
import { FactCard } from "./fact-card";

const FACTS: [string, string, LucideIcon][] = [
  ["deadline", "Registration closes", CalendarClock], ["fee", "Entry fee", Coins], ["dates", "Event dates", CalendarDays], ["team", "Team size", Users],
  ["venue", "Venue", MapPin], ["prize", "Prizes", Trophy], ["eligibility", "Who can enter", GraduationCap], ["travel", "Travel and stay", Plane],
];

/** Every answer at a glance. The ones with a conflict come first and get room to show both sides;
 *  the rest are small and stretch to fill their row, so no card is mostly empty. */
export function AnswerGrid({ r }: { r: Report }) {
  const wrong = (field: string) => r.mismatches.some(m => m.field === field);
  const card = ([field, label, icon]: (typeof FACTS)[number], i: number, className: string) =>
    <FactCard key={field} r={r} i={i} field={field} label={label} icon={icon} className={className} />;
  const conflicts = FACTS.filter(([f]) => wrong(f));
  // With an address and a map button it's taller, so it sits beside the contact card instead of stretching the small ones.
  const wide = (field: string) => field === "venue" && !!r.places?.some(p => p.exact);
  const rest = FACTS.filter(([f]) => !wrong(f)).sort((a, b) => Number(wide(a[0])) - Number(wide(b[0])));
  return <div className="grid gap-2.5">
    {conflicts.length > 0 && <div className="flex flex-wrap gap-2.5">{conflicts.map((f, i) => card(f, i, "flex-[1_1_20rem]"))}</div>}
    <div className="flex flex-wrap gap-2.5">{rest.map((f, i) => card(f, conflicts.length + i, wide(f[0]) ? "flex-[1_1_16rem] sm:flex-[1_1_24rem]" : "flex-[1_1_9.5rem] sm:flex-[1_1_13rem]"))}
      <ContactCard r={r} i={8} className={rest.some(f => wide(f[0])) ? "flex-[1_1_16rem] sm:flex-[1_1_24rem]" : "flex-[1_1_16rem]"} /></div>
  </div>;
}
