import { BellRing, FileText, GitCompareArrows, Link2, ListChecks, ScanSearch, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CursorSwitch } from "@/components/cursor";
import { Dock } from "@/components/dock";
import { GlassHero } from "@/components/landing/glass-hero";
import { Story } from "@/components/landing/story";
import { Logo } from "@/components/logo";
import { AnswerGrid, MoreFacts } from "@/components/report/answer-grid";
import { ClashTimeline } from "@/components/report/clash-timeline";
import { Evidence } from "@/components/report/report-view";
import { SummaryBanner } from "@/components/report/summary-banner";
import { backTo } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { can3d, no3d } from "@/lib/can3d";
import { useCheck, useSeen, useTitle } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { sample } from "../sample";

const PROBLEMS = [
  ["Scattered", "Dates, fees, rules and venue are split across listings, websites and WhatsApp groups."],
  ["Silent", "A deadline, fee or venue can change after you register, and you may not notice."],
  ["Unknown", "Finding an organiser’s past events takes many separate searches."],
];
/** One event, three stories. */
const PILE = [["Event listing", "Online. Teams of 2–4."], ["Organiser’s website", "Teams of 1–3."], ["WhatsApp group", "“Wait, it’s in Pune now?”"]];
const STEPS: [LucideIcon, string, string][] = [
  [Link2, "Paste", "Add an event link"], [FileText, "Read", "We load the full page"], [ListChecks, "Extract", "We pick out key details"],
  [GitCompareArrows, "Cross-check", "Form, description and website"], [ScanSearch, "Show", "A report with sources"], [BellRing, "Alert", "Hear about what changed"],
];

const HOME = backTo("/", "Back to home");
// The entrance is a welcome: it plays on the first visit, not every time you come back.
let welcomed = false;

/** Holds its cards' entrance until it's on screen. */
function Seen({ children, className, much, again }: { children: ReactNode; className?: string; much?: number; again?: boolean }) {
  const [ref, seen] = useSeen<HTMLDivElement>(much, again);
  return <div ref={ref} data-seen={seen} className={cn("t-inview", className)}>{children}</div>;
}

/** Keeps each sentence of a headline together for as long as it fits. */
const Sentences = ({ text }: { text: string }) => <>{text.split(/(?<=\.) /).map((s, i) => <span key={i} className="inline-block">{s}&nbsp;</span>)}</>;

const Head = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="mb-8 sm:mb-10"><h2 className="display max-w-[34ch] text-4xl sm:text-5xl"><Sentences text={title} /></h2>{children && <p className="mt-4 max-w-[60ch] text-lg text-soft">{children}</p>}</div>;

export function Landing() {
  useTitle();
  const c = useCheck();
  const hero = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState(false);
  const [still] = useState(welcomed);
  const [deep, setDeep] = useState(can3d);
  // Too slow for 3D: remember it, and swap now only if nobody is part-way through reading.
  const giveUp = () => { no3d(); if (scrollY < innerHeight * 0.5) setDeep(false); };
  useEffect(() => { const t = setTimeout(() => { welcomed = true; }, 400); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setDock(!e.isIntersecting));
    seen.observe(hero.current!);
    return () => seen.disconnect();
  }, [deep]);
  // The list of a fest's events is too long for the bar at the bottom, so go to it.
  useEffect(() => { if (c.fest) ask.current?.scrollIntoView({ block: "start" }); }, [c.fest]);

  return <div>
    {deep ? <Story check={c} welcome={!still} trackRef={hero} onFail={giveUp} />
      : <GlassHero check={c} still={still} dock={dock} trackRef={hero} askRef={ask} />}
    {/* Clipped sideways, so a card flying in never widens the page. */}
    <main className="overflow-x-clip">
      <section className="wrap grid items-center gap-x-18 gap-y-10 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div><h2 className="display text-4xl sm:text-[3.375rem]">You sign up. The details stay hidden.</h2>
          <dl className="mt-10">{PROBLEMS.map(([title, text]) => <div key={title} className="grid items-baseline gap-x-6 gap-y-1 border-t-[1.5px] py-6 sm:grid-cols-[14rem_1fr]"><dt className="font-display text-4xl font-bold">{title}</dt><dd className="max-w-[46ch] text-lg text-soft">{text}</dd></div>)}</dl></div>
        <Seen much={0.4} again className="pile">{PILE.map(([from, says]) => <div key={from} data-cursor="mismatch"><p className="text-sm font-semibold opacity-85">{from}</p><p className="mt-1.5 font-display text-2xl leading-tight font-bold">{says}</p></div>)}</Seen>
      </section>

      <div><section id="answers" className="wrap py-16 sm:py-24">
        <Head title="One link in. Six clear answers out.">This is the sample report, made from invented data. It also covers the entry fee, event dates, and travel and stay.</Head>
        <Seen className="grid gap-3"><SummaryBanner r={sample} /><div><AnswerGrid r={sample} /><MoreFacts r={sample} /></div></Seen>
      </section></div>

      <section className="wrap pt-16 sm:pt-24">
        <Head title="Know when a final lands on your exam.">Add your exam dates once. Every report lines them up with the days you’d need to attend.</Head>
        <Seen><ClashTimeline r={sample} bare /></Seen>
      </section>

      <section className="wrap py-16 sm:py-24">
        <Head title="See who’s behind it, and where every answer came from." />
        <Seen><Evidence r={sample} /></Seen>
      </section>

      <div data-navy className="on-navy bg-navy"><section id="how" className="wrap py-16 sm:py-24">
        <Head title="Six steps. One checked summary." />
        <ol className="relative grid grid-cols-2 gap-x-5 gap-y-9 before:absolute before:top-[27px] before:right-[12%] before:left-7 before:h-0.5 before:bg-border max-lg:before:hidden sm:grid-cols-3 lg:grid-cols-6">{STEPS.map(([Icon, title, text], i) => <li key={title} className="relative">
          <span className={cn("neu-navy grid size-14 place-items-center rounded-full border-2 border-amber", i === STEPS.length - 1 ? "bg-amber text-navy" : "bg-navy-raised text-amber")}><Icon className="size-5" aria-hidden /></span>
          <h3 className="mt-4 font-display text-[1.375rem] font-bold">{title}</h3><p className="mt-1 text-soft">{text}</p></li>)}</ol>
      </section></div>

      <div className="on-amber bg-amber text-navy"><section className="wrap flex flex-wrap items-center justify-between gap-7 py-16 sm:py-18">
        <h2 className="display max-w-[18ch] text-4xl sm:text-[3.375rem]"><Sentences text="Every result shows its source. You decide." /></h2>
        <Button size="lg" asChild className="bg-navy text-white hover:bg-navy-raised"><Link to="/sample" state={HOME}>Open the sample report</Link></Button>
      </section></div>
    </main>
    <footer data-navy className="on-navy bg-navy pb-28"><div className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-3 pt-8 text-soft"><Logo /><Link className="link-line flex min-h-11 items-center" to="/privacy">Privacy</Link><CursorSwitch className="link-line min-h-11" /><p>Built by Team Squirtle. Not affiliated with Unstop or Devfolio.</p></div></footer>

    <Dock check={c} show={dock} />
  </div>;
}
