export type Fact = { value: string; key: string; url: string; where: string; quote: string; by?: string };
export type Side = { where: string; value: string; url: string; quote: string };
export type Clash = { kind: "exam" | "event" | "deadline"; round: string; with: string; event_id?: number; start: string; end: string };
export type Social = { kind: string; chat: boolean; name: string; link: string; where: string };
export type Step = { title: string; when: string; start: string | null; end: string | null; note: string; by?: string };
export type Prize = { rank: string; amount: number | null; credit: number; detail: string; by?: string };
export type Report = {
  id: number; link: string; official_url: string; url: string; title: string; organiser: string; reader: string;
  facts: Record<string, Fact>;
  rounds: { title: string; start: string | null; end: string | null }[];
  mismatches: { field: string; label: string; early?: string; a: Side; b: Side }[];
  compared: { where: string; url: string }[]; compare_note: string;
  questions: { missing: string[]; message: string };
  history: { status: "ok" | "failed" | "unavailable"; note: string; found?: number; events: { title: string; ended: string; url: string; entries: number }[] };
  places?: { name: string; exact: boolean; where: string }[];
  socials?: Social[]; timeline?: Step[]; prizes?: Prize[];
  changes: { label: string; field: string; old: string; new: string; at: string }[];
  clashes: Clash[] | null; exam_count?: number; saved: boolean; checked_at: string; first_seen: string;
};
export type Fest = { title: string; events: { title: string; url: string; closes: string | null; open: boolean }[] };
export type User = { email: string; verified: boolean; unread: number; email_alerts: boolean; picture_ai?: boolean };
export type Exam = { id: number; title: string; start: string; end: string };
export type SavedEvent = { id: number; title: string; organiser: string; facts: Record<string, string>; deadline: string | null; days: [string, string][]; mismatches: number; clashes: number; changes: number; checked_at: string };
export type AlertItem = { id: number; read: boolean; event_id: number; title: string; label: string; old: string; new: string; at: string };

/** Sent when the server says nobody is signed in, so the page can catch up with an expired session. */
export const SIGNED_OUT = "hackcheck:signed-out";

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api" + path, {
      method,
      headers: { "x-hackcheck": "1", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("We couldn't reach HackCheck. Check your connection and try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) dispatchEvent(new Event(SIGNED_OUT));
    const d = data?.detail;
    // Form errors arrive as a list; show the first in plain words.
    const first = Array.isArray(d) ? String(d[0]?.msg ?? "").replace(/^Value error, /, "") : d;
    throw new Error(first || "Something went wrong. Please try again.");
  }
  return data as T;
}

const day = (iso: string) => (iso.length === 10 ? new Date(iso + "T00:00") : new Date(iso));
export const showDay = (iso: string) => day(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const showShort = (iso: string) => day(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const showRange = (a: string, b: string) =>
  a === b ? showDay(a) : a.slice(0, 7) === b.slice(0, 7) ? `${day(a).getDate()}–${showDay(b)}` : `${showShort(a)} – ${showDay(b)}`;
export function ago(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - +new Date(iso)) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  return showDay(iso);
}
/** Only ever link to web addresses, whatever a page claimed. */
export const safe = (url: string) => (/^https?:\/\//i.test(url) ? url : undefined);
