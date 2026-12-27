import type { Ref } from "react";
import { Link } from "react-router-dom";
import { FestPicker } from "@/components/fest-picker";
import { LinkField, Working } from "@/components/link-field";
import { Problem } from "@/components/notice";
import { backTo, SiteHeader } from "@/components/site-header";
import type { Check } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { HeroStage } from "./hero-stage";

/** The start page without 3D: for reduced motion, data saver, and devices that can't keep up. */
export function GlassHero({ check: c, still, dock, trackRef, askRef }: { check: Check; still: boolean; dock: boolean; trackRef: Ref<HTMLDivElement>; askRef: Ref<HTMLDivElement> }) {
  return <div ref={trackRef} className={cn("hero on-navy", still && "is-still")}>
      <SiteHeader />
      <section className="wrap text-center">
        <h1 className="display mt-6 text-[clamp(2.75rem,6.2vw,5.375rem)] leading-none">Paste one link.<br />Know before you register.</h1>
        <p className="mx-auto mt-4.5 max-w-[35rem] text-[1.0625rem] text-soft sm:text-[1.1875rem]">HackCheck finds the fees that come later and the details that don’t match, then tells you when something changes.</p>
        <div className="text-left"><HeroStage busy={c.busy} /></div>
      </section>
      <div className="wrap relative z-2">
        <div ref={askRef} className="mx-auto max-w-[51.25rem] scroll-mt-6">
          <LinkField id="link" size="lg" check={c} placeholder="Paste a hackathon link" />
          {!dock && c.busy && <Working className="mt-5 text-center" />}
          {!dock && <Problem text={c.error} className="mt-5" />}
          {c.fest && <div className="mt-5"><FestPicker fest={c.fest} pick={c.pick} /></div>}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 pt-7 pb-12 text-[0.9375rem] text-soft">Works best with Unstop and Devfolio links.
          <Link to="/sample" state={backTo("/", "Back to home")} className="t-press glass relative inline-flex min-h-11 items-center rounded-full px-4.5 text-foreground hover:bg-raised">See a sample report</Link></div>
      </div>
    </div>;
}
