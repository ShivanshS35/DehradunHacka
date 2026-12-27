import { useEffect, useRef, useSyncExternalStore } from "react";

const KEY = "hackcheck:plain-cursor", CHANGED = "hackcheck:cursor";
const plain = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const listen = (f: () => void) => { addEventListener(CHANGED, f); return () => removeEventListener(CHANGED, f); };
/** Only for a real mouse, and never for people who asked for less motion or forced their own colours. */
const suits = () => matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)").matches;

export function CursorSwitch({ className }: { className?: string }) {
  const off = useSyncExternalStore(listen, plain);
  if (!suits()) return null;
  return <button type="button" className={className} onClick={() => { try { if (off) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "1"); } catch { /* storage is blocked, so it can't be remembered */ } dispatchEvent(new Event(CHANGED)); }}>{off ? "Use the HackCheck cursor" : "Use my normal cursor"}</button>;
}

const CLICK = "a[href],button,summary,select,label,[role=button],input[type=checkbox],input[type=radio],input[type=file]";
const TYPE = "input:not([type=checkbox],[type=radio],[type=file],[type=button],[type=submit]),textarea,[contenteditable=true]";

const TAPS: Record<string, [string, string]> = { match: ["#23835a", "M6.5 9.4h11M6.5 14.6h11"], mismatch: ["#b45a0c", "M6.5 9.4h11M6.5 14.6h11M15.6 5.6L8.4 18.4"], clash: ["#b23a2e", "M12 6v7.2M12 17.4v.1"] };

/** What the lens says about the thing under it. The nearest answer wins, so a link inside a mismatch is still a link. */
function read(el: Element | null): string {
  if (!el || el.closest("dialog")) return "native";      // a dialog sits above everything, this cursor included
  if (el.closest(TYPE)) return "native";
  const hit = el.closest(`${CLICK},[data-cursor]`);
  if (!hit) return "rest";
  if (hit.matches(CLICK)) return hit.matches(":disabled") ? "rest" : "click";
  return (hit as HTMLElement).dataset.cursor || "rest";
}

