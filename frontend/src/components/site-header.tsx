import { ArrowLeft, Bell } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { PhoneMenu } from "./phone-menu";
import { Button } from "./ui/button";

const ITEM = "nav-item flex h-11 items-center px-2 text-[0.9375rem] font-medium whitespace-nowrap text-soft hover:text-foreground aria-[current=page]:text-foreground sm:px-3";
const Tab = ({ to, children }: { to: string; children: string }) => <NavLink to={to} className={ITEM}>{children}</NavLink>;

/** Remembers the page a link was on, so the way back returns to the same spot. */
export const backTo = (to: string, label: string) => ({ back: { to, label } });
const HOME = backTo("/", "Back to home");

let cameFromStart = false;
/** True on the first page after the start page, so its link bar can rise into place. Between other pages it stays put. */
export function useArrival() {
  const [arrive] = useState(cameFromStart);
  return arrive;
}

/** The same bar on every page: the same links in the same places. */
export function SiteHeader() {
  const { user } = useSession();
  const onStart = useLocation().pathname === "/";
  useEffect(() => { cameFromStart = onStart; }, [onStart]);
  return <header className={cn("on-navy pt-[env(safe-area-inset-top)]", !onStart && "sticky top-0 z-20 bg-navy")}>
    <div className="wrap flex h-15 items-center md:h-18 gap-x-4 lg:gap-x-6">
      <Logo />
      <nav aria-label="Main" className="flex flex-1 items-center">
        <div className={cn("flex items-center max-md:hidden", user && "max-[53rem]:hidden")}>
          <Link className={ITEM} to="/#answers">What you get</Link><Link className={ITEM} to="/#how">How it works</Link>
          <NavLink className={ITEM} to="/sample" state={onStart ? HOME : undefined}>Sample report</NavLink></div>
        <div className="ml-auto flex items-center">
          {user ? <><div className="flex max-[53rem]:hidden"><Tab to="/saved">Saved</Tab><Tab to="/exams">Exams</Tab><Tab to="/account">Account</Tab></div>
            <Link to="/alerts" aria-label={`Alerts, ${user.unread} new`} className="t-press relative ml-1 grid size-11 place-items-center rounded-control text-soft hover:bg-raised hover:text-foreground">
              <Bell className="size-5" aria-hidden />
              {user.unread > 0 && <span className="t-pop data absolute top-1 right-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-mismatch px-1 text-[0.6875rem] leading-none font-semibold text-background">{user.unread > 99 ? "99+" : user.unread}</span>}
            </Link></> : user === null && <Button asChild variant="outline" className="border-border-strong"><Link to="/signin">Sign in</Link></Button>}
          <PhoneMenu user={user} home={onStart ? HOME : undefined} className={cn("ml-1.5", user ? "min-[53rem]:hidden" : "md:hidden")} />
        </div>
      </nav>
    </div>
  </header>;
}

/** The way back, at the top of a report. It says where it goes. */
export function BackLink() {
  const go = useNavigate();
  const came = (useLocation().state as Partial<typeof HOME> | null)?.back;
  const { to, label } = came ?? HOME.back;
  function press(e: MouseEvent) {
    // Going back in history keeps your place on the page. Without one, or in a new tab, it's a normal link.
    if (!came || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(-1);
  }
  return <Link to={to} onClick={press} className="group mb-4 inline-flex min-h-11 items-center gap-2 rounded-md pr-2 text-[0.9375rem] font-semibold text-soft transition-colors duration-200 hover:text-foreground">
    <ArrowLeft className="size-[1.125rem] transition-transform duration-200 ease-out group-hover:-translate-x-1 motion-reduce:transition-none" aria-hidden />{label}</Link>;
}
