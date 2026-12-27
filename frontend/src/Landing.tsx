import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "./Icon";
import { FestPicker, Logo, useCheck, useSession, useTitle } from "./shared";

const steps: [IconName, string, string][] = [
  ["link", "Paste", "Add an event link"], ["doc", "Read", "We load the full page"], ["spark", "Extract", "We pick out key details"],
  ["search", "Cross-check", "Form, description and website"], ["cal", "Show", "A report with sources"], ["bell", "Alert", "Hear about what changed"],
];

export function Landing() {
  useTitle();
  const c = useCheck();
  const { user } = useSession();
  const hero = useRef<HTMLElement>(null);
  const [dock, setDock] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setDock(!e.isIntersecting));
    seen.observe(hero.current!);
    return () => seen.disconnect();
  }, []);
  return <div className="landing">
    <header className="hero" ref={hero}><div className="wrap">
      <nav aria-label="Main"><Logo /><a href="#answers">What you get</a><a href="#how">How it works</a><Link to="/sample">Sample report</Link>
        <Link className="btn ghost" to={user ? "/saved" : "/signin"}>{user ? "Saved events" : "Sign in"}</Link></nav>
      <h1>Paste one link.<br />Know before you register.</h1>
      <p className="sub">HackCheck finds the fees that come later and the details that don’t match, then tells you when something changes.</p>
      <div className="stage"><div className="sun" />
        <div className="rep"><header><b>CodeSprint Demo 2027</b><span>by Sample Tech Club</span></header>
          <div className="big"><b>3</b><span>things to sort out before you register</span></div>
          <dl><div><dt>Deadline</dt><dd>10 Mar 2027</dd></div><div><dt>Entry fee</dt><dd>Free</dd></div><div><dt>Travel and stay</dt><dd>Not stated</dd></div></dl></div>
        <div className="chip c1"><h3>Venue <span className="tag y">Changed</span></h3><p><s>Online</s> Pune</p></div>
        <div className="chip c2"><h3>Final round <span className="tag r">Clash</span></h3><p>Maths exam, 14 March</p></div>
        <div className="chip c3"><h3>Organiser <span className="tag g">Sources</span></h3><p>3 past events found</p></div>
        <div className="chip c4"><h3>Team size <span className="tag r">Mismatch</span></h3><p>2–4 or 1–3?</p></div>
      </div></div>
      <div className="fade" />
      <div className="wrap"><div className="ask">
        <form onSubmit={c.submit}><label><Icon name="link" /><input id="link" value={c.url} onChange={e => c.setUrl(e.target.value)} inputMode="url" autoComplete="off" aria-label="Hackathon link" placeholder="Paste a hackathon link" /></label>
          <button className="btn" disabled={c.busy}>{c.busy ? "Checking…" : "Check link"}</button></form>
        {c.busy && <p className="busy" role="status">Reading the page and looking up the organiser. This can take up to 30 seconds.</p>}
        {c.error && <p className="error" role="alert">{c.error}</p>}
        {c.fest && <FestPicker fest={c.fest} pick={c.pick} />}
      </div>
      <div className="try">Works best with Unstop and Devfolio links. <Link to="/sample">See a sample report</Link></div></div>
    </header>
    <main>
      <section className="prob"><div className="wrap"><div><h2>You sign up. The details stay hidden.</h2><ul>
        <li><b>Scattered</b><p>Dates, fees, rules and venue are split across listings, websites and WhatsApp groups.</p></li>
        <li><b>Silent</b><p>A deadline, fee or venue can change after you register, and you may not notice.</p></li>
        <li><b>Unknown</b><p>Finding an organiser’s past events takes many separate searches.</p></li></ul></div>
        <div className="pile"><div><span>Event listing</span><p>Online. Teams of 2–4.</p></div><div><span>Organiser’s website</span><p>Teams of 1–3.</p></div><div><span>WhatsApp group</span><p>“Wait, it’s in Pune now?”</p></div></div></div></section>
      <section className="ans" id="answers"><div className="wrap"><h2>One link in. Six clear answers out.</h2><div className="bento">
        <article className="b w"><h3>Link to summary</h3><p>Everything you need to decide, on one screen.</p><div className="ui"><div className="facts"><p><span>Deadline</span><strong>10 Mar 2027</strong></p><p><span>Team size</span><strong>2–4</strong></p><p><span>Entry fee</span><strong>Free</strong></p><p><span>Venue</span><strong>Pune</strong></p></div></div></article>
        <article className="b n"><h3>Change tracker</h3><p>An alert when the deadline, fee, venue or prize moves.</p><div className="ui"><div className="rows"><p>Venue <span className="tag y">Online → Pune</span></p></div></div></article>
        <article className="b"><h3>Mismatch finder</h3><p>The listing against its own description and the organiser’s site.</p><div className="ui"><div className="pair"><div><span>Listing</span><strong>2–4</strong></div><div><span>Website</span><strong>1–3</strong></div></div></div></article>
        <article className="b"><h3>Organiser history</h3><p>Past events by the same organiser on Unstop.</p><div className="ui"><div className="rows"><p>CodeSprint 2026 <span className="tag g">Ended</span></p><p>Web Jam 2025 <span className="tag g">Ended</span></p></div></div></article>
        <article className="b"><h3>Clash checker</h3><p>Event dates against your exams and other hackathons.</p><div className="ui"><div className="wk"><i>8</i><i>9</i><i className="o">10</i><i>11</i><i>12</i><i className="o">13</i><i className="x">14</i></div></div></article>
        <article className="b a" style={{ gridColumn: "1/-1" }}><h3>Questions to ask</h3><p>A ready-to-send message to the organiser about anything missing.</p><div className="ui"><div>“Hi! Is travel or stay covered for finalists?”</div></div></article></div></div></section>
      <section className="how" id="how"><div className="wrap"><h2>Six steps. One checked summary.</h2><ol>
        {steps.map(([icon, title, text]) => <li key={title}><span><Icon name={icon} /></span><h3>{title}</h3><p>{text}</p></li>)}</ol></div></section>
      <section className="end"><div className="wrap"><h2>Every result shows its source. You decide.</h2><Link className="btn dark" to="/sample">Open the sample report</Link></div></section>
    </main>
    <footer><div className="wrap"><Logo /><Link to="/privacy">Privacy</Link><span>Built by Team Squirtle. Not affiliated with Unstop or Devfolio.</span></div></footer>
    <form className={"dock" + (dock ? " on" : "")} onSubmit={c.submit}><input id="dock-link" value={c.url} onChange={e => c.setUrl(e.target.value)} inputMode="url" autoComplete="off" aria-label="Hackathon link" placeholder="Paste a link" /><button className="btn" disabled={c.busy}>{c.busy ? "Checking…" : "Check link"}</button></form>
  </div>;
}
