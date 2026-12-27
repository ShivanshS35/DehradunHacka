export type Choice = "in" | "maybe" | "cant";
export type RoomItem = {
  id: number; event_id: number; title: string; organiser: string; added_by: number | null; facts: Record<string, string>;
  deadline: string | null; days: [string, string, string][]; mismatches: number; extra_cost: boolean;
  votes: Record<string, Choice>; around: Record<string, "busy" | "free" | "no exams">; checked_at: string;
};
export type RoomMember = { id: number; name: string; owner: boolean; share_busy: boolean };
export type RoomMessage = { id: number; by: number; about: number | null; text: string; at: string };
export type Room = { id: number; name: string; code: string; me: number; owner: boolean; share_busy: boolean; members: RoomMember[]; events: RoomItem[]; messages: RoomMessage[] };
export type RoomRow = { id: number; name: string; members: number; events: number; event_ids: number[]; unread: number };

export const isClosed = (e: Pick<RoomItem, "deadline">, today: string) => !!e.deadline && e.deadline < today;

/** What the team should know first about one hackathon. Only says "everyone" when that's really everyone. */
export function standing(e: RoomItem, members: RoomMember[], today: string): { text: string; tone: "verified" | "critical" | "mismatch" | "neutral" } | null {
  if (isClosed(e, today)) return { text: "Registration closed", tone: "critical" };
  const votes = members.map(m => e.votes[m.id]), busy = members.filter(m => e.around[m.id] === "busy").length;
  const out = votes.filter(v => v === "cant").length;
  if (members.length < 2) return null;
  if (votes.every(v => v === "in")) return busy ? { text: "Everyone’s in, but someone’s busy", tone: "mismatch" } : { text: "Everyone’s in", tone: "verified" };
  if (out) return { text: `${out} can’t go`, tone: "mismatch" };
  if (busy) return { text: `${busy} busy that day`, tone: "mismatch" };
  if (members.every(m => e.around[m.id] === "free")) return { text: "Everyone’s free", tone: "verified" };
  const waiting = votes.filter(v => !v).length;
  return waiting && waiting < members.length ? { text: `Waiting for ${waiting}`, tone: "neutral" } : null;
}

export type Coming = { date: string; end: string; what: string; title: string; event_id: number };
/** Every date still ahead, from all the room's hackathons, soonest first. */
export function comingUp(events: RoomItem[], today: string): Coming[] {
  return events.flatMap(e => [
    ...(e.deadline ? [{ date: e.deadline, end: e.deadline, what: "Registration closes", title: e.title, event_id: e.event_id }] : []),
    ...e.days.map(([what, date, end]) => ({ date, end, what, title: e.title, event_id: e.event_id }))])
    .filter(d => d.end >= today).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** Splits a message so web links can be pressed. The whole address stays visible. */
export const links = (text: string) => text.split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/i).map((part, i) => ({ part, link: i % 2 === 1 }));

/** The secret part of an invite, from a whole link or just the code. */
export const inviteCode = (text: string) => text.trim().match(/(?:\/join\/)?([\w-]{16})\/?$/)?.[1] ?? "";

/** How long to wait before looking for news again, given how long the page has been quiet. Zero means stop. */
export const pause = (quiet: number) => quiet < 2 * 60_000 ? 5000 : quiet < 15 * 60_000 ? 30_000 : 0;
