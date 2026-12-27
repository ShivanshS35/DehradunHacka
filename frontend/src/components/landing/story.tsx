import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Link } from "react-router-dom";
import type { Story as Running } from "@/three/story";
import { FestPicker } from "@/components/fest-picker";
import { LinkField, Working } from "@/components/link-field";
import { Problem } from "@/components/notice";
import { backTo, SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import type { Check } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const HOME = backTo("/", "Back to home");
const TABS = ["The report", "Mismatch", "Clash", "The end"];

/** The start page in 3D. The words are ordinary page text over the picture, so they are there before it loads and without it. */
export function Story({ check: c, welcome, onFail, trackRef }: { check: Check; welcome: boolean; onFail: () => void; trackRef: Ref<HTMLDivElement> }) {
  const track = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), parts = useRef<(HTMLElement | null)[]>([]), running = useRef<Running>(null);
  const [ready, setReady] = useState(false);
  const [at, setAt] = useState(0);
  const fail = useRef(onFail);
  fail.current = onFail;

  const where = () => { const r = track.current!.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))) * 3; };
  const go = (n: number) => { const r = track.current!.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) * n / 3, behavior: "smooth" }); };

  useEffect(() => {
    let gone = false, shown = -1, p = 0, drawn = false;
    let late = 0;
    import("@/three/story").then(({ startStory }) => {
      if (gone) return null;
      // The download can take as long as it likes: the words are already there. Drawing the first picture can't.
      // Only time spent on screen counts: a tab opened in the background draws nothing until you look at it.
      let waited = 0;
      late = window.setInterval(() => { if (drawn || gone) return clearInterval(late); if (!document.hidden && ++waited >= 8) { clearInterval(late); fail.current(); } }, 1000);
      return startStory({
      host: host.current!, intro: welcome, progress: where, onReady: () => { drawn = true; if (!gone) setReady(true); },
      // Swapping the page under someone who is reading would lose their place, so only do it at the top.
      onSlow: () => fail.current(),
      onScroll(now) {
        p = now;
        parts.current.forEach((el, n) => { if (!el) return; const seen = Math.max(0, 1 - Math.abs(p - n) * 3.2); el.style.opacity = String(seen); el.style.visibility = seen > 0.01 ? "visible" : "hidden"; el.style.transform = `translateY(${(n - p) * 60}px)`; });
        const on = Math.round(p);
        if (on !== shown) { shown = on; setAt(on); }
      },
    }); }).then(s => { if (!s) return; if (gone) s.stop(); else running.current = s; }).catch(() => { if (!gone) fail.current(); });
    return () => { gone = true; clearInterval(late); running.current?.stop(); running.current = null; };
  }, []);
  useEffect(() => { running.current?.busy(c.busy); }, [c.busy, ready]);

  // A fest's list of events opens under the first part's link field.
  useEffect(() => { if (c.fest) go(0); }, [c.fest]);

  const part = (n: number, children: ReactNode) => <section ref={el => { parts.current[n] = el; }} inert={at !== n} className="story-part" style={n ? { opacity: 0, visibility: "hidden" } : undefined}>{children}</section>;
  const text = "mt-4 text-[1.0625rem] text-soft sm:text-[1.1875rem]", find = "story-find text-[1.0625rem] sm:text-[1.1875rem]";

  return <div ref={el => { track.current = el; if (typeof trackRef === "function") trackRef(el); else if (trackRef) trackRef.current = el; }} className="story-track on-navy">
    <div className="story-stage">
      <div className={cn("story-sun", ready && "is-gone")} aria-hidden />
      <div ref={host} className={cn("story-host", ready && "is-ready")} />
      <div className="absolute inset-x-0 top-0 z-3"><SiteHeader /></div>
      {part(0, <>
        <h1 className="display">Paste one link.<br />Know before you register.</h1>
        {!c.fest && <p className={cn(text, "story-lead")}>HackCheck finds the fees that come later and the details that don’t match, then tells you when something changes.</p>}
        <div className={cn("hero-ask relative mt-6 rounded-full", c.error && "has-error")}><LinkField id="link" size="dock" check={c} placeholder="Paste a hackathon link" /></div>
        {c.busy && <Working className="mt-4" />}
        <Problem text={c.error} className="mt-4 text-left" />
        {c.fest && <div className="mt-4 text-left"><FestPicker fest={c.fest} pick={c.pick} /></div>}
        {!c.busy && !c.error && !c.fest && <p className="mt-3.5 text-[0.9375rem] text-soft"><span className="story-tip">Works best with Unstop and Devfolio links. </span><Link to="/sample" state={HOME} className="link-line inline-block font-semibold whitespace-nowrap text-foreground">See a sample report</Link></p>}
      </>)}
      {part(1, <><h2 className="display text-[clamp(2rem,4vw,3.625rem)]">Two sources, side by side.</h2><p className={text}>The listing and the organiser’s own page, held up against each other. Green means they agree.</p>
        <p className={find}><b>Team size</b> is 2–4 in one and 1–3 in the other.</p></>)}
      {part(2, <><h2 className="display text-[clamp(2rem,4vw,3.625rem)]">Your exam lands on the final.</h2><p className={text}>Every day you’d need to attend, next to the days you can’t.</p>
        <p className={cn(find, "is-clash")}><b>Maths exam</b> falls on 14 March, the last day of the final round.</p></>)}
      {part(3, <><h2 className="display text-[clamp(2rem,4vw,3.625rem)]">Taken apart, then put back together.</h2><p className={text}>That’s one sample check. Keep scrolling to see everything a report tells you.</p>
        <Button asChild size="lg" className="mt-6 rounded-full"><Link to="/sample" state={HOME}>Open the sample report</Link></Button></>)}
      <nav aria-label="Parts of the story" className="story-tabs">{TABS.map((name, n) => <button key={name} type="button" aria-current={at === n || undefined} onClick={() => go(n)}>{name}</button>)}</nav>
    </div>
  </div>;
}
