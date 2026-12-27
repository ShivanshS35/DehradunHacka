import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ago, api, safe, showDay, showRange, showShort, type Prize, type Report, type Step } from "./api";
import { Icon } from "./Icon";
import { sample } from "./sample";
import { External, Shell, useSession, useTitle } from "./shared";

const FACTS: [string, string][] = [["deadline", "Registration closes"], ["team", "Team size"], ["fee", "Entry fee"], ["venue", "Venue"], ["dates", "Final round"], ["prize", "Prizes"], ["eligibility", "Who can enter"], ["travel", "Travel and stay"]];
const count = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function ReportPage() {
  const { id } = useParams();
  const { user } = useSession();
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setReport(undefined); setError("");
    api<Report>(`/events/${id}`).then(r => live && setReport(r), e => live && setError(e.message));
    return () => { live = false; };
  }, [id, user?.email]);
  useTitle(report?.title ?? "Report");
  return <Shell link={report?.link}>
    <main className="wrap">
      {error && <p className="error" role="alert">{error}</p>}
      {!report && !error && <p role="status">Loading the report…</p>}
      {report && <View r={report} setReport={setReport} />}
    </main>
  </Shell>;
}

export function SamplePage() {
  useTitle("Sample report");
  return <Shell link={sample.link}><main className="wrap"><View r={sample} isSample /></main></Shell>;
}

/** A date with no time, or midnight, lasts to the end of that day. */
const endOf = (iso: string) => { const t = +new Date(iso); return /T00:00/.test(iso) || iso.length === 10 ? t + 864e5 : t; };

function Timeline({ steps, sample }: { steps: Step[]; sample?: boolean }) {
  const now = Date.now();
  const state = (s: Step) => {
    const last = s.end ?? s.start, first = s.start ?? s.end;
    if (sample || !last || !first) return "next";
    return endOf(last) < now ? "over" : +new Date(first) <= now && s.start ? "now" : "next";
  };
  const label = { over: "Ended", now: "Open now", next: "" };
  return <section className="card steps"><h2><Icon name="cal" />Timeline</h2>
    <ol>{steps.map((s, i) => <li key={i} className={state(s)}><h3>{s.title}{label[state(s)] && <span className={"tag " + (state(s) === "now" ? "g" : "n")}>{label[state(s)]}</span>}</h3>
      <time>{s.when || "Dates not given"}</time>{s.note && <p>{s.note}</p>}{s.by === "ai" && <small>Found by AI</small>}</li>)}</ol></section>;
}

const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
function Prizes({ prizes, total, pool }: { prizes: Prize[]; total?: string; pool: number }) {
  const credit = prizes.reduce((sum, p) => sum + p.credit, 0), all = prizes.reduce((sum, p) => sum + (p.amount ?? 0), 0);
  return <section className="card prizes"><h2><Icon name="spark" />Prizes</h2>
    <ul>{prizes.map((p, i) => <li key={i}><div><b>{p.rank}</b>{p.detail && <span>{p.detail}</span>}</div>
      {p.amount ? <div className="sumof"><b>{rupees(p.amount)}</b>{p.credit > 0 && <span>{p.credit < p.amount ? `${rupees(p.amount - p.credit)} in cash` : "Not cash"}</span>}</div> : null}</li>)}</ul>
    {credit > 0 && <p className="warnline">Only {rupees(all - credit)} of the {rupees(all)} is cash. The rest is credits or support.</p>}
    {all > 0 && all < pool * 0.9 && <p className="warnline">These add up to {rupees(all)}, but the page says {rupees(pool)} in total. Ask what makes up the rest.</p>}
    <p className="src">{total ? `Total: ${total.replace(/ \(.*/, "")}. ` : ""}{prizes.some(p => p.by === "ai") ? "Found by AI. " : ""}As listed by the organiser.</p></section>;
}

