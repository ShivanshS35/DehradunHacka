import { useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export type Mark = { title: string; start: string; end: string; kind: "exam" | "event" };

/** A month of exams and hackathon days. Pressing one day, then a later one, picks a range. */
export function Calendar({ marks, start, end, pick, month, setMonth }: {
  marks: Mark[]; start: string; end: string; pick: (day: string) => void; month: string; setMonth: (m: string) => void;
}) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, count = new Date(y, m, 0).getDate();
  const today = iso(new Date());
  const [open, setOpen] = useState("");
  const on = (day: string) => marks.filter(k => k.start <= day && day <= k.end);
  const move = (by: number) => { setOpen(""); setMonth(iso(new Date(y, m - 1 + by, 1)).slice(0, 7)); };
  const name = first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const shown = open.startsWith(month) ? on(open) : [];
  return <section className="cal" aria-label="Exam calendar">
    <header><button type="button" onClick={() => move(-1)} aria-label="Previous month">‹</button><h2 aria-live="polite">{name}</h2>
      <button type="button" onClick={() => move(1)} aria-label="Next month">›</button>
      <button type="button" className="now" onClick={() => { setOpen(""); setMonth(today.slice(0, 7)); }}>Today</button></header>
    <div className="week" aria-hidden="true">{DAYS.map(d => <span key={d}>{d}</span>)}</div>
    <div className="days">{Array.from({ length: lead }, (_, i) => <i key={"x" + i} />)}
      {Array.from({ length: count }, (_, i) => {
        const day = `${month}-${pad(i + 1)}`, here = on(day);
        const exam = here.some(k => k.kind === "exam"), event = here.some(k => k.kind === "event");
        const chosen = !!start && day >= start && day <= (end || start);
        const label = new Date(y, m - 1, i + 1).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
        return <button type="button" key={day} aria-pressed={chosen} aria-current={day === today ? "date" : undefined}
          className={[exam && event ? "clash" : exam ? "exam" : event ? "event" : "", chosen ? "chosen" : ""].join(" ")}
          aria-label={[label, ...here.map(k => k.title), exam && event ? "Clash" : ""].filter(Boolean).join(", ")}
          onClick={() => { setOpen(day); pick(day); }}><b>{i + 1}</b>{here.slice(0, 2).map((k, n) => <span key={n} className={k.kind}>{k.title}</span>)}
          {here.length > 2 && <span>+{here.length - 2} more</span>}</button>;
      })}</div>
    {shown.length > 0 && <ul className="onday">{shown.map((k, n) => <li key={n} className={k.kind}>{k.title}</li>)}</ul>}
    <p className="key"><span className="exam">Exam</span><span className="event">Hackathon you track</span><span className="clash">Clash</span></p>
  </section>;
}
