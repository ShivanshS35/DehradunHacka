import { useEffect, useRef, useState } from "react";
import type { Check } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { LinkField, Working } from "./link-field";
import { Problem } from "./notice";

/** The glass link bar that floats at the bottom of a page. It says how a check is going, right where you started it. */
export function Dock({ check: c, show = true, arrive }: { check: Check; show?: boolean; arrive?: boolean }) {
  // It turns dark while a navy section is behind it, and clear again after.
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
  // On a phone it steps out of the way while you read down the page, and comes back as soon as you scroll up.
  const [away, setAway] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let last = scrollY;
    const move = () => {
      const by = scrollY - last;
      if (Math.abs(by) < 8) return;
      last = scrollY;
      setAway(by > 0 && scrollY > 80 && matchMedia("(width < 40rem)").matches && !bar.current?.contains(document.activeElement));
    };
    // It rides above the on-screen keyboard while you type in it.
    const view = window.visualViewport;
    const lift = () => bar.current?.style.setProperty("--kb", bar.current.contains(document.activeElement) && view ? `${Math.max(0, innerHeight - view.height - view.offsetTop)}px` : "0px");
    addEventListener("scroll", move, { passive: true }); view?.addEventListener("resize", lift); view?.addEventListener("scroll", lift); document.addEventListener("focusout", lift);
    return () => { removeEventListener("scroll", move); view?.removeEventListener("resize", lift); view?.removeEventListener("scroll", lift); document.removeEventListener("focusout", lift); };
  }, []);
  const up = show && (!away || c.busy || !!c.error);
  return <div ref={bar} inert={!up} className={cn("safe-bottom fixed inset-x-4 z-20 mx-auto max-w-[35rem] transition-[translate,visibility] duration-300 ease-out motion-reduce:transition-none", overNavy && "on-navy", arrive && "t-dock", !up && "invisible translate-y-[calc(100%+3.5rem)]")}>
    {show && c.busy && <Working className="glass dock-glass relative mb-2.5 rounded-[26px] px-5 py-3 text-sm text-foreground" />}
    {show && <Problem text={c.error} className="mb-2.5 rounded-[26px] px-5 py-3" />}
    <LinkField id="dock-link" size="dock" check={c} />
  </div>;
}
