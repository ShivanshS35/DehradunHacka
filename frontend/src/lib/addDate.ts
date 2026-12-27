import type { Report } from "../api";

type When = { start: string | null; end: string | null };
const DAY = 864e5, HOUR = 36e5;

const midnight = (iso: string) => iso.length === 10 || /T00:00(:00)?/.test(iso);
const nextDay = (iso: string, n = 1) => new Date(Date.parse(iso.slice(0, 10) + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const compact = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d+/, "");
const zoned = (iso: string) => /(?:Z|[+-]\d\d:?\d\d)$/.test(iso.slice(10));
/** A time with a zone becomes exact. One without stays as written, in the student's own calendar. */
const moment = (iso: string, add = 0) => {
  const t = new Date(Date.parse(zoned(iso) ? iso : iso + "Z") + add).toISOString();
  return compact(zoned(iso) ? t : t.slice(0, 19));
};

/** Something open for days is a window: what matters is when it closes. Anything shorter is time to be there. */
export const closes = (title: string, { start, end }: When) =>
  !!end && (!start || /^(?:registration|application)s?$/i.test(title.trim()) || Date.parse(end) - Date.parse(start) > 3 * DAY);

/** The dates part of a Google Calendar link. No time given means the whole day, so we never invent one. */
export function span(title: string, w: When): string | null {
  const first = w.start ?? w.end, last = w.end ?? w.start;
  if (!first || !last || isNaN(Date.parse(first)) || isNaN(Date.parse(last))) return null;
  if (closes(title, w)) return midnight(last) ? `${compact(last.slice(0, 10))}/${compact(nextDay(last))}` : `${moment(last, -HOUR)}/${moment(last)}`;
  if (Date.parse(last) < Date.parse(first)) return null;
  if (midnight(first) || midnight(last)) return `${compact(first.slice(0, 10))}/${compact(nextDay(last))}`;
  return `${moment(first)}/${moment(last, first === last ? HOUR : 0)}`;
}

/** Opens Google Calendar with the event filled in. Nothing is saved until the student presses Save there. */
export function calendarLink(r: Report, title: string, w: When, listed: string, site: string): string | null {
  const dates = span(title, w);
  if (!dates) return null;
  const closing = closes(title, w), venue = r.facts.venue?.value, spot = r.places?.find(p => p.exact)?.name;
  const day = new Date(r.checked_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const details = [`Listed as: ${listed}`, venue && `Venue: ${spot ?? venue}`, `Checked on ${day}. Dates can change, so look again before you go.`, `Report: ${site}/report/${r.id}`].filter(Boolean).join("\n");
  const q = new URLSearchParams({ action: "TEMPLATE", text: `${title}${closing ? (/[^s]s$/i.test(title.trim()) ? " close" : " closes") : ""}: ${r.title}`, dates, details });
  if (!closing && spot && /\(in person\)$/.test(venue ?? "")) q.set("location", spot);
  return "https://calendar.google.com/calendar/render?" + q;
}
