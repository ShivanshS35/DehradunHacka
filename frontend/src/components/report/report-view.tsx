import { ArrowUpRight, Bell, BellRing, MessageCircle } from "lucide-react";
import { Fragment, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, safe, type Report } from "../../api";
import { balance } from "@/lib/balance";
import { useSession } from "@/lib/session";
import { shareText, whatsapp } from "@/lib/share";
import { sources } from "@/lib/sources";
import { Notice, Problem } from "../notice";
import { Button } from "../ui/button";
import { AddToRoom } from "./add-to-room";
import { AnswerGrid } from "./answer-grid";
import { ChangeLog } from "./change-log";
import { ClashTimeline } from "./clash-timeline";
import { Community } from "./community";
import { Plan } from "./plan";
import { Questions } from "./questions";
import { SourceCard } from "./source-card";
import { SummaryBanner } from "./summary-banner";
import { TrackRecord } from "./track-record";

/** The rest of the report in two columns that end level. Heights are estimates in pixels; the cards stretch to take up what's left. */
export function Evidence({ r }: { r: Report }) {
  const lines = (text: string, width: number) => text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / width)), 0);
  const read = sources(r).length;
  const cards = [
    { key: "record", height: 90 + r.history.events.length * 38 + lines(r.history.note, 85) * 22, card: <TrackRecord r={r} /> },
    { key: "changes", height: 160 + r.changes.length * 40, card: <ChangeLog r={r} /> },
    ...(r.socials ? [{ key: "community", height: r.socials.length ? 135 + Math.ceil(r.socials.length / 2) * 95 : 95, card: <Community r={r} /> }] : []),
    { key: "sources", height: 110 + read * 68 + (r.id > 0 ? 95 : 0), card: <SourceCard r={r} /> },
    { key: "questions", height: r.questions.message ? 175 + lines(r.questions.message, 66) * 25 : 95, card: <Questions r={r} /> },
  ];
  return <div className="grid gap-3 lg:grid-cols-2">{balance(cards).map((side, i) =>
    <div key={i} className="flex min-w-0 flex-col gap-3 [&>*]:flex-auto">{side.map(c => <Fragment key={c.key}>{c.card}</Fragment>)}</div>)}</div>;
}

/** A whole report, in the order you'd decide: verdict, answers, dates, then the evidence. */
export function ReportView({ r, setReport }: { r: Report; setReport?: (r: Report) => void }) {
  const { user } = useSession();
  const go = useNavigate();
  const [error, setError] = useState("");
  const isSample = r.id === 0;

  async function toggleSave() {
    if (!user) return go("/signin", { state: { from: `/report/${r.id}` } });
    setError("");
    try {
      const { saved } = await api<{ saved: boolean }>(`/saved/${r.id}`, r.saved ? "DELETE" : "PUT");
      setReport?.({ ...r, saved });
    } catch (e) { setError((e as Error).message); }
  }

  return <>
    {isSample && <Notice className="mb-6">This is a sample with made-up data. Paste a real link above to check an event.</Notice>}
    <Problem text={error} className="mb-6" />
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="min-w-0 max-w-[46rem] flex-1 basis-80"><h1 className="display text-4xl wrap-break-word sm:text-5xl">{r.title}</h1>{r.organiser && <p className="mt-3 text-lg text-soft">by {r.organiser}</p>}</div>
      {!isSample && <div className="relative z-10 flex flex-wrap gap-2">
        <Button onClick={toggleSave} aria-pressed={r.saved}><span className="t-swap grid" aria-hidden><Bell data-on={!r.saved} /><BellRing data-on={r.saved} /></span>{r.saved ? "Tracking changes" : "Track changes"}</Button>
        {user && <AddToRoom event={r.id} />}
        <Button asChild variant="outline"><a href={whatsapp(shareText(r, location.origin))} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden />Share on WhatsApp<span className="sr-only">(opens in a new tab)</span></a></Button>
        <Button asChild variant="outline"><a href={safe(r.url)} target="_blank" rel="noopener noreferrer nofollow">Event page<ArrowUpRight aria-hidden /><span className="sr-only">(opens in a new tab)</span></a></Button>
      </div>}
    </div>
    <SummaryBanner r={r} />
    <h2 className="sr-only">Answers</h2>
    <div id="answers" className="mt-3"><AnswerGrid r={r} /></div>
    <h2 className="sr-only">Evidence</h2>
    <div className="mt-3 grid gap-3"><Plan r={r} /><ClashTimeline r={r} />
      <Evidence r={r} /></div>
    <p className="mt-8 text-sm text-muted-foreground">Details are read automatically and can be wrong. Check the source before you decide.</p>
  </>;
}
