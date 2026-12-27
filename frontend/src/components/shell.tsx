import { Bell } from "lucide-react";
import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { useCheck } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./account-menu";
import { FestPicker } from "./fest-picker";
import { LinkField, Working } from "./link-field";
import { Logo } from "./logo";
import { Problem } from "./notice";

const Tab = ({ to, children }: { to: string; children: string }) =>
  <NavLink to={to} className={({ isActive }) => cn("flex h-11 items-center border-b-2 px-2 text-[0.9375rem] font-medium transition-colors duration-200 hover:text-foreground sm:px-2.5", isActive ? "border-amber text-foreground" : "border-transparent text-soft")}>{children}</NavLink>;

/** The top bar on every page but the first. */
export function Shell({ children, link = "", official = "" }: { children: ReactNode; link?: string; official?: string }) {
  const { user } = useSession();
  const c = useCheck(link, official);
  return <div className="flex min-h-dvh flex-col">
    <header className="on-navy sticky top-0 z-20 bg-navy">
      <div className="wrap flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 md:h-16 md:flex-nowrap md:py-0">
        <Logo compact={!!user} />
        <LinkField id="link" check={c} className="order-last w-full md:order-none md:mx-2 md:max-w-xl md:flex-1" />
        <nav aria-label="Main" className="ml-auto flex items-center">
          {user && <><Tab to="/saved">Saved</Tab><Tab to="/exams">Exams</Tab><div className="max-sm:hidden"><Tab to="/rooms">Rooms</Tab></div></>}
          {user && <Link to="/alerts" aria-label={`Alerts, ${user.unread} new`} className="t-press relative ml-1 grid size-11 place-items-center rounded-control text-soft hover:bg-raised hover:text-foreground">
            <Bell className="size-5" aria-hidden />
            {user.unread > 0 && <span className="t-pop data absolute top-1 right-0.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full bg-mismatch px-1 text-[0.6875rem] leading-none font-semibold text-background">{user.unread > 99 ? "99+" : user.unread}</span>}
          </Link>}
          <div className="ml-1"><AccountMenu /></div>
        </nav>
      </div>
    </header>
    {(c.busy || c.error || c.fest) && <div className="wrap pt-4">{c.busy && <Working />}<Problem text={c.error} />{c.fest && <FestPicker fest={c.fest} pick={c.pick} />}</div>}
    <main className="wrap flex-1 pt-8 pb-20 sm:pt-12">{children}</main>
  </div>;
}

/** The heading at the top of a page. */
export const PageHead = ({ title, children }: { title: string; children?: ReactNode }) =>
  <div className="mb-8"><h1 className="display text-4xl sm:text-5xl">{title}</h1>{children && <p className="mt-3 text-soft">{children}</p>}</div>;
