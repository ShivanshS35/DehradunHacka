import { Bookmark, CalendarDays, FileText, ListChecks, Menu, Route, UserRound, X, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import { NavLink, useLocation } from "react-router-dom";
import type { User } from "../api";

/** Every page, in thumb-sized rows. Shown where the top bar has no room for its links. */
export function PhoneMenu({ user, className, home }: { user: User | null | undefined; className?: string; home?: object }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const open = () => { sheet.current!.showModal(); document.documentElement.style.overflow = "hidden"; };
  // Closed before the link is followed, so the page underneath can scroll to where it's going.
  const shut = () => { document.documentElement.style.overflow = ""; sheet.current?.close(); };
  const row = (to: string, Icon: LucideIcon, label: string, state?: object) => {
    const here = to === pathname;
    return <li key={to}><NavLink to={to} state={state} onClick={shut} aria-current={here ? "page" : undefined} className="flex min-h-14 items-center gap-4 rounded-control px-3 text-lg font-semibold text-foreground active:bg-raised aria-[current=page]:bg-raised">
      <Icon className="size-5 text-amber" aria-hidden />{label}</NavLink></li>;
  };
  return <div className={className}>
    <button type="button" onClick={open} aria-haspopup="dialog" aria-label="Menu" className="t-press -mr-2 grid size-11 place-items-center rounded-control text-foreground active:bg-raised"><Menu className="size-6" aria-hidden /></button>
    <dialog ref={sheet} aria-label="Menu" className="phone-menu on-navy" onClose={() => { document.documentElement.style.overflow = ""; }} onClick={e => { if (e.target === e.currentTarget) shut(); }}>
      <div className="phone-menu-sheet">
        <div className="flex items-center justify-between pb-2 pl-3"><span className="font-display text-xl font-bold">Menu</span>
          <button type="button" onClick={shut} aria-label="Close menu" className="t-press grid size-11 place-items-center rounded-control active:bg-raised"><X className="size-6" aria-hidden /></button></div>
        <ul className="grid gap-1">
          {user && <>{row("/saved", Bookmark, "Saved events")}{row("/exams", CalendarDays, "Exams")}{row("/account", UserRound, "Account")}<li aria-hidden className="mx-3 my-1 border-t" /></>}
          {row("/#answers", ListChecks, "What you get")}{row("/#how", Route, "How it works")}{row("/sample", FileText, "Sample report", home)}
          {user === null && row("/signin", UserRound, "Sign in")}
        </ul>
      </div>
    </dialog>
  </div>;
}
