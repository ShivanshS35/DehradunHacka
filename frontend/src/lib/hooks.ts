import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Fest, type Report } from "../api";

export function useTitle(title?: string) {
  useEffect(() => { document.title = title ? `${title} | HackCheck` : "HackCheck"; }, [title]);
}

/** The "paste a link" form's behaviour, shared by the landing page and the top bar.
 *  `official` is the organiser's page an open report was compared with, so re-checking it keeps the comparison. */
export function useCheck(initial = "", official = "") {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);      // changes with each failure, so the field can shake again
  const [fest, setFest] = useState<Fest>();
  const running = useRef(false);
  const go = useNavigate();
  useEffect(() => setUrl(initial), [initial]);
  const fail = (text: string) => { setError(text); setTries(n => n + 1); };
  async function check(link: string) {
    if (running.current) return;
    if (!link.trim()) return fail("Paste a link first.");
    running.current = true; setBusy(true); setError(""); setFest(undefined);
    try {
      const r = await api<Report | { fest: Fest }>("/check", "POST", { url: link, official_url: link.trim() === initial ? official : "" });
      if ("fest" in r) return setFest(r.fest);
      go(`/report/${r.id}`);
    } catch (err) {
      fail((err as Error).message);
    } finally {
      running.current = false; setBusy(false);
    }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); check(url); };
  const pick = (link: string) => { setUrl(link); check(link); };
  return { url, setUrl, busy, error, tries, submit, fest, pick };
}
export type Check = ReturnType<typeof useCheck>;

/** True once the block has been on screen. Starts its entrance only when someone can see it. */
export function useSeen<T extends HTMLElement>(much = 0, again = false) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && e.intersectionRatio >= much) { setSeen(true); if (!again) watch.disconnect(); }
      else if (again && !e.isIntersecting) setSeen(false);      // right out of view, so it's ready for next time
    }, { rootMargin: "0px 0px -12% 0px", threshold: [0, much] });
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** Scrolls to a part of the page, moves keyboard focus there, and rings it so the eye can follow. */
export function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Centre a card, unless it's too tall to fit: then start at its top.
  el.scrollIntoView({ behavior: calm ? "instant" : "smooth", block: el.offsetHeight > innerHeight * 0.65 ? "start" : "center" });
  el.setAttribute("tabindex", "-1");
  el.focus({ preventScroll: true });
  const ring = "3px solid var(--amber)";
  el.animate([{ outline: ring, outlineOffset: "3px" }, { outline: ring, outlineOffset: "3px", offset: 0.6 }, { outline: "2px solid transparent", outlineOffset: "3px" }], 1800);
}
