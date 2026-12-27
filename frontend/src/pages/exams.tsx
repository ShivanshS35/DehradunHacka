import { FileUp, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, showRange, type Exam, type SavedEvent } from "../api";
import { ACCEPT, readExams, toJpegs } from "../readFile";
import type { Found } from "../examDates";
import { Calendar, type Mark } from "@/components/calendar";
import { Empty, Notice, Problem } from "@/components/notice";
import { PageHead } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useTitle } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { count } from "@/lib/text";
import { cn } from "@/lib/utils";
import { today } from "@/lib/verdict";
import { Loading, Row, Rows, useForm } from "./account";

export function Exams() {
  useTitle("Exams");
  const [rows, setRows] = useState<Exam[]>();
  const [events, setEvents] = useState<Mark[]>([]);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [month, setMonth] = useState(today().slice(0, 7));
  const [error, setError] = useState("");
  const load = async () => setRows(await api<Exam[]>("/exams"));
  const add = useForm(async () => {
    await api("/exams", "POST", { title, start, end: end || null });
    setTitle(""); setStart(""); setEnd("");
    await load();
  });
  useEffect(() => {
    api<Exam[]>("/exams").then(r => {
      setRows(r);
      const next = r.find(e => e.end >= today());
      if (next && next.start > today()) setMonth(next.start.slice(0, 7));
    }).catch(e => setError(e.message));
    api<SavedEvent[]>("/saved").then(r => setEvents(r.flatMap(e => e.days.map(([a, b]) => ({ title: e.title, start: a, end: b, kind: "event" as const }))))).catch(() => {});
  }, []);
  async function remove(id: number) {
    setError("");
    try { await api(`/exams/${id}`, "DELETE"); await load(); } catch (e) { setError((e as Error).message); }
  }
  function pick(day: string) {
    // The first press picks one day. A later day after that makes it a range.
    if (start && !end && day > start) setEnd(day); else { setStart(day); setEnd(""); }
  }
  const show = (day: string) => { if (/^\d{4}-\d{2}-\d{2}$/.test(day) && day > "2000") setMonth(day.slice(0, 7)); };
  return <><PageHead title="Your exams">We compare these with the days you’d need to attend.</PageHead>
    <Problem text={error} className="mb-6" />
    <div className="mb-10 grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(19rem,1fr)]">
      <Calendar marks={[...(rows ?? []).map(e => ({ ...e, kind: "exam" as const })), ...events]} start={start} end={end} pick={pick} month={month} setMonth={setMonth} />
      <div className="grid gap-4">
        <Card><h2 className="font-display text-xl font-bold">Add an exam</h2><p className="mt-1 text-soft">Pick the day on the calendar, or type it here.</p>
          <form onSubmit={add.submit} className="mt-4 grid gap-4"><Problem text={add.error} />
            <Field label="Exam"><Input id="exam-title" required maxLength={120} value={title} onChange={e => setTitle(e.target.value)} placeholder="Maths" /></Field>
            <div className="grid grid-cols-2 gap-2.5"><Field label="First day" className="min-w-0"><Input id="exam-start" className="data px-2.5" type="date" required value={start} onChange={e => { setStart(e.target.value); show(e.target.value); }} /></Field>
              <Field label="Last day (optional)" className="min-w-0"><Input id="exam-end" className="data px-2.5" type="date" min={start} value={end} onChange={e => setEnd(e.target.value)} /></Field></div>
            <Button disabled={add.busy}>{add.busy ? "Adding…" : "Add exam"}</Button></form></Card>
        <FromFile have={rows ?? []} done={async first => { await load(); setMonth(first.slice(0, 7)); }} />
      </div>
    </div>
    {!rows && !error && <Loading />}
    {rows?.length === 0 && <Empty title="No exams yet">Add your exam dates above and every report will show clashes. Leave the last day empty for a one-day exam.</Empty>}
    <Rows>{rows?.map(e => <Row key={e.id}><div className="min-w-0 flex-1 basis-60"><h2 className="text-lg leading-snug font-semibold wrap-anywhere">{e.title}</h2><p className="data mt-1 text-[0.9375rem] text-soft">{showRange(e.start, e.end)}</p></div>
      <Button variant="outline" onClick={() => remove(e.id)} aria-label={`Remove ${e.title}`}>Remove</Button></Row>)}</Rows></>;
}

