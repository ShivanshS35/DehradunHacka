import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const places = new Map<string, number>();      // where you were on each page in the history

/** Goes straight to a spot. A page that's still loading may be too short, so wait for it, but never fight the reader. */
function settle(y: number) {
  const go = () => { scrollTo({ top: y, behavior: "instant" }); return Math.abs(scrollY - y) < 2; };
  if (go()) return () => {};
  const grow = new ResizeObserver(() => { if (go()) stop(); });
  const inputs = ["wheel", "touchstart", "keydown", "pointerdown"];
  const timer = setTimeout(() => stop(), 3000);
  function stop() { grow.disconnect(); clearTimeout(timer); inputs.forEach(i => removeEventListener(i, stop)); }
  inputs.forEach(i => addEventListener(i, stop, { passive: true }));
  grow.observe(document.body);
  return stop;
}

/** New pages start at the top, links to a section go to it, and going back returns you to where you were.
 *  The browser's own version of the last one gets lost in the page's smooth scrolling. */
export function useScroll() {
  const { pathname, hash, key } = useLocation();
  const how = useNavigationType();
  const now = useRef(key), page = useRef(pathname), first = useRef(true);

  useEffect(() => {
    history.scrollRestoration = "manual";
    const save = () => places.set(now.current, scrollY);
    const leave = () => { history.scrollRestoration = "auto"; };      // a reload is still the browser's job
    // Scroll events can lag, so also note the spot at the moment someone leaves.
    const on = { capture: true, passive: true }, events = ["scroll", "click", "popstate"];
    events.forEach(e => addEventListener(e, save, on)); addEventListener("pagehide", leave);
    return () => { events.forEach(e => removeEventListener(e, save, on)); removeEventListener("pagehide", leave); };
  }, []);

  useLayoutEffect(() => {
    const samePage = page.current === pathname;
    now.current = key; page.current = pathname;
    if (first.current) { first.current = false; if (!hash) return; }
    if (how === "POP" && places.has(key)) return settle(places.get(key)!);
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView({ behavior: samePage && how !== "POP" ? "auto" : "instant" });
    else if (!samePage && how !== "POP") scrollTo({ top: 0, behavior: "instant" });
  }, [key]);
}