/** An amber pointer that is always exact, and a glass lens that follows and checks whatever is under it. */
export function Cursor() {
  const off = useSyncExternalStore(listen, plain);
  const root = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), lens = useRef<HTMLDivElement>(null), pulse = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (off || !suits()) return;
    const html = document.documentElement, box = root.current!, quit = new AbortController(), on = { signal: quit.signal, passive: true, capture: true };
    let x = 0, y = 0, lx = 0, ly = 0, vx = 0, vy = 0, turn = 0, going = 0, last = 0, awake = false, recheck = 0;

    const say = (state: string) => { if (box.dataset.state === state) return; box.dataset.state = state; html.toggleAttribute("data-cursor-on", awake && state !== "native"); };
    const look = () => say(read(document.elementFromPoint(x, y)));
    const wake = (yes: boolean) => { awake = yes; box.toggleAttribute("data-awake", yes); html.toggleAttribute("data-cursor-on", yes && box.dataset.state !== "native"); };

    function step(now: number) {
      const dt = Math.min(0.032, (now - last) / 1000 || 0.016); last = now;
      // A spring: the lens is heavier than the pointer, so it swings in after it.
      vx += ((x - lx) * 320 - vx * 27) * dt; vy += ((y - ly) * 320 - vy * 27) * dt; lx += vx * dt; ly += vy * dt;
      const speed = Math.hypot(vx, vy), pull = Math.min(speed / 3200, 0.32); if (speed > 40) turn = Math.atan2(vy, vx);
      lens.current!.style.transform = `translate(${lx}px, ${ly}px) rotate(${turn}rad) scale(${1 + pull}, ${1 - pull * 0.7}) rotate(${-turn}rad)`;
      going = speed > 4 || Math.hypot(x - lx, y - ly) > 0.2 ? requestAnimationFrame(step) : 0;
    }
    const run = () => { if (!going) { last = performance.now(); going = requestAnimationFrame(step); } };

    addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return wake(false);
      x = e.clientX; y = e.clientY; tip.current!.style.transform = `translate(${x}px, ${y}px)`;
      if (!awake) { lx = x; ly = y; vx = vy = 0; say(read(e.target as Element)); wake(true); }
      say(read(e.target instanceof Element ? e.target : null)); run();
    }, on);
    // The page can move under a still mouse.
    addEventListener("scroll", () => { if (!awake || recheck) return; recheck = requestAnimationFrame(() => { recheck = 0; look(); }); }, on);
    addEventListener("pointerdown", e => {
      if (e.pointerType !== "mouse" || !awake) return;
      box.dataset.down = "";
      const p = pulse.current!; p.style.left = `${x}px`; p.style.top = `${y}px`;
      p.animate([{ opacity: 0.9, transform: "translate(-50%,-50%) scale(.35)" }, { opacity: 0, transform: "translate(-50%,-50%) scale(1.5)" }], { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" });
    }, on);
    const up = () => { delete box.dataset.down; setTimeout(() => { if (awake && !quit.signal.aborted) look(); }, 120); };
    addEventListener("pointerup", up, on); addEventListener("pointercancel", up, on);
    document.addEventListener("mouseleave", () => wake(false), { signal: quit.signal }); addEventListener("blur", () => wake(false), { signal: quit.signal });
    return () => { quit.abort(); cancelAnimationFrame(going); cancelAnimationFrame(recheck); html.removeAttribute("data-cursor-on"); };
  }, [off]);

  // On a touch screen there is no cursor, so a tap gets the answer instead.
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let touch = false;
    const quit = new AbortController(), on = { signal: quit.signal, passive: true, capture: true };
    addEventListener("pointerdown", e => { touch = e.pointerType === "touch"; }, on);
    addEventListener("click", e => {
      const what = touch && e.target instanceof Element ? read(e.target) : "", look = TAPS[what];
      if (!look) return;
      const el = document.createElement("div");
      el.className = "tap-check"; el.setAttribute("aria-hidden", "true"); el.style.background = look[0]; el.innerHTML = `<svg viewBox="0 0 24 24"><path d="${look[1]}"/></svg>`;
      document.body.append(el);
      const at = `translate(${Math.min(innerWidth - 32, Math.max(32, e.clientX))}px, ${Math.max(40, e.clientY - 52)}px)`;
      el.animate([{ opacity: 0, transform: `${at} translateY(26px) scale(.4)` }, { opacity: 1, transform: `${at} scale(1.12)`, offset: .2 }, { opacity: 1, transform: `${at} scale(1)`, offset: .32 }, { opacity: 1, transform: at, offset: .8 }, { opacity: 0, transform: `${at} translateY(-10px) scale(.9)` }], { duration: 1100, easing: "ease-out" }).onfinish = () => el.remove();
    }, on);
    return () => quit.abort();
  }, []);

  if (off) return null;
  return <div ref={root} className="cursor" data-state="rest" aria-hidden>
    <span ref={pulse} className="cursor-pulse" />
    <div ref={lens} className="cursor-at"><div className="cursor-lens"><svg viewBox="0 0 24 24">
      <path className="c-click" pathLength="1" d="M5.5 12.6l4.3 4.3L18.7 7.6" />
      <path className="c-match" pathLength="1" d="M6.5 9.4h11" /><path className="c-match" pathLength="1" d="M6.5 14.6h11" />
      <path className="c-mismatch" pathLength="1" d="M6.5 9.4h11" /><path className="c-mismatch" pathLength="1" d="M6.5 14.6h11" /><path className="c-mismatch c-late" pathLength="1" d="M15.6 5.6L8.4 18.4" />
      <path className="c-clash" pathLength="1" d="M12 6v7.2" /><path className="c-clash c-late" pathLength="1" d="M12 17.4v.1" />
      <path className="c-drag" pathLength="1" d="M8 8.2L4.2 12 8 15.8" /><path className="c-drag" pathLength="1" d="M16 8.2l3.8 3.8-3.8 3.8" />
    </svg></div></div>
    <div ref={tip} className="cursor-at"><svg className="cursor-tip" viewBox="0 0 26 28"><path d="M3.2 2.6c-.5-1.3.8-2.5 2-1.9l17.4 9.1c1.3.7 1.1 2.6-.3 3l-7.2 1.9c-.5.1-.9.4-1.1.9l-3.2 6.7c-.6 1.3-2.5 1.2-2.9-.2z" /></svg></div>
  </div>;
}
