import type { Report } from "../api";
import { isHard, isoKey } from "./verdict";

export type Bar = { from: number; to: number; start: string; end: string };
export type Lane = { name: string; kind: "event" | "deadline" | "hard" | "soft"; bars: Bar[] };
export type Timeline = { days: number; lanes: Lane[]; ticks: { at: number; iso: string; month: boolean }[]; overlaps: Bar[] };

const DAY = 864e5;
const toNum = (iso: string) => Math.round(Date.parse(iso.slice(0, 10) + "T00:00:00Z") / DAY);
const toIso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/** Rounds you have to turn up for. The server uses the same rule: over within four days. */
function attendance(r: Report) {
  const rounds = r.rounds.filter(x => x.start && x.end).map(x => ({ name: x.title, a: toNum(x.start!), b: toNum(x.end!) }))
    .filter(x => x.b >= x.a && x.b - x.a <= 4);
  if (rounds.length) return rounds;
  const [a, b] = (r.facts.dates?.key ?? "").split("/");
  return isoKey(a) && isoKey(b) ? [{ name: "Event dates", a: toNum(a), b: toNum(b) }] : [];
}

/** Lays the event, its closing day and everything it clashes with on one row of days. */
export function timeline(r: Report): Timeline | null {
  const rounds = attendance(r);
  const closes = isoKey(r.facts.deadline?.key);
  const clashes = r.clashes ?? [];
  const points = [...rounds.flatMap(x => [x.a, x.b]), ...(closes ? [toNum(closes)] : []), ...clashes.flatMap(c => [toNum(c.start), toNum(c.end)])];
  if (!rounds.length && !clashes.length) return null;

  const first = Math.min(...points) - 1, last = Math.max(...points) + 1;
  const days = last - first + 1;
  const bar = (a: number, b: number): Bar => ({ from: a - first, to: b - first + 1, start: toIso(a), end: toIso(b) });

  const lanes: Lane[] = [];
  if (closes) lanes.push({ name: "Registration closes", kind: "deadline", bars: [bar(toNum(closes), toNum(closes))] });
  for (const x of rounds) lanes.push({ name: x.name, kind: "event", bars: [bar(x.a, x.b)] });
  for (const c of clashes) {
    const kind = isHard(c) ? "hard" : "soft";
    const lane = lanes.find(l => l.name === c.with && l.kind === kind);
    const b = bar(toNum(c.start), toNum(c.end));
    if (lane) lane.bars.push(b); else lanes.push({ name: c.with, kind, bars: [b] });
  }

  const step = [1, 2, 3, 5, 7, 10, 14, 30, 60, 90].find(s => days / s <= 10) ?? Math.ceil(days / 10);
  const ticks = [];
  for (let at = 0, month = ""; at < days; at += step) {
    const iso = toIso(first + at);
    ticks.push({ at, iso, month: iso.slice(0, 7) !== month });
    month = iso.slice(0, 7);
  }
  return { days, lanes, ticks, overlaps: clashes.filter(isHard).map(c => bar(toNum(c.start), toNum(c.end))) };
}
