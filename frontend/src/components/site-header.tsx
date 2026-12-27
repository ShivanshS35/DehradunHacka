import { ArrowLeft, Bell } from "lucide-react";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { Button } from "./ui/button";

const ITEM = "nav-item flex h-11 items-center px-2 text-[0.9375rem] font-medium whitespace-nowrap text-soft hover:text-foreground aria-[current=page]:text-foreground sm:px-3";
const Tab = ({ to, children }: { to: string; children: string }) => <NavLink to={to} className={ITEM}>{children}</NavLink>;

/** Remembers the page a link was on, so the way back returns to the same spot. */
export const backTo = (to: string, label: string) => ({ back: { to, label } });
const HOME = backTo("/", "Back to home");

// The link field slides in when you arrive from the start page, which has its own. Between other pages it stays put.
let cameFromStart = false;

/** The same bar on every page: the same links in the same places. Pages other than the start also get the link field. */
export function SiteHeader({ field }: { field?: ReactNode }) {
  const { user } = useSession();
  const onStart = useLocation().pathname === "/";
  const [arrive] = useState(cameFromStart);
  useEffect(() => { cameFromStart = onStart; }, [onStart]);
  return <header className={cn("on-navy", !onStart && "sticky top-0 z-20 bg-navy")}>
    <div className={cn("wrap flex min-h-18 items-center gap-x-4 gap-y-2 lg:gap-x-6", field && "flex-wrap py-2.5", field && (user ? "xl:flex-nowrap xl:py-0" : "lg:flex-nowrap lg:py-0"))}>
      <Logo compact={!!user} />
      <nav aria-label="Main" className={cn("flex flex-1 items-center", user ? "xl:contents" : "lg:contents")}>
        <div className={cn("flex items-center max-md:hidden", user && "max-lg:hidden")}>
          <Link className={ITEM} to="/#answers">What you get</Link><Link className={ITEM} to="/#how">How it works</Link>
          <NavLink className={ITEM} to="/sample" state={onStart ? HOME : undefined}>Sample report</NavLink></div>
        <div className="ml-auto flex items-center order-last">
          {user ? <><Tab to="/saved">Saved</Tab><Tab to="/exams">Exams</Tab><Tab to="/account">Account</Tab>
            <Link to="/alerts" aria-label={`Alerts, ${user.unread} new`} className="t-press relative ml-1 grid size-11 place-items-center rounded-control text-soft hover:bg-raised hover:text-foreground">
              <Bell className="size-5" aria-hidden />
              {user.unread > 0 && <span className="t-pop data absolute top-1 right-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-mismatch px-1 text-[0.6875rem] leading-none font-semibold text-background">{user.unread > 99 ? "99+" : user.unread}</span>}
            </Link></> : user === null && <Button asChild variant="outline" className="border-border-strong"><Link to="/signin">Sign in</Link></Button>}
        </div>
      </nav>
      {field && <div className={cn("w-full", user ? "xl:w-auto xl:min-w-0 xl:flex-1" : "lg:w-auto lg:min-w-0 lg:flex-1", arrive && "t-arrive")}>{field}</div>}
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
