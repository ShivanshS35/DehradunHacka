import { Bell, Bookmark, CalendarDays, LogOut, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSession } from "@/lib/session";
import { api } from "../api";
import { Problem } from "./notice";
import { Button } from "./ui/button";

const ROW = "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-[0.9375rem] font-medium text-foreground transition-colors duration-200 hover:bg-raised disabled:opacity-60 [&_svg]:size-[1.125rem] [&_svg]:text-soft";

/** The top right corner: a way in when signed out, and the account when signed in. */
export function AccountMenu() {
  const { user, refresh } = useSession();
  const go = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const press = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); icon.current?.focus(); } };
    addEventListener("pointerdown", press); addEventListener("keydown", key);
    return () => { removeEventListener("pointerdown", press); removeEventListener("keydown", key); };
  }, [open]);

  if (user === undefined) return <div className="size-11" aria-hidden />;      // not known yet, so don't offer the wrong one
  if (!user) return <Button asChild variant="outline" className="border-border-strong"><Link to="/signin">Sign in</Link></Button>;

  async function signOut() {
    setBusy(true); setError("");
    try { await api("/logout", "POST"); setOpen(false); go("/"); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "That didn’t work. Try again."); }
    finally { setBusy(false); }
  }
  const row = (to: string, Icon: LucideIcon, label: string, count = 0) => <li><Link to={to} onClick={() => setOpen(false)} className={ROW}><Icon aria-hidden />{label}
    {count > 0 && <span className="data ml-auto rounded-full bg-mismatch px-2 text-xs leading-5 font-semibold text-background">{count > 99 ? "99+" : count}<span className="sr-only"> new</span></span>}</Link></li>;

  return <div ref={box} className="relative z-30" onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <button ref={icon} type="button" onClick={() => { setError(""); setOpen(!open); }} aria-expanded={open} aria-controls="account-menu" aria-label="Your account"
      className="t-press grid size-11 place-items-center rounded-full border border-border-strong text-foreground hover:border-foreground hover:bg-raised aria-expanded:bg-raised">
      <UserRound className="size-5" aria-hidden /></button>
    {open && <div id="account-menu" className="absolute top-full right-0 mt-2 w-64 rounded-control border border-border-strong bg-navy p-2 text-left shadow-xl">
      <p className="truncate border-b px-3 pt-1.5 pb-3 text-sm text-soft" title={user.email}>{user.email}</p>
      <ul className="py-2">
        {row("/saved", Bookmark, "Saved events")}{row("/exams", CalendarDays, "Exams")}{row("/rooms", UsersRound, "Team rooms")}{row("/alerts", Bell, "Alerts", user.unread)}{row("/account", UserRound, "Account")}
      </ul>
      <div className="border-t pt-2"><button type="button" onClick={signOut} disabled={busy} className={ROW}><LogOut aria-hidden />Sign out</button><Problem text={error} className="mt-2" /></div>
    </div>}
  </div>;
}