type Draft = { key: number; on: boolean; title: string; start: string; end: string; note: string; group: string; past: boolean };

/** More than this is a whole college's timetable: start with nothing ticked and let people search for their own. */
const MANY = 12, SHOWN = 60, MOST = 100;
/** "TCS503, machine learning" finds either one. Spaces and dashes in codes don't matter. */
function finder(query: string) {
  const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const wants = query.split(/[,;\n]/).map(t => t.trim().split(/\s+/).map(flat).filter(Boolean)).filter(t => t.length);
  return (d: Draft) => { const text = flat(`${d.title} ${d.group}`); return !wants.length || wants.some(words => words.every(w => text.includes(w))); };
}

class Cancelled extends Error {}

/** Shows exactly what would be sent, says what Google may do with it, and offers a way that sends nothing. */
function AskFirst({ pictures, answer }: { pictures: HTMLCanvasElement[]; answer: (choice: "send" | "device" | "cancel") => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [adult, setAdult] = useState(false);
  const [views, setViews] = useState<string[]>([]);
  useEffect(() => { setViews(toJpegs(pictures).map(p => "data:image/jpeg;base64," + p)); box.current?.showModal(); }, [pictures]);
  return <dialog ref={box} aria-labelledby="ask-title" onCancel={e => { e.preventDefault(); answer("cancel"); }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[min(36rem,calc(100%-1.5rem))] overflow-y-auto rounded-card bg-card p-5 text-foreground backdrop:bg-navy/80 sm:p-6.5">
    <h2 id="ask-title" className="display text-2xl sm:text-3xl">Send this picture to Google’s AI?</h2>
    <p className="mt-2 text-soft">It usually reads pictures better than your device can.</p>
    <div className="mt-4 flex max-h-56 gap-2 overflow-auto rounded-control border bg-background p-2">{views.map((v, i) => <img key={i} src={v} alt={`Page ${i + 1} that would be sent`} className="max-h-52 max-w-full object-contain" />)}</div>
    <ul className="mt-4 grid list-disc gap-1.5 pl-5 text-[0.9375rem] text-soft">
      <li>Google may keep it, have people look at it, and use it to improve its products.</li>
      <li><b className="font-semibold text-foreground">Crop out names, photos and roll numbers first.</b></li>
      <li>HackCheck doesn’t keep the picture.</li></ul>
    <label className="mt-4 flex min-h-11 items-center gap-3 font-medium"><input type="checkbox" className="size-[1.375rem] shrink-0 accent-navy" checked={adult} onChange={e => setAdult(e.target.checked)} />I’m 18 or older, and there’s nothing personal in it</label>
    <div className="mt-4 grid gap-2.5"><Button type="button" disabled={!adult} onClick={() => answer("send")}>Send it to Google and read it</Button>
      <Button type="button" variant="outline" onClick={() => answer("device")}>Read it on my device instead</Button>
      <Button type="button" variant="link" className="justify-self-center" onClick={() => answer("cancel")}>Cancel</Button></div>
  </dialog>;
}

/** Reads a timetable, then shows what it found. Nothing is added until the person confirms. */
function FromFile({ have, done }: { have: Exam[]; done: (first: string) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const review = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>();
  const [over, setOver] = useState(false);
  const [added, setAdded] = useState("");
  const [query, setQuery] = useState("");
  const [showPast, setShowPast] = useState(false);
  const { user } = useSession();
  const [asking, setAsking] = useState<{ pictures: HTMLCanvasElement[]; answer: (choice: "send" | "device" | "cancel") => void }>();

  /** Asks every time, with the picture in view. Sends it only on a clear yes. */
  async function askAI(pictures: HTMLCanvasElement[]): Promise<Found[] | null> {
    const choice = await new Promise<"send" | "device" | "cancel">(answer => setAsking({ pictures, answer }));
    setAsking(undefined);
    if (choice === "cancel") throw new Cancelled();
    if (choice === "device") return null;
    setStatus("Google’s AI is reading it. This usually takes a few seconds, or longer when it’s busy…");
    try {
      const { exams } = await api<{ exams: Found[] }>("/exams/read-picture", "POST", { pictures: toJpegs(pictures), agreed: true });
      if (exams.some(e => e.start)) return exams;
      setNotes(["Google’s AI found no exam dates, so this was read on your device."]);
    } catch (e) { setNotes([`${(e as Error).message} So this was read on your device, which is less accurate.`]); }
    return null;
  }

  async function open(file?: File) {
    if (!file || status) return;
    setError(""); setAdded(""); setDrafts(undefined); setNotes([]); setStatus("Reading the file…");
    try {
      const { found, scanned, note } = await readExams(file, setStatus, today(), user?.picture_ai ? askAI : undefined);
      if (!found.some(f => f.start)) throw new Error(scanned
        ? "We couldn’t find any exam dates. Try a sharper, straight picture, or add them yourself."
        : "We couldn’t find any exam dates in that file. You can add them yourself.");
      const over = found.filter(f => f.end && f.end < today()).length;
      setQuery(""); setShowPast(over === found.length);
      setNotes(before => [...before, over === found.length ? "Every exam in this file has already passed. Is there a newer timetable?" : "", scanned ? "This was read from a picture. Check every date and name, and that no exam is missing." : "", note].filter(Boolean));
      setDrafts(found.map((f, key) => {
        const old = have.some(h => h.title.toLowerCase() === f.title.toLowerCase() && h.start === f.start), past = !!f.end && f.end < today();
        return { ...f, key, group: f.group ?? "", past, on: found.length <= MANY && !old && !past && !!f.start, note: old ? "Already on your list" : past ? "This date has passed" : f.note };
      }));
    } catch (e) { if (!(e instanceof Cancelled)) setError((e as Error).message || "We couldn’t read that file."); } finally {
      setStatus("");
      if (input.current) input.current.value = "";
    }
  }
  // A real dialog keeps the keyboard inside it and closes with Escape.
  useEffect(() => { if (drafts && !review.current?.open) review.current?.showModal(); }, [drafts]);
  const change = (key: number, to: Partial<Draft>) => setDrafts(d => d?.map(x => x.key === key ? { ...x, ...to } : x));
  const chosen = (drafts ?? []).filter(d => d.on);
  const many = (drafts?.length ?? 0) > MANY, matches = finder(query);
  const others = (drafts ?? []).filter(d => !d.on && matches(d)), passed = others.filter(d => d.past).length;
  const listed = others.filter(d => showPast || !d.past), rest = listed.length - SHOWN;
  // What's ticked always stays in view, whatever is typed in the search.
  const keep = new Set([...chosen, ...listed.slice(0, SHOWN)].map(d => d.key));
  const save = useForm(async () => {
    const r = await api<{ added: number; skipped: number }>("/exams/import", "POST", { exams: chosen.map(({ title, start, end }) => ({ title, start, end: end || null })) });
    const first = chosen.map(d => d.start).sort()[0];
    setDrafts(undefined);
    setAdded(`Added ${count(r.added, "exam")}.${r.skipped ? ` ${r.skipped} already on your list.` : ""}`);
    await done(first);
  });

  return <>
    <Card className={cn("border-2 border-dashed border-border-strong transition-colors duration-200", over && "border-amber bg-mismatch-tint")}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); open(e.dataTransfer.files[0]); }}>
      <h2 className="font-display text-xl font-bold">Add from your timetable</h2>
      <p className="mt-1 text-soft">PDF, Excel, CSV, text or a photo. Scans work too. {user?.picture_ai ? "Files are read on your device. A picture is sent to Google’s AI only if you say yes." : "The file stays on your device."} You check the dates before anything is added.</p>
      <Problem text={error} className="mt-4" />
      {added && <Notice className="mt-4">{added}</Notice>}
      <input ref={input} id="exam-file" type="file" accept={ACCEPT} hidden aria-label="Timetable file" onChange={e => open(e.target.files?.[0])} />
      <Button className="mt-4 bg-navy text-white hover:bg-navy-raised" disabled={!!status} onClick={() => input.current?.click()}><FileUp aria-hidden />{status ? "Reading…" : "Choose a file"}</Button>
      {status && <p role="status" className="mt-3 text-[0.9375rem] text-soft">{status}</p>}
    </Card>
    {asking && <AskFirst {...asking} />}
    {drafts && <dialog ref={review} aria-labelledby="review-title" onCancel={e => { e.preventDefault(); if (!save.busy) { save.clear(); setDrafts(undefined); } }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(51rem,calc(100%-1.5rem))] overflow-y-auto rounded-card bg-card p-4 text-foreground backdrop:bg-navy/80 sm:p-6.5">
      <h2 id="review-title" className="display text-3xl">Are these your exams?</h2>
      <p className="mt-2 mb-4 text-soft">{many ? `This timetable has ${drafts.length} exams. Search for your subjects and tick them. ` : `We found ${drafts.length}. Fix anything that’s wrong and untick what you don’t need. `}Nothing is added until you confirm.</p>
      {notes.map(n => <p key={n} className="mb-4 rounded-control bg-mismatch-tint px-3.5 py-2.5 font-semibold text-mismatch">{n}</p>)}
      <Problem text={save.error} className="mb-4" />
      {many && <div className="mb-3 flex flex-wrap items-center gap-2.5"><label className="relative min-w-0 flex-[1_1_18rem]"><Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input type="search" className="pl-9" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search your subjects" placeholder="Subject codes or names, e.g. TCS503, Physics" /></label>
        {query.trim() && listed.length > 0 && listed.length <= 40 && <Button type="button" variant="outline" onClick={() => { const all = new Set(listed.filter(d => d.start).map(d => d.key)); setDrafts(d => d?.map(x => all.has(x.key) ? { ...x, on: true } : x)); }}>Tick all {listed.length}</Button>}</div>}
      {passed > 0 && <p className="mb-3 text-sm text-soft">{showPast ? `${passed} of these have passed. ` : `${passed} that have passed are hidden. `}<Button type="button" variant="link" className="text-sm" onClick={() => setShowPast(v => !v)}>{showPast ? "Hide them" : "Show them"}</Button></p>}
      {!keep.size && <p role="status" className="mb-4 rounded-control bg-background px-4 py-5 text-center text-soft">{query.trim() ? "No subject matches that. Try the code, or part of the name." : "Nothing coming up in this file."}</p>}
      <form onSubmit={save.submit}><ul className={cn("divide-y", keep.size > 0 && "border-y")}>{drafts.filter(d => keep.has(d.key)).map(d => <li key={d.key} className="grid grid-cols-[1.75rem_1fr_1fr] items-center gap-2 py-3 sm:grid-cols-[1.75rem_minmax(0,1fr)_9.5rem_9.5rem] sm:gap-2.5">
        <input type="checkbox" className="size-[1.375rem] accent-navy" checked={d.on} onChange={e => change(d.key, { on: e.target.checked })} aria-label={`Add ${d.title}`} />
        <Input className="max-sm:col-span-2" value={d.title} required={d.on} maxLength={120} onChange={e => change(d.key, { title: e.target.value })} aria-label="Exam name" />
        <Input className="data px-2 max-sm:col-start-2 max-sm:px-1.5 max-sm:text-sm" type="date" value={d.start} required={d.on} onChange={e => change(d.key, { start: e.target.value, end: d.end < e.target.value || d.end === d.start ? e.target.value : d.end })} aria-label={`First day of ${d.title}`} />
        <Input className="data px-2 max-sm:px-1.5 max-sm:text-sm" type="date" value={d.end} min={d.start} onChange={e => change(d.key, { end: e.target.value })} aria-label={`Last day of ${d.title}`} />
        {d.group && <p className="col-start-2 col-end-[-1] -mt-1 text-sm text-soft wrap-anywhere">{d.group}</p>}
        {d.note && <p className="col-start-2 col-end-[-1] text-sm font-semibold text-mismatch">{d.note}</p>}</li>)}</ul>
        {rest > 0 && <p className="pt-3 text-sm text-soft">{rest} more. Search to narrow them down.</p>}
        <div className="sticky -bottom-4 -mb-4 flex justify-end gap-2.5 bg-card py-4 sm:-bottom-6.5 sm:-mb-6.5 sm:pb-6.5"><Button type="button" variant="outline" onClick={() => { save.clear(); setDrafts(undefined); }} disabled={save.busy}>Cancel</Button>
          <Button disabled={!chosen.length || chosen.length > MOST || save.busy} className="max-sm:flex-1">{save.busy ? "Adding…" : chosen.length > MOST ? `Pick ${MOST} or fewer` : chosen.length ? `Add ${count(chosen.length, "exam")}` : "Nothing ticked"}</Button></div>
      </form></dialog>}
  </>;
}