function View({ r, setReport, isSample }: { r: Report; setReport?: (r: Report) => void; isSample?: boolean }) {
  const { user } = useSession();
  const go = useNavigate();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const message = useRef<HTMLParagraphElement>(null);
  const [official, setOfficial] = useState("");
  const [busy, setBusy] = useState(false);
  const clashes = r.clashes ?? [];
  const total = r.mismatches.length + r.changes.length + clashes.length;
  const today = new Date().toLocaleDateString("en-CA");
  const hiddenFee = r.mismatches.some(m => m.field === "fee" && m.a.value.startsWith("Free") && !m.b.value.startsWith("Free"));
  const flagged = (field: string) =>
    r.mismatches.some(m => m.early) && field === "deadline" ? <span className="tag r">Check</span> : r.mismatches.some(m => m.field === field) ? <span className="tag r">{hiddenFee && field === "fee" ? "Extra cost" : "Mismatch"}</span>
      : r.changes.some(c => c.field === field) ? <span className="tag y">Changed</span>
        : field === "dates" && clashes.some(c => c.kind !== "deadline") ? <span className="tag r">Clash</span>
          : field === "deadline" && !isSample && r.facts.deadline?.key < today ? <span className="tag y">Closed</span> : null;

  async function toggleSave() {
    if (!user) return go("/signin", { state: { from: `/report/${r.id}` } });
    setError("");
    try {
      const { saved } = await api<{ saved: boolean }>(`/saved/${r.id}`, r.saved ? "DELETE" : "PUT");
      setReport?.({ ...r, saved });
    } catch (e) { setError((e as Error).message); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(r.questions.message); setCopied("Copied"); }
    catch {
      // Some browsers block the clipboard: select the message, then try the older way.
      getSelection()?.selectAllChildren(message.current!);
      setCopied(document.execCommand("copy") ? "Copied" : "Selected, now copy");
    }
    setTimeout(() => setCopied(""), 3000);
  }
  async function compare(e: FormEvent) {
    e.preventDefault();
    if (!official.trim() || busy) return;
    setBusy(true); setError("");
    try { go(`/report/${(await api<Report>("/check", "POST", { url: r.link, official_url: official })).id}`); setOfficial(""); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return <>
    {isSample && <p className="notice">This is a sample with made-up data. Paste a real link above to check an event.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="ev"><h1>{r.title}</h1>{r.organiser && <p>by {r.organiser}</p>}
      <div className="act">
        {!isSample && <button className="btn line" onClick={toggleSave} aria-pressed={r.saved}><Icon name="bell" />{r.saved ? "Tracking changes" : "Track changes"}</button>}
        {!isSample && <a className="btn dark" href={safe(r.url)} target="_blank" rel="noopener noreferrer nofollow"><Icon name="ext" />Event page</a>}
      </div></div>
    <div className="sum">
      <div className={"find" + (total ? "" : " ok")}><strong>{total}</strong><span>{total ? `${total === 1 ? "thing" : "things"} to sort out before you register` : "problems found in what we could check"}</span></div>
      <dl className="facts">{FACTS.map(([key, label]) => {
        const f = r.facts[key];
        return <div key={key}><dt>{label}{flagged(key)}</dt><dd className={f ? "" : "none"}>{f?.value ?? "Not found"}</dd>{f && <External href={safe(f.url)}><span title={f.quote}>{f.where}</span></External>}{f?.by === "ai" && <small className="ai">Found by AI{f.quote !== f.value && `: “${f.quote}”`}</small>}</div>;
      })}</dl></div>
    {(!!r.timeline?.length || !!r.prizes?.length) && <div className="plan">
      {!!r.timeline?.length && <Timeline steps={r.timeline} sample={isSample} />}
      {!!r.prizes?.length && <Prizes prizes={r.prizes} total={r.facts.prize?.value} pool={Number(r.facts.prize?.key) || 0} />}
    </div>}
    <div className="grid">
      <section className="card"><h2><Icon name="diff" />Mismatch finder{r.mismatches.length > 0 && <span className="tag r">{count(r.mismatches.length, "mismatch", "mismatches")}</span>}</h2>
        <div className="pairs">{r.mismatches.map((m, i) => <div key={i}><h3>{m.label}</h3>
          <div className="vs"><div><span>{m.a.where}</span><strong>{m.a.value}</strong></div><div><span>{m.b.where}</span><strong>{m.b.value}</strong></div></div>
          {m.b.quote && <p className="quote">“…{m.b.quote}…”</p>}</div>)}</div>
        {!r.mismatches.length && <p>{r.compared.length ? `No differences found between the page and: ${r.compared.map(c => c.where).join(", ")}.` : "There was nothing to compare this page with. Add the organiser’s own page below."}</p>}
        {r.compare_note && <p>{r.compare_note}</p>}
        {!isSample && <form className="official src" onSubmit={compare}><input id="official" value={official} onChange={e => setOfficial(e.target.value)} inputMode="url" aria-label="Organiser’s own page" placeholder="Organiser’s own page" /><button className="btn line" disabled={busy}>{busy ? "Comparing…" : "Compare"}</button></form>}
      </section>
      <section className="card"><h2><Icon name="bell" />Change tracker{r.changes.length > 0 && <span className="tag y">{count(r.changes.length, "change")}</span>}</h2>
        <ul className="tl">{r.changes.map((c, i) => <li className="hot" key={i}><time>{showShort(c.at)}</time><span><b>{c.label}:</b> <s>{c.old}</s> → <b>{c.new}</b></span></li>)}
          <li><time>{showShort(r.first_seen)}</time><span>First checked</span></li></ul>
        <p className="src">{isSample ? "Checked from saved copies." : r.saved ? "We re-check this event and alert you when it changes." : "Press Track changes to get alerts."} Last checked {isSample ? showDay(r.checked_at) : ago(r.checked_at)}.</p></section>
      <section className="card"><h2><Icon name="cal" />Clash checker{clashes.length > 0 && <span className="tag r">{count(clashes.length, "clash", "clashes")}</span>}</h2>
        {r.clashes === null ? <p><Link to="/signin" state={{ from: `/report/${r.id}` }}>Sign in</Link> and add your exams to see clashes.</p>
          : clashes.length ? <ul className="clash">{clashes.map((c, i) => <li key={i} className={c.kind === "deadline" ? "soft" : ""}><b>{c.with}</b>{c.kind === "deadline" ? "Registration closes" : `${c.round} overlaps`} on {showRange(c.start, c.end)}</li>)}</ul>
            : <p>{r.exam_count ? "No clashes with your exams or saved events." : <>You haven’t added any exams yet. <Link to="/exams">Add exams</Link></>}</p>}
        {!r.facts.dates && <p className="src">We couldn’t find the event dates, so check them yourself.</p>}</section>
      <section className="card h"><h2><Icon name="org" />Organiser history{r.history.status === "ok" && <span className={"tag " + (r.history.events.length ? "g" : "y")}>{count(r.history.found ?? r.history.events.length, "past event")} found</span>}</h2>
        <ul className="past">{r.history.events.map(e => <li key={e.url + e.title}><External href={isSample ? undefined : safe(e.url)}>{e.title}</External><time>Ended {showDay(e.ended)}</time></li>)}</ul>
        <p className="src">{r.history.note}</p></section>
      <section className="card h"><h2><Icon name="msg" />Questions to ask</h2>
        {r.questions.message ? <><p className="msg" ref={message}>{r.questions.message}</p><div className="row"><p>Written from what’s missing or unclear</p><button className="btn dark" onClick={copy}><Icon name="copy" /><span aria-live="polite">{copied || "Copy message"}</span></button></div></>
          : <p>We found every detail we look for, so there’s nothing to ask.</p>}</section>
      {r.socials && <section className="card w"><h2><Icon name="link" />Community and socials</h2>
        {r.socials.length ? <ul className="soc">{r.socials.map(s => <li key={s.kind + s.link}>
          <External href={isSample ? undefined : safe(s.link)}><Icon name={s.chat ? "msg" : "ext"} /><span><b>{s.kind}</b>{s.name}<small>{s.where}</small></span></External></li>)}</ul>
          : <p>This page doesn’t give any community or social links.</p>}
        {r.socials.length > 0 && <p className="src">Shared by the event or its organiser. We don’t check who runs them.{r.socials.some(s => s.kind === "WhatsApp") && " Joining a WhatsApp group can show your phone number to its members."}</p>}
      </section>}
    </div>
    <p className="note">Details are read automatically and can be wrong. Check the source before you decide.</p>
  </>;
}
