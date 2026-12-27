import { ArrowUpRight, Bell, BellRing } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, safe, type Report } from "../../api";
import { useSession } from "@/lib/session";
import { Notice, Problem } from "../notice";
import { Button } from "../ui/button";
import { AnswerGrid, MoreFacts } from "./answer-grid";
import { ChangeLog } from "./change-log";
import { ClashTimeline } from "./clash-timeline";
import { Community } from "./community";
import { Plan } from "./plan";
import { Questions } from "./questions";
import { SourceCard } from "./source-card";
import { SummaryBanner } from "./summary-banner";
import { TrackRecord } from "./track-record";

/** Two columns that fill on their own, so a long track record never leaves a hole beside it. */
export const Evidence = ({ r }: { r: Report }) => <div className="grid gap-3 lg:grid-cols-2">
  <div className="grid min-w-0 content-start gap-3"><TrackRecord r={r} /><ChangeLog r={r} /></div>
  <div className="grid min-w-0 content-start gap-3"><SourceCard r={r} /><Questions r={r} /></div></div>;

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
    {isSample && <Notice className="mb-6">This is a sample with made-up data. Paste a real link in the bar below to check an event.</Notice>}
    <Problem text={error} className="mb-6" />
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="min-w-0 max-w-[46rem] flex-1 basis-80"><h1 className="display text-4xl wrap-break-word sm:text-5xl">{r.title}</h1>{r.organiser && <p className="mt-3 text-lg text-soft">by {r.organiser}</p>}</div>
      {!isSample && <div className="flex flex-wrap gap-2">
        <Button onClick={toggleSave} aria-pressed={r.saved}><span className="t-swap grid" aria-hidden><Bell data-on={!r.saved} /><BellRing data-on={r.saved} /></span>{r.saved ? "Tracking changes" : "Track changes"}</Button>
        <Button asChild variant="outline"><a href={safe(r.url)} target="_blank" rel="noopener noreferrer nofollow">Event page<ArrowUpRight aria-hidden /><span className="sr-only">(opens in a new tab)</span></a></Button>
      </div>}
    </div>
    <SummaryBanner r={r} />
    <h2 className="sr-only">Answers</h2>
    <div id="answers" className="mt-3"><AnswerGrid r={r} /><MoreFacts r={r} /></div>
    <h2 className="sr-only">Evidence</h2>
    <div className="mt-3 grid gap-3"><Plan r={r} /><ClashTimeline r={r} />
      <Evidence r={r} />
      <Community r={r} /></div>
    <p className="mt-8 text-sm text-muted-foreground">Details are read automatically and can be wrong. Check the source before you decide.</p>
  </>;
}
