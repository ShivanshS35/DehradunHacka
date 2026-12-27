import { BellRing, FileText, GitCompareArrows, Link2, ListChecks, ScanSearch, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { FestPicker } from "@/components/fest-picker";
import { HeroStage } from "@/components/landing/hero-stage";
import { LinkField, Working } from "@/components/link-field";
import { Logo } from "@/components/logo";
import { Problem } from "@/components/notice";
import { AnswerGrid, MoreFacts } from "@/components/report/answer-grid";
import { ClashTimeline } from "@/components/report/clash-timeline";
import { Evidence } from "@/components/report/report-view";
import { SummaryBanner } from "@/components/report/summary-banner";
import { Button } from "@/components/ui/button";
import { useCheck, useSeen, useTitle } from "@/lib/hooks";
import { useSession } from "@/lib/session";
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

/** Holds its cards' entrance until it's on screen. */
function Seen({ children, className }: { children: ReactNode; className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return <div ref={ref} data-seen={seen} className={cn("t-inview", className)}>{children}</div>;
}

/** Keeps each sentence of a headline together for as long as it fits. */
const Sentences = ({ text }: { text: string }) => <>{text.split(/(?<=\.) /).map((s, i) => <span key={i} className="inline-block">{s}&nbsp;</span>)}</>;

const Head = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="mb-8 sm:mb-10"><h2 className="display max-w-[34ch] text-4xl sm:text-5xl"><Sentences text={title} /></h2>{children && <p className="mt-4 max-w-[60ch] text-lg text-soft">{children}</p>}</div>;

export function Landing() {
  useTitle();
  const c = useCheck();
  const { user } = useSession();
  const hero = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState(false);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setDock(!e.isIntersecting));
    seen.observe(hero.current!);
    return () => seen.disconnect();
  }, []);
  // The bar turns dark while a navy section is behind it, and clear again after.
  const [overNavy, setOverNavy] = useState(false);
  useEffect(() => {
    const under = new Set<Element>();
    let seen: IntersectionObserver | undefined;
    const watch = () => {
      seen?.disconnect(); under.clear();
      seen = new IntersectionObserver(all => { all.forEach(e => under[e.isIntersecting ? "add" : "delete"](e.target)); setOverNavy(under.size > 0); }, { rootMargin: `${-(innerHeight - 56)}px 0px -44px 0px` });
      document.querySelectorAll("[data-navy]").forEach(el => seen!.observe(el));
    };
    watch(); addEventListener("resize", watch);
    return () => { seen?.disconnect(); removeEventListener("resize", watch); };
  }, []);
  // The list of a fest's events is too long for the bar at the bottom, so go to it.
  useEffect(() => { if (c.fest) ask.current?.scrollIntoView({ block: "start" }); }, [c.fest]);
  const nav = "flex h-11 items-center rounded-md px-3 text-[0.9375rem] font-medium text-soft transition-colors duration-200 hover:text-foreground";

  return <div>
    <div ref={hero} className="hero on-navy">
      <header className="wrap flex h-21 items-center gap-9">
        <Logo />
        <nav aria-label="Main" className="flex flex-1 items-center gap-1">
          <a className={cn(nav, "max-md:hidden")} href="#answers">What you get</a><a className={cn(nav, "max-md:hidden")} href="#how">How it works</a><Link className={cn(nav, "max-md:hidden")} to="/sample">Sample report</Link>
          <Button asChild variant="outline" className="ml-auto border-border-strong"><Link to={user ? "/saved" : "/signin"}>{user ? "Saved events" : "Sign in"}</Link></Button>
        </nav>
      </header>
      <section className="wrap text-center">
        <h1 className="display mt-6 text-[clamp(2.5rem,5.6vw,4.875rem)] leading-none tracking-[-0.025em]">Paste one link.<br />Know before you register.</h1>
        <p className="mx-auto mt-4.5 max-w-[35rem] text-[1.0625rem] text-soft sm:text-[1.1875rem]">HackCheck finds the fees that come later and the details that don’t match, then tells you when something changes.</p>
        <div className="text-left"><HeroStage busy={c.busy} /></div>
      </section>
      <div className="wrap relative z-2">
        <div ref={ask} className="mx-auto max-w-[51.25rem] scroll-mt-6">
          <LinkField id="link" size="lg" check={c} placeholder="Paste a hackathon link" />
          {!dock && c.busy && <Working className="mt-5 text-center" />}
          {!dock && <Problem text={c.error} className="mt-5" />}
          {c.fest && <div className="mt-5"><FestPicker fest={c.fest} pick={c.pick} /></div>}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pt-7 pb-12 text-[0.9375rem] text-soft">Works best with Unstop and Devfolio links.
          <Link to="/sample" className="t-press glass relative inline-flex min-h-11 items-center rounded-full px-4.5 text-foreground hover:bg-raised">See a sample report</Link></div>
      </div>
    </div>
    <main>
      <section className="wrap grid items-center gap-x-18 gap-y-10 py-16 sm:py-24 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div><h2 className="display text-4xl sm:text-[3.375rem]">You sign up. The details stay hidden.</h2>
          <dl className="mt-10">{PROBLEMS.map(([title, text]) => <div key={title} className="grid items-baseline gap-x-6 gap-y-1 border-t-[1.5px] py-6 sm:grid-cols-[14rem_1fr]"><dt className="font-display text-4xl font-bold">{title}</dt><dd className="max-w-[46ch] text-lg text-soft">{text}</dd></div>)}</dl></div>
        <div className="pile">{PILE.map(([from, says]) => <div key={from}><p className="text-sm font-semibold opacity-85">{from}</p><p className="mt-1.5 font-display text-2xl leading-tight font-bold">{says}</p></div>)}</div>
      </section>

      <div className="bg-card"><section id="answers" className="wrap py-16 sm:py-24">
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
          <span className={cn("grid size-14 place-items-center rounded-full border-2 border-amber", i === STEPS.length - 1 ? "bg-amber text-navy" : "bg-navy-raised text-amber")}><Icon className="size-5" aria-hidden /></span>
          <h3 className="mt-4 font-display text-[1.375rem] font-bold">{title}</h3><p className="mt-1 text-soft">{text}</p></li>)}</ol>
      </section></div>

      <div className="bg-amber text-navy"><section className="wrap flex flex-wrap items-center justify-between gap-7 py-16 sm:py-18">
        <h2 className="display max-w-[18ch] text-4xl sm:text-[3.375rem]"><Sentences text="Every result shows its source. You decide." /></h2>
        <Button size="lg" asChild className="bg-navy text-white hover:bg-navy-raised"><Link to="/sample">Open the sample report</Link></Button>
      </section></div>
    </main>
    <footer data-navy className="on-navy bg-navy pb-28"><div className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-3 pt-8 text-soft"><Logo /><Link className="link-line flex min-h-11 items-center" to="/privacy">Privacy</Link><p>Built by Team Squirtle. Not affiliated with Unstop or Devfolio.</p></div></footer>

    <div inert={!dock} className={cn("fixed inset-x-4 bottom-5 z-20 mx-auto max-w-[35rem] transition-[translate,visibility] duration-300 ease-out motion-reduce:transition-none", overNavy && "on-navy", !dock && "invisible translate-y-[calc(100%+2rem)]")}>
      {dock && c.busy && <Working className="glass dock-glass relative mb-2.5 rounded-[26px] px-5 py-3 text-sm text-foreground" />}{dock && <Problem text={c.error} className="mb-2.5 rounded-[26px] px-5 py-3" />}
      <LinkField id="dock-link" size="dock" check={c} />
    </div>
  </div>;
}
