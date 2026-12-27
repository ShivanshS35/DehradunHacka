import type { Clash, Report } from "../api";
import type { Tone } from "@/components/ui/badge";
import { count } from "./text";

export type Level = "high" | "medium" | "low" | "clear" | "unknown";
export type Finding = { id: string; label: string; state: string; tone: Tone; target: string };
export type Verdict = { level: Level; risk: string; headline: string; reason: string; tone: Tone; findings: Finding[] };

/** The listing says free, and somewhere else a price turns up. */
export const hiddenFee = (r: Report) =>
  r.mismatches.some(m => m.field === "fee" && m.a.value.startsWith("Free") && !m.b.value.startsWith("Free"));

/** You can't be in two places. An exam on the day registration closes is only worth a warning. */
export const isHard = (c: Clash) => c.kind !== "deadline";

export const today = () => new Date().toLocaleDateString("en-CA");
export const isoKey = (key?: string) => (key && /^\d{4}-\d{2}-\d{2}/.test(key) ? key.slice(0, 10) : undefined);
export const hasClosed = (r: Report) => { const d = isoKey(r.facts.deadline?.key); return !!d && r.id > 0 && d < today(); };

/** Where each kind of finding is shown on the page. */
const PLACE: Record<string, string> = { deadline: "answer-deadline", team: "answer-team", venue: "answer-venue", eligibility: "answer-eligibility", prize: "answer-prize", fee: "answer-fee", dates: "answer-dates", travel: "answer-travel" };

/** Turns a report into one rating. It only counts what the check found, and says why. */
export function verdict(r: Report): Verdict {
  const v = rate(r);
  if (!hasClosed(r)) return v;
  // Closed comes first and never looks like good news. The rating stays: people who got in still need it.
  const issues = r.mismatches.length + r.changes.length + (r.clashes?.length ?? 0);
  return { ...v, headline: issues ? `Registration closed, ${v.headline}` : "Registration closed", reason: `The deadline has passed. ${v.reason}`,
    ...(v.level === "clear" && { level: "low" as Level, tone: "neutral" as Tone }) };
}

function rate(r: Report): Verdict {
  const clashes = r.clashes ?? [];
  const hard = clashes.filter(isHard);
  const soft = clashes.filter(c => !isHard(c));
  const missing = r.questions.missing;
  const extra = hiddenFee(r);
  const early = r.mismatches.filter(m => m.early);      // sources agree here: the dates themselves are the trap
  const conflicts = r.mismatches.length + hard.length;
  const lesser = r.changes.length + soft.length;
  const issues = conflicts + lesser;

  // One pill per field, however many places disagree about it.
  const seen = new Set<string>();
  const once = (f: Finding) => !seen.has(f.id) && !!seen.add(f.id);
  const findings: Finding[] = [
    ...(hasClosed(r) ? [{ id: "closed", label: "Registration", state: "closed", tone: "critical" as Tone, target: PLACE.deadline }] : []),
    ...early.map(m => ({ id: "early", label: m.label, state: "check", tone: "mismatch" as Tone, target: r.timeline?.length ? "timeline" : PLACE.deadline })),
    ...r.mismatches.filter(m => !m.early).map(m => ({ id: "m-" + m.field, label: m.label, state: extra && m.field === "fee" ? "extra cost" : "mismatch", tone: (extra && m.field === "fee" ? "critical" : "mismatch") as Tone, target: PLACE[m.field] ?? "answers" })),
    ...hard.map(c => ({ id: "h-" + c.with, label: c.with, state: "clash", tone: "critical" as Tone, target: "clashes" })),
    ...soft.map(c => ({ id: "s-" + c.with, label: c.with, state: "on closing day", tone: "mismatch" as Tone, target: "clashes" })),
    ...r.changes.map(c => ({ id: "c-" + c.field, label: c.label, state: "changed", tone: "mismatch" as Tone, target: PLACE[c.field] ?? "changes" })),
    ...missing.map(name => ({ id: "q-" + name, label: name, state: "not found", tone: "neutral" as Tone, target: "questions" })),
  ].filter(once);

  const headline =
    issues && !early.length && issues === r.mismatches.length ? `${count(issues, "mismatch", "mismatches")} found`
      : issues ? `${count(issues, "issue")} found`
        : missing.length ? `${count(missing.length, "detail")} missing`
          : "No problems found";

  if (extra) return { level: "high", risk: "High risk", tone: "critical", headline, findings, reason: "The listing says free, but a fee shows up elsewhere." };
  if (conflicts >= 3) return { level: "high", risk: "High risk", tone: "critical", headline, findings, reason: "Three or more details don’t match or clash with your dates." };
  if (conflicts && conflicts === early.length) return { level: "medium", risk: "Medium risk", tone: "mismatch", headline, findings, reason: "You can register after the first round has closed. Ask if you could still take part." };
  if (conflicts) return { level: "medium", risk: "Medium risk", tone: "mismatch", headline, findings, reason: hard.length && early.length === r.mismatches.length && early.length ? "The first round closes before registration does, and the dates clash with yours." : hard.length && r.mismatches.length ? "Some details don’t match, and the dates clash with yours." : hard.length ? "The dates clash with something you’ve already got on." : "Some details don’t match between sources." };
  // Saying "low risk" after comparing nothing would be a guess.
  if (!r.compared.length) return { level: "unknown", risk: "Not compared", tone: "neutral", headline, findings, reason: "We had only one source for this event, so there was nothing to check it against." };
  if (lesser || missing.length) return { level: "low", risk: "Low risk", tone: lesser ? "mismatch" : "neutral", headline, findings, reason: lesser ? "Nothing conflicts, but check what has moved." : "Nothing conflicts, but some details aren’t stated." };
  return { level: "clear", risk: "Low risk", tone: "verified", headline, findings, reason: "The sources we compared agree with each other." };
}
