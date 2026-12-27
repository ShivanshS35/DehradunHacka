import { useEffect, useRef, type ReactNode } from "react";
import { useLiquid } from "@/lib/liquid";
import { cn } from "@/lib/utils";

const TAG = { amber: "bg-[#fff1d6] text-[#9a4e0b]", red: "bg-[#fbeae6] text-[#b23a2e]", green: "bg-[#e8f4ee] text-[#246a4c]" };

function Chip({ at, name, tag, tone, children }: { at: string; name: string; tag: string; tone: keyof typeof TAG; children: ReactNode }) {
  const glass = useLiquid<HTMLDivElement>({ edge: 26, bend: 70 });
  return <div ref={glass} data-cursor={tag === "Clash" ? "clash" : tone === "green" ? "match" : "mismatch"} className={cn("glass hero-chip", at)}>
    <p className="mb-1.5 flex items-center justify-between text-sm font-semibold text-soft">{name}<span className={cn("tag", TAG[tone])}>{tag}</span></p>
    <p className="chip-value font-display text-xl leading-tight font-semibold">{children}</p></div>;
}

/** The sample report, rising out of the search bar. While a link is being checked, a scan runs over its details. */
export function HeroStage({ busy }: { busy: boolean }) {
  const stage = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDListElement>(null);
  const glass = useLiquid<HTMLDivElement>({ edge: 34, bend: 110, blur: 5 });

  useEffect(() => {
    if (!busy) return;
    let stop = () => {}, gone = false;
    // Loaded only when a check starts, so it never slows the first visit.
    Promise.all([import("@/vendor/ui-generation.js"), import("@/vendor/ui-generation.css")]).then(([{ scan }]) => {
      if (!gone && list.current) stop = scan(list.current, { tags: false }).cancel;
    }).catch(() => {});      // the scan is decoration: the status line already says what's happening
    return () => { gone = true; stop(); };
  }, [busy]);

  // The side cards lean with a mouse. Touch and reduced motion leave them still.
  useEffect(() => {
    const el = stage.current, hero = el?.closest<HTMLElement>(".hero");
    if (!el || !hero || !matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    const set = (x: number, y: number) => { el.style.setProperty("--px", x.toFixed(3)); el.style.setProperty("--py", y.toFixed(3)); };
    const move = (e: PointerEvent) => { const r = hero.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1); };
    const leave = () => set(0, 0);
    hero.addEventListener("pointermove", move); hero.addEventListener("pointerleave", leave);
    return () => { hero.removeEventListener("pointermove", move); hero.removeEventListener("pointerleave", leave); };
  }, []);

  return <div ref={stage} className="hero-stage" role="group" aria-label="Example report"><div className="hero-rise">
    <div className="hero-glow hero-glow-a" /><div className="hero-glow hero-glow-b" /><div className="hero-sun" />
    <Chip at="hero-c1" name="Venue" tag="Changed" tone="amber"><s className="font-medium text-soft">Online</s> Pune</Chip>
    <Chip at="hero-c2" name="Final round" tag="Clash" tone="red">Maths exam, 14 March</Chip>
    <Chip at="hero-c3" name="Organiser" tag="Sources" tone="green">3 past events found</Chip>
    <Chip at="hero-c4" name="Team size" tag="Mismatch" tone="red">2–4 or 1–3?</Chip>
    <div ref={glass} className="glass glass-light hero-card">
      <div className="px-7 pt-[17px] pb-[11px]"><p className="font-display text-[1.375rem] leading-tight font-bold">CodeSprint Demo 2027</p><p className="text-sm">by Sample Tech Club</p></div>
      <div className="flex items-center gap-4 bg-[#fff1d6]/75 px-7 py-[13px] font-display"><b className="hero-count text-[3.625rem] leading-[0.9] font-extrabold">3</b><span className="text-[1.1875rem] leading-tight font-semibold text-balance">things to sort out before you register</span></div>
      <dl ref={list} className="mx-7 mt-2 divide-y divide-[#101a2e]/15">{[["Deadline", "10 Mar 2027"], ["Entry fee", "Free"], ["Travel and stay", "Not stated"]].map(([k, v]) =>
        <div key={k} className="flex justify-between py-[7px]"><dt>{k}</dt><dd className={cn("font-bold transition-opacity duration-200", busy && "opacity-0")}>{v}</dd></div>)}</dl>
    </div>
  </div><div className="hero-fade" /></div>;
}
